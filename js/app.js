"use strict";

/* Recipe Book v1
- 開発/本番のGAS URLは端末のlocalStorageに保存（リポジトリには書かない）
- GAS URL未設定時はサンプルデータ（モック）で全画面が動く
*/

const RECIPE_TYPES = ["主食", "主菜", "副菜", "汁物", "デザート", "その他"];
// 目安時間プルダウンの選択肢。内部値は分（timeMin）。999 = 4時間以上（煮込み系）
const TIME_OPTIONS = [
  { value: "", label: "未設定" },
  { value: 10, label: "10分" },
  { value: 15, label: "15分" },
  { value: 20, label: "20分" },
  { value: 30, label: "30分" },
  { value: 45, label: "45分" },
  { value: 60, label: "1時間" },
  { value: 90, label: "1時間30分" },
  { value: 120, label: "2時間" },
  { value: 180, label: "3時間" },
  { value: 240, label: "4時間" },
  { value: 999, label: "4時間以上" },
];

// 分 → 「約○時間○分」表示。未設定は空文字、999以上は「4時間以上」
function formatTimeMin(min) {
  const n = Number(min);
  if (!n || n <= 0) return "";
  if (n >= 999) return "4時間以上";
  if (n < 60) return `約${n}分`;
  const h = Math.floor(n / 60);
  const m = n % 60;
  return m ? `約${h}時間${m}分` : `約${h}時間`;
}
const RECIPE_TAGS = [
  "ダイエット向け",
  "火不使用",
  "簡単",
  "ちょっと大変",
  "作り置き",
  "お弁当",
  "節約",
];
// 「ありものでOK」は手動タグではなく、常備食品からの自動判定バッジ。
// 登録・編集フォームのタグ選択肢には出さず、一覧の絞り込みチップにだけ出す。
const ARUMONO_LABEL = "ありものでOK";
const WANT_LABEL = "作りたい";
// 「作りたい」フラグの値を真偽値にそろえる（旧データ・未設定はオフ）
function isWantToMake(recipe) {
  const v = recipe && recipe.wantToMake;
  return v === true || v === 1 || v === "TRUE" || v === "true" || v === "1";
}
const MEALS = ["朝", "ブランチ", "昼", "夜", "おやつ"];
// 何人前の分量か。デフォルトは2人前（カレー系などは4人前などに変えられる）
const SERVINGS_OPTIONS = [1, 2, 3, 4, 5, 6, 8];
const DEFAULT_SERVINGS = 2;
// 未設定・旧データは2人前として扱う
function servingsOf(recipe) {
  const n = Number(recipe && recipe.servings);
  return n > 0 ? n : DEFAULT_SERVINGS;
}

// 食品マスタのカテゴリ選択肢（空なら未分類）。
// 表示順もこの並びで固定する（既存データにある定番以外のカテゴリは
// 「その他」の前、「未分類」は最後）。
const ALIAS_CATEGORIES = [
  "肉",
  "魚介",
  "野菜",
  "きのこ",
  "乳製品・卵",
  "主食",
  "調味料",
  "その他",
];

/* ---------- 食品マスタの正規化 ---------- */
const SMALL_KANA = {
  ぁ: "あ",
  ぃ: "い",
  ぅ: "う",
  ぇ: "え",
  ぉ: "お",
  っ: "つ",
  ゃ: "や",
  ゅ: "ゆ",
  ょ: "よ",
  ゎ: "わ",
};

function normalizeName(value) {
  let s = String(value == null ? "" : value)
    .normalize("NFKC")
    .toLowerCase()
    .trim();
  // カタカナ → ひらがな
  s = s.replace(/[ァ-ヶ]/g, (ch) =>
    String.fromCharCode(ch.charCodeAt(0) - 0x60),
  );
  // 小書き文字 → 通常文字
  s = s.replace(/[ぁぃぅぇぉっゃゅょゎ]/g, (ch) => SMALL_KANA[ch] || ch);
  // 長音・空白・中点・記号を除去
  s = s.replace(/[ー〜~・\s　\-_/()（）\[\]]/g, "");
  return s;
}

// カテゴリ未設定の既存項目（旧固定辞書のコピー等）に自動で付けるカテゴリ。
// これは食品マスタの辞書ではなくカテゴリ分けだけの対応表で、
// ユーザーがカテゴリを編集したらその値が優先される
// （未分類に戻したい場合はカテゴリ欄で「未分類」を選ぶ）。
const ALIAS_AUTO_CATEGORY_GROUPS = {
  肉: ["鶏もも肉", "鶏むね肉", "豚バラ肉", "ひき肉", "牛肉", "豚肉", "鶏肉"],
  魚介: ["えび", "いか", "鮭", "さば", "魚"],
  野菜: [
    "ねぎ", "長ねぎ", "玉ねぎ", "にんじん", "じゃがいも", "さつまいも",
    "にんにく", "しょうが", "きゅうり", "なす", "ピーマン", "トマト",
    "キャベツ", "レタス", "ほうれん草", "もやし", "ブロッコリー", "アボカド",
  ],
  きのこ: ["きのこ", "しめじ", "えのき", "しいたけ", "まいたけ", "エリンギ"],
  "乳製品・卵": ["たまご", "牛乳", "バター", "チーズ", "ヨーグルト", "生クリーム"],
  主食: ["お米", "小麦粉", "パスタ", "うどん", "そば", "パン", "麺"],
  調味料: [
    "しょうゆ", "みりん", "砂糖", "塩", "味噌", "だし", "ごま油", "サラダ油",
    "片栗粉", "こしょう", "胡椒", "酒", "酢", "ケチャップ", "マヨネーズ",
  ],
  その他: ["豆腐", "カレールー", "レモン"],
};
const ALIAS_AUTO_CATEGORY = new Map();
Object.entries(ALIAS_AUTO_CATEGORY_GROUPS).forEach(([category, names]) => {
  names.forEach((name) => ALIAS_AUTO_CATEGORY.set(normalizeName(name), category));
});
// 旧カテゴリ名を今の名前にそろえる
const ALIAS_CATEGORY_RENAMES = { 乳製品: "乳製品・卵", 卵: "乳製品・卵" };
function autoAliasCategory(row) {
  const names = [row && row.canonical, ...((row && row.aliases) || [])];
  for (const name of names) {
    const category = ALIAS_AUTO_CATEGORY.get(normalizeName(name || ""));
    if (category) return category;
  }
  return "";
}

// 別名の1行をそろえる。aliases は配列でもカンマ区切り文字列でも受ける。
// canonical = 主な名前、aliases = 同列の別名、parent = 親項目の主な名前、
// category = カテゴリ（プルダウン選択。空なら未分類）。
function normalizeAliasRow(row) {
  const canonical = String((row && row.canonical) || "").trim();
  const rawAliases = Array.isArray(row && row.aliases)
    ? row.aliases
    : String((row && row.aliases) || "").split(",");
  const aliases = [];
  // コショウ／こしょう のような表記違いは両方表示したいため、
  // 重複除去は完全一致だけにする（正規化後の一致では消さない）
  const seen = new Set([canonical]);
  rawAliases.forEach((a) => {
    const alias = String(a || "").trim();
    if (!alias || seen.has(alias)) return;
    seen.add(alias);
    aliases.push(alias);
  });
  const rawCategory = String((row && row.category) || "").trim();
  const category =
    ALIAS_CATEGORY_RENAMES[rawCategory] ||
    rawCategory ||
    autoAliasCategory({ canonical, aliases });
  return {
    canonical,
    aliases,
    parent: String((row && row.parent) || "").trim(),
    category,
  };
}
function aliasRowNames(row) {
  const r = normalizeAliasRow(row);
  return [r.canonical, ...r.aliases].filter(Boolean);
}
// 保存されている行をそろえる。同じ主な名前の行は1行にまとめる。
function normalizeAliasRows(rows) {
  const result = [];
  const byCanonical = new Map();
  (rows || []).forEach((raw) => {
    const row = normalizeAliasRow(raw);
    if (!row.canonical) return;
    const key = normalizeName(row.canonical);
    const existing = byCanonical.get(key);
    if (!existing) {
      byCanonical.set(key, row);
      result.push(row);
      return;
    }
    const seen = new Set(aliasRowNames(existing));
    row.aliases.forEach((a) => {
      if (!seen.has(a)) {
        seen.add(a);
        existing.aliases.push(a);
      }
    });
    if (row.parent) existing.parent = row.parent;
    if (row.category) existing.category = row.category;
  });
  return result;
}
// 実効の別名表を作る。名前の取り合いは主な名前を優先し、
// 別名同士が重なった場合は先の行を優先して、負けた側の別名表示を外す。
// 親は主な名前にそろえ、存在しない親・自分自身・循環は外す。
function prepareAliasRows(rows) {
  const prepared = normalizeAliasRows(rows).map((row) => ({ ...row }));
  const byCanonical = new Map(
    prepared.map((row) => [normalizeName(row.canonical), row]),
  );
  const aliasWinner = new Map(); // 正規化した別名 -> 行
  prepared.forEach((row) => {
    row.aliases.forEach((alias) => {
      const key = normalizeName(alias);
      if (!aliasWinner.has(key)) aliasWinner.set(key, row);
    });
  });
  prepared.forEach((row) => {
    row.aliases = row.aliases.filter((alias) => {
      const key = normalizeName(alias);
      const claimed = byCanonical.get(key);
      if (claimed && claimed !== row) return false;
      return aliasWinner.get(key) === row;
    });
  });
  prepared.forEach((row) => {
    if (!row.parent) return;
    const parentKey = normalizeName(row.parent);
    const parentRow =
      byCanonical.get(parentKey) || aliasWinner.get(parentKey);
    row.parent = parentRow && parentRow !== row ? parentRow.canonical : "";
  });
  prepared.forEach((row) => {
    const seen = new Set();
    let current = row;
    while (current && current.parent) {
      const key = normalizeName(current.canonical);
      if (seen.has(key)) {
        current.parent = "";
        break;
      }
      seen.add(key);
      current = byCanonical.get(normalizeName(current.parent));
    }
  });
  return prepared;
}

let aliasMap = new Map(); // 正規化した別名 -> 正規化した主な名前
let canonicalDisplayMap = new Map(); // 正規化した主な名前 -> 表示用の主な名前
let aliasParentMap = new Map(); // 正規化した主な名前 -> 正規化した親の主な名前
function buildAliasMap(aliases) {
  aliasMap = new Map();
  canonicalDisplayMap = new Map();
  aliasParentMap = new Map();
  (aliases || []).forEach((row) => {
    const canonical = normalizeName(row.canonical);
    if (!canonical) return;
    canonicalDisplayMap.set(canonical, String(row.canonical).trim());
    aliasMap.set(canonical, canonical);
  });
  (aliases || []).forEach((row) => {
    const canonical = normalizeName(row.canonical);
    if (!canonical) return;
    (row.aliases || []).forEach((a) => {
      const key = normalizeName(a);
      if (key && !aliasMap.has(key)) aliasMap.set(key, canonical);
    });
  });
  (aliases || []).forEach((row) => {
    const canonical = normalizeName(row.canonical);
    const parent = aliasMap.get(normalizeName(row.parent || ""));
    if (canonical && parent && parent !== canonical)
      aliasParentMap.set(canonical, parent);
  });
}
// 括弧書きを取り除く（例: パスタ（1.6mm）→パスタ、牛肉（切り落とし）→牛肉）。
// 表示名は元のまま保持し、照合のときだけ使う。
function stripParenthetical(value) {
  let s = String(value == null ? "" : value);
  let prev;
  do {
    prev = s;
    s = s.replace(/\([^()]*\)|（[^（）]*）/g, "");
  } while (s !== prev);
  return s.replace(/[\s　]+/g, " ").trim();
}
function resolveName(value) {
  // まず括弧書き込みの名前そのもので引く
  // （パスタ（1.6mm）のように子項目として登録されている場合に効く）。
  // 無ければ括弧書きを除いて引く（牛肉（切り落とし）→牛肉）。
  const exact = normalizeName(value);
  if (aliasMap.has(exact)) return aliasMap.get(exact);
  const stripped = normalizeName(stripParenthetical(value));
  return aliasMap.get(stripped) || stripped;
}
// 主な名前の祖先（自分自身を含む）を返す。循環があっても止まる。
function aliasAncestors(resolved) {
  const result = new Set();
  let current = resolved;
  while (current && !result.has(current)) {
    result.add(current);
    current = aliasParentMap.get(current);
  }
  return result;
}
// 材料名同士が同じ食材か。同列（同じ項目）か、親子・祖先子孫の関係なら一致。
// 兄弟同士（パスタ1.4mm と パスタ1.6mm、黒胡椒と白胡椒）は一致しない。
// 部分一致は使わない（「ねぎ」で「玉ねぎ」まで揃った扱いになるため）。
function namesMatch(a, b) {
  const ra = resolveName(a);
  const rb = resolveName(b);
  if (!ra || !rb) return false;
  if (ra === rb) return true;
  return aliasAncestors(ra).has(rb) || aliasAncestors(rb).has(ra);
}
// 項目の子孫（主な名前の正規化キー）の集合。親選択の循環防止に使う。
function aliasDescendantKeys(rows, canonical) {
  const childrenByParent = new Map();
  (rows || []).forEach((row) => {
    const parentKey = normalizeName(row.parent || "");
    if (!parentKey) return;
    if (!childrenByParent.has(parentKey))
      childrenByParent.set(parentKey, []);
    childrenByParent.get(parentKey).push(normalizeName(row.canonical));
  });
  const result = new Set();
  const queue = [normalizeName(canonical)];
  while (queue.length) {
    const key = queue.shift();
    (childrenByParent.get(key) || []).forEach((childKey) => {
      if (!result.has(childKey)) {
        result.add(childKey);
        queue.push(childKey);
      }
    });
  }
  return result;
}
// 入力欄の「名前, 別名, …」を名前の並びにする（最初の名前が主な名前）
function parseAliasNames(input) {
  const names = [];
  const seen = new Set();
  String(input == null ? "" : input)
    .split(/[,、\n]/)
    .forEach((part) => {
      const name = part.trim();
      if (!name || seen.has(name)) return;
      seen.add(name);
      names.push(name);
    });
  return names;
}
// 食品マスタ項目の入力を検証する。問題があれば { error }、
// 無ければ保存する行 { row } を返す。
function validateAliasInput(names, parent, category, editingCanonical, rows) {
  const cleanNames = parseAliasNames((names || []).join(","));
  if (!cleanNames.length) return { error: "名前を入力してください" };
  const canonical = cleanNames[0];
  const canonicalKey = normalizeName(canonical);
  const editingKey = normalizeName(editingCanonical || "");
  const parentName = String(parent || "").trim();
  const parentKey = normalizeName(parentName);
  const categoryName = String(category || "").trim();
  const effective = rows || [];

  for (const name of cleanNames) {
    const key = normalizeName(name);
    const duplicatedRow = effective.find(
      (row) =>
        normalizeName(row.canonical) !== editingKey &&
        aliasRowNames(row).some((n) => normalizeName(n) === key),
    );
    if (duplicatedRow)
      return {
        error: `「${name}」は登録済みです`,
        duplicateName: name,
        duplicateCanonical: duplicatedRow.canonical,
        duplicateNames: aliasRowNames(duplicatedRow),
      };
  }
  let parentCanonical = "";
  let missingParent = "";
  if (parentName) {
    if (cleanNames.some((n) => normalizeName(n) === parentKey))
      return { error: "自分自身は親にできません" };
    // 親は主な名前でも別名でも指定できる
    const parentRow = effective.find((row) =>
      aliasRowNames(row).some((n) => normalizeName(n) === parentKey),
    );
    if (!parentRow) {
      // 未登録の親は、保存時に確認して新規作成する
      missingParent = parentName;
      parentCanonical = parentName;
    } else {
      const parentRowKey = normalizeName(parentRow.canonical);
      if (parentRowKey === canonicalKey || parentRowKey === editingKey)
        return { error: "自分自身は親にできません" };
      const descendants = aliasDescendantKeys(
        effective,
        editingCanonical || canonical,
      );
      if (descendants.has(parentRowKey))
        return { error: "子項目は親にできません" };
      parentCanonical = parentRow.canonical;
    }
  }
  return {
    row: {
      canonical,
      aliases: cleanNames.slice(1),
      parent: parentCanonical,
      category: categoryName,
    },
    missingParent,
  };
}
// 親子まとめて登録用に、保存する全行を作る。
// 子は1つずつ別項目にし、登録済みの子は別名を残したまま親を設定／変更する。
// 親が未登録なら missingParent に入れて返し、確認後に親項目も作る。
function buildAliasFamilyRows(parentName, childNames, category, rows) {
  const parentInput = String(parentName || "").trim();
  if (!parentInput) return { error: "親の名前を入力してください" };
  const children = [];
  const childKeys = new Set();
  (childNames || []).forEach((raw) => {
    parseAliasNames(raw).forEach((name) => {
      const key = normalizeName(name);
      if (!key || childKeys.has(key)) return;
      childKeys.add(key);
      children.push(name);
    });
  });
  if (!children.length) return { error: "子の名前を入力してください" };

  const effective = prepareAliasRows(rows || []);
  const findRow = (name) => {
    const key = normalizeName(name);
    return effective.find((row) =>
      aliasRowNames(row).some((n) => normalizeName(n) === key),
    );
  };
  const parentRow = findRow(parentInput);
  const parentCanonical = parentRow ? parentRow.canonical : parentInput;
  const parentKey = normalizeName(parentCanonical);
  if (childKeys.has(normalizeName(parentInput)) || childKeys.has(parentKey))
    return { error: "親と同じ名前は子にできません" };

  // 先に全ての子を検証してから行を変更する（途中で止まっても一部だけ変わらない）。
  const childPlans = [];
  const plannedExistingKeys = new Set();
  for (const childName of children) {
    const existing = findRow(childName);
    if (!existing) {
      childPlans.push({ childName, existing: null });
      continue;
    }
    const existingKey = normalizeName(existing.canonical);
    if (existingKey === parentKey)
      return { error: `「${childName}」は親項目そのものです` };
    if (parentRow) {
      const descendants = aliasDescendantKeys(effective, existing.canonical);
      if (descendants.has(parentKey))
        return {
          error: `「${existing.canonical}」を「${parentCanonical}」の子にすると循環します`,
        };
    }
    // 豚バラ／豚バラ肉のように同じ既存項目の名前が複数入っても1回だけ取り込む
    if (plannedExistingKeys.has(existingKey)) continue;
    plannedExistingKeys.add(existingKey);
    childPlans.push({ childName, existing });
  }

  const selectedCategory = String(category || "").trim();
  let familyCategory = selectedCategory;
  if (!familyCategory && parentRow)
    familyCategory = aliasEffectiveCategory(parentRow, effective);
  if (!familyCategory && !parentRow)
    familyCategory = autoAliasCategory({
      canonical: parentCanonical,
      aliases: [],
    });
  if (familyCategory === "未分類") familyCategory = "";

  const nextRows = normalizeAliasRows(rows || []).map((row) => ({
    ...row,
    aliases: [...(row.aliases || [])],
  }));
  const rawByCanonical = new Map(
    nextRows.map((row) => [normalizeName(row.canonical), row]),
  );
  if (parentRow) {
    const rawParent = rawByCanonical.get(parentKey);
    if (rawParent && selectedCategory) rawParent.category = selectedCategory;
  } else {
    const newParent = {
      canonical: parentCanonical,
      aliases: [],
      parent: "",
      category: familyCategory,
    };
    nextRows.push(newParent);
    rawByCanonical.set(parentKey, newParent);
  }

  let createdChildren = 0;
  let existingChildren = 0;
  let updatedChildren = 0;
  childPlans.forEach(({ childName, existing }) => {
    if (!existing) {
      nextRows.push({
        canonical: childName,
        aliases: [],
        parent: parentCanonical,
        category: familyCategory,
      });
      createdChildren += 1;
      return;
    }
    existingChildren += 1;
    const rawChild = rawByCanonical.get(normalizeName(existing.canonical));
    if (!rawChild) return;
    const beforeParent = rawChild.parent || "";
    const beforeCategory = rawChild.category || "";
    rawChild.parent = parentCanonical;
    if (familyCategory) rawChild.category = familyCategory;
    if (
      normalizeName(beforeParent) !== parentKey ||
      (familyCategory && beforeCategory !== familyCategory)
    )
      updatedChildren += 1;
  });

  return {
    rows: nextRows,
    parentCanonical,
    missingParent: parentRow ? "" : parentCanonical,
    category: familyCategory,
    createdChildren,
    existingChildren,
    updatedChildren,
    childCount: childPlans.length,
  };
}
// 親入力の候補。入力途中の文字列で主な名前・別名を部分一致検索し、
// 編集中の項目とその子孫（循環になるもの）、フォームで入力中の名前は除く。
// 前方一致・主な名前の一致を先に出し、カテゴリの定番順で並べる。
function aliasParentCandidates(query, rows, editingCanonical, formNames) {
  const q = normalizeName(query || "");
  const effective = prepareAliasRows(rows || []);
  const excluded = editingCanonical
    ? aliasDescendantKeys(effective, editingCanonical)
    : new Set();
  if (editingCanonical) excluded.add(normalizeName(editingCanonical));
  const formNameKeys = new Set(
    (formNames || []).map((name) => normalizeName(name)).filter(Boolean),
  );
  const categoryRank = (category) => {
    if (category === "未分類") return 999;
    if (category === "その他") return 900;
    const idx = ALIAS_CATEGORIES.indexOf(category);
    return idx >= 0 ? idx : 100;
  };
  const candidates = [];
  effective.forEach((row) => {
    const canonicalKey = normalizeName(row.canonical);
    if (excluded.has(canonicalKey)) return;
    const names = aliasRowNames(row);
    if (names.some((name) => formNameKeys.has(normalizeName(name)))) return;
    let best = null;
    names.forEach((name, idx) => {
      const key = normalizeName(name);
      if (q && !key.includes(q)) return;
      const score =
        (q && key === q ? 0 : q && key.startsWith(q) ? 1 : 2) * 10 +
        (idx === 0 ? 0 : 1);
      if (!best || score < best.score) best = { name, score };
    });
    if (!best) return;
    const category = aliasEffectiveCategory(row, effective);
    candidates.push({
      canonical: row.canonical,
      aliases: row.aliases || [],
      names,
      matchedName: best.name,
      parent: row.parent || "",
      category,
      score: best.score,
      categoryRank: categoryRank(category),
    });
  });
  return candidates
    .sort(
      (a, b) =>
        a.score - b.score ||
        a.categoryRank - b.categoryRank ||
        a.category.localeCompare(b.category, "ja") ||
        a.canonical.localeCompare(b.canonical, "ja"),
    )
    .slice(0, 20)
    .map(({ score, categoryRank, ...candidate }) => candidate);
}
// 親子まとめて登録の子の候補。既存項目を1件として出し、
// 同じ意味の名前を全部並べる（例: 豚バラ肉＝豚バラ）。
// 候補に無い未登録名は、そのままチップとして追加して新規の子にできる。
// すでに入力済みの子と、親として入力中の項目は候補から除く。
function aliasChildCandidates(query, rows, parentName, formNames) {
  const q = normalizeName(query || "");
  if (!q) return [];
  const effective = prepareAliasRows(rows || []);
  const parentKey = normalizeName(parentName || "");
  const formNameKeys = new Set(
    (formNames || []).map((name) => normalizeName(name)).filter(Boolean),
  );
  const categoryRank = (category) => {
    if (category === "未分類") return 999;
    if (category === "その他") return 900;
    const idx = ALIAS_CATEGORIES.indexOf(category);
    return idx >= 0 ? idx : 100;
  };
  const candidates = [];
  effective.forEach((row) => {
    const names = aliasRowNames(row);
    const nameKeys = names.map((name) => normalizeName(name));
    if (parentKey && nameKeys.includes(parentKey)) return;
    if (nameKeys.some((key) => formNameKeys.has(key))) return;
    let best = null;
    names.forEach((name, idx) => {
      const key = normalizeName(name);
      if (!key.includes(q)) return;
      const score =
        (key === q ? 0 : key.startsWith(q) ? 1 : 2) * 10 +
        (idx === 0 ? 0 : 1);
      if (!best || score < best.score) best = { name, score };
    });
    if (!best) return;
    const category = aliasEffectiveCategory(row, effective);
    candidates.push({
      canonical: row.canonical,
      aliases: row.aliases || [],
      names,
      matchedName: best.name,
      parent: row.parent || "",
      category,
      score: best.score,
      categoryRank: categoryRank(category),
    });
  });
  return candidates
    .sort(
      (a, b) =>
        a.score - b.score ||
        a.categoryRank - b.categoryRank ||
        a.category.localeCompare(b.category, "ja") ||
        a.canonical.localeCompare(b.canonical, "ja"),
    )
    .slice(0, 20)
    .map(({ score, categoryRank, ...candidate }) => candidate);
}
// 食品マスタの候補。既存レシピの材料名は使わず、食品マスタに
// 登録した項目だけを部分一致で出す。候補は項目単位で、
// 「豚バラ肉＝豚バラ」のように同じ意味の名前を全部表示する。
// name は選択時に材料名へ入れる名前（入力に一致した名前）。
function foodMasterCandidates(query, rows) {
  const q = normalizeName(query || "");
  if (!q) return [];
  const effective = prepareAliasRows(rows || []);
  const categoryRank = (category) => {
    if (category === "未分類") return 999;
    if (category === "その他") return 900;
    const idx = ALIAS_CATEGORIES.indexOf(category);
    return idx >= 0 ? idx : 100;
  };
  const candidates = [];
  effective.forEach((row) => {
    const names = aliasRowNames(row);
    let best = null;
    names.forEach((name, idx) => {
      const key = normalizeName(name);
      if (!key.includes(q)) return;
      const score =
        (key === q ? 0 : key.startsWith(q) ? 1 : 2) * 10 +
        (idx === 0 ? 0 : 1);
      if (!best || score < best.score) best = { name, score };
    });
    if (!best) return;
    const category = aliasEffectiveCategory(row, effective);
    candidates.push({
      type: "existing",
      name: best.name,
      matchedName: best.name,
      canonical: row.canonical,
      aliases: row.aliases || [],
      names,
      parent: row.parent || "",
      category,
      isCanonical: best.name === row.canonical,
      score: best.score,
      categoryRank: categoryRank(category),
    });
  });
  return candidates
    .sort(
      (a, b) =>
        a.score - b.score ||
        a.categoryRank - b.categoryRank ||
        a.category.localeCompare(b.category, "ja") ||
        a.canonical.localeCompare(b.canonical, "ja"),
    )
    .slice(0, 20)
    .map(({ score, categoryRank, ...candidate }) => candidate);
}
// 旧名。候補の形は食品マスタ方式（項目単位）にそろえた。
function aliasNameCandidates(query, rows) {
  return foodMasterCandidates(query, rows);
}
// 名前そのもの（同じ意味の名前を含む）が食品マスタにある項目を返す。
// 括弧書きを除いただけの一致は、選択済みとはみなさない。
function findFoodMasterItem(name, rows) {
  const key = normalizeName(name || "");
  if (!key) return null;
  const row = prepareAliasRows(rows || []).find((item) =>
    aliasRowNames(item).some((n) => normalizeName(n) === key),
  );
  if (!row) return null;
  const names = aliasRowNames(row);
  return {
    canonical: row.canonical,
    aliases: row.aliases || [],
    names,
    matchedName: names.find((n) => normalizeName(n) === key) || row.canonical,
    parent: row.parent || "",
    category: aliasEffectiveCategory(row, prepareAliasRows(rows || [])),
  };
}
function isFoodMasterName(name, rows) {
  return !!findFoodMasterItem(name, rows);
}
// 入力した名前がマスタに無ければ、新規登録用の候補を返す。
function foodMasterCreateCandidate(query, rows) {
  const name = String(query || "").trim();
  if (!name || findFoodMasterItem(name, rows)) return null;
  return { type: "create", name, canonical: name, names: [name] };
}
// 新規食品を足した食品マスタ全行を作る。既にある名前なら足さない。
function buildFoodMasterRowsWithNew(name, rows) {
  const built = buildFoodMasterRowsWithNewNames([name], rows);
  return {
    rows: built.rows,
    item: built.items[0] || null,
    created: built.createdNames.length > 0,
  };
}
// 複数の新規食品をまとめて足した食品マスタ全行を作る。
// 既にある名前（同じ意味の名前を含む）と、入力内の重複は足さない。
function buildFoodMasterRowsWithNewNames(names, rows) {
  let nextRows = normalizeAliasRows(rows || []);
  const seen = new Set();
  const cleanNames = [];
  (names || []).forEach((name) => {
    const cleanName = String(name || "").trim();
    const key = normalizeName(cleanName);
    if (!cleanName || !key || seen.has(key)) return;
    seen.add(key);
    cleanNames.push(cleanName);
  });
  const createdNames = [];
  cleanNames.forEach((cleanName) => {
    if (findFoodMasterItem(cleanName, nextRows)) return;
    nextRows = [
      ...nextRows,
      { canonical: cleanName, aliases: [], parent: "", category: "" },
    ];
    createdNames.push(cleanName);
  });
  return {
    rows: nextRows,
    names: cleanNames,
    createdNames,
    items: cleanNames.map((name) => findFoodMasterItem(name, nextRows)),
  };
}
// 材料行の選択状態を検証する。名前があるのに食品マスタから
// 選ばれていない行があれば、保存を止めるための情報を返す。
function validateIngredientSelections(entries) {
  const list = entries || [];
  for (let i = 0; i < list.length; i++) {
    const entry = list[i] || {};
    const name = String(entry.name || "").trim();
    const hasDetail =
      String(entry.amount || "").trim() || String(entry.note || "").trim();
    if (!name && hasDetail)
      return {
        index: i,
        name: "",
        error: "分量・補足を入れた材料は、食品マスタから材料名を選んでください。",
      };
    if (name && !entry.confirmed)
      return {
        index: i,
        name,
        error: `「${name}」は未確定です。食品マスタの候補から選ぶか、「食品マスタに登録して使う」を押してください。`,
      };
  }
  return null;
}
function mealOrder(meal) {
  const idx = MEALS.indexOf(meal || "");
  return idx >= 0 ? idx : MEALS.length; // 未設定は最後
}
// 日付→時間帯順（朝→ブランチ→昼→夜→おやつ→未設定）で安定して並べる
function sortPlans(plans, dateDescending) {
  return [...(plans || [])].sort((a, b) => {
    const byDate = String(a.date || "").localeCompare(String(b.date || ""));
    if (byDate) return dateDescending ? -byDate : byDate;
    const byMeal = mealOrder(a.meal) - mealOrder(b.meal);
    if (byMeal) return byMeal;
    return String(a.id || "").localeCompare(String(b.id || ""));
  });
}
function mealOptionsHtml(selected) {
  return (
    `<option value=""${!selected ? " selected" : ""}>未設定</option>` +
    MEALS.map(
      (m) =>
        `<option value="${esc(m)}"${m === selected ? " selected" : ""}>${esc(m)}</option>`,
    ).join("")
  );
}
function planStatusOptionsHtml(selected) {
  return [
    ["planned", "作る予定"],
    ["cooked", "作った"],
  ]
    .map(
      ([value, label]) =>
        `<option value="${value}"${value === selected ? " selected" : ""}>${label}</option>`,
    )
    .join("");
}

/* ---------- サンプルデータ（モック） ---------- */
function seedMockData() {
  const today = new Date();
  const fmt = (d) => toDateStr(d);
  const addDays = (n) => {
    const d = new Date(today);
    d.setDate(d.getDate() + n);
    return fmt(d);
  };
  const recipes = [
    {
      id: "sample-curry",
      title: "チキンカレー（サンプル）",
      url: "https://example.com/curry",
      photoUrl: "",
      type: "主菜",
      author: "お母さん",
      tags: ["簡単"],
      timeMin: 45,
      servings: 4,
      memo: "サンプルです。自由に編集・削除してOK。",
      createdAt: addDays(-20),
      ingredients: [
        {
          id: "c1",
          kind: "main",
          name: "鶏もも肉",
          amount: "300g",
          note: "皮は好みで外してよい",
          subForId: "",
        },
        { id: "c2", kind: "main", name: "玉ねぎ", amount: "1個", subForId: "" },
        {
          id: "c3",
          kind: "main",
          name: "にんじん",
          amount: "1/2本",
          subForId: "",
        },
        {
          id: "c4",
          kind: "main",
          name: "じゃがいも",
          amount: "2個",
          subForId: "",
        },
        {
          id: "c5",
          kind: "main",
          name: "カレールー",
          amount: "1/2箱",
          subForId: "",
        },
        { id: "c6", kind: "main", name: "お米", amount: "2合", subForId: "" },
        {
          id: "c7",
          kind: "sub",
          name: "鶏むね肉",
          amount: "300g",
          subForId: "c1",
        },
        {
          id: "c8",
          kind: "plus",
          name: "にんにく",
          amount: "1かけ",
          subForId: "",
        },
        {
          id: "c9",
          kind: "plus",
          name: "しょうが",
          amount: "1かけ",
          subForId: "",
        },
      ],
    },
    {
      id: "sample-miso",
      title: "豆腐とわかめの味噌汁（サンプル）",
      url: "",
      photoUrl: "",
      type: "汁物",
      author: "",
      tags: ["簡単", "ダイエット向け"],
      timeMin: 10,
      servings: 2,
      memo: "",
      createdAt: addDays(-15),
      ingredients: [
        { id: "m1", kind: "main", name: "豆腐", amount: "1/2丁", subForId: "" },
        {
          id: "m2",
          kind: "main",
          name: "わかめ",
          amount: "大さじ1",
          subForId: "",
        },
        {
          id: "m3",
          kind: "main",
          name: "味噌",
          amount: "大さじ2",
          subForId: "",
        },
        { id: "m4", kind: "main", name: "だし", amount: "400ml", subForId: "" },
        { id: "m5", kind: "plus", name: "ねぎ", amount: "少々", subForId: "" },
      ],
    },
    {
      id: "sample-salad",
      title: "キャベツの塩昆布サラダ（サンプル）",
      url: "",
      photoUrl: "",
      type: "副菜",
      author: "自分",
      tags: ["簡単", "ダイエット向け", "作り置き"],
      timeMin: 5,
      servings: 2,
      memo: "",
      createdAt: addDays(-10),
      ingredients: [
        {
          id: "s1",
          kind: "main",
          name: "キャベツ",
          amount: "1/4個",
          subForId: "",
        },
        {
          id: "s2",
          kind: "main",
          name: "塩昆布",
          amount: "大さじ2",
          subForId: "",
        },
        {
          id: "s3",
          kind: "main",
          name: "ごま油",
          amount: "大さじ1",
          subForId: "",
        },
        {
          id: "s4",
          kind: "sub",
          name: "レタス",
          amount: "1/2個",
          subForId: "s1",
        },
      ],
    },
    {
      id: "sample-oyako",
      title: "親子丼（サンプル）",
      url: "",
      photoUrl: "",
      type: "主食",
      author: "お母さん",
      tags: ["簡単"],
      timeMin: 20,
      servings: 2,
      memo: "",
      createdAt: addDays(-5),
      ingredients: [
        {
          id: "o1",
          kind: "main",
          name: "鶏もも肉",
          amount: "200g",
          subForId: "",
        },
        { id: "o2", kind: "main", name: "玉葱", amount: "1/2個", subForId: "" },
        { id: "o3", kind: "main", name: "たまご", amount: "3個", subForId: "" },
        { id: "o4", kind: "main", name: "お米", amount: "2合", subForId: "" },
        {
          id: "o5",
          kind: "plus",
          name: "三つ葉",
          amount: "少々",
          subForId: "",
        },
      ],
    },
  ];
  const plans = [
    {
      id: "p1",
      recipeId: "sample-curry",
      date: addDays(-7),
      status: "cooked",
      meal: "夜",
      memo: "",
    },
    {
      id: "p2",
      recipeId: "sample-miso",
      date: addDays(-7),
      status: "cooked",
      meal: "朝",
      memo: "",
    },
    {
      id: "p3",
      recipeId: "sample-oyako",
      date: addDays(1),
      status: "planned",
      meal: "昼",
      memo: "",
    },
    {
      id: "p4",
      recipeId: "sample-salad",
      date: addDays(3),
      status: "planned",
      meal: "夜",
      memo: "",
    },
  ];
  const pantry = ["塩", "砂糖", "しょうゆ", "みりん", "お米", "たまご"].map(
    (name) => ({ name, createdAt: fmt(today), low: false }),
  );
  const aliases = [
    { canonical: "鶏もも肉", aliases: ["鶏モモ肉", "とりもも肉"], parent: "", category: "肉" },
    { canonical: "鶏むね肉", aliases: ["鶏ムネ肉", "とりむね肉"], parent: "", category: "肉" },
    { canonical: "玉ねぎ", aliases: ["玉葱", "オニオン"], parent: "", category: "野菜" },
    { canonical: "にんじん", aliases: ["人参"], parent: "", category: "野菜" },
    { canonical: "じゃがいも", aliases: ["馬鈴薯"], parent: "", category: "野菜" },
    { canonical: "キャベツ", aliases: [], parent: "", category: "野菜" },
    { canonical: "レタス", aliases: [], parent: "", category: "野菜" },
    { canonical: "ねぎ", aliases: ["葱", "ネギ"], parent: "", category: "野菜" },
    { canonical: "三つ葉", aliases: [], parent: "", category: "野菜" },
    { canonical: "にんにく", aliases: [], parent: "", category: "野菜" },
    { canonical: "しょうが", aliases: ["生姜"], parent: "", category: "野菜" },
    { canonical: "豆腐", aliases: [], parent: "", category: "その他" },
    { canonical: "わかめ", aliases: [], parent: "", category: "その他" },
    { canonical: "塩昆布", aliases: [], parent: "", category: "その他" },
    { canonical: "カレールー", aliases: [], parent: "", category: "その他" },
    { canonical: "お米", aliases: ["米", "ご飯"], parent: "", category: "主食" },
    { canonical: "たまご", aliases: ["卵", "玉子"], parent: "", category: "乳製品・卵" },
    { canonical: "味噌", aliases: ["みそ"], parent: "", category: "調味料" },
    { canonical: "だし", aliases: ["出汁"], parent: "", category: "調味料" },
    { canonical: "ごま油", aliases: [], parent: "", category: "調味料" },
    { canonical: "塩", aliases: [], parent: "", category: "調味料" },
    { canonical: "砂糖", aliases: [], parent: "", category: "調味料" },
    { canonical: "しょうゆ", aliases: ["醤油"], parent: "", category: "調味料" },
    { canonical: "みりん", aliases: [], parent: "", category: "調味料" },
  ];
  return {
    recipes,
    plans,
    aliases,
    pantry,
    settings: { pantryFolderId: "", pantryFolderName: "" },
  };
}

/* ---------- 状態・環境 ---------- */
const LS = {
  gasDev: "recipebook_gas_dev",
  gasProd: "recipebook_gas_prod",
  envOverride: "recipebook_env_override",
  mock: "recipebook_mock_v1",
};
const state = {
  env: "dev", // 'dev' | 'prod'（アプリ側の環境）
  gasEnv: "", // GASが名乗る環境（list応答の env。古いGASでは空）
  envMismatch: false, // アプリ側とGAS側の環境が食い違っているか
  gasUrl: "",
  isMock: true,
  data: { recipes: [], plans: [], aliases: [], pantry: [], settings: {} },
  // 保存されている食品マスタ項目（保存対象）。
  // data.aliases は名前の取り合い等をそろえた実効の別名表。
  aliasRows: [],
  aliasEditingCanonical: "", // 食品マスタタブで編集中の項目（主な名前）
  aliasFormNames: [], // 食品マスタフォームでチップ表示中の名前（通常登録では先頭が主な名前、親子登録では子の名前）
  aliasFormMode: "single", // 'single'（1項目） | 'bulk'（親子まとめて）
  aliasOpenCategories: new Set(), // 開いているカテゴリ（初期は全部閉じ）
  aliasParentSuggestions: [], // 親入力で表示中の候補
  aliasParentActiveIndex: -1, // 親候補でキーボード選択中の位置
  aliasChildSuggestions: [], // 親子まとめて登録の子入力で表示中の候補
  aliasChildActiveIndex: -1, // 子候補でキーボード選択中の位置
  folderOptions: [],
  pantryLowMsg: "",
  pantryLowMsgType: "",
  pantrySendErrors: [],
  pantryFolderPrompt: null,
  pantryLowPending: new Set(), // 処理中の常備食品（名前のキー）
  filterTags: new Set(),
  filterWant: false, // 「作りたい」フラグ付きだけ表示
  calCursor: null, // Date（カレンダーの基準日。月表示ではその月、週表示ではその週）
  calPeriodMonth: "", // YYYY-MM（週が月をまたいでも、選択中の年月を保持する）
  selectedDate: "",
  detailRecipeId: "",
  shoppingRecipeId: "",
};
// 登録・編集フォームで選んだ写真（縮小済みdataURL）。
// 保存時にGASへアップロードするか、モックではそのまま photoUrl に入れる。
let pendingPhoto = null; // { dataUrl, mimeType, name, bytes } | null

// プライベートIPアドレスか（同じWi-FiでPCのローカルサーバーを
// スマホ実機から開く場合も開発環境として扱うため）。
// 対象: 192.168.x.x / 10.x.x.x / 172.16.x.x〜172.31.x.x
function isPrivateIpHost(host) {
  const parts = String(host || "").split(".");
  if (parts.length !== 4) return false;
  const octets = parts.map((p) => (/^\d{1,3}$/.test(p) ? Number(p) : NaN));
  if (octets.some((n) => !Number.isInteger(n) || n < 0 || n > 255))
    return false;
  const [a, b] = octets;
  return (
    a === 10 ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168)
  );
}
function detectEnv() {
  const override = localStorage.getItem(LS.envOverride) || "auto";
  if (override === "dev" || override === "prod") return override;
  const host = location.hostname;
  if (
    location.protocol === "file:" ||
    host === "localhost" ||
    host === "127.0.0.1" ||
    host === "" ||
    isPrivateIpHost(host)
  )
    return "dev";
  return "prod";
}
// shopping-memo側に開発環境が無いため、開発環境からの実送信は
// 名前に「テスト」を含むフォルダ宛てだけ許可する（誤送信防止）。
function isTestFolderName(name) {
  return String(name || "").includes("テスト");
}
function gasUrlFor(env) {
  return (
    localStorage.getItem(env === "dev" ? LS.gasDev : LS.gasProd) || ""
  ).trim();
}

// GASが名乗る環境を正規化する。dev/prod 以外（未設定・古いGAS）は空として扱う。
function normalizeGasEnv(value) {
  const v = String(value == null ? "" : value)
    .trim()
    .toLowerCase();
  return v === "dev" || v === "prod" ? v : "";
}
// アプリ側の環境とGAS側の環境が食い違うか。
// GAS側が名乗らない（空）場合は後方互換のため不一致にしない。
function checkEnvMismatch(appEnv, gasEnv) {
  const g = normalizeGasEnv(gasEnv);
  return !!g && g !== appEnv;
}
function envLabel(env) {
  return env === "prod" ? "本番" : "開発";
}
function envMismatchMessage() {
  return `警告：接続先は${envLabel(state.gasEnv)}用GASです。URLを確認してください。保存・送信は停止中。`;
}
// 本番環境なのにGAS URL未設定でモック（サンプル）表示になっているか。
// 開発環境のモックは通常の確認用なので警告しない。
// GAS URL設定済みで通信に失敗してサンプル表示になった場合は対象外
// （その場合は読み込み失敗のメッセージが別に出る）。
function checkProdMock(env, isMock, gasUrl) {
  return env === "prod" && !!isMock && !String(gasUrl || "").trim();
}
function prodMockMessage() {
  return "本番用GAS URLが未設定です（サンプル表示中）。設定で入力してください。";
}
// 環境が食い違っている間は保存系の操作を止める（読み取りは許可する）。
function assertEnvWritable() {
  if (state.envMismatch) throw new Error(envMismatchMessage());
}
function renderEnvWarning() {
  const el = typeof document !== "undefined" ? $("env-warning") : null;
  if (!el) return;
  const message = state.envMismatch
    ? envMismatchMessage()
    : checkProdMock(state.env, state.isMock, state.gasUrl)
      ? prodMockMessage()
      : "";
  el.hidden = !message;
  el.textContent = message;
}

/* ---------- 日付ユーティリティ ---------- */
function toDateStr(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}
function todayStr() {
  return toDateStr(new Date());
}
function formatDateJa(dateStr) {
  if (!dateStr) return "";
  const [y, m, d] = dateStr.split("-").map(Number);
  return `${y}年${m}月${d}日`;
}
function uid() {
  return (
    "id-" +
    Date.now().toString(36) +
    "-" +
    Math.random().toString(36).slice(2, 8)
  );
}
function esc(value) {
  return String(value == null ? "" : value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/* ---------- API層（GAS / モック共通） ---------- */
// Safariの「Load failed」やChromeの「Failed to fetch」等、生の通信エラーを
// そのまま出さず、日本語の案内にそろえる。
function friendlyErrorMessage(err) {
  const message = String((err && err.message) || err || "").trim();
  if (
    !message ||
    /load failed|failed to fetch|networkerror|network request failed|fetch failed|network connection was lost|hostname could not be found|internet connection appears to be offline/i.test(
      message,
    )
  )
    return "通信に失敗しました。もう一度試してください";
  if (
    /abort|timed?\s*out|timeout|request timed out/i.test(message) &&
    !message.includes("ロック")
  )
    return "通信に時間がかかっています。もう一度試してください";
  if (/unexpected token|not valid json|json.*parse|syntaxerror/i.test(message))
    return "通信結果を読み取れませんでした。もう一度試してください";
  return message;
}
function friendlyError(err) {
  const message = friendlyErrorMessage(err);
  if (err instanceof Error && err.message === message) return err;
  const wrapped = new Error(message);
  wrapped.cause = err;
  return wrapped;
}
async function gasFetch(url, options, timeoutMs) {
  const controller =
    timeoutMs && typeof AbortController !== "undefined"
      ? new AbortController()
      : null;
  const timer = controller
    ? setTimeout(() => controller.abort(), timeoutMs)
    : null;
  try {
    const res = await fetch(url, {
      ...(options || {}),
      ...(controller ? { signal: controller.signal } : {}),
    });
    if (!res.ok)
      throw new Error("通信に失敗しました。もう一度試してください");
    let data;
    try {
      data = await res.json();
    } catch (err) {
      throw friendlyError(err);
    }
    if (data && data.error) throw new Error(friendlyErrorMessage(data.error));
    return data;
  } catch (err) {
    throw friendlyError(err);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
async function gasGet(params) {
  const url = new URL(state.gasUrl);
  Object.entries(params || {}).forEach(([k, v]) => url.searchParams.set(k, v));
  return gasFetch(url.toString(), { method: "GET" });
}
async function gasPost(action, payload, options) {
  const opts = options || {};
  return gasFetch(
    state.gasUrl,
    {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ action, payload: payload || {} }),
    },
    opts.timeoutMs,
  );
}

/* ---------- 処理中表示 ---------- */
let busyCount = 0;
function showBusy(message) {
  busyCount += 1;
  if (typeof document === "undefined") return;
  const overlay = $("busy-overlay");
  const label = $("busy-message");
  if (label && message) label.textContent = message;
  if (overlay) overlay.hidden = false;
}
function updateBusy(message) {
  if (typeof document === "undefined") return;
  const label = $("busy-message");
  if (label && message) label.textContent = message;
}
function hideBusy() {
  busyCount = Math.max(0, busyCount - 1);
  if (busyCount > 0 || typeof document === "undefined") return;
  const overlay = $("busy-overlay");
  if (overlay) overlay.hidden = true;
}

// ロック競合だけを判定する。旧GASの生エラーと、新GASの案内文の両方に対応する。
function isLockConflictError(err) {
  const message = String((err && err.message) || err || "");
  return (
    message.includes("ロックのタイムアウト") ||
    message.includes("別のプロセスがロック") ||
    message.includes("他の保存が終わるまで") ||
    /lock.*timeout/i.test(message)
  );
}
function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
function isRetryableCommunicationError(err) {
  const message = friendlyErrorMessage(err);
  return (
    message.startsWith("通信に失敗しました") ||
    message.startsWith("通信に時間がかかっています") ||
    message.startsWith("通信結果を読み取れませんでした")
  );
}
// シート書き込みがロック競合や一時的な通信失敗で失敗したら、
// 間隔を空けて数回だけ再送する。対象は同じ内容を送り直しても
// 上書き・削除済みとして扱われる冪等な書き込みだけ。
// レシピは同じID、常備食品は同じ名前で送るため重複登録されない。
// 写真アップロードは同じuploadIdで送り、GAS側で既存ファイルを再利用する。
// shopping-memo送信のような重複しうる外部送信には使わない。
async function gasPostWithLockRetry(action, payload, onRetry, options) {
  const waits = [1000, 2000, 4000];
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await gasPost(action, payload, options);
    } catch (err) {
      if (
        (!isLockConflictError(err) && !isRetryableCommunicationError(err)) ||
        attempt >= waits.length
      )
        throw friendlyError(err);
      if (onRetry) onRetry(attempt + 1);
      await delay(waits[attempt]);
    }
  }
}

function loadMock() {
  try {
    const raw = localStorage.getItem(LS.mock);
    if (raw) {
      const data = JSON.parse(raw);
      // 旧モックデータへの移行: 常備食品が無ければサンプル常備を足す
      // （空配列＝全部削除済みの場合は足さない）
      if (!Array.isArray(data.pantry)) data.pantry = seedMockData().pantry;
      if (!data.settings || typeof data.settings !== "object")
        data.settings = { pantryFolderId: "", pantryFolderName: "" };
      (data.pantry || []).forEach((item) => {
        if (item && typeof item === "object" && item.low === undefined)
          item.low = false;
      });
      (data.plans || []).forEach((p) => {
        if (p.meal === undefined) p.meal = "";
      });
      (data.recipes || []).forEach((r) => {
        r.wantToMake = isWantToMake(r);
      });
      return data;
    }
  } catch (_) {
    /* 壊れていたら初期化 */
  }
  const data = seedMockData();
  localStorage.setItem(LS.mock, JSON.stringify(data));
  return data;
}
function saveMock() {
  // aliases は保存対象の行だけを入れる（data.aliases は実効の別名表）
  localStorage.setItem(
    LS.mock,
    JSON.stringify({ ...state.data, aliases: state.aliasRows }),
  );
}

async function loadData() {
  state.env = detectEnv();
  state.gasUrl = gasUrlFor(state.env);
  state.isMock = !state.gasUrl;
  state.gasEnv = "";
  state.envMismatch = false;
  renderEnvBadge();
  renderEnvWarning();
  if (state.isMock) {
    state.data = loadMock();
  } else {
    const data = await gasGet({ action: "list" });
    // GASが名乗る環境（スクリプトプロパティ ENV）とアプリ側を比べる。
    // 古いGASで env が返らない場合は警告なしで従来通り動く。
    state.gasEnv = normalizeGasEnv(data.env);
    state.envMismatch = checkEnvMismatch(state.env, state.gasEnv);
    state.data = {
      recipes: data.recipes || [],
      plans: data.plans || [],
      aliases: data.aliases || [],
      pantry: data.pantry || [],
      settings: data.settings || {},
    };
  }
  (state.data.recipes || []).forEach((r) => {
    r.wantToMake = isWantToMake(r);
  });
  state.aliasRows = normalizeAliasRows(state.data.aliases);
  state.data.aliases = prepareAliasRows(state.aliasRows);
  buildAliasMap(state.data.aliases);
  state.pantryLowPending.clear();
  prunePantryFolderPrompt();
  renderAll();
}

/* ---------- 保存後のローカル反映 ----------
   GASは1往復に数秒かかるため、保存のたびに loadData() で
   全データをGETし直すと体感がかなり遅くなる。
   そのため保存成功後は、送った内容を state.data へその場で反映して
   呼び出し側の renderAll() で描き直す（全取得は初回・設定変更時のみ）。
   失敗時はローカルを変更しないので、画面とシートがずれることはない。
   通信が途中で切れて成否が分からない場合は、再読み込みで整合を取る。 */
function applyRecipeLocal(recipe, res) {
  const r = res || {};
  const saved = {
    id: String(r.id || recipe.id || ""),
    title: String(recipe.title || ""),
    url: String(recipe.url || ""),
    photoUrl: String(recipe.photoUrl || ""),
    type: String(recipe.type || "その他"),
    tags: (recipe.tags || []).map(String),
    timeMin:
      recipe.timeMin === "" || recipe.timeMin == null
        ? ""
        : Number(recipe.timeMin),
    memo: String(recipe.memo || ""),
    author: String(recipe.author || ""),
    servings: Number(recipe.servings) > 0 ? Number(recipe.servings) : 2,
    wantToMake: isWantToMake(recipe),
    createdAt: String(r.createdAt || recipe.createdAt || todayStr()),
    ingredients: (recipe.ingredients || []).map((ing) => ({
      id: String(ing.id || ""),
      kind: String(ing.kind || "main"),
      name: String(ing.name || ""),
      amount: String(ing.amount || ""),
      note: String(ing.note || ""),
      subForId: String(ing.subForId || ""),
    })),
  };
  const idx = state.data.recipes.findIndex((x) => x.id === saved.id);
  if (idx >= 0) state.data.recipes[idx] = saved;
  else state.data.recipes.unshift(saved);
  return saved;
}
function applyDeleteRecipeLocal(id) {
  state.data.recipes = state.data.recipes.filter((r) => r.id !== id);
  state.data.plans = state.data.plans.filter((p) => p.recipeId !== id);
}
function applyPlanLocal(plan, res) {
  const saved = {
    id: String((res && res.id) || plan.id || ""),
    recipeId: String(plan.recipeId || ""),
    date: String(plan.date || ""),
    status: String(plan.status || "planned"),
    memo: String(plan.memo || ""),
    meal: String(plan.meal || ""),
  };
  const idx = state.data.plans.findIndex((x) => x.id === saved.id);
  if (idx >= 0) state.data.plans[idx] = saved;
  else state.data.plans.push(saved);
  return saved;
}
function applyDeletePlanLocal(id) {
  state.data.plans = state.data.plans.filter((p) => p.id !== id);
}
function applyPantryLocal(name, low, res) {
  const r = res || {};
  const finalName = String(r.name || name || "").trim();
  const finalLow =
    r.low !== undefined ? !!r.low : low !== undefined ? !!low : undefined;
  const existing = (state.data.pantry || []).find((item) =>
    isSamePantryItem(item, finalName),
  );
  if (existing && typeof existing !== "object") {
    // 旧形式（文字列だけ）の常備食品はオブジェクトに置き換える
    const idx = state.data.pantry.indexOf(existing);
    const item = {
      name: finalName,
      matchName: "",
      createdAt: String(r.createdAt || todayStr()),
      low: !!finalLow,
    };
    if (idx >= 0) state.data.pantry[idx] = item;
    return item;
  }
  if (existing && typeof existing === "object") {
    existing.name = finalName;
    // 既存データの matchName は照合キーとして残す。新規保存では上書きしない。
    if (finalLow !== undefined) existing.low = finalLow;
    if (r.createdAt && !existing.createdAt) existing.createdAt = r.createdAt;
    return existing;
  }
  const item = {
    name: finalName,
    matchName: "",
    createdAt: String(r.createdAt || todayStr()),
    low: !!finalLow,
  };
  state.data.pantry.push(item);
  return item;
}
function applyDeletePantryLocal(name) {
  state.data.pantry = state.data.pantry.filter(
    (item) => !isSamePantryItem(item, name),
  );
}
function applyAliasesLocal(rows) {
  state.aliasRows = normalizeAliasRows(rows);
  state.data.aliases = prepareAliasRows(state.aliasRows);
  buildAliasMap(state.data.aliases);
}

async function apiSaveRecipe(recipe, onRetry) {
  assertEnvWritable();
  if (state.isMock) {
    applyRecipeLocal(recipe);
    saveMock();
    return { ok: true, id: recipe.id };
  }
  const res = await gasPostWithLockRetry("saveRecipe", { recipe }, onRetry, {
    // GASが長く応答しない場合にSafariの「Load failed」になる前に区切り、
    // 同じレシピIDで再送する（サーバー側で保存済みでも上書きになる）。
    timeoutMs: 60000,
  });
  applyRecipeLocal(recipe, res);
  return res;
}
async function apiDeleteRecipe(id) {
  assertEnvWritable();
  if (state.isMock) {
    applyDeleteRecipeLocal(id);
    saveMock();
    return { ok: true };
  }
  const res = await gasPostWithLockRetry("deleteRecipe", { id });
  applyDeleteRecipeLocal(id);
  return res;
}
// 「作りたい」フラグだけを保存する（レシピ全体を送り直さない）。
// 同じid・同じ値の再送は上書きになるため、自動再送しても壊れない。
async function apiSetWantToMake(id, want) {
  assertEnvWritable();
  if (state.isMock) {
    const recipe = recipeById(id);
    if (recipe) recipe.wantToMake = !!want;
    saveMock();
    return { ok: true, id, wantToMake: !!want };
  }
  return gasPostWithLockRetry(
    "setWantToMake",
    { id, wantToMake: !!want },
    null,
    { timeoutMs: 30000 },
  );
}
async function apiSavePlan(plan) {
  assertEnvWritable();
  if (state.isMock) {
    applyPlanLocal(plan);
    saveMock();
    return { ok: true, id: plan.id };
  }
  const res = await gasPostWithLockRetry("savePlan", { plan });
  applyPlanLocal(plan, res);
  return res;
}
async function apiDeletePlan(id) {
  assertEnvWritable();
  if (state.isMock) {
    applyDeletePlanLocal(id);
    saveMock();
    return { ok: true };
  }
  const res = await gasPostWithLockRetry("deletePlan", { id });
  applyDeletePlanLocal(id);
  return res;
}

// 常備食品の重複は材料名で判定する
// （パスタ（1.6mm）とパスタ（1.8mm）は名前が違うため両方登録できる）
function isSamePantryItem(item, name) {
  return pantryItemName(item).trim() === String(name || "").trim();
}
async function apiSavePantry(name, low) {
  assertEnvWritable();
  if (state.isMock) {
    applyPantryLocal(name, low);
    saveMock();
    return { ok: true };
  }
  // matchName列は既存シート互換のため残すが、新規保存では空にする。
  // 空で送ると既存行の旧matchNameも消えず、名前で既存行を更新できる。
  const payload = { name, matchName: "" };
  if (low !== undefined) payload.low = !!low;
  const res = await gasPostWithLockRetry("savePantry", payload, null, {
    timeoutMs: 30000,
  });
  applyPantryLocal(name, low, res);
  return res;
}
async function apiSetPantryLow(name, low) {
  return apiSavePantry(name, !!low);
}
async function apiSaveSettings(settings) {
  assertEnvWritable();
  if (state.isMock) {
    state.data.settings = { ...(state.data.settings || {}), ...settings };
    saveMock();
    return { ok: true, settings: state.data.settings };
  }
  const res = await gasPostWithLockRetry("saveSettings", { settings });
  // GAS応答には保存した分だけが入るので、既存設定へマージする
  state.data.settings = {
    ...(state.data.settings || {}),
    ...settings,
    ...((res && res.settings) || {}),
  };
  return res;
}
async function loadShoppingFolders() {
  if (state.isMock) {
    state.folderOptions = [
      { folderId: "mock-super", name: "スーパー" },
      { folderId: "mock-drug", name: "ドラッグストア" },
    ];
    return state.folderOptions;
  }
  const res = await gasPost("shoppingFolders", {});
  state.folderOptions = res.folders || [];
  return state.folderOptions;
}
async function apiSendPantryLow(name) {
  assertEnvWritable();
  const settings = state.data.settings || {};
  const payload = {
    name,
    matchName: "",
    folderId: settings.pantryFolderId || "",
    folderName: settings.pantryFolderName || "",
  };
  // サンプルモードでは実送信しない（プレビューのみ）。
  // 開発環境では、名前に「テスト」を含むフォルダ宛てだけ実送信を許可し、
  // それ以外は止めてプレビュー表示にする（GAS側でも同じガードがある）。
  if (state.isMock) {
    return { ok: true, preview: true, ...payload };
  }
  if (state.env === "dev" && !isTestFolderName(payload.folderName)) {
    return { ok: true, preview: true, devGuard: true, ...payload };
  }
  return gasPost("sendPantryLow", payload);
}
async function apiDeletePantry(name) {
  assertEnvWritable();
  if (state.isMock) {
    applyDeletePantryLocal(name);
    saveMock();
    return { ok: true };
  }
  // matchNameを空で送ると、旧matchNameが違う既存行も名前で削除できる
  const res = await gasPostWithLockRetry(
    "deletePantry",
    { name, matchName: "" },
    null,
    { timeoutMs: 30000 },
  );
  applyDeletePantryLocal(name);
  return res;
}
// 食品マスタ項目を全件置き換えで保存する。
async function apiSaveAliases(rows) {
  assertEnvWritable();
  const userRows = normalizeAliasRows(rows);
  if (state.isMock) {
    applyAliasesLocal(userRows);
    saveMock();
    return { ok: true };
  }
  const res = await gasPostWithLockRetry("saveAliases", { aliases: userRows });
  applyAliasesLocal(userRows);
  return res;
}

// 食品マスタに無い名前をその場で登録する。カテゴリ・親は後から
// 食品マスタタブで編集できる。既にある名前なら登録せず既存項目を返す。
async function apiRegisterFoodMasterName(name) {
  const result = await apiRegisterFoodMasterNames([name]);
  return result.items[0] || null;
}
// 複数の名前を1回の保存で食品マスタへ登録する。
// 既にある名前は重複登録せず、そのまま既存項目として返す。
async function apiRegisterFoodMasterNames(names) {
  const built = buildFoodMasterRowsWithNewNames(names, state.aliasRows);
  if (!built.createdNames.length) return built;
  assertEnvWritable();
  await apiSaveAliases(built.rows);
  return {
    ...built,
    items: built.names.map(
      (name, idx) => findFoodMasterItem(name, state.aliasRows) || built.items[idx],
    ),
  };
}

/* ---------- 共通ヘルパー ---------- */
function $(id) {
  return document.getElementById(id);
}
function recipeById(id) {
  return state.data.recipes.find((r) => r.id === id);
}
function cookedStats(recipeId) {
  const cooked = state.data.plans
    .filter((p) => p.recipeId === recipeId && p.status === "cooked")
    .sort((a, b) => b.date.localeCompare(a.date));
  return { count: cooked.length, last: cooked.length ? cooked[0].date : "" };
}
function pantryItemName(item) {
  return typeof item === "string" ? item : (item && item.name) || "";
}
// 旧データにだけ残る照合名。画面には出さず、新規保存でも使わないが、
// 材料名と違う値が入っている既存行の照合が壊れないようキーとして残す。
function pantryLegacyMatchName(item) {
  if (!item || typeof item !== "object") return "";
  const legacy = String(item.matchName || "").trim();
  return legacy && normalizeName(legacy) !== normalizeName(pantryItemName(item))
    ? legacy
    : "";
}
// 常備食品の照合キー。基本は材料名そのもの（食品マスタ・括弧書きは
// namesMatch / resolveName 側で処理する）で、旧照合名があれば追加する。
function pantryMatchKeys(item) {
  const name = pantryItemName(item).trim();
  const legacy = pantryLegacyMatchName(item);
  return [name, legacy].filter(Boolean);
}
function pantryNames() {
  return (state.data.pantry || []).map(pantryItemName).filter(Boolean);
}
// 「なくなりそう」状態。シートでは TRUE、旧データでは未設定として扱う
function isPantryLow(item) {
  if (!item || typeof item !== "object") return false;
  const v = item.low;
  return v === true || v === 1 || v === "TRUE" || v === "true" || v === "low";
}
// 常備食品を一意に指すキー（材料名。パスタ（1.6mm）と
// パスタ（1.8mm）のように名前が違えば区別できる）
function pantryKey(name) {
  return String(name || "").trim();
}
// 補充先フォルダ選択待ちのアイテム一覧。旧形式（単体）でも読める
function pantryPromptItems(prompt) {
  if (!prompt) return [];
  if (Array.isArray(prompt.items) && prompt.items.length)
    return prompt.items
      .filter((item) => item && item.name)
      .map((item) => ({ name: item.name }));
  return prompt.name ? [{ name: prompt.name }] : [];
}
function setPantryFolderPromptItems(items) {
  const unique = [];
  (items || []).forEach((item) => {
    if (!item || !item.name) return;
    const key = pantryKey(item.name);
    if (!unique.some((i) => pantryKey(i.name) === key))
      unique.push({ name: item.name });
  });
  state.pantryFolderPrompt = unique.length
    ? { name: unique[0].name, items: unique }
    : null;
  return state.pantryFolderPrompt;
}
function addToPantryFolderPrompt(name) {
  return setPantryFolderPromptItems([
    ...pantryPromptItems(state.pantryFolderPrompt),
    { name },
  ]);
}
function removeFromPantryFolderPrompt(name) {
  const before = pantryPromptItems(state.pantryFolderPrompt);
  const key = pantryKey(name);
  const after = before.filter((item) => pantryKey(item.name) !== key);
  setPantryFolderPromptItems(after);
  return after.length !== before.length;
}
// 選択待ちの中に、もう「なくなりそう」でない（または削除された）
// アイテムが残っていたら取り除く
function prunePantryFolderPrompt() {
  const items = pantryPromptItems(state.pantryFolderPrompt).filter((promptItem) =>
    (state.data.pantry || []).some(
      (item) => isSamePantryItem(item, promptItem.name) && isPantryLow(item),
    ),
  );
  return setPantryFolderPromptItems(items);
}
// 常備食品1件と材料名の一致の種類。材料名そのもので判定し、
// 一致しなければ旧照合名でも判定する（既存データ配慮）。
// 材料名で親子一致している場合は、旧照合名で同項目一致になっても
// hierarchical のままにする（例: 常備「パスタ（1.6mm）」・旧照合名「パスタ」・
// 材料「パスタ」は「常備※」で中身が見える形を維持する）。
function pantryItemMatchType(item, ingredientName) {
  const ingredientKey = resolveName(ingredientName);
  for (const key of pantryMatchKeys(item)) {
    if (!namesMatch(key, ingredientName)) continue;
    return resolveName(key) === ingredientKey ? "exact" : "hierarchical";
  }
  return "";
}
// 材料に一致した常備食品を、同じ項目での一致（exact）と
// 親子関係での一致（hierarchical）に分けて返す。
// 例: 材料「粉チーズ」・常備「粉チーズ」は exact、
// 材料「パスタ」・常備「パスタ（1.6mm）」（子項目として登録済み）は
// hierarchical。表示は exact だけなら「常備」、
// hierarchical があれば「常備※」で展開できる形にする。
function matchedPantryInfo(name, pantryItems) {
  const items = pantryItems === undefined ? state.data.pantry || [] : pantryItems;
  const exact = [];
  const hierarchical = [];
  items.forEach((item) => {
    const type = pantryItemMatchType(item, name);
    if (!type) return;
    const displayName = pantryItemName(item);
    if (!displayName) return;
    const list = type === "exact" ? exact : hierarchical;
    if (!list.includes(displayName)) list.push(displayName);
  });
  return { exact, hierarchical };
}
// 材料に一致した常備食品の表示名一覧（例: 材料「パスタ」に対して
// 常備「パスタ（1.6mm）」が一致すれば ["パスタ（1.6mm）"]）
function matchedPantryNames(name, pantryItems) {
  const info = matchedPantryInfo(name, pantryItems);
  return [...info.exact, ...info.hierarchical];
}
function isPantryIngredient(name, pantryItems) {
  return matchedPantryNames(name, pantryItems).length > 0;
}
// 材料（メイン）が常備食品＋サブ材料の代替で全部揃うか（＋αは含めない）
function isArumonoOk(recipe, pantryItems) {
  const mains = (recipe.ingredients || []).filter((i) => i.kind === "main");
  if (!mains.length) return false;
  const items = pantryItems === undefined ? state.data.pantry || [] : pantryItems;
  return calcMissing(recipe, items).missing.length === 0;
}
function arumonoBadgeHtml(recipe) {
  return isArumonoOk(recipe)
    ? `<span class="tag tag-auto"><i class="fa-solid fa-basket-shopping" aria-hidden="true"></i>${ARUMONO_LABEL}</span>`
    : "";
}
function manualTags(recipe) {
  // 既存データに手動タグとして混ざっていても無視する
  return (recipe.tags || []).filter((t) => t !== ARUMONO_LABEL);
}
/* ---------- 通知 ---------- */
// 成功通知は短く、エラーは読めるよう長めに残す。
// 新しい通知が来たら古いタイマーを止めて置き換えるため、
// 通知が重なって溜まったり、古いタイマーで新しい通知が消えたりしない。
const SUCCESS_NOTICE_MS = 4000;
const ERROR_NOTICE_MS = 12000;
let statusMsgTimer = null;
let statusMsgSeq = 0;
const inlineMsgTimers = new Map();
const inlineMsgSeq = new Map();
let pantryLowMsgTimer = null;
let pantryLowMsgSeq = 0;
const pantryErrorTimers = new Map();
let pantryErrorSeq = 0;

function noticeDelay(type) {
  if (type === "error") return ERROR_NOTICE_MS;
  if (type === "progress" || type === "action") return 0;
  return SUCCESS_NOTICE_MS;
}
function noticeCloseButtonHtml(label) {
  return `<button type="button" class="notice-close" aria-label="${esc(label || "通知を閉じる")}"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button>`;
}
function clearStatus() {
  statusMsgSeq += 1;
  if (statusMsgTimer) clearTimeout(statusMsgTimer);
  statusMsgTimer = null;
  const el = $("status-msg");
  if (!el) return;
  el.textContent = "";
  el.hidden = true;
}
function showStatus(msg, type = "success") {
  const el = $("status-msg");
  if (!el) return;
  if (!msg) {
    clearStatus();
    return;
  }
  const seq = ++statusMsgSeq;
  if (statusMsgTimer) clearTimeout(statusMsgTimer);
  statusMsgTimer = null;
  el.innerHTML = `<span class="notice-text">${esc(msg)}</span>${noticeCloseButtonHtml()}`;
  el.hidden = false;
  el.querySelector(".notice-close").addEventListener("click", clearStatus);
  const delay = noticeDelay(type);
  if (delay) {
    statusMsgTimer = setTimeout(() => {
      if (seq === statusMsgSeq) clearStatus();
    }, delay);
  }
}
function clearInlineMessage(id) {
  inlineMsgSeq.set(id, (inlineMsgSeq.get(id) || 0) + 1);
  const timer = inlineMsgTimers.get(id);
  if (timer) clearTimeout(timer);
  inlineMsgTimers.delete(id);
  const el = $(id);
  if (el) {
    el.textContent = "";
    el.classList.remove("notice-msg");
  }
}
function setInlineMessage(id, msg, type = "success", options = {}) {
  const el = $(id);
  if (!el) return null;
  if (!msg) {
    clearInlineMessage(id);
    return el;
  }
  const seq = (inlineMsgSeq.get(id) || 0) + 1;
  inlineMsgSeq.set(id, seq);
  const oldTimer = inlineMsgTimers.get(id);
  if (oldTimer) clearTimeout(oldTimer);
  inlineMsgTimers.delete(id);

  const body = options.html
    ? msg
    : `<span class="notice-text">${esc(msg)}</span>`;
  const showClose = options.close !== false && type !== "progress";
  el.innerHTML = showClose
    ? `${body}${noticeCloseButtonHtml()}`
    : body;
  el.classList.toggle("notice-msg", showClose);
  if (showClose) {
    el.querySelector(".notice-close").addEventListener("click", () =>
      clearInlineMessage(id),
    );
  }
  const delay = noticeDelay(type);
  if (delay) {
    inlineMsgTimers.set(
      id,
      setTimeout(() => {
        if (inlineMsgSeq.get(id) === seq) clearInlineMessage(id);
      }, delay),
    );
  }
  return el;
}
function setPantryLowMsg(msg, type = "success") {
  const seq = ++pantryLowMsgSeq;
  if (pantryLowMsgTimer) clearTimeout(pantryLowMsgTimer);
  pantryLowMsgTimer = null;
  state.pantryLowMsg = msg || "";
  state.pantryLowMsgType = msg ? type : "";
  if (!msg) return;
  const delay = noticeDelay(type);
  if (delay) {
    pantryLowMsgTimer = setTimeout(() => {
      if (seq !== pantryLowMsgSeq) return;
      state.pantryLowMsg = "";
      state.pantryLowMsgType = "";
      pantryLowMsgTimer = null;
      renderPantryLowMsg();
    }, delay);
  }
}
function clearPantryLowMsg() {
  setPantryLowMsg("");
}
function clearPantrySendErrorTimer(id) {
  const timer = pantryErrorTimers.get(id);
  if (timer) clearTimeout(timer);
  pantryErrorTimers.delete(id);
}
function removePantrySendError(id, render = true) {
  clearPantrySendErrorTimer(id);
  const before = (state.pantrySendErrors || []).length;
  state.pantrySendErrors = (state.pantrySendErrors || []).filter(
    (e) => e.id !== id,
  );
  if (render && state.pantrySendErrors.length !== before) renderPantryLowMsg();
}
function addPantrySendError(name, message) {
  const id = ++pantryErrorSeq;
  // 同じ材料の古いエラーは置き換え、最大3件までにする。
  (state.pantrySendErrors || [])
    .filter((e) => e.name === name)
    .forEach((e) => clearPantrySendErrorTimer(e.id));
  state.pantrySendErrors = (state.pantrySendErrors || []).filter(
    (e) => e.name !== name,
  );
  state.pantrySendErrors.push({ id, name, message });
  while (state.pantrySendErrors.length > 3) {
    const removed = state.pantrySendErrors.shift();
    if (removed) clearPantrySendErrorTimer(removed.id);
  }
  pantryErrorTimers.set(
    id,
    setTimeout(() => removePantrySendError(id), ERROR_NOTICE_MS),
  );
}
function removePantrySendErrorsForName(name) {
  (state.pantrySendErrors || [])
    .filter((e) => e.name === name)
    .forEach((e) => clearPantrySendErrorTimer(e.id));
  state.pantrySendErrors = (state.pantrySendErrors || []).filter(
    (e) => e.name !== name,
  );
}
function clearPantrySendErrors() {
  [...pantryErrorTimers.keys()].forEach(clearPantrySendErrorTimer);
  state.pantrySendErrors = [];
}
// タブを移動したら、前のタブの成功・エラー通知を持ち越さない。
// 補充先フォルダの選択プロンプトは操作待ちなので消さない。
function clearAllNotices() {
  clearStatus();
  [
    "pantry-msg",
    "alias-msg",
    "settings-msg",
    "pantry-folder-msg",
  ].forEach(clearInlineMessage);
  clearPantryLowMsg();
  clearPantrySendErrors();
  renderPantryLowMsg();
}
function renderEnvBadge() {
  const isDev = state.env === "dev";
  const badge = $("env-badge");
  badge.textContent = "開発";
  badge.hidden = !isDev;
  $("mode-badge").hidden = !state.isMock;
}
function renderAuthorDatalist() {
  const names = [
    ...new Set(
      state.data.recipes
        .map((r) => String(r.author || "").trim())
        .filter(Boolean),
    ),
  ].sort((a, b) => a.localeCompare(b, "ja"));
  $("author-names").innerHTML = names
    .map((n) => `<option value="${esc(n)}"></option>`)
    .join("");
}
function updateAuthorFilterClear() {
  $("filter-author-clear").hidden = !$("filter-author").value;
}

/* ---------- 一覧 ---------- */
function recipeMatchesKeyword(recipe, query) {
  if (!query) return true;
  const q = normalizeName(query);
  const rq = resolveName(query);
  const haystacks = [
    recipe.title,
    recipe.type,
    recipe.author,
    ...(recipe.tags || []),
  ];
  if (haystacks.some((h) => normalizeName(h).includes(q))) return true;
  return (recipe.ingredients || []).some(
    (i) =>
      normalizeName(i.name).includes(q) ||
      resolveName(i.name) === rq ||
      namesMatch(i.name, query),
  );
}

function filteredRecipes() {
  const query = $("search-input").value.trim();
  const type = $("filter-type").value;
  const time = $("filter-time").value ? Number($("filter-time").value) : null;
  const author = normalizeName($("filter-author").value);
  const sort = $("filter-sort").value;
  let list = state.data.recipes.filter((r) => {
    if (!recipeMatchesKeyword(r, query)) return false;
    if (type && r.type !== type) return false;
    if (author && !normalizeName(r.author).includes(author)) return false;
    if (time !== null && !(Number(r.timeMin) > 0 && Number(r.timeMin) <= time))
      return false;
    if (state.filterWant && !isWantToMake(r)) return false;
    if (state.filterTags.size) {
      const manualSelected = [...state.filterTags].filter(
        (t) => t !== ARUMONO_LABEL,
      );
      if (!manualSelected.every((t) => manualTags(r).includes(t))) return false;
      if (state.filterTags.has(ARUMONO_LABEL) && !isArumonoOk(r)) return false;
    }
    return true;
  });
  if (sort === "time") {
    list.sort(
      (a, b) => (Number(a.timeMin) || 9999) - (Number(b.timeMin) || 9999),
    );
  } else if (sort === "old") {
    list.sort((a, b) =>
      String(a.createdAt || "").localeCompare(String(b.createdAt || "")),
    );
  } else if (sort === "old-cooked") {
    list.sort((a, b) =>
      (cookedStats(a.id).last || "0000-00-00").localeCompare(
        cookedStats(b.id).last || "0000-00-00",
      ),
    );
  } else {
    list.sort((a, b) =>
      String(b.createdAt || "").localeCompare(String(a.createdAt || "")),
    );
  }
  return list;
}

/* ---------- 「作りたい」フラグ ---------- */
// 処理中のレシピID → 最後に押された希望値。
// 連打しても、通信が終わった時点で希望値とずれていれば送り直す。
const wantPending = new Map();
function wantButtonHtml(recipe, variant) {
  const on = isWantToMake(recipe);
  const pending = wantPending.has(recipe.id);
  const label = on ? "「作りたい」を外す" : "「作りたい」に付ける";
  if (variant === "detail") {
    return `<button class="btn want-btn ${on ? "is-on" : ""}" type="button" data-want-toggle="${esc(recipe.id)}" aria-pressed="${on}" aria-busy="${pending}" title="${label}"><i class="fa-solid fa-bookmark" aria-hidden="true"></i>${WANT_LABEL}</button>`;
  }
  return `<button class="want-btn-card ${on ? "is-on" : ""}" type="button" data-want-toggle="${esc(recipe.id)}" aria-pressed="${on}" aria-busy="${pending}" aria-label="${label}" title="${label}"><i class="fa-solid fa-bookmark" aria-hidden="true"></i></button>`;
}
function syncWantButtons(id) {
  const recipe = recipeById(id);
  if (!recipe) return;
  const on = isWantToMake(recipe);
  document.querySelectorAll("[data-want-toggle]").forEach((el) => {
    if (el.dataset.wantToggle !== id) return;
    el.classList.toggle("is-on", on);
    el.setAttribute("aria-pressed", String(on));
    el.setAttribute("aria-busy", String(wantPending.has(id)));
    const label = on ? "「作りたい」を外す" : "「作りたい」に付ける";
    el.title = label;
    if (el.classList.contains("want-btn-card"))
      el.setAttribute("aria-label", label);
  });
}
function bindWantButtons(root) {
  if (!root) return;
  root.querySelectorAll("[data-want-toggle]").forEach((el) => {
    el.addEventListener("click", (e) => {
      e.stopPropagation();
      toggleWantToMake(el.dataset.wantToggle);
    });
  });
}
async function toggleWantToMake(id) {
  const recipe = recipeById(id);
  if (!recipe) return;
  const desired = !isWantToMake(recipe);
  // 楽観的更新: 押した瞬間に画面へ反映する
  recipe.wantToMake = desired;
  if (wantPending.has(id)) {
    // 通信中の連打は希望値だけ更新し、終わってからずれを送り直す
    wantPending.set(id, desired);
    syncWantButtons(id);
    return;
  }
  wantPending.set(id, desired);
  syncWantButtons(id);
  if (state.filterWant) renderList();
  let lastSaved = !desired;
  try {
    for (;;) {
      const target = wantPending.get(id);
      await apiSetWantToMake(id, target);
      lastSaved = target;
      if (wantPending.get(id) === target) break;
    }
    wantPending.delete(id);
    syncWantButtons(id);
    if (state.filterWant) renderList();
  } catch (err) {
    wantPending.delete(id);
    // 失敗したら保存できている値へ戻す
    recipe.wantToMake = lastSaved;
    syncWantButtons(id);
    if (state.filterWant) renderList();
    showStatus(
      "「作りたい」を保存できませんでした。" + friendlyErrorMessage(err),
      "error",
    );
  }
}

function cardHtml(recipe) {
  const stats = cookedStats(recipe.id);
  const photo = recipe.photoUrl
    ? `<img class="card-photo" src="${esc(recipe.photoUrl)}" alt="" loading="lazy" onerror="this.outerHTML='<div class=&quot;card-photo-placeholder&quot;>${esc((recipe.title || "?").slice(0, 1))}</div>'">`
    : `<div class="card-photo-placeholder">${esc((recipe.title || "?").slice(0, 1))}</div>`;
  const meta = [
    recipe.type,
    `${servingsOf(recipe)}人前`,
    formatTimeMin(recipe.timeMin),
    stats.count ? `${stats.count}回調理済み` : "",
  ]
    .filter(Boolean)
    .map((m) => `<span>${esc(m)}</span>`)
    .join("");
  const allTags = manualTags(recipe);
  const tags =
    arumonoBadgeHtml(recipe) +
    allTags
      .slice(0, 2)
      .map((t) => `<span class="tag">${esc(t)}</span>`)
      .join("") +
    (allTags.length > 2
      ? `<span class="tag">+${allTags.length - 2}</span>`
      : "");
  return `<div class="recipe-card-wrap">
    <button class="recipe-card" type="button" data-recipe-id="${esc(recipe.id)}">
      ${photo}
      <div class="card-body">
        <p class="card-title">${esc(recipe.title)}</p>
        <div class="card-author">${esc(recipe.author || "")}</div>
        <div class="card-meta">${meta}</div>
        <div class="tag-list">${tags}</div>
      </div>
    </button>
    ${wantButtonHtml(recipe, "card")}
  </div>`;
}

function renderList() {
  const list = filteredRecipes();
  $("recipe-grid").innerHTML = list.map(cardHtml).join("");
  $("list-empty").hidden = list.length > 0;
  $("list-count").textContent = `${list.length}件`;
  document.querySelectorAll("[data-recipe-id]").forEach((el) => {
    el.addEventListener("click", () => openDetail(el.dataset.recipeId));
  });
  bindWantButtons($("recipe-grid"));
}
function renderFilterTags() {
  $("filter-tags").innerHTML =
    `<button type="button" class="chip chip-want ${state.filterWant ? "is-on" : ""}" data-filter-want aria-pressed="${state.filterWant}"><i class="fa-solid fa-bookmark" aria-hidden="true"></i>${WANT_LABEL}</button>` +
    [...RECIPE_TAGS, ARUMONO_LABEL].map(
      (t) =>
        `<button type="button" class="chip ${state.filterTags.has(t) ? "is-on" : ""}" data-filter-tag="${esc(t)}">${esc(t)}</button>`,
    ).join("");
  document.querySelectorAll("[data-filter-want]").forEach((el) => {
    el.addEventListener("click", () => {
      state.filterWant = !state.filterWant;
      renderFilterTags();
      renderList();
    });
  });
  document.querySelectorAll("[data-filter-tag]").forEach((el) => {
    el.addEventListener("click", () => {
      const t = el.dataset.filterTag;
      if (state.filterTags.has(t)) state.filterTags.delete(t);
      else state.filterTags.add(t);
      renderFilterTags();
      renderList();
    });
  });
}

/* ---------- 詳細 ---------- */
// 常備食品に一致する材料の表示:
// - 同じ項目で一致（例: 常備も材料も粉チーズ）なら「常備」バッジのみ
// - 親子関係で一致（例: 材料「パスタ」・常備「パスタ（1.6mm）」）なら
//   「常備※」ボタンにし、押すと一致した常備食品の名前を展開表示する
// - 両方ある場合は「常備※」にして、展開で全部見えるようにする
let pantryBadgeCounter = 0;
function pantryMatchHtml(name) {
  const info = matchedPantryInfo(name);
  const matched = [...info.exact, ...info.hierarchical];
  if (!matched.length) return { badge: "", panel: "" };
  if (!info.hierarchical.length)
    return {
      badge: `<span class="pantry-badge pantry-badge-static">常備</span>`,
      panel: "",
    };
  pantryBadgeCounter += 1;
  const panelId = `pantry-match-${pantryBadgeCounter}`;
  return {
    badge: `<button class="pantry-badge" type="button" data-pantry-toggle="${panelId}" aria-expanded="false" aria-controls="${panelId}" aria-label="一致した常備食品を表示">常備※</button>`,
    panel: `<div class="pantry-match-panel" id="${panelId}" hidden>常備：${matched.map((n) => esc(n)).join("、")}</div>`,
  };
}
function ingredientNoteHtml(item) {
  const note = String((item && item.note) || "").trim();
  if (!note) return { badge: "", panel: "" };
  const panelId = `ingredient-note-${String((item && item.id) || "").replace(/[^a-zA-Z0-9_-]/g, "-")}`;
  return {
    badge: `<button class="ingredient-note-toggle" type="button" data-note-toggle="${panelId}" aria-expanded="false" aria-controls="${panelId}">補足<i class="fa-solid fa-chevron-down" aria-hidden="true"></i></button>`,
    panel: `<div class="ingredient-note-panel" id="${panelId}" hidden>補足：${esc(note)}</div>`,
  };
}
function ingredientSection(title, items, mainById) {
  if (!items.length) return "";
  const lis = items
    .map((i) => {
      const subFor =
        i.kind === "sub" && mainById[i.subForId]
          ? `<span class="muted">（${esc(mainById[i.subForId].name)}の代替）</span>`
          : "";
      const pantry = pantryMatchHtml(i.name);
      const note = ingredientNoteHtml(i);
      return `<li class="ingredient-item"><div class="ingredient-line"><span>${esc(i.name)}${pantry.badge}${note.badge}${subFor}</span><span class="amount">${esc(i.amount || "")}</span></div>${pantry.panel}${note.panel}</li>`;
    })
    .join("");
  return `<h3>${title}</h3><ul class="ingredient-list">${lis}</ul>`;
}
// 材料セクション。代替（サブ材料）があるメイン材料には「代替可」ボタンを付け、
// 押すと材料行の下に代替候補（名前＋分量、常備表示付き）が展開表示される。
// 代替先が紐付いていないサブ材料は、消えないようセクション末尾に残す。
function mainIngredientSection(title, mains, subs, mainById) {
  const subsByMainId = {};
  const orphanSubs = [];
  subs.forEach((s) => {
    if (s.subForId && mainById[s.subForId]) {
      (subsByMainId[s.subForId] = subsByMainId[s.subForId] || []).push(s);
    } else {
      orphanSubs.push(s);
    }
  });
  if (!mains.length && !orphanSubs.length) return "";
  const lis = mains
    .map((i, idx) => {
      const alternatives = subsByMainId[i.id] || [];
      const panelId = `sub-alt-${idx}`;
      const toggle = alternatives.length
        ? `<button class="sub-toggle" type="button" data-sub-toggle="${panelId}" aria-expanded="false" aria-controls="${panelId}">代替可<i class="fa-solid fa-chevron-down" aria-hidden="true"></i></button>`
        : "";
      const altPantryPanels = [];
      const altNotePanels = [];
      const panel = alternatives.length
        ? `<div class="sub-alternatives" id="${panelId}" hidden><span class="muted">代替：</span>${alternatives
            .map((s) => {
              const pantry = pantryMatchHtml(s.name);
              const note = ingredientNoteHtml(s);
              if (pantry.panel) altPantryPanels.push(pantry.panel);
              if (note.panel) altNotePanels.push(note.panel);
              return `<span class="sub-alt-item">${esc(s.name)}${pantry.badge}${note.badge}${s.amount ? ` ${esc(s.amount)}` : ""}</span>`;
            })
            .join('<span class="sub-alt-sep"> / </span>')}${altPantryPanels.join("")}${altNotePanels.join("")}</div>`
        : "";
      const pantry = pantryMatchHtml(i.name);
      const note = ingredientNoteHtml(i);
      return `<li class="ingredient-item"><div class="ingredient-line"><span>${esc(i.name)}${pantry.badge}${note.badge}${toggle}</span><span class="amount">${esc(i.amount || "")}</span></div>${pantry.panel}${note.panel}${panel}</li>`;
    })
    .join("");
  const orphanHtml = orphanSubs.length
    ? `<p class="sub-orphan-title">サブ材料</p><ul class="ingredient-list">${orphanSubs
        .map((s) => {
          const pantry = pantryMatchHtml(s.name);
          const note = ingredientNoteHtml(s);
          return `<li class="ingredient-item"><div class="ingredient-line"><span>${esc(s.name)}${pantry.badge}${note.badge}</span><span class="amount">${esc(s.amount || "")}</span></div>${pantry.panel}${note.panel}</li>`;
        })
        .join("")}</ul>`
    : "";
  return `<h3>${title}</h3><ul class="ingredient-list">${lis}</ul>${orphanHtml}`;
}
function setExpandPanelOpen(button, open) {
  const panel = document.getElementById(
    button.dataset.subToggle ||
      button.dataset.pantryToggle ||
      button.dataset.noteToggle,
  );
  if (!panel) return;
  panel.hidden = !open;
  button.setAttribute("aria-expanded", String(open));
}
function bindSubToggles(root) {
  root
    .querySelectorAll(
      "[data-sub-toggle], [data-pantry-toggle], [data-note-toggle]",
    )
    .forEach((button) => {
      button.addEventListener("click", () => {
        setExpandPanelOpen(
          button,
          button.getAttribute("aria-expanded") !== "true",
        );
      });
    });
}

function openDetail(id) {
  const recipe = recipeById(id);
  if (!recipe) return;
  state.detailRecipeId = id;
  const stats = cookedStats(id);
  const ingredients = recipe.ingredients || [];
  const mainById = {};
  ingredients
    .filter((i) => i.kind === "main")
    .forEach((i) => {
      mainById[i.id] = i;
    });
  const history = sortPlans(
    state.data.plans.filter((p) => p.recipeId === id),
    true,
  );
  const historyHtml = history.length
    ? history
        .map(
          (p) => `<div class="day-entry history-entry">
        <input class="plan-date-input" type="date" value="${esc(p.date)}" data-plan-date="${esc(p.id)}" aria-label="日付を変更">
        <select class="plan-meal-select" data-plan-meal="${esc(p.id)}" aria-label="時間帯を変更">${mealOptionsHtml(p.meal || "")}</select>
        <select class="plan-status-select" data-plan-status="${esc(p.id)}" aria-label="作る予定／作ったを変更">${planStatusOptionsHtml(p.status)}</select>
        <button class="btn btn-small btn-danger history-delete" type="button" data-plan-delete="${esc(p.id)}" aria-label="この記録を削除" title="削除"><i class="fa-solid fa-trash-can" aria-hidden="true"></i></button>
      </div>`,
        )
        .join("")
    : '<p class="muted">記録なし</p>';

  $("detail-body").innerHTML = `
    ${recipe.photoUrl ? `<img class="detail-photo" src="${esc(recipe.photoUrl)}" alt="" decoding="async">` : ""}
    <h2 style="margin-top:.8rem">${esc(recipe.title)}</h2>
    <div class="card-meta">
      <span>${esc(recipe.type || "")}</span>
      <span>${servingsOf(recipe)}人前</span>
      ${formatTimeMin(recipe.timeMin) ? `<span>${formatTimeMin(recipe.timeMin)}</span>` : ""}
      ${recipe.author ? `<span>${esc(recipe.author)}</span>` : ""}
      <span>${stats.count}回調理済み</span>
      ${stats.last ? `<span>前回 ${formatDateJa(stats.last)}</span>` : ""}
    </div>
    ${arumonoBadgeHtml(recipe) || manualTags(recipe).length ? `<div class="tag-list">${arumonoBadgeHtml(recipe)}${manualTags(recipe).map((t) => `<span class="tag">${esc(t)}</span>`).join("")}</div>` : ""}
    ${recipe.memo ? `<p>${esc(recipe.memo)}</p>` : ""}
    ${mainIngredientSection(
      `材料（${servingsOf(recipe)}人前）`,
      ingredients.filter((i) => i.kind === "main"),
      ingredients.filter((i) => i.kind === "sub"),
      mainById,
    )}
    ${ingredientSection(
      "＋α材料",
      ingredients.filter((i) => i.kind === "plus"),
      mainById,
    )}
    <div class="btn-row detail-actions">
      <div class="btn-group">
        ${recipe.url ? `<a class="btn btn-primary" href="${esc(recipe.url)}" target="_blank" rel="noopener" style="text-decoration:none"><i class="fa-solid fa-arrow-up-right-from-square" aria-hidden="true"></i>作り方</a>` : ""}
        <button class="btn" type="button" id="detail-shopping"><i class="fa-solid fa-cart-shopping" aria-hidden="true"></i>買い物へ</button>
        ${wantButtonHtml(recipe, "detail")}
      </div>
      <div class="btn-group">
        <button class="btn" type="button" id="detail-edit"><i class="fa-solid fa-pen" aria-hidden="true"></i>編集</button>
        <button class="btn btn-danger" type="button" id="detail-delete"><i class="fa-solid fa-trash-can" aria-hidden="true"></i>削除</button>
      </div>
    </div>
    <h3>予定・記録</h3>
    <form id="detail-plan-form" class="plan-form">
      <input type="date" id="detail-plan-date" value="${todayStr()}" required>
      <select id="detail-plan-meal" aria-label="時間帯">${mealOptionsHtml("")}</select>
      <select id="detail-plan-status">
        <option value="planned">作る予定</option>
        <option value="cooked">作った</option>
      </select>
      <button class="btn btn-primary" type="submit"><i class="fa-solid fa-plus" aria-hidden="true"></i>追加</button>
    </form>
    <h3>履歴</h3>
    ${historyHtml}
  `;
  $("detail-modal").hidden = false;
  resetModalScroll("detail");

  $("detail-edit").addEventListener("click", () => {
    closeModal("detail");
    openForm(recipe);
  });
  $("detail-delete").addEventListener("click", async () => {
    if (
      !confirm(
        `「${recipe.title}」を削除しますか？`,
      )
    )
      return;
    try {
      await apiDeleteRecipe(id);
      closeModal("detail");
      renderAll();
      showStatus("削除しました");
    } catch (err) {
      alert("エラー: " + err.message);
    }
  });
  $("detail-shopping").addEventListener("click", () => openShopping(id));
  bindWantButtons($("detail-body"));
  $("detail-plan-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      await apiSavePlan({
        id: uid(),
        recipeId: id,
        date: $("detail-plan-date").value,
        meal: $("detail-plan-meal").value,
        status: $("detail-plan-status").value,
        memo: "",
      });
      renderAll();
      openDetail(id);
      showStatus("追加しました");
    } catch (err) {
      alert("エラー: " + err.message);
    }
  });
  bindSubToggles($("detail-body"));
  bindPlanButtons($("detail-body"), () => openDetail(id));
}

function bindPlanButtons(root, after) {
  root.querySelectorAll("[data-plan-date]").forEach((el) => {
    el.addEventListener("change", async () => {
      const plan = state.data.plans.find((p) => p.id === el.dataset.planDate);
      if (!plan || !el.value || el.value === plan.date) return;
      try {
        // 同じidで保存するので、モックでもGASでも既存の予定・記録が更新される
        await apiSavePlan({ ...plan, date: el.value });
        // カレンダーで選択中の日付も新しい日付に合わせる
        if (state.selectedDate === plan.date) state.selectedDate = el.value;
        renderAll();
        if (after) after();
        showStatus("変更しました");
      } catch (err) {
        alert("エラー: " + err.message);
        el.value = plan.date;
      }
    });
  });
  root.querySelectorAll("[data-plan-meal]").forEach((el) => {
    el.addEventListener("change", async () => {
      const plan = state.data.plans.find((p) => p.id === el.dataset.planMeal);
      if (!plan || el.value === (plan.meal || "")) return;
      try {
        await apiSavePlan({ ...plan, meal: el.value });
        renderAll();
        if (after) after();
        showStatus("変更しました");
      } catch (err) {
        alert("エラー: " + err.message);
        el.value = plan.meal || "";
      }
    });
  });
  root.querySelectorAll("[data-plan-status]").forEach((el) => {
    el.addEventListener("change", async () => {
      const plan = state.data.plans.find(
        (p) => p.id === el.dataset.planStatus,
      );
      if (!plan || el.value === plan.status) return;
      try {
        await apiSavePlan({ ...plan, status: el.value });
        renderAll();
        if (after) after();
        showStatus("変更しました");
      } catch (err) {
        alert("エラー: " + err.message);
        el.value = plan.status;
      }
    });
  });
  root.querySelectorAll("[data-plan-delete]").forEach((el) => {
    el.addEventListener("click", async () => {
      if (!confirm("この記録を削除しますか？")) return;
      try {
        await apiDeletePlan(el.dataset.planDelete);
        renderAll();
        if (after) after();
      } catch (err) {
        alert("エラー: " + err.message);
      }
    });
  });
}

/* ---------- 登録・編集フォーム ---------- */
function currentFormServings() {
  const sel = $("f-servings");
  const n = sel ? Number(sel.value) : 0;
  return n > 0 ? n : DEFAULT_SERVINGS;
}
// 材料の見出しと分量placeholderを選択中の人前に合わせる
function updateServingsLegend() {
  const n = currentFormServings();
  const legend = $("f-main-legend");
  if (legend) legend.textContent = `材料（${n}人前）`;
  document
    .querySelectorAll("#f-main-rows .ing-amount")
    .forEach((el) => (el.placeholder = `分量（${n}人前）`));
}
function ingredientSelectionAttrs(name) {
  const item = name ? findFoodMasterItem(name, state.data.aliases) : null;
  if (!item) return { confirmed: false, canonical: "", selectedName: "" };
  return {
    confirmed: true,
    canonical: item.canonical,
    selectedName: String(name || "").trim(),
  };
}
function ingredientNameInputHtml(placeholder, name) {
  const selection = ingredientSelectionAttrs(name);
  const unconfirmed = name && !selection.confirmed;
  return `<div class="ingredient-name-combo">
      <input class="ing-name ingredient-name-input${unconfirmed ? " is-unconfirmed" : ""}" type="text" placeholder="${placeholder}" value="${name}" autocomplete="off" role="combobox" aria-autocomplete="list" aria-expanded="false" data-food-confirmed="${selection.confirmed ? "1" : ""}" data-food-canonical="${esc(selection.canonical)}" data-food-selected-name="${esc(selection.selectedName)}" aria-invalid="${unconfirmed ? "true" : "false"}">
      <div class="ingredient-name-suggestions" role="listbox" aria-label="食品マスタの候補" hidden></div>
    </div>`;
}
function ingredientRowHtml(kind, item) {
  const name = esc(item ? item.name : "");
  const amount = esc(item ? item.amount : "");
  const note = esc(item ? item.note || "" : "");
  const idAttr = item && item.id ? ` data-ing-id="${esc(item.id)}"` : "";
  const noteOpen = !!(item && String(item.note || "").trim());
  const noteHtml = `<button class="ingredient-note-btn${noteOpen ? " is-on" : ""}" type="button" aria-expanded="${noteOpen}" aria-label="補足を入力">補足</button>
    <button class="row-remove" type="button" aria-label="行を削除"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button>
    <div class="ingredient-selection-status" hidden></div>
    <div class="ingredient-note-field"${noteOpen ? "" : " hidden"}>
      <input class="ing-note" type="text" placeholder="補足" value="${note}" aria-label="材料の補足">
    </div>`;
  if (kind === "sub") {
    return `<div class="ingredient-row sub" data-row-kind="sub"${idAttr}>
      <select class="sub-for" aria-label="代替する材料"></select>
      ${ingredientNameInputHtml("代替材料名（食品マスタから選択）", name)}
      <input class="ing-amount" type="text" placeholder="分量" value="${amount}">
      ${noteHtml}
    </div>`;
  }
  return `<div class="ingredient-row" data-row-kind="${kind}"${idAttr}>
    ${ingredientNameInputHtml("材料名（食品マスタから選択）", name)}
    <input class="ing-amount" type="text" placeholder="分量（${esc(currentFormServings())}人前）" value="${amount}">
    ${noteHtml}
  </div>`;
}
function setIngredientSelection(input, name, canonical) {
  if (!input) return;
  input.dataset.foodConfirmed = name ? "1" : "";
  input.dataset.foodCanonical = canonical || "";
  input.dataset.foodSelectedName = name || "";
  updateIngredientSelectionState(input);
}
function clearIngredientSelection(input) {
  if (!input) return;
  input.dataset.foodConfirmed = "";
  input.dataset.foodCanonical = "";
  input.dataset.foodSelectedName = "";
  updateIngredientSelectionState(input);
}
function isIngredientSelectionConfirmed(input) {
  return !!(
    input &&
    input.dataset.foodConfirmed === "1" &&
    input.value.trim() &&
    input.value.trim() === input.dataset.foodSelectedName
  );
}
function updateIngredientSelectionState(input) {
  if (!input) return;
  const name = input.value.trim();
  const confirmed = isIngredientSelectionConfirmed(input);
  const unconfirmed = !!name && !confirmed;
  input.classList.toggle("is-unconfirmed", unconfirmed);
  input.setAttribute("aria-invalid", unconfirmed ? "true" : "false");
  const row = input.closest(".ingredient-row");
  const status = row ? row.querySelector(".ingredient-selection-status") : null;
  if (!status) {
    updateUnconfirmedBulkRegisterButton();
    return;
  }
  if (!unconfirmed) {
    status.hidden = true;
    status.innerHTML = "";
    updateUnconfirmedBulkRegisterButton();
    return;
  }
  status.hidden = false;
  status.innerHTML = `<span>未確定：候補から選んでください。</span><button class="btn btn-small ingredient-register-food" type="button">「${esc(name)}」を食品マスタに登録して使う</button>`;
  const button = status.querySelector(".ingredient-register-food");
  if (button) {
    button.addEventListener("pointerdown", (e) => e.stopPropagation());
    button.addEventListener("click", async (e) => {
      e.preventDefault();
      e.stopPropagation();
      await registerFoodForInput(input, button);
    });
  }
  updateUnconfirmedBulkRegisterButton();
}
async function registerFoodForInput(input, button) {
  const name = input ? input.value.trim() : "";
  if (!name) return null;
  if (button) button.disabled = true;
  try {
    const item = await apiRegisterFoodMasterName(name);
    setIngredientSelection(input, name, item ? item.canonical : name);
    closeIngredientNameSuggestions();
    if (input.id === "pantry-input") {
      await addPantryItem();
    } else {
      showStatus(`「${name}」を食品マスタに登録しました`);
      input.focus({ preventScroll: true });
    }
    return item;
  } catch (err) {
    alert("食品マスタへ登録できませんでした。" + friendlyErrorMessage(err));
    return null;
  } finally {
    if (button && button.isConnected) button.disabled = false;
  }
}

let bulkRegisteringUnconfirmed = false;
function unconfirmedFormIngredientEntries() {
  if (typeof document === "undefined") return [];
  return formIngredientEntries().filter((entry) => entry.name && !entry.confirmed);
}
function uniqueIngredientNames(entries) {
  const seen = new Set();
  const names = [];
  (entries || []).forEach((entry) => {
    const name = String(entry.name || "").trim();
    const key = normalizeName(name);
    if (!name || !key || seen.has(key)) return;
    seen.add(key);
    names.push(name);
  });
  return names;
}
// 未確定の材料が複数あるときだけ、一括登録ボタンを出す。
function updateUnconfirmedBulkRegisterButton() {
  if (typeof document === "undefined") return;
  const wrap = $("f-unconfirmed-bulk");
  const button = $("f-register-unconfirmed");
  const message = $("f-unconfirmed-bulk-msg");
  if (!wrap || !button || !message) return;
  const entries = unconfirmedFormIngredientEntries();
  const names = uniqueIngredientNames(entries);
  wrap.hidden = entries.length < 2;
  message.textContent =
    entries.length >= 2 ? `未確定の材料が${entries.length}行あります。` : "";
  button.disabled = bulkRegisteringUnconfirmed;
  button.textContent = bulkRegisteringUnconfirmed
    ? "食品マスタに登録中…"
    : `未確定の材料をすべて食品マスタに登録（${names.length}件）`;
}
async function registerAllUnconfirmedIngredients() {
  if (bulkRegisteringUnconfirmed) return;
  const entries = unconfirmedFormIngredientEntries();
  if (entries.length < 2) {
    updateUnconfirmedBulkRegisterButton();
    return;
  }
  const names = uniqueIngredientNames(entries);
  bulkRegisteringUnconfirmed = true;
  updateUnconfirmedBulkRegisterButton();
  showBusy("食品マスタに登録中…");
  try {
    const result = await apiRegisterFoodMasterNames(names);
    const itemByKey = new Map(
      result.names.map((name, idx) => [normalizeName(name), result.items[idx]]),
    );
    entries.forEach((entry) => {
      if (!entry.input || entry.input.value.trim() !== entry.name) return;
      const item =
        itemByKey.get(normalizeName(entry.name)) ||
        findFoodMasterItem(entry.name, state.data.aliases);
      if (item) setIngredientSelection(entry.input, entry.name, item.canonical);
    });
    closeIngredientNameSuggestions();
    showStatus(
      result.createdNames.length
        ? `${result.createdNames.length}件を食品マスタに登録しました`
        : "未確定の材料をすべて確定しました",
    );
  } catch (err) {
    alert("食品マスタへ登録できませんでした。" + friendlyErrorMessage(err));
  } finally {
    bulkRegisteringUnconfirmed = false;
    hideBusy();
    updateUnconfirmedBulkRegisterButton();
  }
}

function refreshSubForOptions(keepValues) {
  const mains = [...document.querySelectorAll("#f-main-rows .ingredient-row")]
    .map((row, idx) => ({
      idx,
      name: row.querySelector(".ing-name").value.trim(),
    }))
    .filter((m) => m.name);
  document.querySelectorAll("#f-sub-rows .sub-for").forEach((sel, i) => {
    const current =
      keepValues && keepValues[i] !== undefined ? keepValues[i] : sel.value;
    sel.innerHTML =
      '<option value="">どの材料の代替？</option>' +
      mains
        .map((m) => `<option value="${m.idx}">${esc(m.name)}の代替</option>`)
        .join("");
    sel.value = current;
  });
}

// 材料行の追加・削除で、ブラウザのスクロールアンカーや
// フォーカスしたボタンの追従によりモーダルが勝手に動かないよう、
// 操作前のスクロール位置をそのまま保つ。
// （フォームを開くときの初期行追加では使わない。開いた直後は先頭へ戻すため）
function withFormScrollPreserved(fn) {
  const sheet = document.querySelector("#form-modal .modal-sheet");
  if (!sheet) return fn();
  const scrollTop = sheet.scrollTop;
  const result = fn();
  const restore = () => {
    if (sheet.isConnected) sheet.scrollTop = scrollTop;
  };
  restore();
  // レイアウト確定後（キーボードの開閉等で表示領域が変わった直後）にも
  // 位置がずれていたら戻す
  requestAnimationFrame(restore);
  return result;
}

function addIngredientRow(kind, item, subForIndex, options = {}) {
  const doAdd = () => {
    const container = $(
      kind === "main"
        ? "f-main-rows"
        : kind === "sub"
          ? "f-sub-rows"
          : "f-plus-rows",
    );
    container.insertAdjacentHTML("beforeend", ingredientRowHtml(kind, item));
    const row = container.lastElementChild;
    updateIngredientSelectionState(row.querySelector(".ing-name"));
    const noteButton = row.querySelector(".ingredient-note-btn");
    const noteField = row.querySelector(".ingredient-note-field");
    if (noteButton && noteField) {
      noteButton.addEventListener("click", () => {
        const open = noteField.hidden;
        noteField.hidden = !open;
        noteButton.classList.toggle("is-on", open);
        noteButton.setAttribute("aria-expanded", String(open));
        if (open) {
          const noteInput = noteField.querySelector(".ing-note");
          if (noteInput) noteInput.focus({ preventScroll: true });
        }
      });
    }
    row.querySelector(".row-remove").addEventListener("click", (e) => {
      // 削除ボタンにフォーカスが残ると、行が消えた後に
      // ブラウザがフォーカス位置へスクロールし直すことがある
      e.currentTarget.blur();
      withFormScrollPreserved(() => {
        row.remove();
        refreshSubForOptions();
        updateUnconfirmedBulkRegisterButton();
      });
    });
    if (kind === "main") {
      row
        .querySelector(".ing-name")
        .addEventListener("input", () => refreshSubForOptions());
    }
    if (kind === "sub") {
      refreshSubForOptions();
      if (
        subForIndex !== undefined &&
        subForIndex !== null &&
        subForIndex >= 0
      ) {
        row.querySelector(".sub-for").value = String(subForIndex);
      }
    }
    // 新しい行へは自動でフォーカスしない
    // （スマホでキーボードが開いて画面がずれるのを避けるため）
  };
  if (options.preserveScroll) withFormScrollPreserved(doAdd);
  else doAdd();
}

/* ---------- 材料名入力の候補（食品マスタから選択） ---------- */
let ingredientNameActiveInput = null;
let ingredientNameSuggestionItems = [];
let ingredientNameActiveIndex = -1;
let ingredientNameCloseTimer = null;
let ingredientNameSelecting = false;
function ingredientNameSuggestionBox(input) {
  const combo = input && input.closest(".ingredient-name-combo");
  return combo
    ? combo.querySelector(".ingredient-name-suggestions")
    : null;
}
function closeIngredientNameSuggestions() {
  if (ingredientNameCloseTimer) {
    clearTimeout(ingredientNameCloseTimer);
    ingredientNameCloseTimer = null;
  }
  document
    .querySelectorAll(".ingredient-name-suggestions")
    .forEach((box) => {
      box.classList.remove("is-closing");
      box.hidden = true;
      box.innerHTML = "";
    });
  document.querySelectorAll(".ingredient-name-input").forEach((input) => {
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
  });
  ingredientNameActiveInput = null;
  ingredientNameSuggestionItems = [];
  ingredientNameActiveIndex = -1;
}
function setIngredientNameActiveIndex(index) {
  const input = ingredientNameActiveInput;
  const box = ingredientNameSuggestionBox(input);
  if (!input || !box || !ingredientNameSuggestionItems.length) return;
  ingredientNameActiveIndex = Math.max(
    0,
    Math.min(index, ingredientNameSuggestionItems.length - 1),
  );
  box.querySelectorAll(".ingredient-name-option").forEach((el, idx) => {
    const active = idx === ingredientNameActiveIndex;
    el.classList.toggle("is-active", active);
    el.setAttribute("aria-selected", active ? "true" : "false");
    if (active) {
      // scrollIntoViewはモーダル側までスクロールさせることがあるため、
      // 候補リストの中だけをスクロールさせる
      const boxRect = box.getBoundingClientRect();
      const elRect = el.getBoundingClientRect();
      if (elRect.top < boxRect.top)
        box.scrollTop -= boxRect.top - elRect.top;
      else if (elRect.bottom > boxRect.bottom)
        box.scrollTop += elRect.bottom - boxRect.bottom;
    }
  });
  input.setAttribute(
    "aria-activedescendant",
    `ingredient-name-option-${ingredientNameActiveIndex}`,
  );
}
async function selectIngredientNameSuggestion(index, deferClose = false) {
  const input = ingredientNameActiveInput;
  const candidate = ingredientNameSuggestionItems[index];
  if (!input || !candidate) return;
  if (candidate.type === "create") {
    closeIngredientNameSuggestions();
    await registerFoodForInput(input);
    return;
  }
  input.value = candidate.name;
  setIngredientSelection(input, candidate.name, candidate.canonical);
  ingredientNameSelecting = true;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  ingredientNameSelecting = false;
  if (!deferClose) {
    closeIngredientNameSuggestions();
    input.focus({ preventScroll: true });
    return;
  }
  // 親候補と同じく、タップ直後に候補を消すと後続のclickが
  // 下のボタンへ抜けるため、透明な候補を少し残して受け止める。
  const box = ingredientNameSuggestionBox(input);
  ingredientNameActiveIndex = -1;
  input.setAttribute("aria-expanded", "false");
  input.removeAttribute("aria-activedescendant");
  if (box) box.classList.add("is-closing");
  if (ingredientNameCloseTimer) clearTimeout(ingredientNameCloseTimer);
  ingredientNameCloseTimer = setTimeout(
    closeIngredientNameSuggestions,
    400,
  );
  input.focus({ preventScroll: true });
}
function renderIngredientNameSuggestions(input, force = false) {
  const box = ingredientNameSuggestionBox(input);
  if (!input || !box) return;
  if (
    ingredientNameCloseTimer &&
    ingredientNameActiveInput === input &&
    !force
  )
    return;
  if (ingredientNameCloseTimer) {
    clearTimeout(ingredientNameCloseTimer);
    ingredientNameCloseTimer = null;
  }
  if (ingredientNameActiveInput && ingredientNameActiveInput !== input)
    closeIngredientNameSuggestions();
  ingredientNameActiveInput = input;
  box.classList.remove("is-closing");
  ingredientNameSuggestionItems = foodMasterCandidates(
    input.value,
    state.data.aliases,
  );
  const createCandidate = foodMasterCreateCandidate(
    input.value,
    state.data.aliases,
  );
  if (createCandidate) ingredientNameSuggestionItems.push(createCandidate);
  if (ingredientNameActiveIndex >= ingredientNameSuggestionItems.length)
    ingredientNameActiveIndex = -1;
  if (!ingredientNameSuggestionItems.length) {
    box.hidden = true;
    box.innerHTML = "";
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
    return;
  }
  box.innerHTML = ingredientNameSuggestionItems
    .map((candidate, idx) => {
      if (candidate.type === "create") {
        return `<button type="button" class="ingredient-name-option ingredient-name-option-create${idx === ingredientNameActiveIndex ? " is-active" : ""}" id="ingredient-name-option-${idx}" role="option" aria-selected="${idx === ingredientNameActiveIndex}" data-ingredient-name-option="${idx}">
        <span class="ingredient-name-option-main">
          <span class="ingredient-name-option-name">「${esc(candidate.name)}」を食品マスタに登録して使う</span>
          <span class="ingredient-name-option-category">新規登録</span>
        </span>
        <span class="ingredient-name-option-meta">カテゴリ・親は後から食品マスタで編集できます</span>
      </button>`;
      }
      const meta = [];
      if (candidate.category) meta.push(candidate.category);
      if (candidate.parent) meta.push(`親：${candidate.parent}`);
      return `<button type="button" class="ingredient-name-option${idx === ingredientNameActiveIndex ? " is-active" : ""}" id="ingredient-name-option-${idx}" role="option" aria-selected="${idx === ingredientNameActiveIndex}" data-ingredient-name-option="${idx}">
        <span class="ingredient-name-option-main">
          <span class="ingredient-name-option-name">${esc((candidate.names || [candidate.name]).join("＝"))}</span>
          <span class="ingredient-name-option-category">${esc(candidate.category || "未分類")}</span>
        </span>
        ${meta.length ? `<span class="ingredient-name-option-meta">${esc(meta.join("・"))}</span>` : ""}
      </button>`;
    })
    .join("");
  box.hidden = false;
  input.setAttribute("aria-expanded", "true");
  if (ingredientNameActiveIndex >= 0)
    input.setAttribute(
      "aria-activedescendant",
      `ingredient-name-option-${ingredientNameActiveIndex}`,
    );
  else input.removeAttribute("aria-activedescendant");
  box.querySelectorAll("[data-ingredient-name-option]").forEach((el) => {
    const idx = Number(el.dataset.ingredientNameOption);
    el.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      selectIngredientNameSuggestion(idx, true);
    });
    el.addEventListener("pointerup", (e) => {
      e.preventDefault();
      e.stopPropagation();
    });
    el.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
    });
    el.addEventListener("mouseenter", () =>
      setIngredientNameActiveIndex(idx),
    );
  });
}
function bindIngredientNameSuggestions() {
  document.addEventListener("input", (e) => {
    if (ingredientNameSelecting) return;
    const input = e.target.closest(".ingredient-name-input");
    if (!input) return;
    if (input.value.trim() !== (input.dataset.foodSelectedName || ""))
      clearIngredientSelection(input);
    else updateIngredientSelectionState(input);
    ingredientNameActiveIndex = -1;
    renderIngredientNameSuggestions(input, true);
  });
  document.addEventListener("focusin", (e) => {
    const input = e.target.closest(".ingredient-name-input");
    if (
      input &&
      input.value.trim() &&
      !isIngredientSelectionConfirmed(input)
    )
      renderIngredientNameSuggestions(input);
  });
  // 常備食品のEnter追加より先に候補選択を処理するためcaptureで拾う
  document.addEventListener(
    "keydown",
    (e) => {
      const input = e.target.closest(".ingredient-name-input");
      if (!input || e.isComposing) return;
      const box = ingredientNameSuggestionBox(input);
      const open =
        ingredientNameActiveInput === input &&
        box &&
        !box.hidden &&
        !box.classList.contains("is-closing") &&
        ingredientNameSuggestionItems.length;
      if (e.key === "ArrowDown") {
        e.preventDefault();
        e.stopPropagation();
        if (!open) renderIngredientNameSuggestions(input, true);
        setIngredientNameActiveIndex(ingredientNameActiveIndex + 1);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        e.stopPropagation();
        if (!open) renderIngredientNameSuggestions(input, true);
        setIngredientNameActiveIndex(
          ingredientNameActiveIndex < 0
            ? ingredientNameSuggestionItems.length - 1
            : ingredientNameActiveIndex - 1,
        );
      } else if (e.key === "Enter" && open && ingredientNameActiveIndex >= 0) {
        e.preventDefault();
        e.stopPropagation();
        selectIngredientNameSuggestion(ingredientNameActiveIndex);
      } else if (
        e.key === "Enter" &&
        input.value.trim() &&
        !isIngredientSelectionConfirmed(input)
      ) {
        // 未確定のままEnterで保存・追加しない。候補（新規登録含む）を出す。
        // 常備食品で完全一致の候補がある場合だけ、それを選んで追加へ進める。
        e.preventDefault();
        e.stopPropagation();
        renderIngredientNameSuggestions(input, true);
        const exactIndex = ingredientNameSuggestionItems.findIndex(
          (candidate) =>
            candidate.type === "existing" &&
            normalizeName(candidate.name) === normalizeName(input.value),
        );
        if (input.id === "pantry-input" && exactIndex >= 0) {
          selectIngredientNameSuggestion(exactIndex).then(() => {
            if (isIngredientSelectionConfirmed(input)) addPantryItem();
          });
        }
      } else if (e.key === "Escape" && open) {
        e.preventDefault();
        e.stopPropagation();
        closeIngredientNameSuggestions();
      } else if (e.key === "Tab") {
        closeIngredientNameSuggestions();
      }
    },
    true,
  );
  document.addEventListener("pointerdown", (e) => {
    if (!e.target.closest(".ingredient-name-combo"))
      closeIngredientNameSuggestions();
  });
}

function openForm(recipe) {
  $("form-title").textContent = recipe ? "レシピ編集" : "レシピ登録";
  $("f-id").value = recipe ? recipe.id : "";
  $("f-url").value = recipe ? recipe.url || "" : "";
  $("f-title").value = recipe ? recipe.title : "";
  // 写真: dataURL（モックで保存した写真）はURL欄には入れず、選択済み写真として扱う。
  // GAS接続時にそのまま保存すれば、ドライブへアップロードされてURLに置き換わる。
  clearPendingPhoto();
  setPhotoMsg("");
  const existingPhoto = recipe ? recipe.photoUrl || "" : "";
  if (existingPhoto.startsWith("data:")) {
    pendingPhoto = {
      dataUrl: existingPhoto,
      mimeType: "image/jpeg",
      name: "photo.jpg",
      bytes: dataUrlBytes(existingPhoto),
      uploadId: uid(),
      uploadedUrl: "",
    };
    $("f-photo").value = "";
    setPhotoMsg("登録済みの写真");
  } else {
    $("f-photo").value = existingPhoto;
  }
  $("f-type").value = recipe ? recipe.type || "主菜" : "主菜";
  $("f-author").value = recipe ? recipe.author || "" : "";
  // 目安時間: 選択肢に無い既存値（例40分）は一時的な選択肢を足して壊れないようにする
  const timeSel = $("f-time");
  timeSel
    .querySelectorAll("option[data-temp]")
    .forEach((opt) => opt.remove());
  const timeVal = recipe && recipe.timeMin ? Number(recipe.timeMin) : "";
  if (
    timeVal !== "" &&
    !TIME_OPTIONS.some((o) => String(o.value) === String(timeVal))
  ) {
    const opt = document.createElement("option");
    opt.value = String(timeVal);
    opt.textContent = formatTimeMin(timeVal);
    opt.dataset.temp = "1";
    timeSel.appendChild(opt);
  }
  timeSel.value = timeVal === "" ? "" : String(timeVal);
  // 人前: 未設定・旧データは2人前。選択肢に無い既存値は一時的な選択肢を足す
  const servingsSel = $("f-servings");
  servingsSel
    .querySelectorAll("option[data-temp]")
    .forEach((opt) => opt.remove());
  const servingsVal = servingsOf(recipe);
  if (!SERVINGS_OPTIONS.includes(servingsVal)) {
    const opt = document.createElement("option");
    opt.value = String(servingsVal);
    opt.textContent = `${servingsVal}人前`;
    opt.dataset.temp = "1";
    servingsSel.appendChild(opt);
  }
  servingsSel.value = String(servingsVal);
  updateServingsLegend();
  $("f-memo").value = recipe ? recipe.memo || "" : "";
  $("f-meta-msg").textContent = "";
  updatePhotoPreview();

  $("f-tags").innerHTML = RECIPE_TAGS.map((t) => {
    const on = recipe && (recipe.tags || []).includes(t);
    return `<button type="button" class="chip ${on ? "is-on" : ""}" data-form-tag="${esc(t)}">${esc(t)}</button>`;
  }).join("");
  document.querySelectorAll("[data-form-tag]").forEach((el) => {
    el.addEventListener("click", () => el.classList.toggle("is-on"));
  });

  ["f-main-rows", "f-sub-rows", "f-plus-rows"].forEach((id) => {
    $(id).innerHTML = "";
  });
  const ingredients = recipe ? recipe.ingredients || [] : [];
  const mains = ingredients.filter((i) => i.kind === "main");
  const mainIndexById = {};
  mains.forEach((m, idx) => {
    mainIndexById[m.id] = idx;
  });
  if (mains.length) mains.forEach((m) => addIngredientRow("main", m));
  else {
    addIngredientRow("main");
    addIngredientRow("main");
    addIngredientRow("main");
  }
  ingredients
    .filter((i) => i.kind === "sub")
    .forEach((s) => addIngredientRow("sub", s, mainIndexById[s.subForId]));
  ingredients
    .filter((i) => i.kind === "plus")
    .forEach((p) => addIngredientRow("plus", p));
  refreshSubForOptions(
    ingredients
      .filter((i) => i.kind === "sub")
      .map((s) =>
        mainIndexById[s.subForId] !== undefined
          ? String(mainIndexById[s.subForId])
          : "",
      ),
  );
  updateUnconfirmedBulkRegisterButton();
  $("form-modal").hidden = false;
  resetModalScroll("form");
}

function formIngredientEntries() {
  const entries = [];
  document
    .querySelectorAll(
      "#f-main-rows .ingredient-row, #f-sub-rows .ingredient-row, #f-plus-rows .ingredient-row",
    )
    .forEach((row) => {
      const input = row.querySelector(".ing-name");
      entries.push({
        row,
        input,
        name: input ? input.value.trim() : "",
        amount: row.querySelector(".ing-amount")
          ? row.querySelector(".ing-amount").value.trim()
          : "",
        note: row.querySelector(".ing-note")
          ? row.querySelector(".ing-note").value.trim()
          : "",
        confirmed:
          isIngredientSelectionConfirmed(input) &&
          isFoodMasterName(input ? input.value : "", state.data.aliases),
      });
    });
  return entries;
}
function validateFormIngredientSelections() {
  const entries = formIngredientEntries();
  const problem = validateIngredientSelections(entries);
  if (!problem) return null;
  const entry = entries[problem.index];
  return { ...problem, input: entry ? entry.input : null };
}

function collectFormRecipe() {
  const existingId = $("f-id").value;
  const existing = existingId ? recipeById(existingId) : null;
  const mainRows = [
    ...document.querySelectorAll("#f-main-rows .ingredient-row"),
  ];
  const mains = [];
  mainRows.forEach((row) => {
    const name = row.querySelector(".ing-name").value.trim();
    if (!name) {
      mains.push(null);
      return;
    }
    if (!row.dataset.ingId) row.dataset.ingId = uid();
    mains.push({
      id: row.dataset.ingId,
      kind: "main",
      name,
      amount: row.querySelector(".ing-amount").value.trim(),
      note: row.querySelector(".ing-note")
        ? row.querySelector(".ing-note").value.trim()
        : "",
      subForId: "",
    });
  });
  const ingredients = mains.filter(Boolean);
  document.querySelectorAll("#f-sub-rows .ingredient-row").forEach((row) => {
    const name = row.querySelector(".ing-name").value.trim();
    if (!name) return;
    const idx = row.querySelector(".sub-for").value;
    const target = idx !== "" ? mains[Number(idx)] : null;
    if (!row.dataset.ingId) row.dataset.ingId = uid();
    ingredients.push({
      id: row.dataset.ingId,
      kind: "sub",
      name,
      amount: row.querySelector(".ing-amount").value.trim(),
      note: row.querySelector(".ing-note")
        ? row.querySelector(".ing-note").value.trim()
        : "",
      subForId: target ? target.id : "",
    });
  });
  document.querySelectorAll("#f-plus-rows .ingredient-row").forEach((row) => {
    const name = row.querySelector(".ing-name").value.trim();
    if (!name) return;
    if (!row.dataset.ingId) row.dataset.ingId = uid();
    ingredients.push({
      id: row.dataset.ingId,
      kind: "plus",
      name,
      amount: row.querySelector(".ing-amount").value.trim(),
      note: row.querySelector(".ing-note")
        ? row.querySelector(".ing-note").value.trim()
        : "",
      subForId: "",
    });
  });
  // 新規登録でも最初の保存試行でIDをフォームへ固定する。
  // 応答だけ失われて手動で保存し直しても、同じIDの上書きになり重複しない。
  const recipeId = existingId || uid();
  if (!existingId) $("f-id").value = recipeId;
  return {
    id: recipeId,
    title: $("f-title").value.trim(),
    url: $("f-url").value.trim(),
    photoUrl: $("f-photo").value.trim(),
    type: $("f-type").value,
    author: $("f-author").value.trim(),
    timeMin: $("f-time").value ? Number($("f-time").value) : "",
    servings: currentFormServings(),
    tags: [...document.querySelectorAll("[data-form-tag].is-on")].map(
      (el) => el.dataset.formTag,
    ),
    memo: $("f-memo").value.trim(),
    wantToMake: existing ? isWantToMake(existing) : false,
    createdAt: existing ? existing.createdAt || todayStr() : todayStr(),
    ingredients,
  };
}

/* ---------- 写真アップロード ---------- */
const PHOTO_MAX_SIZE = 1000; // 長辺の最大px
const PHOTO_JPEG_QUALITY = 0.82;
// モック（localStorage）保存時の警告しきい値。dataURLの文字数で見る。
const PHOTO_MOCK_WARN_CHARS = 800000;

function dataUrlBytes(dataUrl) {
  const base64 = String(dataUrl || "").split(",")[1] || "";
  return Math.floor((base64.length * 3) / 4);
}
function formatBytes(bytes) {
  if (!bytes) return "0KB";
  if (bytes < 1024 * 1024) return Math.round(bytes / 1024) + "KB";
  return (bytes / (1024 * 1024)).toFixed(1) + "MB";
}

// 画像ファイルを長辺1000px・JPEGに縮小してdataURLにする。
// EXIFの回転情報は createImageBitmap の imageOrientation: "from-image" で反映する。
// 対応していないブラウザでは通常の読み込みに落とす（その場合は横向きになることがある）。
async function resizeImageFile(file) {
  if (!file || !String(file.type || "").startsWith("image/"))
    throw new Error("画像ファイルを選んでください");
  let bitmap = null;
  let objectUrl = "";
  try {
    if (typeof createImageBitmap === "function") {
      try {
        bitmap = await createImageBitmap(file, {
          imageOrientation: "from-image",
        });
      } catch (_) {
        bitmap = await createImageBitmap(file);
      }
    } else {
      objectUrl = URL.createObjectURL(file);
      bitmap = await new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error("画像を読み込めませんでした"));
        img.src = objectUrl;
      });
    }
    const srcW = bitmap.width || bitmap.naturalWidth;
    const srcH = bitmap.height || bitmap.naturalHeight;
    if (!srcW || !srcH) throw new Error("画像の大きさが取得できませんでした");
    const scale = Math.min(1, PHOTO_MAX_SIZE / Math.max(srcW, srcH));
    const width = Math.max(1, Math.round(srcW * scale));
    const height = Math.max(1, Math.round(srcH * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    // PNG等の透明部分がJPEGで黒くならないよう白で塗る
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(bitmap, 0, 0, width, height);
    const dataUrl = canvas.toDataURL("image/jpeg", PHOTO_JPEG_QUALITY);
    return {
      dataUrl,
      mimeType: "image/jpeg",
      name: file.name || "photo.jpg",
      width,
      height,
      bytes: dataUrlBytes(dataUrl),
    };
  } finally {
    if (bitmap && typeof bitmap.close === "function") bitmap.close();
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }
}

function setPhotoMsg(msg) {
  const el = $("f-photo-msg");
  if (el) el.textContent = msg || "";
}
function clearPendingPhoto() {
  pendingPhoto = null;
  const fileInput = $("f-photo-file");
  if (fileInput) fileInput.value = "";
}
function updatePhotoPreview() {
  const url = $("f-photo").value.trim();
  const src = pendingPhoto ? pendingPhoto.dataUrl : url;
  const img = $("f-photo-preview");
  if (src) {
    img.src = src;
    img.hidden = false;
  } else {
    img.hidden = true;
    img.removeAttribute("src");
  }
  const removeBtn = $("f-photo-remove");
  if (removeBtn) removeBtn.hidden = !src;
}

// ファイル選択・貼り付けのどちらでも、縮小して選択済み写真にする。
// 読み込めなかった場合は、前に付けていた写真をそのまま残す。
async function acceptPhotoFile(file) {
  if (!file) return false;
  setPhotoMsg("読み込み中…");
  try {
    const photo = await resizeImageFile(file);
    photo.uploadId = uid();
    photo.uploadedUrl = "";
    pendingPhoto = photo;
    $("f-photo").value = "";
    updatePhotoPreview();
    let msg = `写真を付けました（約${formatBytes(photo.bytes)}）。`;
    if (state.isMock && photo.dataUrl.length > PHOTO_MOCK_WARN_CHARS) {
      msg += " 容量を圧迫する可能性があります。";
    }
    setPhotoMsg(msg);
    return true;
  } catch (err) {
    updatePhotoPreview();
    setPhotoMsg("読み込めませんでした: " + err.message);
    return false;
  }
}

// 貼り付けイベントのデータから画像ファイルを取り出す。画像が無ければ null
// （テキストの貼り付けはそのまま通常通り行われる）。
function imageFileFromClipboardData(data) {
  if (!data) return null;
  const files = data.files ? Array.from(data.files) : [];
  const fromFiles = files.find((f) => String(f.type || "").startsWith("image/"));
  if (fromFiles) return fromFiles;
  const items = data.items ? Array.from(data.items) : [];
  for (const item of items) {
    if (item.kind === "file" && String(item.type || "").startsWith("image/")) {
      const file = item.getAsFile();
      if (file) return file;
    }
  }
  return null;
}

// 「貼り付け」ボタン: クリップボードから画像を読み取る。
// 権限が無い・画像が無いブラウザでは、その旨を出して通常の貼り付けに誘導する。
async function pastePhotoFromClipboard() {
  if (!navigator.clipboard || typeof navigator.clipboard.read !== "function") {
    setPhotoMsg(
      "このブラウザでは貼り付けボタンが使えません。画像をコピーして長押し／Ctrl+Vで貼り付けてください。",
    );
    return;
  }
  setPhotoMsg("読み込み中…");
  try {
    const items = await navigator.clipboard.read();
    for (const item of items) {
      const type = (item.types || []).find((t) => t.startsWith("image/"));
      if (!type) continue;
      const blob = await item.getType(type);
      const ext = (blob.type || type).split("/")[1] || "png";
      const file =
        typeof File === "function"
          ? new File([blob], `pasted-photo.${ext}`, {
              type: blob.type || type,
            })
          : blob;
      await acceptPhotoFile(file);
      return;
    }
    setPhotoMsg("クリップボードに画像がありません。先に画像をコピーしてください。");
  } catch (_) {
    setPhotoMsg(
      "貼り付けできませんでした。画像をコピーして長押し／Ctrl+Vで貼り付けるか、写真を選んでください。",
    );
  }
}

// 選んだ写真をGASへ送ってドライブに保存し、表示用URLを受け取る。
// 失敗したら例外を投げ、呼び出し側でレシピ保存自体を止める。
async function apiUploadPhoto(photo, onRetry) {
  assertEnvWritable();
  // レシピ保存だけ失敗して保存し直す場合は、アップロード済みURLを再利用する。
  if (photo.uploadedUrl) return photo.uploadedUrl;
  const base64 = String(photo.dataUrl || "").split(",")[1] || "";
  if (!base64) throw new Error("写真データがありません");
  if (!photo.uploadId) photo.uploadId = uid();
  const res = await gasPostWithLockRetry(
    "uploadPhoto",
    {
      base64,
      mimeType: photo.mimeType || "image/jpeg",
      fileName: photo.name || "photo.jpg",
      // 同じuploadIdで再送すると、GAS側は同じ名前の既存ファイルを再利用する。
      // 応答だけ失われた場合でもドライブの重複ファイルが増えにくい。
      uploadId: photo.uploadId,
    },
    onRetry,
    { timeoutMs: 90000 },
  );
  const url = res.photoUrl || res.url || "";
  if (!url) throw new Error("写真のURLが取得できませんでした");
  photo.uploadedUrl = url;
  return url;
}

/* ---------- 常備食品 ---------- */
// レシピの材料が、常備食品でどれだけ揃うかを計算する
// （サブ材料での代用も「揃っている」扱い。＋α材料は含めない）
function calcMissing(recipe, pantryItems) {
  const ingredients = recipe.ingredients || [];
  const mains = ingredients.filter((i) => i.kind === "main");
  const subs = ingredients.filter((i) => i.kind === "sub");
  // 常備側は材料名そのもの（旧照合名があれば追加キー）で比べる。
  // 食品マスタ・括弧書きの処理は namesMatch 側で行う。
  const items = pantryItems || [];
  const missing = [];
  let matched = 0;
  mains.forEach((main) => {
    const okMain = items.some((item) => pantryItemMatchType(item, main.name));
    const okSub = subs
      .filter((sub) => sub.subForId === main.id)
      .some((sub) => items.some((item) => pantryItemMatchType(item, sub.name)));
    if (okMain || okSub) matched += 1;
    else missing.push(main);
  });
  return { total: mains.length, matched, missing };
}

function pantryResultHtml({ recipe, total, matched, missing }) {
  return `
    <div class="pantry-result" data-pantry-recipe="${esc(recipe.id)}">
      <div class="head">
        <strong>${esc(recipe.title)}</strong>
        ${
          missing.length === 0
            ? `<span class="badge-ok"><i class="fa-solid fa-basket-shopping" aria-hidden="true"></i>${ARUMONO_LABEL}</span>`
            : `<span class="badge-missing">あと${missing.length}つ</span>`
        }
      </div>
      <div class="muted">${esc(recipe.type || "")}・${servingsOf(recipe)}人前${formatTimeMin(recipe.timeMin) ? `・${formatTimeMin(recipe.timeMin)}` : ""}・材料 ${matched}/${total}</div>
      ${missing.length ? `<div class="muted">不足：${missing.map((m) => esc(m.name)).join("、")}</div>` : ""}
    </div>`;
}

// 常備食品だけで判定した結果を「ありものでOK」と「あと少し」（不足1〜2件）に分けて出す。
// 常備食品の登録・削除のたびに renderAll 経由でここも再描画される。
function renderPantryResults() {
  const box = $("pantry-results");
  if (!box) return;
  const pantry = state.data.pantry || [];
  if (!pantry.length) {
    box.innerHTML =
      '<p class="empty">常備食品を登録してください。</p>';
    return;
  }
  const results = state.data.recipes
    .map((r) => ({ recipe: r, ...calcMissing(r, pantry) }))
    .filter((r) => r.total > 0);
  const byTimeThenTitle = (a, b) =>
    (Number(a.recipe.timeMin) || 9999) - (Number(b.recipe.timeMin) || 9999) ||
    String(a.recipe.title || "").localeCompare(String(b.recipe.title || ""));
  const okList = results
    .filter((r) => r.missing.length === 0)
    .sort(byTimeThenTitle);
  const nearList = results
    .filter((r) => r.missing.length >= 1 && r.missing.length <= 2)
    .sort(
      (a, b) =>
        a.missing.length - b.missing.length ||
        b.matched - a.matched ||
        byTimeThenTitle(a, b),
    );
  box.innerHTML = `
    <h2 class="pantry-results-title">${ARUMONO_LABEL}（${okList.length}件）</h2>
    ${
      okList.length
        ? okList.map(pantryResultHtml).join("")
        : '<p class="empty">ありません。</p>'
    }
    <h2 class="pantry-results-title">あと少し（${nearList.length}件）</h2>
    ${
      nearList.length
        ? nearList.map(pantryResultHtml).join("")
        : '<p class="empty">ありません。</p>'
    }`;
  box.querySelectorAll("[data-pantry-recipe]").forEach((el) => {
    el.addEventListener("click", () => openDetail(el.dataset.pantryRecipe));
  });
}

/* ---------- カレンダー ---------- */
// スマホ幅では月表示が小さすぎるため週表示にする
const CAL_WEEK_QUERY = "(max-width: 640px)";
function isWeekCalendar() {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia(CAL_WEEK_QUERY).matches
  );
}
// その日を含む週の月曜日（月曜始まり）
function weekStartOf(date) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d;
}
function addDays(date, days) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  d.setDate(d.getDate() + days);
  return d;
}
function weekTitle(start) {
  const end = addDays(start, 6);
  const y = start.getFullYear();
  const m = start.getMonth() + 1;
  const d = start.getDate();
  if (end.getFullYear() !== y)
    return `${y}年${m}月${d}日〜${end.getFullYear()}年${end.getMonth() + 1}月${end.getDate()}日`;
  if (end.getMonth() + 1 !== m)
    return `${y}年${m}月${d}日〜${end.getMonth() + 1}月${end.getDate()}日`;
  return `${y}年${m}月${d}日〜${end.getDate()}日`;
}
function monthValue(year, monthIndex) {
  return `${year}-${String(monthIndex + 1).padStart(2, "0")}`;
}
function parseMonthValue(value) {
  const match = /^(\d{4})-(\d{2})$/.exec(String(value || ""));
  if (!match) return null;
  const year = Number(match[1]);
  const monthIndex = Number(match[2]) - 1;
  if (monthIndex < 0 || monthIndex > 11) return null;
  return { year, monthIndex };
}
function parseDateValue(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ""));
  if (!match) return null;
  const date = new Date(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]),
  );
  return toDateStr(date) === value ? date : null;
}
// 年プルダウンの選択肢。現在を中心に前後数年分を用意し、
// 表示中・基準日・予定／記録データが範囲外ならその分だけ広げる。
function calendarYearOptions({
  now = new Date(),
  displayYear,
  cursorYear,
  plans = [],
} = {}) {
  const years = [now.getFullYear() - 2, now.getFullYear() + 3];
  if (Number.isInteger(displayYear)) years.push(displayYear - 1, displayYear + 1);
  if (Number.isInteger(cursorYear)) years.push(cursorYear);
  (plans || []).forEach((plan) => {
    const date = parseDateValue(plan && plan.date);
    if (date) years.push(date.getFullYear());
  });
  const minYear = Math.min(...years);
  const maxYear = Math.max(...years);
  const options = [];
  for (let y = minYear; y <= maxYear; y += 1) options.push(y);
  return options;
}
function weekRangeLabel(start, selectedYear, selectedMonthIndex) {
  const end = addDays(start, 6);
  const startInSelectedMonth =
    start.getFullYear() === selectedYear &&
    start.getMonth() === selectedMonthIndex;
  const endInSelectedMonth =
    end.getFullYear() === selectedYear && end.getMonth() === selectedMonthIndex;
  if (startInSelectedMonth && endInSelectedMonth) {
    return `${start.getDate()}日〜${end.getDate()}日`;
  }
  if (start.getFullYear() !== end.getFullYear()) {
    const startYear =
      start.getFullYear() === selectedYear ? "" : `${start.getFullYear()}年`;
    const endYear =
      end.getFullYear() === selectedYear ? "" : `${end.getFullYear()}年`;
    return `${startYear}${start.getMonth() + 1}月${start.getDate()}日〜${endYear}${end.getMonth() + 1}月${end.getDate()}日`;
  }
  return `${start.getMonth() + 1}月${start.getDate()}日〜${end.getMonth() + 1}月${end.getDate()}日`;
}
// 選択中の月に少しかかる週も含め、月曜始まりの週をすべて列挙する
function weeksForMonth(year, monthIndex) {
  const first = new Date(year, monthIndex, 1);
  const last = new Date(year, monthIndex + 1, 0);
  const weeks = [];
  for (
    let start = weekStartOf(first);
    start <= last;
    start = addDays(start, 7)
  ) {
    weeks.push({
      start,
      end: addDays(start, 6),
      value: toDateStr(start),
      label: weekRangeLabel(start, year, monthIndex),
    });
  }
  return weeks;
}
function calendarDisplayMonth() {
  return (
    parseMonthValue(state.calPeriodMonth) || {
      year: state.calCursor.getFullYear(),
      monthIndex: state.calCursor.getMonth(),
    }
  );
}
function renderCalendarPeriodControls(week, year, monthIndex, weekStart) {
  const yearSelect = $("cal-year-select");
  const monthSelect = $("cal-month-select");
  const weekSelect = $("cal-week-select");
  if (!yearSelect || !monthSelect || !weekSelect) return;

  yearSelect.innerHTML = calendarYearOptions({
    displayYear: year,
    cursorYear: state.calCursor.getFullYear(),
    plans: state.data.plans,
  })
    .map((y) => `<option value="${y}">${y}</option>`)
    .join("");
  yearSelect.value = String(year);

  monthSelect.innerHTML = Array.from({ length: 12 }, (_, i) => i + 1)
    .map((m) => `<option value="${m}">${m}</option>`)
    .join("");
  monthSelect.value = String(monthIndex + 1);

  weekSelect.hidden = !week;
  if (week) {
    weekSelect.innerHTML = weeksForMonth(year, monthIndex)
      .map(
        (option) =>
          `<option value="${option.value}">${esc(option.label)}</option>`,
      )
      .join("");
    weekSelect.value = toDateStr(weekStart);
  }
}
function selectCalendarYearMonth() {
  const year = Number($("cal-year-select").value);
  const month = Number($("cal-month-select").value);
  if (!Number.isInteger(year) || month < 1 || month > 12) return;
  selectCalendarMonth(monthValue(year, month - 1));
}
function selectCalendarMonth(value) {
  const selected = parseMonthValue(value);
  if (!selected) return;
  state.calPeriodMonth = monthValue(selected.year, selected.monthIndex);
  // 週表示ではその月の最初の週（前月からまたぐ週を含む）を表示する
  state.calCursor = new Date(selected.year, selected.monthIndex, 1);
  renderCalendar();
}
function selectCalendarWeek(value) {
  const selected = parseDateValue(value);
  if (!selected) return;
  state.calCursor = weekStartOf(selected);
  // calPeriodMonthは保持し、月をまたぐ週でも選択中の年月表示を変えない
  renderCalendar();
}
// 前へ／次へ。週表示では1週間、月表示では1か月動かす
function moveCalendar(step) {
  if (!state.calCursor) state.calCursor = new Date();
  if (isWeekCalendar()) {
    state.calCursor = addDays(weekStartOf(state.calCursor), step * 7);
  } else {
    // 週表示から切り替わった直後は基準日が前月の週の月曜日の場合があるため、
    // 表示中の年月を基準に前月／翌月へ移動する
    const display = calendarDisplayMonth();
    state.calCursor = new Date(display.year, display.monthIndex + step, 1);
    state.calPeriodMonth = monthValue(
      state.calCursor.getFullYear(),
      state.calCursor.getMonth(),
    );
  }
  renderCalendar();
}
function renderCalendar() {
  if (!state.calCursor) {
    state.calCursor = new Date();
  }
  const week = isWeekCalendar();
  let display = calendarDisplayMonth();
  const weekStart = weekStartOf(state.calCursor);
  if (week) {
    const monthStart = new Date(display.year, display.monthIndex, 1);
    const monthEnd = new Date(display.year, display.monthIndex + 1, 0);
    const weekEnd = addDays(weekStart, 6);
    // 前週／翌週で選択中の月にかからなくなったら、表示月を週の月曜日の月に合わせる
    if (weekEnd < monthStart || weekStart > monthEnd) {
      display = {
        year: weekStart.getFullYear(),
        monthIndex: weekStart.getMonth(),
      };
    }
  }
  const year = display.year;
  const month = display.monthIndex;
  state.calPeriodMonth = monthValue(year, month);

  const first = new Date(year, month, 1);
  const start = week
    ? weekStart
    : new Date(year, month, 1 - ((first.getDay() + 6) % 7));
  const dayCount = week ? 7 : 42;
  renderCalendarPeriodControls(week, year, month, start);
  $("cal-prev").innerHTML = `<i class="fa-solid fa-chevron-left" aria-hidden="true"></i>${week ? "前週" : "前月"}`;
  $("cal-next").innerHTML = `${week ? "翌週" : "翌月"}<i class="fa-solid fa-chevron-right" aria-hidden="true"></i>`;

  const plansByDate = {};
  state.data.plans.forEach((p) => {
    (plansByDate[p.date] = plansByDate[p.date] || []).push(p);
  });

  const dowLabels = ["月", "火", "水", "木", "金", "土", "日"];
  // 週表示は1日1行のリスト形式なので、曜日の見出し行は出さない
  let html = week
    ? ""
    : dowLabels.map((d) => `<div class="cal-dow">${d}</div>`).join("");
  for (let i = 0; i < dayCount; i += 1) {
    const d = new Date(
      start.getFullYear(),
      start.getMonth(),
      start.getDate() + i,
    );
    const dateStr = toDateStr(d);
    const entries = sortPlans(plansByDate[dateStr] || [])
      .map((p) => {
        const recipe = recipeById(p.recipeId);
        const label = `${p.meal ? p.meal + " " : ""}${recipe ? recipe.title : "(削除済み)"}`;
        return `<span class="cal-entry ${p.status}">${esc(label)}</span>`;
      })
      .join("");
    const classes = ["cal-cell"];
    if (!week && d.getMonth() !== month) classes.push("other-month");
    if (dateStr === todayStr()) classes.push("today");
    if (dateStr === state.selectedDate) classes.push("selected");
    if (week) {
      html += `<button type="button" class="${classes.join(" ")}" data-cal-date="${dateStr}" aria-label="${formatDateJa(dateStr)}（${dowLabels[i]}）">
      <span class="cal-week-label"><span class="cal-week-dow">${dowLabels[i]}</span><span class="cal-week-num">${d.getDate()}</span></span><span class="cal-week-entries">${entries}</span>
    </button>`;
    } else {
      html += `<button type="button" class="${classes.join(" ")}" data-cal-date="${dateStr}">
      <span class="cal-day-num">${d.getDate()}</span>${entries}
    </button>`;
    }
  }
  const grid = $("calendar-grid");
  grid.classList.toggle("is-week", week);
  grid.innerHTML = html;
  document.querySelectorAll("[data-cal-date]").forEach((el) => {
    el.addEventListener("click", () => {
      state.selectedDate = el.dataset.calDate;
      renderCalendar();
      renderDayPanel();
      $("day-panel").scrollIntoView({ behavior: "smooth", block: "start" });
    });
  });
  renderDayPanel();
}

function renderDayPanel() {
  const panel = $("day-panel");
  if (!state.selectedDate) {
    panel.hidden = true;
    return;
  }
  panel.hidden = false;
  $("day-title").textContent = formatDateJa(state.selectedDate);
  const entries = sortPlans(
    state.data.plans.filter((p) => p.date === state.selectedDate),
  );
  $("day-entries").innerHTML = entries.length
    ? entries
        .map((p) => {
          const recipe = recipeById(p.recipeId);
          return `<div class="day-entry day-panel-entry">
        <strong class="day-entry-title">${esc(recipe ? recipe.title : "(削除済み)")}</strong>
        <select class="plan-status-select day-entry-status-select" data-plan-status="${esc(p.id)}" aria-label="作る予定／作ったを変更">${planStatusOptionsHtml(p.status)}</select>
        <span class="day-entry-break" aria-hidden="true"></span>
        <input class="plan-date-input" type="date" value="${esc(p.date)}" data-plan-date="${esc(p.id)}" aria-label="日付を変更">
        <select class="plan-meal-select" data-plan-meal="${esc(p.id)}" aria-label="時間帯を変更">${mealOptionsHtml(p.meal || "")}</select>
        <span class="day-entry-break-mobile" aria-hidden="true"></span>
        ${recipe ? `<button class="btn btn-small day-entry-detail" type="button" data-day-detail="${esc(recipe.id)}"><i class="fa-solid fa-book-open" aria-hidden="true"></i>詳細</button>` : ""}
        ${recipe && p.status === "planned" ? `<button class="btn btn-small day-entry-shopping" type="button" data-day-shopping="${esc(recipe.id)}"><i class="fa-solid fa-cart-shopping" aria-hidden="true"></i>買い物へ</button>` : ""}
        <button class="btn btn-small btn-danger day-entry-delete" type="button" data-plan-delete="${esc(p.id)}"><i class="fa-solid fa-trash-can" aria-hidden="true"></i>削除</button>
      </div>`;
        })
        .join("")
    : '<p class="muted">この日の予定・記録はありません。</p>';
  $("day-entries")
    .querySelectorAll("[data-day-detail]")
    .forEach((el) => {
      el.addEventListener("click", () => openDetail(el.dataset.dayDetail));
    });
  $("day-entries")
    .querySelectorAll("[data-day-shopping]")
    .forEach((el) => {
      el.addEventListener("click", () => openShopping(el.dataset.dayShopping));
    });
  bindPlanButtons($("day-entries"), null);
}

/* ---------- shopping-memo連携 ---------- */
// shopping-memoは「フォルダ > メモ（買い物カード1枚）> アイテム」の構造で、
// 一覧カードの名前と重要度はメモ内の先頭アイテムで決まる。そのため材料は
// 1件ごとにメモを作って送る（レシピ名と区分はメモ欄に入れる）。
// 区分はアイテム名に付けず、必須→代替→＋αの順に送る。
const SHOPPING_KIND_ORDER = { main: 0, sub: 1, plus: 2 };
function shoppingKindLabel(kind, subForName) {
  if (kind === "sub") return subForName ? `代替：${subForName}` : "代替";
  if (kind === "plus") return "＋α";
  return "必須";
}
function shoppingDefaultPriority(kind) {
  if (kind === "sub") return "中";
  if (kind === "plus") return "低";
  return "高";
}
function shoppingItemName(ing) {
  return ing.amount ? `${ing.name} ${ing.amount}` : `${ing.name}`;
}
function shoppingPriorityOptionsHtml(selected) {
  return ["高", "中", "低"]
    .map(
      (p) =>
        `<option value="${p}"${p === selected ? " selected" : ""}>${p}</option>`,
    )
    .join("");
}
function sortByShoppingKind(list, getKind) {
  return list
    .map((item, i) => ({ item, i }))
    .sort(
      (a, b) =>
        (SHOPPING_KIND_ORDER[getKind(a.item)] ?? 0) -
          (SHOPPING_KIND_ORDER[getKind(b.item)] ?? 0) || a.i - b.i,
    )
    .map((x) => x.item);
}

// 送信ボタンの文言。開発環境では名前に「テスト」を含むフォルダ宛てだけ
// 実送信できるため、選んでいるフォルダで文言を変える。
function shoppingSendButtonLabel(folderName) {
  if (state.isMock) return "プレビュー";
  if (state.env === "dev")
    return isTestFolderName(folderName)
      ? "テストへ送信"
      : "プレビュー";
  return "送信";
}

async function openShopping(recipeId) {
  const recipe = recipeById(recipeId);
  if (!recipe) return;
  state.shoppingRecipeId = recipeId;
  const body = $("shopping-body");
  body.innerHTML = '<p class="muted">取得中…</p>';
  $("shopping-modal").hidden = false;
  resetModalScroll("shopping");

  let folders = [];
  let folderNote = "";
  if (state.isMock) {
    folders = await loadShoppingFolders();
    folderNote = "サンプルフォルダです。";
  } else {
    try {
      folders = await loadShoppingFolders();
      if (!folders.length)
        folderNote =
          "フォルダを取得できません。SHOPPING_GAS_URLを確認してください。";
    } catch (err) {
      folderNote = "取得エラー: " + err.message;
    }
  }

  const ingredients = recipe.ingredients || [];
  const mainById = {};
  ingredients
    .filter((i) => i.kind === "main")
    .forEach((i) => {
      mainById[i.id] = i;
    });
  const ordered = sortByShoppingKind(
    ingredients.map((ing, idx) => ({ ing, idx })),
    (x) => x.ing.kind,
  );
  const itemsHtml = ordered
    .map(({ ing: i, idx }) => {
      const inPantry = isPantryIngredient(i.name);
      const checked = i.kind === "main" && !inPantry ? "checked" : "";
      const subForName =
        i.kind === "sub" && mainById[i.subForId] ? mainById[i.subForId].name : "";
      return `<div class="shopping-item">
      <input type="checkbox" data-shopping-item="${idx}" ${checked} aria-label="${esc(i.name)}を送る">
      <span class="grow">${esc(shoppingItemName(i))}${i.note ? `<span class="shopping-note">補足：${esc(i.note)}</span>` : ""}</span>
      <span class="kind">${esc(shoppingKindLabel(i.kind, subForName))}</span>
      ${inPantry ? '<span class="kind">常備</span>' : ""}
      <select data-shopping-priority="${idx}" aria-label="${esc(i.name)}の重要度">${shoppingPriorityOptionsHtml(shoppingDefaultPriority(i.kind))}</select>
    </div>`;
    })
    .join("");

  body.innerHTML = `
    <p><strong>${esc(recipe.title)}</strong>（${servingsOf(recipe)}人前）<br><span class="muted">常備・代替・＋αは初期オフ。</span></p>
    ${state.envMismatch ? `<p class="env-warning">${esc(envMismatchMessage())}</p>` : ""}
    ${state.env === "dev" && !state.isMock ? '<p class="status-msg">開発では「テスト」フォルダのみ送信可。</p>' : ""}
    ${folderNote ? `<p class="muted">${esc(folderNote)}</p>` : ""}
    <label class="field">送り先
      <select id="shopping-folder">
        ${folders.map((f) => `<option value="${esc(f.folderId)}">${esc(f.name)}</option>`).join("")}
      </select>
    </label>
    <label class="field">レシピ名
      <input id="shopping-title" type="text" value="${esc(recipe.title)}">
    </label>
    <div>${itemsHtml || '<p class="muted">材料がありません。</p>'}</div>
    <div class="btn-row">
      <button class="btn btn-primary" type="button" id="shopping-send"><i class="fa-solid fa-cart-shopping" aria-hidden="true"></i><span id="shopping-send-label">${esc(shoppingSendButtonLabel(folders.length ? folders[0].name : ""))}</span></button>
      <button class="btn" type="button" data-close="shopping"><i class="fa-solid fa-xmark" aria-hidden="true"></i>キャンセル</button>
    </div>
    <div id="shopping-result"></div>
  `;
  bindCloseButtons(body);
  $("shopping-send").addEventListener("click", () => sendShopping(false));
  const folderSelect = $("shopping-folder");
  if (folderSelect) {
    folderSelect.addEventListener("change", () => {
      const label = $("shopping-send-label");
      if (label)
        label.textContent = shoppingSendButtonLabel(
          folderSelect.selectedOptions[0]
            ? folderSelect.selectedOptions[0].textContent
            : "",
        );
    });
  }
}

async function sendShopping(force) {
  const recipe = recipeById(state.shoppingRecipeId);
  if (!recipe) return;
  try {
    assertEnvWritable();
  } catch (err) {
    const result = $("shopping-result");
    if (result)
      result.innerHTML = `<p class="status-msg">送信エラー: ${esc(err.message)}</p>`;
    return;
  }
  const ingredients = recipe.ingredients || [];
  const mainById = {};
  ingredients
    .filter((i) => i.kind === "main")
    .forEach((i) => {
      mainById[i.id] = i;
    });
  const checkedEntries = [
    ...document.querySelectorAll("[data-shopping-item]:checked"),
  ].map((el) => {
    const idx = Number(el.dataset.shoppingItem);
    const prioritySelect = document.querySelector(
      `[data-shopping-priority="${idx}"]`,
    );
    return {
      ing: ingredients[idx],
      priority: prioritySelect ? prioritySelect.value : "",
    };
  });
  const items = sortByShoppingKind(checkedEntries, (x) => x.ing.kind).map(
    ({ ing, priority }) => {
      const subForName =
        ing.kind === "sub" && mainById[ing.subForId]
          ? mainById[ing.subForId].name
          : "";
      return {
        itemName: shoppingItemName(ing),
        name: ing.name,
        amount: ing.amount || "",
        kind: ing.kind,
        subForName,
        priority: priority || shoppingDefaultPriority(ing.kind),
        memo:
          (ing.kind === "main"
            ? "必須材料"
            : ing.kind === "sub"
              ? subForName
                ? `${subForName}の代替`
                : "サブ材料"
              : "＋α材料") +
          (ing.note ? `／補足：${ing.note}` : ""),
      };
    },
  );
  const folderSelect = $("shopping-folder");
  const payload = {
    folderId: folderSelect ? folderSelect.value : "",
    folderName:
      folderSelect && folderSelect.selectedOptions[0]
        ? folderSelect.selectedOptions[0].textContent
        : "",
    title: $("shopping-title").value.trim() || recipe.title,
    items,
    force: !!force,
  };
  const result = $("shopping-result");
  if (!items.length) {
    result.innerHTML = '<p class="muted">材料を選んでください。</p>';
    return;
  }

  // サンプルモードでは実送信しない（プレビューのみ）。
  // 開発環境では、名前に「テスト」を含むフォルダ宛てだけ実送信を許可し、
  // それ以外は止めてエラーとプレビューを表示する（GAS側でも同じガード）。
  const devGuard =
    !state.isMock &&
    state.env === "dev" &&
    !isTestFolderName(payload.folderName);
  if (state.isMock || devGuard) {
    result.innerHTML = `${
      devGuard
        ? `<p class="status-msg">開発では「テスト」フォルダのみ送信可。プレビューを表示します。</p>`
        : ""
    }<h3>プレビュー（未送信）</h3>
      <pre class="preview">${esc(
        `送り先: ${payload.folderName || "(未選択)"}\nレシピ: ${payload.title}\n` +
          items
            .map(
              (i) =>
                `・${i.itemName}（${shoppingKindLabel(i.kind, i.subForName)}・${i.priority}）`,
            )
            .join("\n"),
      )}</pre>`;
    return;
  }
  result.innerHTML = '<p class="muted">送信中…</p>';
  const sendBtn = $("shopping-send");
  if (sendBtn) sendBtn.disabled = true;
  showBusy("送信中…");
  try {
    const res = await gasPost("sendToShopping", payload);
    if (res.duplicate) {
      result.innerHTML = `<p class="status-msg">既に送信済みです。</p>
        <div class="btn-row"><button class="btn btn-primary" type="button" id="shopping-force"><i class="fa-solid fa-plus" aria-hidden="true"></i>新しく作る</button></div>`;
      $("shopping-force").addEventListener("click", () => sendShopping(true));
      return;
    }
    if (res.preview) {
      result.innerHTML =
        '<p class="status-msg">開発環境のため未送信です。「テスト」フォルダを選んでください。</p>';
      return;
    }
    result.innerHTML = `<p class="status-msg">送信しました（${esc(res.itemCount != null ? res.itemCount : items.length)}件）。</p>`;
  } catch (err) {
    result.innerHTML = `<p class="status-msg">送信エラー: ${esc(err.message)}</p>`;
  } finally {
    hideBusy();
    if (sendBtn) sendBtn.disabled = false;
  }
}

/* ---------- モーダル・画面切り替え ---------- */
function closeModal(name) {
  $(name + "-modal").hidden = true;
  // 次に開いたときに前回の位置が見えないよう、閉じるときにも先頭へ戻す
  const sheet = modalSheet(name);
  if (sheet) sheet.scrollTop = 0;
  updateModalBackToTopVisibility(name);
  updateBackToTopVisibility();
}
function bindCloseButtons(root) {
  (root || document).querySelectorAll("[data-close]").forEach((el) => {
    el.addEventListener("click", () => closeModal(el.dataset.close));
  });
}
// 登録・編集モーダルと買い物送信モーダルは、入力・チェック途中を
// 失わないよう背景クリック（data-closeを付けていない）とEscキーでは
// 閉じない。閉じるのは×ボタンとキャンセルボタンだけ。
// 詳細モーダルだけEscキーでも閉じられる。
function bindModalEscape() {
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (!$("form-modal").hidden || !$("shopping-modal").hidden) return;
    if (!$("detail-modal").hidden) closeModal("detail");
  });
}
// 右下の「上部に戻る」ボタン。少しスクロールしたら表示し、
// モーダルが開いている間は隠す（重なり順もモーダルより下）。
// iOS Safari等で window.scrollY だけでは拾えない場合に備え、
// documentElement / body のスクロール量も合わせて見る。
function pageScrollTop() {
  return Math.max(
    window.scrollY || 0,
    document.documentElement ? document.documentElement.scrollTop || 0 : 0,
    document.body ? document.body.scrollTop || 0 : 0,
  );
}
function updateBackToTopVisibility() {
  const button = $("back-to-top");
  if (!button) return;
  const modalOpen = Array.from(document.querySelectorAll(".modal")).some(
    (modal) => !modal.hidden,
  );
  button.hidden = modalOpen || pageScrollTop() < 200;
}
// モーダル内の「上部に戻る」ボタン。シートを200px以上
// スクロールしたら右下に出し、押すとシートの先頭へ戻る。
function modalSheet(name) {
  const modal = $(name + "-modal");
  return modal ? modal.querySelector(".modal-sheet") : null;
}
function updateModalBackToTopVisibility(name) {
  const modal = $(name + "-modal");
  if (!modal) return;
  const button = modal.querySelector("[data-modal-back-to-top]");
  if (!button) return;
  const sheet = modalSheet(name);
  button.hidden = modal.hidden || !sheet || sheet.scrollTop < 200;
}
// モーダルを開くときは先頭から表示し、ボタンは出さない
// （前回閉じたときのスクロール位置を引き継がない）。
// レシピ登録・編集は開くたびに必ず先頭から。表示直後の
// レイアウト確定で位置が戻る端末に備え、次の描画でもう一度そろえる。
function resetModalScroll(name) {
  const sheet = modalSheet(name);
  if (sheet) {
    sheet.scrollTop = 0;
    requestAnimationFrame(() => {
      sheet.scrollTop = 0;
      updateModalBackToTopVisibility(name);
    });
  }
  updateModalBackToTopVisibility(name);
}
function scrollBehavior() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ? "auto"
    : "smooth";
}
function bindBackToTop() {
  const button = $("back-to-top");
  if (!button) return;
  button.addEventListener("click", () => {
    const behavior = scrollBehavior();
    window.scrollTo({ top: 0, behavior });
    if (document.documentElement)
      document.documentElement.scrollTo({ top: 0, behavior });
    if (document.body) document.body.scrollTo({ top: 0, behavior });
  });
  // スクロール対象がwindow以外でも拾えるよう、document側でも捕捉する
  window.addEventListener("scroll", updateBackToTopVisibility, {
    passive: true,
  });
  document.addEventListener("scroll", updateBackToTopVisibility, {
    passive: true,
    capture: true,
  });
  window.addEventListener("resize", updateBackToTopVisibility);
  window.addEventListener("orientationchange", updateBackToTopVisibility);
  if (window.visualViewport)
    window.visualViewport.addEventListener(
      "resize",
      updateBackToTopVisibility,
    );
  document.querySelectorAll(".modal").forEach((modal) => {
    const name = modal.id.replace(/-modal$/, "");
    const sheet = modal.querySelector(".modal-sheet");
    const modalButton = modal.querySelector("[data-modal-back-to-top]");
    if (sheet) {
      sheet.addEventListener(
        "scroll",
        () => updateModalBackToTopVisibility(name),
        { passive: true },
      );
    }
    if (modalButton) {
      modalButton.addEventListener("click", () => {
        const target = modalSheet(name);
        if (target) target.scrollTo({ top: 0, behavior: scrollBehavior() });
      });
    }
    new MutationObserver(() => {
      updateBackToTopVisibility();
      updateModalBackToTopVisibility(name);
    }).observe(modal, {
      attributes: true,
      attributeFilter: ["hidden"],
    });
    updateModalBackToTopVisibility(name);
  });
  updateBackToTopVisibility();
}
function switchView(view) {
  clearAllNotices();
  document
    .querySelectorAll(".tab")
    .forEach((t) => t.classList.toggle("is-active", t.dataset.view === view));
  ["list", "calendar", "pantry", "aliases", "settings"].forEach((v) => {
    $("view-" + v).hidden = v !== view;
  });
  if (view === "aliases") {
    // 食品マスタタブを開くたび、カテゴリは全部閉じた状態から始める
    // （検索中は renderAliases 側で該当カテゴリが開く）。
    state.aliasOpenCategories = new Set();
    renderAliases();
  }
  updateBackToTopVisibility();
}
function renderAll() {
  renderEnvBadge();
  renderEnvWarning();
  renderAuthorDatalist();
  renderPantryFolderSetting();
  renderPantry();
  renderAliases();
  renderList();
  renderPantryResults();
  renderCalendar();
  refreshOpenDetail();
}
// 詳細画面を開いたまま常備食品などが変わっても、
// 「常備」バッジ等が古い表示のままにならないよう描き直す。
// 予定・記録の入力途中とスクロール位置は保持する。
function refreshOpenDetail() {
  const modal = $("detail-modal");
  if (!modal || modal.hidden || !state.detailRecipeId) return;
  if (!recipeById(state.detailRecipeId)) return;
  const sheet = modal.querySelector(".modal-sheet");
  const scrollTop = sheet ? sheet.scrollTop : 0;
  const planDate = $("detail-plan-date");
  const planMeal = $("detail-plan-meal");
  const planStatus = $("detail-plan-status");
  const saved = {
    date: planDate ? planDate.value : "",
    meal: planMeal ? planMeal.value : "",
    status: planStatus ? planStatus.value : "",
  };
  // 展開中の代替候補は、描き直しても開いたままにする
  const expandedPanelIds = [
    ...modal.querySelectorAll(
      '[data-sub-toggle][aria-expanded="true"], [data-pantry-toggle][aria-expanded="true"], [data-note-toggle][aria-expanded="true"]',
    ),
  ].map(
    (el) => el.dataset.subToggle || el.dataset.pantryToggle || el.dataset.noteToggle,
  );
  openDetail(state.detailRecipeId);
  expandedPanelIds.forEach((panelId) => {
    const button = modal.querySelector(
      `[data-sub-toggle="${panelId}"], [data-pantry-toggle="${panelId}"], [data-note-toggle="${panelId}"]`,
    );
    if (button) setExpandPanelOpen(button, true);
  });
  if (saved.date && $("detail-plan-date"))
    $("detail-plan-date").value = saved.date;
  if ($("detail-plan-meal")) $("detail-plan-meal").value = saved.meal;
  if (saved.status && $("detail-plan-status"))
    $("detail-plan-status").value = saved.status;
  if (sheet) sheet.scrollTop = scrollTop;
  updateModalBackToTopVisibility("detail");
}

/* ---------- 常備食品 ---------- */
// 常備食品の変更で影響を受ける場所だけ描き直す。
// renderAll() は食品マスタ・カレンダー等まで作り直すため、
// 追加・削除・切替のたびに使うとスマホで重く感じやすい。
function renderPantryRelated() {
  renderPantry();
  renderPantryResults();
  renderList();
  refreshOpenDetail();
}
function renderPantry() {
  const box = $("pantry-list");
  if (!box) return;
  const items = state.data.pantry || [];
  box.innerHTML = items.length
    ? items
        .map((item, idx) => {
          const name = pantryItemName(item);
          const low = isPantryLow(item);
          const lowLabel = low
            ? '<span class="pantry-low-label">なくなりそう</span>'
            : "";
          const pending = state.pantryLowPending.has(pantryKey(name));
          const toggleLabel = pending
            ? `${name}を処理中`
            : low
              ? `${name}を十分に戻す`
              : `${name}を補充リストに入れる`;
          const lowIcon = pending
            ? '<i class="fa-solid fa-spinner fa-spin" aria-hidden="true"></i>'
            : '<i class="fa-solid fa-cart-plus" aria-hidden="true"></i>';
          return `<span class="chip static${low ? " is-low" : ""}${pending ? " is-pending" : ""}" aria-busy="${pending}">${esc(name)}${lowLabel}<button type="button" class="chip-low" data-pantry-low="${idx}" aria-label="${esc(toggleLabel)}" aria-pressed="${low}" aria-busy="${pending}" title="${esc(toggleLabel)}" ${pending ? "disabled" : ""} style="border:none;background:none;cursor:pointer">${lowIcon}</button><button type="button" class="chip-x" data-pantry-remove="${idx}" aria-label="${esc(name)}を常備食品から削除" ${pending ? "disabled" : ""} style="border:none;background:none;cursor:pointer"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button></span>`;
        })
        .join("")
    : '<span class="muted">未登録</span>';
  box.querySelectorAll("[data-pantry-remove]").forEach((el) => {
    el.addEventListener("click", async () => {
      const idx = Number(el.dataset.pantryRemove);
      const item = (state.data.pantry || [])[idx];
      if (!item) return;
      const name = pantryItemName(item);
      const key = pantryKey(name);
      if (state.pantryLowPending.has(key)) return;
      if (state.envMismatch) {
        alert("エラー: " + envMismatchMessage());
        return;
      }
      // 押した瞬間に一覧から消す。失敗したら元の位置へ戻す。
      state.pantryLowPending.add(key);
      applyDeletePantryLocal(name);
      renderPantryRelated();
      showStatus(`「${name}」を削除中…`, "progress");
      try {
        await apiDeletePantry(name);
        removeFromPantryFolderPrompt(name);
        removePantrySendErrorsForName(name);
        showStatus("削除しました");
      } catch (err) {
        if (
          !(state.data.pantry || []).some((x) => isSamePantryItem(x, name))
        ) {
          state.data.pantry.splice(
            Math.min(idx, state.data.pantry.length),
            0,
            item,
          );
        }
        alert(
          `「${name}」を削除できませんでした。${friendlyErrorMessage(err)}`,
        );
      } finally {
        state.pantryLowPending.delete(key);
        renderPantryRelated();
      }
    });
  });
  box.querySelectorAll("[data-pantry-low]").forEach((el) => {
    el.addEventListener("click", () =>
      togglePantryLow(Number(el.dataset.pantryLow)),
    );
  });
  renderPantryLowMsg();
}

// 「なくなりそう」送信の結果・エラー・補充先フォルダ選択プロンプトを表示する
function renderPantryLowMsg() {
  const box = $("pantry-low-msg");
  if (!box) return;
  // 別アイテムの操作で描き直しても、選択途中の補充先を失わない
  const previousSelect = $("pantry-prompt-folder");
  const previousFolderId = previousSelect ? previousSelect.value : "";
  prunePantryFolderPrompt();
  let html = "";
  if (state.pantryFolderPrompt) {
    const names = pantryPromptItems(state.pantryFolderPrompt)
      .map((item) => `「${item.name}」`)
      .join("・");
    const options = state.folderOptions || [];
    html += `<div class="pantry-low-box status-msg">
      <p>${esc(names)}の補充先を選んでください。</p>
      <label class="field">補充先
        <select id="pantry-prompt-folder">
          <option value="">選んでください</option>
          ${options.map((f) => `<option value="${esc(f.folderId)}">${esc(f.name)}</option>`).join("")}
        </select>
      </label>
      ${options.length ? "" : '<p class="muted">フォルダ取得中…</p>'}
      <div class="btn-row">
        <button class="btn btn-primary" type="button" id="pantry-prompt-save"><i class="fa-solid fa-cart-shopping" aria-hidden="true"></i>保存して送る</button>
        <button class="btn" type="button" id="pantry-prompt-settings">設定で選ぶ</button>
      </div>
    </div>`;
  }
  if (state.pantryLowMsg) {
    html += `<p class="status-msg pantry-low-box notice-msg"><span class="notice-text">${esc(state.pantryLowMsg)}</span>${noticeCloseButtonHtml()}</p>`;
  }
  (state.pantrySendErrors || []).forEach((e, i) => {
    html += `<div class="pantry-low-box status-msg">
      <p>「${esc(e.name)}」を送れませんでした（${esc(e.message)}）。</p>
      <div class="btn-row">
        <button class="btn btn-primary" type="button" data-pantry-resend="${i}"><i class="fa-solid fa-rotate-right" aria-hidden="true"></i>再試行</button>
        <button class="btn" type="button" data-pantry-error-close="${e.id}">閉じる</button>
      </div>
    </div>`;
  });
  box.innerHTML = html;
  const promptSelect = $("pantry-prompt-folder");
  if (
    promptSelect &&
    previousFolderId &&
    [...promptSelect.options].some((o) => o.value === previousFolderId)
  )
    promptSelect.value = previousFolderId;
  const lowMsgClose = box.querySelector(".notice-close");
  if (lowMsgClose) {
    lowMsgClose.addEventListener("click", () => {
      clearPantryLowMsg();
      renderPantryLowMsg();
    });
  }
  box.querySelectorAll("[data-pantry-error-close]").forEach((el) => {
    el.addEventListener("click", () =>
      removePantrySendError(Number(el.dataset.pantryErrorClose)),
    );
  });
  const saveBtn = $("pantry-prompt-save");
  if (saveBtn) {
    saveBtn.addEventListener("click", async () => {
      const select = $("pantry-prompt-folder");
      const folderId = select ? select.value : "";
      if (!folderId) {
        alert("補充先を選んでください");
        return;
      }
      const folderName =
        select.selectedOptions[0] &&
        select.selectedOptions[0].textContent.trim();
      saveBtn.disabled = true;
      try {
        await apiSaveSettings({
          pantryFolderId: folderId,
          pantryFolderName: folderName || "",
        });
        // 保存中に「十分」へ戻されたアイテムは送らない
        const items = pantryPromptItems(prunePantryFolderPrompt());
        state.pantryFolderPrompt = null;
        renderPantryFolderSetting();
        if (items.length) await sendPantryLowItemsWithFeedback(items);
        else renderPantry();
      } catch (err) {
        saveBtn.disabled = false;
        alert("エラー: " + err.message);
      }
    });
  }
  const settingsBtn = $("pantry-prompt-settings");
  if (settingsBtn) {
    settingsBtn.addEventListener("click", async () => {
      switchView("settings");
      await refreshPantryFolderOptions();
      const select = $("pantry-folder");
      if (select) select.focus();
    });
  }
  box.querySelectorAll("[data-pantry-resend]").forEach((el) => {
    el.addEventListener("click", async () => {
      const e = state.pantrySendErrors[Number(el.dataset.pantryResend)];
      if (!e) return;
      const key = pantryKey(e.name);
      if (state.pantryLowPending.has(key)) return;
      // 再試行中はエラー枠が自動で消えないようにする
      clearPantrySendErrorTimer(e.id);
      if (!(state.data.settings || {}).pantryFolderId) {
        addToPantryFolderPrompt(e.name);
        renderPantry();
        await refreshPantryFolderOptions();
        renderPantry();
        return;
      }
      state.pantryLowPending.add(key);
      renderPantry();
      try {
        await sendPantryLowWithFeedback(e.name, {
          deferRender: true,
        });
      } finally {
        state.pantryLowPending.delete(key);
        renderPantry();
      }
    });
  });
}

async function sendPantryLowWithFeedback(name, options) {
  const opts = options || {};
  const settings = state.data.settings || {};
  const actualSend =
    !state.isMock &&
    !(state.env === "dev" && !isTestFolderName(settings.pantryFolderName || ""));
  // 常備食品の切替ではチップ側のスピナーで足りるため、
  // 画面全体を覆う表示は出さず、他の材料も操作できるようにする。
  const showOverlay = actualSend && !opts.suppressBusy;
  if (showOverlay) showBusy("補充リストへ送信中…");
  try {
    const res = await apiSendPantryLow(name);
    removePantrySendErrorsForName(name);
    if (res.preview) {
      setPantryLowMsg(
        res.devGuard
          ? `プレビュー（未送信）: 開発では「テスト」フォルダのみ送信可。`
          : `プレビュー（未送信）: 「${settings.pantryFolderName || res.folderName || "(未選択)"}」へ「${name}」を入れます。`,
      );
    } else if (res.alreadyExists) {
      setPantryLowMsg(`「${name}」は補充リストにあります。`);
    } else {
      setPantryLowMsg(`「${name}」を補充リストに入れました。`);
    }
    if (!opts.deferRender) renderPantry();
    return { ok: true, res };
  } catch (err) {
    clearPantryLowMsg();
    addPantrySendError(name, friendlyErrorMessage(err));
    if (!opts.deferRender) renderPantry();
    return { ok: false, error: err };
  } finally {
    if (showOverlay) hideBusy();
  }
}

// 補充先選択待ちだった複数アイテムをまとめて送る
async function sendPantryLowItemsWithFeedback(items) {
  const results = [];
  for (const item of items) {
    const key = pantryKey(item.name);
    if (state.pantryLowPending.has(key)) continue;
    state.pantryLowPending.add(key);
    renderPantry();
    try {
      results.push({
        item,
        ...(await sendPantryLowWithFeedback(item.name, {
          deferRender: true,
        })),
      });
    } finally {
      state.pantryLowPending.delete(key);
    }
  }
  const sent = results.filter((r) => r.ok && !r.res.preview);
  if (sent.length > 1) {
    const names = sent.map((r) => `「${r.item.name}」`).join("・");
    setPantryLowMsg(
      sent.every((r) => r.res.alreadyExists)
        ? `${names}は補充リストにあります。`
        : `${names}を補充リストに入れました。`,
    );
  }
  renderPantry();
  return results;
}

async function togglePantryLow(idx) {
  const item = (state.data.pantry || [])[idx];
  if (!item) return;
  const name = pantryItemName(item);
  const key = pantryKey(name);
  if (state.pantryLowPending.has(key)) return;
  const oldLow = isPantryLow(item);
  const newLow = !oldLow;
  const wasInPrompt = pantryPromptItems(state.pantryFolderPrompt).some(
    (promptItem) => pantryKey(promptItem.name) === key,
  );

  // 押した瞬間に見た目を切り替える（楽観的更新）。
  // 「十分」に戻す場合は、補充先選択プロンプトもその場で消す。
  state.pantryLowPending.add(key);
  applyPantryLocal(name, newLow);
  if (!newLow) removeFromPantryFolderPrompt(name);
  clearPantryLowMsg();
  renderPantryRelated();

  try {
    await apiSetPantryLow(name, newLow);
  } catch (err) {
    // 失敗したら見た目とプロンプトを元に戻す
    applyPantryLocal(name, oldLow);
    if (state.isMock) saveMock();
    if (!newLow && wasInPrompt) addToPantryFolderPrompt(name);
    state.pantryLowPending.delete(key);
    renderPantryRelated();
    alert("エラー: " + friendlyErrorMessage(err));
    return;
  }

  if (!newLow) {
    // 「十分」に戻してもshopping-memo側のアイテムは消さず、通知も表示しない
    clearPantryLowMsg();
    removePantrySendErrorsForName(name);
    state.pantryLowPending.delete(key);
    renderPantryRelated();
    return;
  }
  if (!(state.data.settings || {}).pantryFolderId) {
    addToPantryFolderPrompt(name);
    clearPantryLowMsg();
    state.pantryLowPending.delete(key);
    renderPantryRelated();
    await refreshPantryFolderOptions();
    renderPantry();
    return;
  }
  try {
    await sendPantryLowWithFeedback(name, {
      deferRender: true,
      suppressBusy: true,
    });
  } finally {
    state.pantryLowPending.delete(key);
    renderPantryRelated();
  }
}

async function refreshPantryFolderOptions() {
  try {
    await loadShoppingFolders();
  } catch (err) {
    setInlineMessage("pantry-folder-msg", "取得エラー: " + err.message, "error");
  }
  renderPantryFolderSetting();
}

async function addPantryItem() {
  const input = $("pantry-input");
  // 常備食品も食品マスタから選んだ名前だけ登録する。
  // 既存の常備食品データは、マスタに無くてもそのまま表示・判定できる。
  const name = input.value.trim();
  if (!name) return;
  if (
    !isIngredientSelectionConfirmed(input) ||
    !isFoodMasterName(name, state.data.aliases)
  ) {
    setInlineMessage(
      "pantry-msg",
      `「${name}」は未確定です。食品マスタの候補から選ぶか、「食品マスタに登録して使う」を押してください。`,
      "error",
    );
    updateIngredientSelectionState(input);
    renderIngredientNameSuggestions(input, true);
    input.focus({ preventScroll: true });
    return;
  }
  const canonical = input.dataset.foodCanonical || name;
  if ((state.data.pantry || []).some((item) => isSamePantryItem(item, name))) {
    setInlineMessage("pantry-msg", `「${name}」は登録済みです。`, "error");
    return;
  }
  if (state.envMismatch) {
    setInlineMessage("pantry-msg", envMismatchMessage(), "error");
    return;
  }
  const key = pantryKey(name);
  if (state.pantryLowPending.has(key)) return;

  // GASの応答を待たず、押した瞬間に一覧へ出す（楽観的更新）。
  // 入力欄もすぐ空けて、次の材料を続けて登録できるようにする。
  // 失敗した場合は一覧から戻し、入力欄へ名前を戻して再試行できるようにする。
  state.pantryLowPending.add(key);
  applyPantryLocal(name, false);
  input.value = "";
  clearIngredientSelection(input);
  setInlineMessage("pantry-msg", `「${name}」を登録中…`, "progress");
  renderPantryRelated();
  input.focus();
  try {
    await apiSavePantry(name);
    setInlineMessage("pantry-msg", `「${name}」を登録しました。`);
  } catch (err) {
    applyDeletePantryLocal(name);
    if (!input.value.trim()) {
      input.value = name;
      setIngredientSelection(input, name, canonical);
    }
    setInlineMessage(
      "pantry-msg",
      `「${name}」を登録できませんでした。` + friendlyErrorMessage(err),
      "error",
    );
    input.focus();
  } finally {
    state.pantryLowPending.delete(key);
    renderPantryRelated();
  }
}

/* ---------- 食品マスタ ---------- */
function aliasCategoryLabel(row) {
  return String((row && row.category) || "").trim() || "未分類";
}
// カテゴリ未設定の子項目は、親のカテゴリにまとめる
function aliasEffectiveCategory(row, rows) {
  const byCanonical = new Map(
    (rows || []).map((r) => [normalizeName(r.canonical), r]),
  );
  let current = row;
  const seen = new Set();
  while (current && !seen.has(normalizeName(current.canonical))) {
    seen.add(normalizeName(current.canonical));
    const category = normalizeAliasRow(current).category;
    if (category) return category;
    current = byCanonical.get(normalizeName(current.parent || ""));
  }
  return "未分類";
}
function aliasCategoryOrder(categories) {
  const rank = (name) => {
    if (name === "未分類") return 999;
    if (name === "その他") return 900;
    const idx = ALIAS_CATEGORIES.indexOf(name);
    // 定番カテゴリは固定順、ユーザーが作ったカテゴリは「その他」の前
    return idx >= 0 ? idx : 100;
  };
  return [...categories].sort(
    (a, b) => rank(a) - rank(b) || a.localeCompare(b, "ja"),
  );
}
// 階層順（親→子）に並べた { row, depth } の一覧。
// 親が同じグループ内に無い項目は、そのグループのルートとして扱う。
function aliasTreeEntries(rows) {
  const byCanonical = new Map(
    rows.map((row) => [normalizeName(row.canonical), row]),
  );
  const childrenByParent = new Map();
  const roots = [];
  rows.forEach((row) => {
    const parentKey = normalizeName(row.parent || "");
    if (parentKey && byCanonical.has(parentKey) && parentKey !== normalizeName(row.canonical)) {
      if (!childrenByParent.has(parentKey))
        childrenByParent.set(parentKey, []);
      childrenByParent.get(parentKey).push(row);
    } else {
      roots.push(row);
    }
  });
  const entries = [];
  const visited = new Set();
  const walk = (row, depth) => {
    const key = normalizeName(row.canonical);
    if (visited.has(key)) return;
    visited.add(key);
    entries.push({ row, depth });
    (childrenByParent.get(key) || []).forEach((child) =>
      walk(child, depth + 1),
    );
  };
  roots.forEach((row) => walk(row, 0));
  // 循環等でたどり着けなかった行も落とさない
  rows.forEach((row) => walk(row, 0));
  return entries;
}
// 親入力の候補リスト。入力途中の文字列で既存項目を検索して表示する。
let aliasParentCloseTimer = null;
function closeAliasParentSuggestions() {
  if (aliasParentCloseTimer) {
    clearTimeout(aliasParentCloseTimer);
    aliasParentCloseTimer = null;
  }
  state.aliasParentSuggestions = [];
  state.aliasParentActiveIndex = -1;
  const input = typeof document !== "undefined" ? $("alias-parent") : null;
  const box =
    typeof document !== "undefined" ? $("alias-parent-suggestions") : null;
  if (box) {
    box.classList.remove("is-closing");
    box.hidden = true;
    box.innerHTML = "";
  }
  if (input) {
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
  }
}
function setAliasParentActiveIndex(index) {
  const candidates = state.aliasParentSuggestions || [];
  state.aliasParentActiveIndex = candidates.length
    ? Math.max(0, Math.min(index, candidates.length - 1))
    : -1;
  const input = $("alias-parent");
  const box = $("alias-parent-suggestions");
  if (!input || !box) return;
  box.querySelectorAll(".alias-parent-option").forEach((el, idx) => {
    const active = idx === state.aliasParentActiveIndex;
    el.classList.toggle("is-active", active);
    el.setAttribute("aria-selected", active ? "true" : "false");
    if (active) el.scrollIntoView({ block: "nearest" });
  });
  if (state.aliasParentActiveIndex >= 0)
    input.setAttribute(
      "aria-activedescendant",
      `alias-parent-option-${state.aliasParentActiveIndex}`,
    );
  else input.removeAttribute("aria-activedescendant");
}
function selectAliasParentSuggestion(index, deferClose = false) {
  const candidate = (state.aliasParentSuggestions || [])[index];
  const input = $("alias-parent");
  if (!candidate || !input) return;
  input.value = candidate.canonical;
  if (!deferClose) {
    closeAliasParentSuggestions();
    input.focus();
    return;
  }
  // タップ／クリックで選んだ場合は、候補リストをすぐ消さない。
  // pointerdown の時点で消すと、後続の click が候補の下にある
  // キャンセルボタン等へ抜けて押されてしまう（特にスマホ）。
  // 見た目だけ消して透明な候補リストを少しの間残し、click を
  // 候補側で受け止めてから閉じる。
  const box = $("alias-parent-suggestions");
  state.aliasParentActiveIndex = -1;
  input.setAttribute("aria-expanded", "false");
  input.removeAttribute("aria-activedescendant");
  if (box) box.classList.add("is-closing");
  if (aliasParentCloseTimer) clearTimeout(aliasParentCloseTimer);
  aliasParentCloseTimer = setTimeout(closeAliasParentSuggestions, 400);
  input.focus();
}
function renderAliasParentSuggestions(force = false) {
  const input = typeof document !== "undefined" ? $("alias-parent") : null;
  const box =
    typeof document !== "undefined" ? $("alias-parent-suggestions") : null;
  if (!input || !box) return;
  // 候補を選んだ直後の「閉じ待ち」の間は、フォーカス等の再描画で
  // 候補を再表示しない（入力し直したときだけ force で開き直す）
  if (aliasParentCloseTimer && !force) return;
  if (aliasParentCloseTimer) {
    clearTimeout(aliasParentCloseTimer);
    aliasParentCloseTimer = null;
  }
  box.classList.remove("is-closing");
  const candidates = aliasParentCandidates(
    input.value,
    state.data.aliases,
    state.aliasEditingCanonical,
    state.aliasFormNames,
  );
  state.aliasParentSuggestions = candidates;
  if (
    state.aliasParentActiveIndex >= candidates.length ||
    state.aliasParentActiveIndex < -1
  )
    state.aliasParentActiveIndex = -1;
  if (!candidates.length) {
    box.hidden = true;
    box.innerHTML = "";
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
    return;
  }
  box.innerHTML = candidates
    .map((candidate, idx) => {
      const meta = [];
      if (candidate.parent) meta.push(`現在の親：${candidate.parent}`);
      const names = (candidate.names || [candidate.canonical]).join("＝");
      return `<button type="button" class="alias-parent-option${idx === state.aliasParentActiveIndex ? " is-active" : ""}" id="alias-parent-option-${idx}" role="option" aria-selected="${idx === state.aliasParentActiveIndex}" data-alias-parent-option="${idx}">
        <span class="alias-parent-option-main">
          <span class="alias-parent-option-name">${esc(names)}</span>
          <span class="alias-parent-option-category">${esc(candidate.category)}</span>
        </span>
        ${meta.length ? `<span class="alias-parent-option-meta">${esc(meta.join("・"))}</span>` : ""}
      </button>`;
    })
    .join("");
  box.hidden = false;
  input.setAttribute("aria-expanded", "true");
  if (state.aliasParentActiveIndex >= 0)
    input.setAttribute(
      "aria-activedescendant",
      `alias-parent-option-${state.aliasParentActiveIndex}`,
    );
  else input.removeAttribute("aria-activedescendant");
  box.querySelectorAll("[data-alias-parent-option]").forEach((el) => {
    const idx = Number(el.dataset.aliasParentOption);
    // blurより先に拾い、入力欄へフォーカスを残したまま選ぶ。
    // 候補リストの消去は少し遅らせ（selectAliasParentSuggestion 参照）、
    // pointerup / click は候補側で止めて下のボタンへ抜けさせない。
    el.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      selectAliasParentSuggestion(idx, true);
    });
    el.addEventListener("pointerup", (e) => {
      e.preventDefault();
      e.stopPropagation();
    });
    el.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
    });
    el.addEventListener("mouseenter", () => setAliasParentActiveIndex(idx));
  });
}
function bindAliasParentInput() {
  const input = $("alias-parent");
  if (!input) return;
  const box = $("alias-parent-suggestions");
  if (box) {
    // 候補リスト上の操作が下の要素へ抜けないようにする
    ["pointerdown", "pointerup", "click"].forEach((type) =>
      box.addEventListener(type, (e) => e.stopPropagation()),
    );
  }
  input.addEventListener("focus", () => renderAliasParentSuggestions());
  input.addEventListener("click", () => renderAliasParentSuggestions());
  input.addEventListener("input", () => {
    state.aliasParentActiveIndex = -1;
    renderAliasParentSuggestions(true);
  });
  input.addEventListener("keydown", (e) => {
    if (e.isComposing) return;
    const box = $("alias-parent-suggestions");
    const open =
      box &&
      !box.hidden &&
      !box.classList.contains("is-closing") &&
      state.aliasParentSuggestions.length;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!open) renderAliasParentSuggestions(true);
      setAliasParentActiveIndex(state.aliasParentActiveIndex + 1);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) renderAliasParentSuggestions(true);
      setAliasParentActiveIndex(
        state.aliasParentActiveIndex < 0
          ? state.aliasParentSuggestions.length - 1
          : state.aliasParentActiveIndex - 1,
      );
    } else if (e.key === "Enter" && open && state.aliasParentActiveIndex >= 0) {
      e.preventDefault();
      selectAliasParentSuggestion(state.aliasParentActiveIndex);
    } else if (e.key === "Escape" && open) {
      e.preventDefault();
      closeAliasParentSuggestions();
    } else if (e.key === "Tab") {
      closeAliasParentSuggestions();
    }
  });
  document.addEventListener("pointerdown", (e) => {
    if (!e.target.closest(".alias-parent-combo"))
      closeAliasParentSuggestions();
  });
}
// 親子まとめて登録の子の候補リスト。既存項目は同じ意味の名前を全部並べ、
// 選ぶとその項目全体を取り込む子としてチップに追加する。
// 候補に無い未登録名は、通常の追加（ボタン／Enter）でそのまま入れられる。
let aliasChildCloseTimer = null;
function closeAliasChildSuggestions() {
  if (aliasChildCloseTimer) {
    clearTimeout(aliasChildCloseTimer);
    aliasChildCloseTimer = null;
  }
  state.aliasChildSuggestions = [];
  state.aliasChildActiveIndex = -1;
  const input =
    typeof document !== "undefined" ? $("alias-name-input") : null;
  const box =
    typeof document !== "undefined" ? $("alias-child-suggestions") : null;
  if (box) {
    box.classList.remove("is-closing");
    box.hidden = true;
    box.innerHTML = "";
  }
  if (input) {
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
  }
}
function setAliasChildActiveIndex(index) {
  const candidates = state.aliasChildSuggestions || [];
  state.aliasChildActiveIndex = candidates.length
    ? Math.max(0, Math.min(index, candidates.length - 1))
    : -1;
  const input = $("alias-name-input");
  const box = $("alias-child-suggestions");
  if (!input || !box) return;
  box.querySelectorAll(".alias-child-option").forEach((el, idx) => {
    const active = idx === state.aliasChildActiveIndex;
    el.classList.toggle("is-active", active);
    el.setAttribute("aria-selected", active ? "true" : "false");
    if (active) {
      const boxRect = box.getBoundingClientRect();
      const elRect = el.getBoundingClientRect();
      if (elRect.top < boxRect.top)
        box.scrollTop -= boxRect.top - elRect.top;
      else if (elRect.bottom > boxRect.bottom)
        box.scrollTop += elRect.bottom - boxRect.bottom;
    }
  });
  if (state.aliasChildActiveIndex >= 0)
    input.setAttribute(
      "aria-activedescendant",
      `alias-child-option-${state.aliasChildActiveIndex}`,
    );
  else input.removeAttribute("aria-activedescendant");
}
function selectAliasChildSuggestion(index, deferClose = false) {
  const candidate = (state.aliasChildSuggestions || [])[index];
  const input = $("alias-name-input");
  if (!candidate || !input) return;
  const candidateKeys = new Set(
    (candidate.names || [candidate.canonical]).map((name) =>
      normalizeName(name),
    ),
  );
  const alreadyAdded = state.aliasFormNames.some((name) =>
    candidateKeys.has(normalizeName(name)),
  );
  if (!alreadyAdded) state.aliasFormNames.push(candidate.canonical);
  input.value = "";
  renderAliasNameChips();
  if (!deferClose) {
    closeAliasChildSuggestions();
    input.focus({ preventScroll: true });
    return;
  }
  const box = $("alias-child-suggestions");
  state.aliasChildActiveIndex = -1;
  input.setAttribute("aria-expanded", "false");
  input.removeAttribute("aria-activedescendant");
  if (box) box.classList.add("is-closing");
  if (aliasChildCloseTimer) clearTimeout(aliasChildCloseTimer);
  aliasChildCloseTimer = setTimeout(closeAliasChildSuggestions, 400);
  input.focus({ preventScroll: true });
}
function renderAliasChildSuggestions(force = false) {
  const input =
    typeof document !== "undefined" ? $("alias-name-input") : null;
  const box =
    typeof document !== "undefined" ? $("alias-child-suggestions") : null;
  if (!input || !box) return;
  if (state.aliasFormMode !== "bulk" || !input.value.trim()) {
    closeAliasChildSuggestions();
    return;
  }
  if (aliasChildCloseTimer && !force) return;
  if (aliasChildCloseTimer) {
    clearTimeout(aliasChildCloseTimer);
    aliasChildCloseTimer = null;
  }
  box.classList.remove("is-closing");
  const candidates = aliasChildCandidates(
    input.value,
    state.data.aliases,
    ($("alias-parent") || {}).value || "",
    state.aliasFormNames,
  );
  state.aliasChildSuggestions = candidates;
  if (
    state.aliasChildActiveIndex >= candidates.length ||
    state.aliasChildActiveIndex < -1
  )
    state.aliasChildActiveIndex = -1;
  if (!candidates.length) {
    box.hidden = true;
    box.innerHTML = "";
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
    return;
  }
  box.innerHTML = candidates
    .map((candidate, idx) => {
      const meta = ["既存項目を取り込みます"];
      if (candidate.parent) meta.push(`現在の親：${candidate.parent}`);
      const names = (candidate.names || [candidate.canonical]).join("＝");
      return `<button type="button" class="alias-child-option${idx === state.aliasChildActiveIndex ? " is-active" : ""}" id="alias-child-option-${idx}" role="option" aria-selected="${idx === state.aliasChildActiveIndex}" data-alias-child-option="${idx}">
        <span class="alias-child-option-main">
          <span class="alias-child-option-name">${esc(names)}</span>
          <span class="alias-child-option-category">${esc(candidate.category)}</span>
        </span>
        <span class="alias-child-option-meta">${esc(meta.join("・"))}</span>
      </button>`;
    })
    .join("");
  box.hidden = false;
  input.setAttribute("aria-expanded", "true");
  if (state.aliasChildActiveIndex >= 0)
    input.setAttribute(
      "aria-activedescendant",
      `alias-child-option-${state.aliasChildActiveIndex}`,
    );
  else input.removeAttribute("aria-activedescendant");
  box.querySelectorAll("[data-alias-child-option]").forEach((el) => {
    const idx = Number(el.dataset.aliasChildOption);
    el.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      selectAliasChildSuggestion(idx, true);
    });
    el.addEventListener("pointerup", (e) => {
      e.preventDefault();
      e.stopPropagation();
    });
    el.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
    });
    el.addEventListener("mouseenter", () => setAliasChildActiveIndex(idx));
  });
}
function bindAliasChildInput() {
  const input = $("alias-name-input");
  if (!input) return;
  const box = $("alias-child-suggestions");
  if (box) {
    ["pointerdown", "pointerup", "click"].forEach((type) =>
      box.addEventListener(type, (e) => e.stopPropagation()),
    );
  }
  input.addEventListener("focus", () => renderAliasChildSuggestions());
  input.addEventListener("click", () => renderAliasChildSuggestions());
  input.addEventListener("input", () => {
    state.aliasChildActiveIndex = -1;
    renderAliasChildSuggestions(true);
  });
  document.addEventListener("pointerdown", (e) => {
    if (!e.target.closest(".alias-name-combo"))
      closeAliasChildSuggestions();
  });
}
function renderAliases() {
  const box = typeof document !== "undefined" ? $("alias-list") : null;
  if (!box) return;
  const rows = state.data.aliases || [];
  // カテゴリのプルダウン（定番＋既存データにある定番以外のカテゴリ）。
  // 「未分類」は値が空で、親があれば親のカテゴリを引き継ぐ。
  const categorySelect = $("alias-category");
  if (categorySelect) {
    const currentCategory = categorySelect.value;
    const categoryOptions = aliasCategoryOrder([
      ...new Set([
        ...ALIAS_CATEGORIES,
        ...rows
          .map((row) => normalizeAliasRow(row).category)
          .filter((c) => c && c !== "未分類"),
        ...(currentCategory ? [currentCategory] : []),
        "未分類",
      ]),
    ]);
    categorySelect.innerHTML = categoryOptions
      .map(
        (c) =>
          `<option value="${c === "未分類" ? "" : esc(c)}">${esc(c)}</option>`,
      )
      .join("");
    categorySelect.value = currentCategory;
  }
  if (document.activeElement === $("alias-parent"))
    renderAliasParentSuggestions();

  const query = normalizeName(($("alias-search") || {}).value || "");
  let visible = rows;
  if (query) {
    const byCanonical = new Map(
      rows.map((row) => [normalizeName(row.canonical), row]),
    );
    const visibleKeys = new Set();
    rows.forEach((row) => {
      const haystacks = [...aliasRowNames(row), aliasEffectiveCategory(row, rows)];
      if (!haystacks.some((h) => normalizeName(h).includes(query))) return;
      // 該当項目と、その祖先・子孫を表示する
      visibleKeys.add(normalizeName(row.canonical));
      let parent = byCanonical.get(normalizeName(row.parent || ""));
      while (parent && !visibleKeys.has(normalizeName(parent.canonical))) {
        visibleKeys.add(normalizeName(parent.canonical));
        parent = byCanonical.get(normalizeName(parent.parent || ""));
      }
      aliasDescendantKeys(rows, row.canonical).forEach((key) =>
        visibleKeys.add(key),
      );
    });
    visible = rows.filter((row) =>
      visibleKeys.has(normalizeName(row.canonical)),
    );
  }

  if (!visible.length) {
    box.innerHTML = `<p class="empty">${query ? "見つかりません。" : "未登録"}</p>`;
    return;
  }
  const groups = new Map();
  visible.forEach((row) => {
    const category = aliasEffectiveCategory(row, rows);
    if (!groups.has(category)) groups.set(category, []);
    groups.get(category).push(row);
  });
  const categories = aliasCategoryOrder([...groups.keys()]);
  if (!state.aliasOpenCategories) state.aliasOpenCategories = new Set();
  box.innerHTML = categories
    .map((category) => {
      const groupRows = groups.get(category);
      const open = query || state.aliasOpenCategories.has(category);
      const entries = aliasTreeEntries(groupRows)
        .map(({ row, depth }) => {
          const names = aliasRowNames(row).join("＝");
          return `<div class="alias-row" style="margin-left:${Math.min(depth, 6) * 1.2}rem">
            <span class="alias-names">${esc(names)}</span>
            <span class="alias-actions">
              <button type="button" class="btn btn-small" data-alias-edit="${esc(row.canonical)}">編集</button>
              <button type="button" class="btn btn-small btn-danger" data-alias-delete="${esc(row.canonical)}">削除</button>
            </span>
          </div>`;
        })
        .join("");
      return `<details class="alias-group" data-alias-category="${esc(category)}"${open ? " open" : ""}>
        <summary>${esc(category)}（${groupRows.length}件）</summary>
        ${entries}
      </details>`;
    })
    .join("");
  box.querySelectorAll(".alias-group").forEach((el) => {
    el.addEventListener("toggle", () => {
      if (query) return; // 検索中の開閉は通常表示の状態に影響させない
      if (el.open) state.aliasOpenCategories.add(el.dataset.aliasCategory);
      else state.aliasOpenCategories.delete(el.dataset.aliasCategory);
    });
  });
  box.querySelectorAll("[data-alias-edit]").forEach((el) => {
    el.addEventListener("click", () => startEditAlias(el.dataset.aliasEdit));
  });
  box.querySelectorAll("[data-alias-delete]").forEach((el) => {
    el.addEventListener("click", () => deleteAlias(el.dataset.aliasDelete));
  });
}
// 名前入力はチップ式。1つ入力して追加するとチップとして並び、×で消せる。
// 通常登録では同じ意味の名前、親子まとめて登録では子の名前として使う。
function renderAliasNameChips() {
  const box = $("alias-name-chips");
  if (!box) return;
  box.innerHTML = state.aliasFormNames
    .map(
      (name, idx) => `<span class="alias-name-chip">
          ${esc(name)}
          <button type="button" class="alias-chip-remove" data-alias-chip-remove="${idx}" aria-label="「${esc(name)}」を削除"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button>
        </span>`,
    )
    .join("");
  if (document.activeElement === $("alias-parent"))
    renderAliasParentSuggestions();
  const nameInput = $("alias-name-input");
  if (
    document.activeElement === nameInput &&
    nameInput.value.trim()
  )
    renderAliasChildSuggestions(true);
  box.querySelectorAll("[data-alias-chip-remove]").forEach((el) => {
    el.addEventListener("click", () => {
      state.aliasFormNames.splice(Number(el.dataset.aliasChipRemove), 1);
      renderAliasNameChips();
      $("alias-name-input").focus();
    });
  });
}
function addAliasNameChipsFromInput() {
  const input = $("alias-name-input");
  // カンマ区切りで貼り付けた場合もまとめてチップにする。
  // 親子まとめて登録では、候補に無い未登録名もそのまま追加できる。
  const names = parseAliasNames(input.value);
  const effective =
    state.aliasFormMode === "bulk"
      ? prepareAliasRows(state.data.aliases || [])
      : [];
  names.forEach((name) => {
    const key = normalizeName(name);
    if (
      state.aliasFormNames.some(
        (added) => normalizeName(added) === key,
      )
    )
      return;
    if (state.aliasFormMode === "bulk") {
      // 豚バラ／豚バラ肉のように同じ既存項目の名前が重なったら1件だけにする
      const existing = effective.find((row) =>
        aliasRowNames(row).some(
          (rowName) => normalizeName(rowName) === key,
        ),
      );
      if (existing) {
        const existingKeys = new Set(
          aliasRowNames(existing).map((rowName) =>
            normalizeName(rowName),
          ),
        );
        if (
          state.aliasFormNames.some((added) =>
            existingKeys.has(normalizeName(added)),
          )
        )
          return;
      }
    }
    state.aliasFormNames.push(name);
  });
  input.value = "";
  closeAliasChildSuggestions();
  renderAliasNameChips();
  return names.length > 0;
}
function updateAliasFormModeUI() {
  const bulk = state.aliasFormMode === "bulk";
  const editing = !!state.aliasEditingCanonical;
  const form = $("alias-form");
  if (form) form.dataset.mode = bulk ? "bulk" : "single";
  const singleBtn = $("alias-mode-single");
  const bulkBtn = $("alias-mode-bulk");
  if (singleBtn) {
    singleBtn.classList.toggle("is-active", !bulk);
    singleBtn.setAttribute("aria-pressed", String(!bulk));
  }
  if (bulkBtn) {
    bulkBtn.classList.toggle("is-active", bulk);
    bulkBtn.setAttribute("aria-pressed", String(bulk));
    bulkBtn.disabled = editing;
    bulkBtn.title = editing ? "編集中は切り替えできません" : "";
  }
  $("alias-mode-help").textContent = bulk
    ? "親1つに、子をそれぞれ別の項目として登録します。登録済みの子は、別名を残したまま親を設定して取り込みます。"
    : "同じ意味の名前を1項目にまとめます。親は任意です。";
  $("alias-name-label").textContent = bulk
    ? "子の名前（それぞれ別の項目）"
    : "名前（同じ意味の名前）";
  $("alias-name-input").placeholder = bulk
    ? "子の名前を入力"
    : "名前を入力";
  $("alias-name-input").setAttribute(
    "aria-label",
    bulk ? "子の名前を追加" : "名前を追加",
  );
  $("alias-parent-label").textContent = bulk ? "親の名前" : "親";
  $("alias-parent").placeholder = bulk ? "親の名前を入力" : "なし";
  $("alias-category-label").textContent = bulk
    ? "カテゴリ（親・子共通）"
    : "カテゴリ";
  $("alias-save").innerHTML = editing
    ? '<i class="fa-solid fa-floppy-disk" aria-hidden="true"></i>保存'
    : bulk
      ? '<i class="fa-solid fa-plus" aria-hidden="true"></i>まとめて追加'
      : '<i class="fa-solid fa-plus" aria-hidden="true"></i>追加';
  $("alias-cancel").hidden = !editing && !bulk;
}
function setAliasFormMode(mode) {
  if (state.aliasEditingCanonical && mode === "bulk") return;
  state.aliasFormMode = mode === "bulk" ? "bulk" : "single";
  closeAliasParentSuggestions();
  closeAliasChildSuggestions();
  updateAliasFormModeUI();
  // 入力済みの名前・親はそのまま引き継ぐ。
  // 例: 通常登録で入れた豚こま／豚ロース／豚バラ＋親「豚肉」を、
  // そのまま親子まとめて登録へ切り替えられる。
  if (state.aliasFormMode === "bulk" && !$("alias-parent").value.trim())
    $("alias-parent").focus();
  else $("alias-name-input").focus();
}
function showAliasDuplicateMessage(result) {
  const names = (result.duplicateNames || []).join("＝");
  const msg = setInlineMessage(
    "alias-msg",
    `<span class="notice-text">「${esc(result.duplicateName)}」は${names ? `「${esc(names)}」として` : ""}登録済みです。
    <span class="alias-msg-actions">
      <button type="button" class="btn btn-small" data-alias-duplicate-edit>既存項目を編集する</button>
      <button type="button" class="btn btn-small" data-alias-duplicate-bulk>親子まとめて登録へ</button>
    </span></span>`,
    "action",
    { html: true },
  );
  const editBtn = msg.querySelector("[data-alias-duplicate-edit]");
  if (editBtn)
    editBtn.addEventListener("click", () => {
      startEditAlias(result.duplicateCanonical);
      $("alias-form").scrollIntoView({ behavior: "smooth", block: "start" });
    });
  const bulkBtn = msg.querySelector("[data-alias-duplicate-bulk]");
  if (bulkBtn)
    bulkBtn.addEventListener("click", () => {
      setAliasFormMode("bulk");
      setInlineMessage(
        "alias-msg",
        "入力した名前を子の名前として使います。親の名前を確認して「まとめて追加」を押してください。",
        "action",
      );
    });
}
async function submitAliasFamilyForm() {
  const result = buildAliasFamilyRows(
    $("alias-parent").value,
    state.aliasFormNames,
    $("alias-category").value,
    state.aliasRows,
  );
  if (result.error) {
    if (result.duplicateCanonical) showAliasDuplicateMessage(result);
    else setInlineMessage("alias-msg", result.error, "error");
    return;
  }
  if (
    result.missingParent &&
    !confirm(
      `親「${result.missingParent}」は未登録です。親項目として新規作成しますか？`,
    )
  ) {
    setInlineMessage("alias-msg", "親が未登録のため保存しませんでした。", "error");
    return;
  }
  const saveBtn = $("alias-save");
  saveBtn.disabled = true;
  try {
    await apiSaveAliases(result.rows);
    if (state.aliasOpenCategories)
      state.aliasOpenCategories.add(result.category || "未分類");
    resetAliasForm();
    const existingNote = result.existingChildren
      ? `（登録済みの${result.existingChildren}件は親を設定して取り込みました）`
      : "";
    setInlineMessage(
      "alias-msg",
      `「${result.parentCanonical}」の子として${result.childCount}件を登録しました。${existingNote}`,
    );
    renderAll();
  } catch (err) {
    setInlineMessage("alias-msg", "保存エラー: " + err.message, "error");
  } finally {
    saveBtn.disabled = false;
  }
}
function resetAliasForm() {
  state.aliasEditingCanonical = "";
  state.aliasFormNames = [];
  renderAliasNameChips();
  $("alias-name-input").value = "";
  $("alias-category").value = "";
  $("alias-parent").value = "";
  closeAliasParentSuggestions();
  closeAliasChildSuggestions();
  updateAliasFormModeUI();
}
function startEditAlias(canonical) {
  const row = (state.aliasRows || []).find(
    (r) => normalizeName(r.canonical) === normalizeName(canonical),
  );
  if (!row) return;
  state.aliasFormMode = "single";
  state.aliasEditingCanonical = row.canonical;
  state.aliasFormNames = aliasRowNames(row);
  renderAliasNameChips();
  $("alias-name-input").value = "";
  // カテゴリはプルダウン。「未分類」は空の値で表す
  $("alias-category").value =
    row.category && row.category !== "未分類" ? row.category : "";
  $("alias-parent").value = row.parent || "";
  closeAliasParentSuggestions();
  closeAliasChildSuggestions();
  updateAliasFormModeUI();
  clearInlineMessage("alias-msg");
  $("alias-name-input").focus();
}
async function submitAliasForm(e) {
  e.preventDefault();
  // 入力欄に残っている名前も取りこぼさないよう、先にチップへ入れる
  addAliasNameChipsFromInput();
  if (state.aliasFormMode === "bulk" && !state.aliasEditingCanonical) {
    await submitAliasFamilyForm();
    return;
  }
  const names = [...state.aliasFormNames];
  const result = validateAliasInput(
    names,
    $("alias-parent").value,
    $("alias-category").value,
    state.aliasEditingCanonical,
    state.data.aliases,
  );
  if (result.error) {
    setInlineMessage("alias-msg", result.error, "error");
    return;
  }
  if (
    result.missingParent &&
    !confirm(
      `親「${result.missingParent}」は未登録です。親項目として新規作成しますか？`,
    )
  ) {
    setInlineMessage("alias-msg", "親が未登録のため保存しませんでした。", "error");
    return;
  }
  // カテゴリ未入力で親があれば、親のカテゴリを引き継ぐ
  if (!result.row.category && result.row.parent) {
    const parentRow = (state.data.aliases || []).find(
      (row) => normalizeName(row.canonical) === normalizeName(result.row.parent),
    );
    if (parentRow)
      result.row.category = aliasEffectiveCategory(
        parentRow,
        state.data.aliases,
      );
    if (result.row.category === "未分類") result.row.category = "";
  }
  // 未登録の親を新規作成する場合も、カテゴリを引き継げるようにする
  if (!result.row.category && result.missingParent)
    result.row.category = autoAliasCategory({
      canonical: result.missingParent,
      aliases: [],
    });
  const editing = state.aliasEditingCanonical;
  let rows = (state.aliasRows || []).map((row) => ({ ...row }));
  if (result.missingParent) {
    rows.push({
      canonical: result.missingParent,
      aliases: [],
      parent: "",
      category: result.row.category || "",
    });
  }
  if (editing) {
    rows = rows.map((row) => {
      if (normalizeName(row.canonical) === normalizeName(editing))
        return result.row;
      // 主な名前が変わったら、子項目の親も追随させる
      if (normalizeName(row.parent || "") === normalizeName(editing))
        return { ...row, parent: result.row.canonical };
      return row;
    });
  } else {
    rows.push(result.row);
  }
  const saveBtn = $("alias-save");
  saveBtn.disabled = true;
  try {
    await apiSaveAliases(rows);
    if (state.aliasOpenCategories)
      state.aliasOpenCategories.add(aliasCategoryLabel(result.row));
    resetAliasForm();
    setInlineMessage("alias-msg", "保存しました。");
    renderAll();
  } catch (err) {
    setInlineMessage("alias-msg", "保存エラー: " + err.message, "error");
  } finally {
    saveBtn.disabled = false;
  }
}
async function deleteAlias(canonical) {
  const row = (state.aliasRows || []).find(
    (r) => normalizeName(r.canonical) === normalizeName(canonical),
  );
  if (!row) return;
  if (!confirm(`「${row.canonical}」を削除しますか？`)) return;
  const descendantKeys = aliasDescendantKeys(state.data.aliases, canonical);
  let rows = (state.aliasRows || []).map((r) => ({ ...r }));
  if (descendantKeys.size) {
    const deleteTogether = confirm(
      "子項目もあります。子項目も一緒に削除しますか？\nOK：一緒に削除／キャンセル：子項目を親なしにして残す",
    );
    if (deleteTogether) {
      rows = rows.filter(
        (r) =>
          normalizeName(r.canonical) !== normalizeName(canonical) &&
          !descendantKeys.has(normalizeName(r.canonical)),
      );
    } else {
      rows = rows
        .filter((r) => normalizeName(r.canonical) !== normalizeName(canonical))
        .map((r) =>
          normalizeName(r.parent || "") === normalizeName(canonical)
            ? { ...r, parent: "" }
            : r,
        );
    }
  } else {
    rows = rows.filter(
      (r) => normalizeName(r.canonical) !== normalizeName(canonical),
    );
  }
  try {
    await apiSaveAliases(rows);
    if (
      normalizeName(state.aliasEditingCanonical) === normalizeName(canonical)
    )
      resetAliasForm();
    setInlineMessage("alias-msg", "削除しました。");
    renderAll();
  } catch (err) {
    alert("エラー: " + err.message);
  }
}
async function deleteAllAliases() {
  const count = (state.aliasRows || []).length;
  if (!count) {
    setInlineMessage("alias-msg", "削除する項目がありません。", "error");
    return;
  }
  if (
    !confirm(
      `食品マスタ${count}件をすべて削除しますか？\n旧データの一括削除用です。元に戻せません。`,
    )
  )
    return;
  try {
    await apiSaveAliases([]);
    resetAliasForm();
    setInlineMessage("alias-msg", "すべて削除しました。");
    renderAll();
  } catch (err) {
    alert("エラー: " + err.message);
  }
}

/* ---------- 設定 ---------- */
function renderSettings() {
  $("env-override").value = localStorage.getItem(LS.envOverride) || "auto";
  $("gas-dev").value = localStorage.getItem(LS.gasDev) || "";
  $("gas-prod").value = localStorage.getItem(LS.gasProd) || "";
  renderPantryFolderSetting();
}
// 補充先フォルダの選択肢を描く。保存済みの選択は一覧取得前でも表示する。
function renderPantryFolderSetting() {
  const select = $("pantry-folder");
  if (!select) return;
  const settings = state.data.settings || {};
  const currentId = settings.pantryFolderId || "";
  const options = [...(state.folderOptions || [])];
  if (currentId && !options.some((f) => f.folderId === currentId)) {
    options.unshift({
      folderId: currentId,
      name: settings.pantryFolderName || currentId,
    });
  }
  select.innerHTML =
    '<option value="">未設定</option>' +
    options
      .map(
        (f) =>
          `<option value="${esc(f.folderId)}"${f.folderId === currentId ? " selected" : ""}>${esc(f.name)}</option>`,
      )
      .join("");
  select.value = currentId;
}

/* ---------- Enterキーによる暗黙送信の防止 ---------- */
// レシピ登録・編集フォームは入力項目が多く、入力欄でEnterを押しただけで
// ブラウザの暗黙送信（implicit submission）が走ると、途中までの内容で
// 保存されて画面が閉じてしまう。そのため、textarea（メモ欄の改行）以外の
// 入力欄・プルダウンでのEnterは送信させない。
// IME変換中のEnter（変換確定）でも、ブラウザによっては送信が走ることが
// あるため、isComposing の場合も含めて止める。
// 保存ボタン自体にフォーカスがあるときのEnter / Spaceは、通常の
// ボタン操作としてそのまま通す（BUTTON要素は対象外）。
function preventEnterSubmit(form) {
  if (!form) return;
  form.addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    const target = e.target;
    if (!target || target.tagName === "TEXTAREA") return;
    if (target.tagName === "BUTTON") return;
    if (target.tagName === "INPUT") {
      const type = (target.type || "text").toLowerCase();
      // ボタン類・ファイル選択はEnterでの操作を妨げない
      if (["submit", "button", "reset", "image", "file"].includes(type))
        return;
    } else if (target.tagName !== "SELECT") {
      return;
    }
    e.preventDefault();
  });
}

/* ---------- 初期化 ---------- */
function init() {
  $("filter-type").innerHTML =
    '<option value="">種類：すべて</option>' +
    RECIPE_TYPES.map(
      (t) => `<option value="${esc(t)}">${esc(t)}</option>`,
    ).join("");
  $("f-type").innerHTML = RECIPE_TYPES.map(
    (t) => `<option value="${esc(t)}">${esc(t)}</option>`,
  ).join("");
  $("f-time").innerHTML = TIME_OPTIONS.map(
    (o) => `<option value="${esc(o.value)}">${esc(o.label)}</option>`,
  ).join("");
  $("f-servings").innerHTML = SERVINGS_OPTIONS.map(
    (n) =>
      `<option value="${n}"${n === DEFAULT_SERVINGS ? " selected" : ""}>${n}人前</option>`,
  ).join("");
  $("f-servings").addEventListener("change", updateServingsLegend);
  renderFilterTags();
  renderSettings();
  bindCloseButtons(document);
  bindModalEscape();
  bindBackToTop();

  document.querySelectorAll(".tab").forEach((tab) => {
    tab.addEventListener("click", () => switchView(tab.dataset.view));
  });
  $("btn-add").addEventListener("click", () => openForm(null));

  ["search-input"].forEach((id) => $(id).addEventListener("input", renderList));
  $("filter-author").addEventListener("input", () => {
    updateAuthorFilterClear();
    renderList();
  });
  $("filter-author-clear").addEventListener("click", () => {
    $("filter-author").value = "";
    updateAuthorFilterClear();
    renderList();
    $("filter-author").focus();
  });
  ["filter-type", "filter-time", "filter-sort"].forEach((id) =>
    $(id).addEventListener("change", renderList),
  );

  $("pantry-add").addEventListener("click", addPantryItem);
  $("pantry-input").addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.isComposing) {
      e.preventDefault();
      addPantryItem();
    }
  });

  preventEnterSubmit($("alias-form"));
  updateAliasFormModeUI();
  $("alias-mode-single").addEventListener("click", () =>
    setAliasFormMode("single"),
  );
  $("alias-mode-bulk").addEventListener("click", () =>
    setAliasFormMode("bulk"),
  );
  $("alias-form").addEventListener("submit", submitAliasForm);
  $("alias-name-add").addEventListener("click", () => {
    addAliasNameChipsFromInput();
    $("alias-name-input").focus();
  });
  $("alias-name-input").addEventListener("keydown", (e) => {
    if (e.isComposing) return;
    const childBox = $("alias-child-suggestions");
    const childOpen =
      state.aliasFormMode === "bulk" &&
      childBox &&
      !childBox.hidden &&
      !childBox.classList.contains("is-closing") &&
      state.aliasChildSuggestions.length;
    if (e.key === "ArrowDown" && state.aliasFormMode === "bulk") {
      e.preventDefault();
      if (!childOpen) renderAliasChildSuggestions(true);
      setAliasChildActiveIndex(state.aliasChildActiveIndex + 1);
    } else if (e.key === "ArrowUp" && state.aliasFormMode === "bulk") {
      e.preventDefault();
      if (!childOpen) renderAliasChildSuggestions(true);
      setAliasChildActiveIndex(
        state.aliasChildActiveIndex < 0
          ? state.aliasChildSuggestions.length - 1
          : state.aliasChildActiveIndex - 1,
      );
    } else if (
      e.key === "Enter" &&
      childOpen &&
      state.aliasChildActiveIndex >= 0
    ) {
      e.preventDefault();
      selectAliasChildSuggestion(state.aliasChildActiveIndex);
    } else if (e.key === "Escape" && childOpen) {
      e.preventDefault();
      closeAliasChildSuggestions();
    } else if (e.key === "Tab") {
      closeAliasChildSuggestions();
    } else if (e.key === "Enter") {
      // 候補を選んでいなければ、未登録名も含め入力した名前をそのまま追加する
      e.preventDefault();
      addAliasNameChipsFromInput();
    } else if (
      e.key === "Backspace" &&
      !e.target.value &&
      state.aliasFormNames.length
    ) {
      state.aliasFormNames.pop();
      renderAliasNameChips();
    }
  });
  $("alias-cancel").addEventListener("click", () => {
    resetAliasForm();
    clearInlineMessage("alias-msg");
  });
  bindAliasParentInput();
  bindAliasChildInput();
  bindIngredientNameSuggestions();
  $("alias-search").addEventListener("input", renderAliases);
  $("alias-delete-all").addEventListener("click", deleteAllAliases);

  $("cal-prev").addEventListener("click", () => moveCalendar(-1));
  $("cal-next").addEventListener("click", () => moveCalendar(1));
  $("cal-year-select").addEventListener("change", selectCalendarYearMonth);
  $("cal-month-select").addEventListener("change", selectCalendarYearMonth);
  $("cal-week-select").addEventListener("change", (e) =>
    selectCalendarWeek(e.target.value),
  );
  // 画面幅が変わって月表示⇔週表示の境目を越えたら描き直す
  if (typeof window.matchMedia === "function") {
    const calQuery = window.matchMedia(CAL_WEEK_QUERY);
    const onCalWidthChange = () => renderCalendar();
    if (typeof calQuery.addEventListener === "function")
      calQuery.addEventListener("change", onCalWidthChange);
    else if (typeof calQuery.addListener === "function")
      calQuery.addListener(onCalWidthChange);
  }

  $("f-register-unconfirmed").addEventListener("click", () => {
    registerAllUnconfirmedIngredients();
  });
  document.querySelectorAll("[data-add-row]").forEach((el) => {
    el.addEventListener("click", () => {
      // 追加ボタンにフォーカスが残ると、行が増えてボタンが下へ動いた分
      // ブラウザが追従してスクロールすることがあるため外しておく
      el.blur();
      addIngredientRow(el.dataset.addRow, null, null, {
        preserveScroll: true,
      });
    });
  });
  $("f-photo").addEventListener("input", () => {
    // URLを手で直したら、選択済みの写真ファイルは取り消してURLを優先する
    if (pendingPhoto) {
      clearPendingPhoto();
      setPhotoMsg("");
    }
    updatePhotoPreview();
  });
  $("f-photo-file").addEventListener("change", async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    await acceptPhotoFile(file);
  });
  $("f-photo-paste").addEventListener("click", pastePhotoFromClipboard);
  // フォームを開いている間の貼り付け（Ctrl+V／長押し貼り付け）で、
  // 画像が含まれていれば写真として取り込む。テキストだけの貼り付けは邪魔しない。
  document.addEventListener("paste", async (e) => {
    if ($("form-modal").hidden) return;
    const file = imageFileFromClipboardData(e.clipboardData);
    if (!file) return;
    e.preventDefault();
    await acceptPhotoFile(file);
  });
  $("f-photo-remove").addEventListener("click", () => {
    clearPendingPhoto();
    $("f-photo").value = "";
    setPhotoMsg("");
    updatePhotoPreview();
  });
  $("f-fetch-meta").addEventListener("click", async () => {
    const url = $("f-url").value.trim();
    const msg = $("f-meta-msg");
    if (!url) {
      msg.textContent = "URLを入力してください。";
      return;
    }
    if (state.isMock) {
      msg.textContent =
        "サンプルでは自動取得できません。手入力してください。";
      return;
    }
    msg.textContent = "取得中…";
    try {
      const res = await gasPost("fetchMeta", { url });
      if (res.title && !$("f-title").value.trim())
        $("f-title").value = res.title;
      if (res.image && !$("f-photo").value.trim() && !pendingPhoto) {
        $("f-photo").value = res.image;
        updatePhotoPreview();
      }
      msg.textContent =
        res.title || res.image
          ? "取得しました。"
          : "取得できませんでした。手入力してください。";
    } catch (err) {
      msg.textContent =
        "取得失敗（" + err.message + "）。手入力してください。";
    }
  });
  // 入力欄でのEnterでは保存されないようにする（保存は「保存」ボタンから）
  preventEnterSubmit($("recipe-form"));
  $("recipe-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const selectionProblem = validateFormIngredientSelections();
    if (selectionProblem) {
      alert(selectionProblem.error);
      if (selectionProblem.input) {
        selectionProblem.input.focus({ preventScroll: false });
        renderIngredientNameSuggestions(selectionProblem.input, true);
      }
      return;
    }
    const recipe = collectFormRecipe();
    if (!recipe.title) {
      alert("タイトルを入力してください");
      return;
    }
    const submitBtn = $("f-submit");
    if (submitBtn && submitBtn.disabled) return;
    if (submitBtn) submitBtn.disabled = true;
    showBusy(
      pendingPhoto && !state.isMock ? "写真をアップロード中…" : "保存中…",
    );
    try {
      // 環境の取り違え時は、写真アップロードも含めて保存を止める
      assertEnvWritable();
      if (pendingPhoto) {
        if (state.isMock) {
          // モックでは縮小済みdataURLをそのまま保存して見た目確認できるようにする
          if (pendingPhoto.dataUrl.length > PHOTO_MOCK_WARN_CHARS) {
            setPhotoMsg(
              `写真が大きいため（約${formatBytes(pendingPhoto.bytes)}）、容量を圧迫する可能性があります。`,
            );
          }
          recipe.photoUrl = pendingPhoto.dataUrl;
        } else {
          setPhotoMsg("アップロード中…");
          // アップロードに失敗したら例外で止まり、レシピは保存されない
          recipe.photoUrl = await apiUploadPhoto(pendingPhoto, () =>
            updateBusy("写真をアップロード中…（再試行中）"),
          );
          updateBusy("保存中…");
        }
      }
      await apiSaveRecipe(recipe, () => updateBusy("保存中…（再試行中）"));
      clearPendingPhoto();
      setPhotoMsg("");
      closeModal("form");
      renderAll();
      showStatus("保存しました");
    } catch (err) {
      // モーダルは閉じず、入力内容と選択済み写真をそのまま残す。
      alert(
        "保存エラー: " +
          friendlyErrorMessage(err) +
          "\n入力内容はそのまま残っています。",
      );
    } finally {
      hideBusy();
      if (submitBtn) submitBtn.disabled = false;
    }
  });

  $("settings-save").addEventListener("click", async () => {
    localStorage.setItem(LS.envOverride, $("env-override").value);
    localStorage.setItem(LS.gasDev, $("gas-dev").value.trim());
    localStorage.setItem(LS.gasProd, $("gas-prod").value.trim());
    setInlineMessage("settings-msg", "読み込み中…", "progress");
    try {
      await loadData();
      setInlineMessage(
        "settings-msg",
        `保存しました（${state.env === "dev" ? "開発" : "本番"}${state.isMock ? "・サンプル" : ""}）。`,
      );
    } catch (err) {
      setInlineMessage("settings-msg", "読み込み失敗: " + err.message, "error");
    }
  });
  $("settings-test").addEventListener("click", async () => {
    const env = detectEnv();
    const url = ($("gas-" + env).value || "").trim();
    if (!url) {
      setInlineMessage("settings-msg", "GAS URLが未入力です。", "error");
      return;
    }
    setInlineMessage("settings-msg", "確認中…", "progress");
    try {
      const res = await fetch(
        url + (url.includes("?") ? "&" : "?") + "action=list",
      );
      const data = await res.json();
      if (data && !data.error) {
        const gasEnv = normalizeGasEnv(data.env);
        setInlineMessage(
          "settings-msg",
          `接続OK（レシピ ${(data.recipes || []).length}件）` +
            (gasEnv
              ? checkEnvMismatch(env, gasEnv)
                ? `。警告：接続先は${envLabel(gasEnv)}用です。URLを確認してください。`
                : `。接続先は${envLabel(gasEnv)}用です。`
              : "。接続先の環境は不明です。"),
          gasEnv && checkEnvMismatch(env, gasEnv) ? "error" : "success",
        );
      } else {
        setInlineMessage("settings-msg", "エラー: " + (data && data.error), "error");
      }
    } catch (err) {
      setInlineMessage("settings-msg", "接続失敗: " + err.message, "error");
    }
  });
  $("pantry-folder-load").addEventListener("click", async () => {
    setInlineMessage("pantry-folder-msg", "取得中…", "progress");
    try {
      const folders = await loadShoppingFolders();
      renderPantryFolderSetting();
      setInlineMessage(
        "pantry-folder-msg",
        folders.length
          ? `フォルダを${folders.length}件取得しました。`
          : "フォルダを取得できません。SHOPPING_GAS_URLを確認してください。",
        folders.length ? "success" : "error",
      );
    } catch (err) {
      setInlineMessage("pantry-folder-msg", "取得エラー: " + err.message, "error");
    }
  });
  $("pantry-folder-save").addEventListener("click", async () => {
    const select = $("pantry-folder");
    const folderId = select ? select.value : "";
    const folderName =
      folderId && select.selectedOptions[0]
        ? select.selectedOptions[0].textContent.trim()
        : "";
    try {
      await apiSaveSettings({
        pantryFolderId: folderId,
        pantryFolderName: folderName,
      });
      setInlineMessage(
        "pantry-folder-msg",
        folderId
          ? `補充先を「${folderName}」に保存しました。`
          : "補充先を未設定に戻しました。",
      );
      renderPantryFolderSetting();
      // フォルダ未設定で止まっていた「なくなりそう」があれば続けて送る
      // （保存中に「十分」へ戻されたアイテムは送らない）
      if (folderId && state.pantryFolderPrompt) {
        const items = pantryPromptItems(prunePantryFolderPrompt());
        state.pantryFolderPrompt = null;
        if (items.length) {
          switchView("pantry");
          await sendPantryLowItemsWithFeedback(items);
        }
      }
    } catch (err) {
      setInlineMessage("pantry-folder-msg", "保存エラー: " + err.message, "error");
    }
  });
  $("mock-reset").addEventListener("click", async () => {
    if (!confirm("サンプルを初期化しますか？")) return;
    localStorage.removeItem(LS.mock);
    await loadData();
    showStatus("初期化しました");
  });

  loadData().catch((err) => {
    showStatus(
      "読み込み失敗: " + err.message + "（GAS URLを確認）",
      "error",
    );
    // 失敗時も画面が真っ白にならないようサンプルで表示
    state.isMock = true;
    state.gasEnv = "";
    state.envMismatch = false;
    state.data = loadMock();
    state.aliasRows = normalizeAliasRows(state.data.aliases);
    state.data.aliases = prepareAliasRows(state.aliasRows);
    buildAliasMap(state.data.aliases);
    renderAll();
  });
}

if (typeof document !== "undefined") {
  document.addEventListener("DOMContentLoaded", init);
}

// テスト用に主要関数を公開（ブラウザでは無害）
if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    normalizeName,
    normalizeAliasRows,
    prepareAliasRows,
    parseAliasNames,
    validateAliasInput,
    buildAliasFamilyRows,
    aliasDescendantKeys,
    aliasTreeEntries,
    aliasCategoryLabel,
    aliasEffectiveCategory,
    buildAliasMap,
    resolveName,
    namesMatch,
    calcMissing,
    stripParenthetical,
    pantryLegacyMatchName,
    pantryMatchKeys,
    pantryItemMatchType,
    aliasParentCandidates,
    aliasChildCandidates,
    aliasNameCandidates,
    foodMasterCandidates,
    findFoodMasterItem,
    isFoodMasterName,
    foodMasterCreateCandidate,
    buildFoodMasterRowsWithNew,
    buildFoodMasterRowsWithNewNames,
    validateIngredientSelections,
    ingredientNoteHtml,
    isSamePantryItem,
    isPantryIngredient,
    matchedPantryNames,
    matchedPantryInfo,
    pantryMatchHtml,
    autoAliasCategory,
    aliasCategoryOrder,
    isPantryLow,
    pantryKey,
    pantryPromptItems,
    setPantryFolderPromptItems,
    addToPantryFolderPrompt,
    removeFromPantryFolderPrompt,
    prunePantryFolderPrompt,
    isArumonoOk,
    mainIngredientSection,
    sortPlans,
    normalizeGasEnv,
    checkEnvMismatch,
    checkProdMock,
    isPrivateIpHost,
    isTestFolderName,
    weekStartOf,
    addDays,
    weekTitle,
    monthValue,
    parseMonthValue,
    calendarYearOptions,
    weekRangeLabel,
    weeksForMonth,
    applyRecipeLocal,
    applyDeleteRecipeLocal,
    applyPlanLocal,
    applyDeletePlanLocal,
    applyPantryLocal,
    applyDeletePantryLocal,
    dataUrlBytes,
    friendlyErrorMessage,
    isRetryableCommunicationError,
    isLockConflictError,
    MEALS,
    ALIAS_CATEGORIES,
  };
}
