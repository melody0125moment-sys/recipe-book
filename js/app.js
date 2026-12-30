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
  "簡単",
  "ちょっと大変",
  "作り置き",
  "お弁当",
  "節約",
];
// 「ありものでOK」は手動タグではなく、常備材料からの自動判定バッジ。
// 登録・編集フォームのタグ選択肢には出さず、一覧の絞り込みチップにだけ出す。
const ARUMONO_LABEL = "ありものでOK";
const MEALS = ["朝", "ブランチ", "昼", "夜"];
// 何人前の分量か。デフォルトは2人前（カレー系などは4人前などに変えられる）
const SERVINGS_OPTIONS = [1, 2, 3, 4, 5, 6, 8];
const DEFAULT_SERVINGS = 2;
// 未設定・旧データは2人前として扱う
function servingsOf(recipe) {
  const n = Number(recipe && recipe.servings);
  return n > 0 ? n : DEFAULT_SERVINGS;
}

// 別名表の初期データ（canonical = 代表表記）。シートの aliases タブでも管理できる。
const SEED_ALIASES = [
  {
    canonical: "ねぎ",
    aliases: ["葱", "ネギ", "青ねぎ", "青葱", "小ねぎ", "万能ねぎ"],
  },
  { canonical: "長ねぎ", aliases: ["長葱", "白ねぎ", "白葱"] },
  {
    canonical: "玉ねぎ",
    aliases: ["玉葱", "たまねぎ", "タマネギ", "オニオン"],
  },
  { canonical: "にんじん", aliases: ["人参", "ニンジン", "キャロット"] },
  { canonical: "じゃがいも", aliases: ["馬鈴薯", "ジャガイモ", "ポテト"] },
  { canonical: "さつまいも", aliases: ["薩摩芋", "サツマイモ"] },
  { canonical: "たまご", aliases: ["鶏卵", "卵", "玉子", "タマゴ"] },
  { canonical: "鶏もも肉", aliases: ["鶏モモ肉", "とりもも肉", "チキンもも"] },
  { canonical: "鶏むね肉", aliases: ["鶏ムネ肉", "鶏胸肉", "とりむね肉"] },
  { canonical: "豚バラ肉", aliases: ["豚ばら肉", "豚バラ"] },
  {
    canonical: "ひき肉",
    aliases: ["挽き肉", "ミンチ", "合いびき肉", "合挽き肉"],
  },
  { canonical: "しょうゆ", aliases: ["醤油", "しょう油", "ショウユ"] },
  { canonical: "みりん", aliases: ["味醂", "ミリン"] },
  {
    canonical: "砂糖",
    aliases: ["さとう", "サトウ", "上白糖", "グラニュー糖"],
  },
  { canonical: "塩", aliases: ["しお", "食塩"] },
  { canonical: "にんにく", aliases: ["大蒜", "ニンニク", "ガーリック"] },
  { canonical: "しょうが", aliases: ["生姜", "ショウガ", "ジンジャー"] },
  { canonical: "きゅうり", aliases: ["胡瓜", "キュウリ"] },
  { canonical: "なす", aliases: ["茄子", "ナス"] },
  { canonical: "ピーマン", aliases: ["ぴーまん"] },
  { canonical: "トマト", aliases: ["とまと"] },
  { canonical: "キャベツ", aliases: ["きゃべつ", "甘藍"] },
  { canonical: "レタス", aliases: ["れたす"] },
  { canonical: "ほうれん草", aliases: ["ほうれんそう", "ホウレンソウ"] },
  { canonical: "もやし", aliases: ["モヤシ"] },
  { canonical: "豆腐", aliases: ["とうふ", "トウフ"] },
  { canonical: "牛乳", aliases: ["ぎゅうにゅう", "ミルク"] },
  { canonical: "バター", aliases: ["ばたー"] },
  { canonical: "チーズ", aliases: ["ちーず"] },
  { canonical: "小麦粉", aliases: ["こむぎこ", "薄力粉"] },
  { canonical: "片栗粉", aliases: ["かたくりこ"] },
  { canonical: "ごま油", aliases: ["胡麻油", "ゴマ油"] },
  { canonical: "サラダ油", aliases: ["植物油"] },
  { canonical: "お米", aliases: ["米", "こめ", "ごはん", "白米"] },
  { canonical: "味噌", aliases: ["みそ", "ミソ"] },
  { canonical: "だし", aliases: ["出汁", "ダシ", "和風だし"] },
  { canonical: "カレールー", aliases: ["カレールウ"] },
  { canonical: "えび", aliases: ["海老", "エビ", "シュリンプ"] },
  { canonical: "いか", aliases: ["烏賊", "イカ"] },
  { canonical: "鮭", aliases: ["さけ", "シャケ", "サーモン"] },
  { canonical: "さば", aliases: ["鯖", "サバ"] },
  { canonical: "きのこ", aliases: ["キノコ", "茸"] },
  { canonical: "しめじ", aliases: ["シメジ"] },
  { canonical: "えのき", aliases: ["榎", "エノキ"] },
  { canonical: "しいたけ", aliases: ["椎茸", "シイタケ"] },
  { canonical: "ブロッコリー", aliases: ["ぶろっこりー"] },
  { canonical: "アボカド", aliases: ["あぼかど"] },
  { canonical: "レモン", aliases: ["れもん", "檸檬"] },
];

/* ---------- 表記ゆれの正規化 ---------- */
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

let aliasMap = new Map(); // 正規化した別名 -> 正規化した代表表記
let canonicalDisplayMap = new Map(); // 正規化した代表表記 -> 表示用の代表表記
function buildAliasMap(aliases) {
  aliasMap = new Map();
  canonicalDisplayMap = new Map();
  (aliases || []).forEach((row) => {
    const canonical = normalizeName(row.canonical);
    if (!canonical) return;
    canonicalDisplayMap.set(canonical, String(row.canonical).trim());
    aliasMap.set(canonical, canonical);
    (row.aliases || []).forEach((a) => {
      const key = normalizeName(a);
      if (key) aliasMap.set(key, canonical);
    });
  });
}
function resolveName(value) {
  const n = normalizeName(value);
  return aliasMap.get(n) || n;
}
// 材料名同士が同じ食材か（正規化＋別名展開での完全一致のみ。
// 部分一致にすると「ねぎ」で「玉ねぎ」まで揃った扱いになるため使わない）
function namesMatch(a, b) {
  const ra = resolveName(a);
  const rb = resolveName(b);
  if (!ra || !rb) return false;
  return ra === rb;
}
// 別名表で代表表記に解決できるものは代表表記を返す（例: 葱→ねぎ、玉葱→玉ねぎ）。
// 長ねぎのように代表表記そのものはそのまま。解決できないものは入力のまま。
function canonicalName(value) {
  const trimmed = String(value == null ? "" : value).trim();
  if (!trimmed) return "";
  return canonicalDisplayMap.get(resolveName(trimmed)) || trimmed;
}
function mealOrder(meal) {
  const idx = MEALS.indexOf(meal || "");
  return idx >= 0 ? idx : MEALS.length; // 未設定は最後
}
// 日付→食事順（朝→ブランチ→昼→夜→未設定）で安定して並べる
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
    `<option value=""${!selected ? " selected" : ""}>食事：未設定</option>` +
    MEALS.map(
      (m) =>
        `<option value="${esc(m)}"${m === selected ? " selected" : ""}>${esc(m)}</option>`,
    ).join("")
  );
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
    (name) => ({ name, createdAt: fmt(today) }),
  );
  return { recipes, plans, aliases: SEED_ALIASES, pantry };
}

/* ---------- 状態・環境 ---------- */
const LS = {
  gasDev: "recipebook_gas_dev",
  gasProd: "recipebook_gas_prod",
  envOverride: "recipebook_env_override",
  mock: "recipebook_mock_v1",
  haveUsePantry: "recipebook_have_use_pantry",
};
const state = {
  env: "dev", // 'dev' | 'prod'
  gasUrl: "",
  isMock: true,
  data: { recipes: [], plans: [], aliases: [], pantry: [] },
  filterTags: new Set(),
  haveItems: [],
  haveUsePantry:
    typeof localStorage === "undefined" ||
    localStorage.getItem(LS.haveUsePantry) !== "0",
  calCursor: null, // Date（表示中の月）
  selectedDate: "",
  detailRecipeId: "",
  shoppingRecipeId: "",
};

function detectEnv() {
  const override = localStorage.getItem(LS.envOverride) || "auto";
  if (override === "dev" || override === "prod") return override;
  const host = location.hostname;
  if (
    location.protocol === "file:" ||
    host === "localhost" ||
    host === "127.0.0.1" ||
    host === ""
  )
    return "dev";
  return "prod";
}
function gasUrlFor(env) {
  return (
    localStorage.getItem(env === "dev" ? LS.gasDev : LS.gasProd) || ""
  ).trim();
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
async function gasGet(params) {
  const url = new URL(state.gasUrl);
  Object.entries(params || {}).forEach(([k, v]) => url.searchParams.set(k, v));
  const res = await fetch(url.toString(), { method: "GET" });
  if (!res.ok) throw new Error("通信に失敗しました（HTTP " + res.status + "）");
  const data = await res.json();
  if (data && data.error) throw new Error(data.error);
  return data;
}
async function gasPost(action, payload) {
  const res = await fetch(state.gasUrl, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify({ action, payload: payload || {} }),
  });
  if (!res.ok) throw new Error("通信に失敗しました（HTTP " + res.status + "）");
  const data = await res.json();
  if (data && data.error) throw new Error(data.error);
  return data;
}

function loadMock() {
  try {
    const raw = localStorage.getItem(LS.mock);
    if (raw) {
      const data = JSON.parse(raw);
      // 旧モックデータへの移行: 常備材料が無ければサンプル常備を足す
      // （空配列＝全部削除済みの場合は足さない）
      if (!Array.isArray(data.pantry)) data.pantry = seedMockData().pantry;
      (data.plans || []).forEach((p) => {
        if (p.meal === undefined) p.meal = "";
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
  localStorage.setItem(LS.mock, JSON.stringify(state.data));
}

async function loadData() {
  state.env = detectEnv();
  state.gasUrl = gasUrlFor(state.env);
  state.isMock = !state.gasUrl;
  renderEnvBadge();
  if (state.isMock) {
    state.data = loadMock();
  } else {
    const data = await gasGet({ action: "list" });
    state.data = {
      recipes: data.recipes || [],
      plans: data.plans || [],
      aliases:
        data.aliases && data.aliases.length ? data.aliases : SEED_ALIASES,
      pantry: data.pantry || [],
    };
  }
  buildAliasMap(state.data.aliases);
  renderAll();
}

async function apiSaveRecipe(recipe) {
  if (state.isMock) {
    const idx = state.data.recipes.findIndex((r) => r.id === recipe.id);
    if (idx >= 0) state.data.recipes[idx] = recipe;
    else state.data.recipes.unshift(recipe);
    saveMock();
    return { ok: true };
  }
  const res = await gasPost("saveRecipe", { recipe });
  await loadData();
  return res;
}
async function apiDeleteRecipe(id) {
  if (state.isMock) {
    state.data.recipes = state.data.recipes.filter((r) => r.id !== id);
    state.data.plans = state.data.plans.filter((p) => p.recipeId !== id);
    saveMock();
    return { ok: true };
  }
  const res = await gasPost("deleteRecipe", { id });
  await loadData();
  return res;
}
async function apiSavePlan(plan) {
  if (state.isMock) {
    const idx = state.data.plans.findIndex((p) => p.id === plan.id);
    if (idx >= 0) state.data.plans[idx] = plan;
    else state.data.plans.push(plan);
    saveMock();
    return { ok: true };
  }
  const res = await gasPost("savePlan", { plan });
  await loadData();
  return res;
}
async function apiDeletePlan(id) {
  if (state.isMock) {
    state.data.plans = state.data.plans.filter((p) => p.id !== id);
    saveMock();
    return { ok: true };
  }
  const res = await gasPost("deletePlan", { id });
  await loadData();
  return res;
}

async function apiSavePantry(name) {
  if (state.isMock) {
    if (!state.data.pantry.some((item) => namesMatch(pantryItemName(item), name))) {
      state.data.pantry.push({ name, createdAt: todayStr() });
      saveMock();
    }
    return { ok: true };
  }
  const res = await gasPost("savePantry", { name });
  await loadData();
  return res;
}
async function apiDeletePantry(name) {
  if (state.isMock) {
    state.data.pantry = state.data.pantry.filter(
      (item) => !namesMatch(pantryItemName(item), name),
    );
    saveMock();
    return { ok: true };
  }
  const res = await gasPost("deletePantry", { name });
  await loadData();
  return res;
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
function pantryNames() {
  return (state.data.pantry || []).map(pantryItemName).filter(Boolean);
}
function isPantryIngredient(name, pantryItems) {
  const items = pantryItems === undefined ? pantryNames() : pantryItems;
  return items.some((item) => namesMatch(pantryItemName(item), name));
}
// 材料（メイン）が常備材料＋サブ材料の代替で全部揃うか（＋αは含めない）
function isArumonoOk(recipe, pantryItems) {
  const mains = (recipe.ingredients || []).filter((i) => i.kind === "main");
  if (!mains.length) return false;
  const items = (pantryItems === undefined ? pantryNames() : pantryItems).map(
    pantryItemName,
  );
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
function showStatus(msg) {
  const el = $("status-msg");
  el.textContent = msg;
  el.hidden = !msg;
  if (msg)
    setTimeout(() => {
      el.hidden = true;
    }, 5000);
}
function renderEnvBadge() {
  const badge = $("env-badge");
  badge.textContent = state.env === "dev" ? "開発" : "本番";
  badge.classList.toggle("prod", state.env === "prod");
  $("mode-badge").hidden = !state.isMock;
}
function allIngredientNames() {
  const names = new Set();
  state.data.recipes.forEach((r) =>
    (r.ingredients || []).forEach((i) => {
      if (i.name) names.add(i.name);
    }),
  );
  (state.data.aliases || []).forEach((a) => names.add(a.canonical));
  pantryNames().forEach((n) => names.add(n));
  return [...names].sort();
}
function renderIngredientDatalist() {
  $("ingredient-names").innerHTML = allIngredientNames()
    .map((n) => `<option value="${esc(n)}"></option>`)
    .join("");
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
  const sort = $("filter-sort").value;
  let list = state.data.recipes.filter((r) => {
    if (!recipeMatchesKeyword(r, query)) return false;
    if (type && r.type !== type) return false;
    if (time !== null && !(Number(r.timeMin) > 0 && Number(r.timeMin) <= time))
      return false;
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
  return `<button class="recipe-card" type="button" data-recipe-id="${esc(recipe.id)}">
    ${photo}
    <div class="card-body">
      <p class="card-title">${esc(recipe.title)}</p>
      <div class="card-author">${esc(recipe.author || "")}</div>
      <div class="card-meta">${meta}</div>
      <div class="tag-list">${tags}</div>
    </div>
  </button>`;
}

function renderList() {
  const list = filteredRecipes();
  $("recipe-grid").innerHTML = list.map(cardHtml).join("");
  $("list-empty").hidden = list.length > 0;
  $("list-count").textContent = `${list.length}件`;
  document.querySelectorAll("[data-recipe-id]").forEach((el) => {
    el.addEventListener("click", () => openDetail(el.dataset.recipeId));
  });
}
function renderFilterTags() {
  $("filter-tags").innerHTML = [...RECIPE_TAGS, ARUMONO_LABEL].map(
    (t) =>
      `<button type="button" class="chip ${state.filterTags.has(t) ? "is-on" : ""}" data-filter-tag="${esc(t)}">${esc(t)}</button>`,
  ).join("");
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
function ingredientSection(title, items, mainById) {
  if (!items.length) return "";
  const lis = items
    .map((i) => {
      const subFor =
        i.kind === "sub" && mainById[i.subForId]
          ? `<span class="muted">（${esc(mainById[i.subForId].name)}の代替）</span>`
          : "";
      return `<li><span>${esc(i.name)}${subFor}</span><span class="amount">${esc(i.amount || "")}</span></li>`;
    })
    .join("");
  return `<h3>${title}</h3><ul class="ingredient-list">${lis}</ul>`;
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
          (p) => `<div class="day-entry">
        <span class="grow">${formatDateJa(p.date)}${p.meal ? `・${esc(p.meal)}` : ""}・${p.status === "cooked" ? "作った" : "作る予定"}</span>
        <select class="plan-meal-select" data-plan-meal="${esc(p.id)}" aria-label="食事ラベルを変更">${mealOptionsHtml(p.meal || "")}</select>
        <input class="plan-date-input" type="date" value="${esc(p.date)}" data-plan-date="${esc(p.id)}" aria-label="日付を変更">
        ${p.status === "planned" ? `<button class="btn btn-small" type="button" data-plan-cooked="${esc(p.id)}"><i class="fa-solid fa-check" aria-hidden="true"></i>作った</button>` : ""}
        <button class="btn btn-small btn-danger" type="button" data-plan-delete="${esc(p.id)}"><i class="fa-solid fa-trash-can" aria-hidden="true"></i>削除</button>
      </div>`,
        )
        .join("")
    : '<p class="muted">まだ記録がありません。</p>';

  $("detail-body").innerHTML = `
    ${recipe.photoUrl ? `<img class="detail-photo" src="${esc(recipe.photoUrl)}" alt="">` : ""}
    <h2 style="margin-top:.8rem">${esc(recipe.title)}</h2>
    <div class="card-meta">
      <span>${esc(recipe.type || "")}</span>
      <span>${servingsOf(recipe)}人前</span>
      ${formatTimeMin(recipe.timeMin) ? `<span>${formatTimeMin(recipe.timeMin)}</span>` : ""}
      ${recipe.author ? `<span>レシピ開発者：${esc(recipe.author)}</span>` : ""}
      <span>${stats.count}回調理済み</span>
      ${stats.last ? `<span>最後に作った日 ${formatDateJa(stats.last)}</span>` : ""}
    </div>
    ${arumonoBadgeHtml(recipe) || manualTags(recipe).length ? `<div class="tag-list">${arumonoBadgeHtml(recipe)}${manualTags(recipe).map((t) => `<span class="tag">${esc(t)}</span>`).join("")}</div>` : ""}
    ${recipe.memo ? `<p>${esc(recipe.memo)}</p>` : ""}
    ${ingredientSection(
      `材料（${servingsOf(recipe)}人前）`,
      ingredients.filter((i) => i.kind === "main"),
      mainById,
    )}
    ${ingredientSection(
      "サブ材料（代替できるもの）",
      ingredients.filter((i) => i.kind === "sub"),
      mainById,
    )}
    ${ingredientSection(
      "＋α材料（あってもいいもの）",
      ingredients.filter((i) => i.kind === "plus"),
      mainById,
    )}
    <div class="btn-row detail-actions">
      <div class="btn-group">
        ${recipe.url ? `<a class="btn btn-primary" href="${esc(recipe.url)}" target="_blank" rel="noopener" style="text-decoration:none"><i class="fa-solid fa-arrow-up-right-from-square" aria-hidden="true"></i>作り方を開く</a>` : ""}
        <button class="btn" type="button" id="detail-shopping"><i class="fa-solid fa-cart-shopping" aria-hidden="true"></i>買い物へ送る</button>
      </div>
      <div class="btn-group">
        <button class="btn" type="button" id="detail-edit"><i class="fa-solid fa-pen" aria-hidden="true"></i>編集</button>
        <button class="btn btn-danger" type="button" id="detail-delete"><i class="fa-solid fa-trash-can" aria-hidden="true"></i>削除</button>
      </div>
    </div>
    <h3>予定・記録を追加</h3>
    <form id="detail-plan-form" class="plan-form">
      <input type="date" id="detail-plan-date" value="${todayStr()}" required>
      <select id="detail-plan-meal" aria-label="食事ラベル">${mealOptionsHtml("")}</select>
      <select id="detail-plan-status">
        <option value="planned">作る予定</option>
        <option value="cooked">作った</option>
      </select>
      <button class="btn btn-primary" type="submit"><i class="fa-solid fa-plus" aria-hidden="true"></i>追加</button>
    </form>
    <h3>予定・記録の履歴</h3>
    ${historyHtml}
  `;
  $("detail-modal").hidden = false;

  $("detail-edit").addEventListener("click", () => {
    closeModal("detail");
    openForm(recipe);
  });
  $("detail-delete").addEventListener("click", async () => {
    if (
      !confirm(
        `「${recipe.title}」を削除しますか？予定・記録も一緒に消えます。`,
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
        showStatus("日付を変更しました");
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
        showStatus("食事ラベルを変更しました");
      } catch (err) {
        alert("エラー: " + err.message);
        el.value = plan.meal || "";
      }
    });
  });
  root.querySelectorAll("[data-plan-cooked]").forEach((el) => {
    el.addEventListener("click", async () => {
      const plan = state.data.plans.find((p) => p.id === el.dataset.planCooked);
      if (!plan) return;
      try {
        await apiSavePlan({ ...plan, status: "cooked" });
        renderAll();
        if (after) after();
      } catch (err) {
        alert("エラー: " + err.message);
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
function ingredientRowHtml(kind, item) {
  const name = esc(item ? item.name : "");
  const amount = esc(item ? item.amount : "");
  const idAttr = item && item.id ? ` data-ing-id="${esc(item.id)}"` : "";
  if (kind === "sub") {
    return `<div class="ingredient-row sub" data-row-kind="sub"${idAttr}>
      <select class="sub-for" aria-label="代替する材料"></select>
      <input class="ing-name" type="text" list="ingredient-names" placeholder="代替材料名" value="${name}">
      <input class="ing-amount" type="text" placeholder="分量" value="${amount}">
      <button class="row-remove" type="button" aria-label="行を削除"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button>
    </div>`;
  }
  return `<div class="ingredient-row" data-row-kind="${kind}"${idAttr}>
    <input class="ing-name" type="text" list="ingredient-names" placeholder="材料名" value="${name}">
    <input class="ing-amount" type="text" placeholder="分量（${esc(currentFormServings())}人前）" value="${amount}">
    <button class="row-remove" type="button" aria-label="行を削除"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button>
  </div>`;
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

function addIngredientRow(kind, item, subForIndex) {
  const container = $(
    kind === "main"
      ? "f-main-rows"
      : kind === "sub"
        ? "f-sub-rows"
        : "f-plus-rows",
  );
  container.insertAdjacentHTML("beforeend", ingredientRowHtml(kind, item));
  const row = container.lastElementChild;
  row.querySelector(".row-remove").addEventListener("click", () => {
    row.remove();
    refreshSubForOptions();
  });
  if (kind === "main") {
    row
      .querySelector(".ing-name")
      .addEventListener("input", () => refreshSubForOptions());
  }
  if (kind === "sub") {
    refreshSubForOptions();
    if (subForIndex !== undefined && subForIndex !== null && subForIndex >= 0) {
      row.querySelector(".sub-for").value = String(subForIndex);
    }
  }
}

function openForm(recipe) {
  $("form-title").textContent = recipe ? "レシピ編集" : "レシピ登録";
  $("f-id").value = recipe ? recipe.id : "";
  $("f-url").value = recipe ? recipe.url || "" : "";
  $("f-title").value = recipe ? recipe.title : "";
  $("f-photo").value = recipe ? recipe.photoUrl || "" : "";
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
  $("form-modal").hidden = false;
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
    mains.push({
      id: row.dataset.ingId || uid(),
      kind: "main",
      name,
      amount: row.querySelector(".ing-amount").value.trim(),
      subForId: "",
    });
  });
  const ingredients = mains.filter(Boolean);
  document.querySelectorAll("#f-sub-rows .ingredient-row").forEach((row) => {
    const name = row.querySelector(".ing-name").value.trim();
    if (!name) return;
    const idx = row.querySelector(".sub-for").value;
    const target = idx !== "" ? mains[Number(idx)] : null;
    ingredients.push({
      id: row.dataset.ingId || uid(),
      kind: "sub",
      name,
      amount: row.querySelector(".ing-amount").value.trim(),
      subForId: target ? target.id : "",
    });
  });
  document.querySelectorAll("#f-plus-rows .ingredient-row").forEach((row) => {
    const name = row.querySelector(".ing-name").value.trim();
    if (!name) return;
    ingredients.push({
      id: row.dataset.ingId || uid(),
      kind: "plus",
      name,
      amount: row.querySelector(".ing-amount").value.trim(),
      subForId: "",
    });
  });
  return {
    id: existingId || uid(),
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
    createdAt: existing ? existing.createdAt || todayStr() : todayStr(),
    ingredients,
  };
}

function updatePhotoPreview() {
  const url = $("f-photo").value.trim();
  const img = $("f-photo-preview");
  if (url) {
    img.src = url;
    img.hidden = false;
  } else {
    img.hidden = true;
    img.removeAttribute("src");
  }
}

/* ---------- ある材料で探す ---------- */
// レシピの材料が、家にある材料でどれだけ揃うかを計算する
function calcMissing(recipe, haveItems) {
  const ingredients = recipe.ingredients || [];
  const mains = ingredients.filter((i) => i.kind === "main");
  const subs = ingredients.filter((i) => i.kind === "sub");
  const missing = [];
  let matched = 0;
  mains.forEach((main) => {
    const okMain = haveItems.some((h) => namesMatch(h, main.name));
    const okSub = subs
      .filter((s) => s.subForId === main.id)
      .some((s) => haveItems.some((h) => namesMatch(h, s.name)));
    if (okMain || okSub) matched += 1;
    else missing.push(main);
  });
  return { total: mains.length, matched, missing };
}

function renderHave() {
  $("have-chips").innerHTML = state.haveItems
    .map(
      (item, idx) =>
        `<span class="chip static">${esc(item)}<button type="button" class="chip-x" data-have-remove="${idx}" aria-label="削除" style="border:none;background:none;cursor:pointer"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button></span>`,
    )
    .join("");
  document.querySelectorAll("[data-have-remove]").forEach((el) => {
    el.addEventListener("click", () => {
      state.haveItems.splice(Number(el.dataset.haveRemove), 1);
      renderHave();
    });
  });

  const box = $("have-results");
  const pantry = state.haveUsePantry ? pantryNames() : [];
  const effectiveHave = [...state.haveItems, ...pantry];
  const pantryNote = $("have-pantry-note");
  if (pantryNote) {
    pantryNote.textContent = pantryNames().length
      ? `（常備材料 ${pantryNames().length}件）`
      : "（常備材料は未登録です。設定画面で登録できます）";
  }
  if (!effectiveHave.length) {
    box.innerHTML =
      '<p class="empty">材料を追加すると、作れる順にレシピが並びます。</p>';
    return;
  }
  const results = state.data.recipes
    .map((r) => ({ recipe: r, ...calcMissing(r, effectiveHave) }))
    .filter((r) => r.total > 0)
    .sort(
      (a, b) => a.missing.length - b.missing.length || b.matched - a.matched,
    );
  box.innerHTML =
    results
      .map(
        ({ recipe, total, matched, missing }) => `
    <div class="have-result" data-have-recipe="${esc(recipe.id)}">
      <div class="head">
        <strong>${esc(recipe.title)}</strong>
        ${
          missing.length === 0
            ? '<span class="badge-ok">材料が全部ある</span>'
            : `<span class="badge-missing">あと${missing.length}つ</span>`
        }
      </div>
      <div class="muted">${esc(recipe.type || "")}・${servingsOf(recipe)}人前${formatTimeMin(recipe.timeMin) ? `・${formatTimeMin(recipe.timeMin)}` : ""}・材料 ${matched}/${total} 揃ってる</div>
      ${missing.length ? `<div class="muted">足りないもの：${missing.map((m) => esc(m.name)).join("、")}</div>` : ""}
    </div>`,
      )
      .join("") || '<p class="empty">レシピがありません。</p>';
  box.querySelectorAll("[data-have-recipe]").forEach((el) => {
    el.addEventListener("click", () => openDetail(el.dataset.haveRecipe));
  });
}

/* ---------- カレンダー ---------- */
function renderCalendar() {
  if (!state.calCursor) {
    const now = new Date();
    state.calCursor = new Date(now.getFullYear(), now.getMonth(), 1);
  }
  const year = state.calCursor.getFullYear();
  const month = state.calCursor.getMonth();
  $("cal-title").textContent = `${year}年${month + 1}月`;

  const first = new Date(year, month, 1);
  const start = new Date(year, month, 1 - first.getDay());
  const plansByDate = {};
  state.data.plans.forEach((p) => {
    (plansByDate[p.date] = plansByDate[p.date] || []).push(p);
  });

  let html = ["日", "月", "火", "水", "木", "金", "土"]
    .map((d) => `<div class="cal-dow">${d}</div>`)
    .join("");
  for (let i = 0; i < 42; i += 1) {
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
    if (d.getMonth() !== month) classes.push("other-month");
    if (dateStr === todayStr()) classes.push("today");
    if (dateStr === state.selectedDate) classes.push("selected");
    html += `<button type="button" class="${classes.join(" ")}" data-cal-date="${dateStr}">
      <span class="cal-day-num">${d.getDate()}</span>${entries}
    </button>`;
  }
  $("calendar-grid").innerHTML = html;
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
          return `<div class="day-entry">
        <span class="grow"><strong>${esc(recipe ? recipe.title : "(削除済み)")}</strong>
          <span class="muted">${p.meal ? `${esc(p.meal)}・` : ""}${p.status === "cooked" ? "作った" : "作る予定"}</span></span>
        <select class="plan-meal-select" data-plan-meal="${esc(p.id)}" aria-label="食事ラベルを変更">${mealOptionsHtml(p.meal || "")}</select>
        <input class="plan-date-input" type="date" value="${esc(p.date)}" data-plan-date="${esc(p.id)}" aria-label="日付を変更">
        ${recipe ? `<button class="btn btn-small" type="button" data-day-detail="${esc(recipe.id)}"><i class="fa-solid fa-book-open" aria-hidden="true"></i>詳細</button>` : ""}
        ${p.status === "planned" ? `<button class="btn btn-small" type="button" data-plan-cooked="${esc(p.id)}"><i class="fa-solid fa-check" aria-hidden="true"></i>作った</button>` : ""}
        ${p.status === "planned" && recipe ? `<button class="btn btn-small" type="button" data-day-shopping="${esc(recipe.id)}"><i class="fa-solid fa-cart-shopping" aria-hidden="true"></i>買い物へ送る</button>` : ""}
        <button class="btn btn-small btn-danger" type="button" data-plan-delete="${esc(p.id)}"><i class="fa-solid fa-trash-can" aria-hidden="true"></i>削除</button>
      </div>`;
        })
        .join("")
    : '<p class="muted">この日の予定・記録はありません。</p>';
  $("day-recipe").innerHTML = state.data.recipes
    .map((r) => `<option value="${esc(r.id)}">${esc(r.title)}</option>`)
    .join("");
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
async function openShopping(recipeId) {
  const recipe = recipeById(recipeId);
  if (!recipe) return;
  state.shoppingRecipeId = recipeId;
  const body = $("shopping-body");
  body.innerHTML = '<p class="muted">フォルダ一覧を取得中…</p>';
  $("shopping-modal").hidden = false;

  let folders = [];
  let folderNote = "";
  if (state.isMock) {
    folders = [
      { folderId: "mock-super", name: "スーパー" },
      { folderId: "mock-drug", name: "ドラッグストア" },
    ];
    folderNote = "サンプルデータのため、フォルダもサンプルです。";
  } else {
    try {
      const res = await gasPost("shoppingFolders", {});
      folders = res.folders || [];
      if (!folders.length)
        folderNote =
          "フォルダが取得できませんでした。GASのスクリプトプロパティ SHOPPING_GAS_URL を確認してください。";
    } catch (err) {
      folderNote = "フォルダ取得エラー: " + err.message;
    }
  }

  const ingredients = recipe.ingredients || [];
  const mainById = {};
  ingredients
    .filter((i) => i.kind === "main")
    .forEach((i) => {
      mainById[i.id] = i;
    });
  const kindLabel = { main: "材料", sub: "サブ材料", plus: "＋α材料" };
  const itemsHtml = ingredients
    .map((i, idx) => {
      const inPantry = isPantryIngredient(i.name);
      const checked = i.kind === "main" && !inPantry ? "checked" : "";
      const subNote =
        i.kind === "sub" && mainById[i.subForId]
          ? `（${esc(mainById[i.subForId].name)}の代替）`
          : "";
      return `<label class="shopping-item">
      <input type="checkbox" data-shopping-item="${idx}" ${checked}>
      <span class="grow">${esc(i.name)}${i.amount ? " " + esc(i.amount) : ""}${subNote}</span>
      <span class="kind">${kindLabel[i.kind]}${inPantry ? "・常備" : ""}</span>
    </label>`;
    })
    .join("");

  body.innerHTML = `
    <p><strong>${esc(recipe.title)}</strong>（${servingsOf(recipe)}人前）の材料を送ります。分量は換算せず、そのまま送ります。常備材料は最初からチェックを外してあります。家にあるものもチェックを外してください。サブ材料・＋α材料は必要なものだけチェックしてください。</p>
    ${state.env === "dev" ? '<p class="status-msg">開発環境のため、実際には送信せずプレビューだけ表示します。</p>' : ""}
    ${folderNote ? `<p class="muted">${esc(folderNote)}</p>` : ""}
    <label class="field">送り先フォルダ
      <select id="shopping-folder">
        ${folders.map((f) => `<option value="${esc(f.folderId)}">${esc(f.name)}</option>`).join("")}
      </select>
    </label>
    <label class="field">メモの名前
      <input id="shopping-title" type="text" value="${esc(recipe.title)}">
    </label>
    <div>${itemsHtml || '<p class="muted">材料が登録されていません。</p>'}</div>
    <div class="btn-row">
      <button class="btn btn-primary" type="button" id="shopping-send"><i class="fa-solid fa-cart-shopping" aria-hidden="true"></i>${state.env === "dev" ? "プレビューする" : "送信する"}</button>
      <button class="btn" type="button" data-close="shopping"><i class="fa-solid fa-xmark" aria-hidden="true"></i>キャンセル</button>
    </div>
    <div id="shopping-result"></div>
  `;
  bindCloseButtons(body);
  $("shopping-send").addEventListener("click", () => sendShopping(false));
}

async function sendShopping(force) {
  const recipe = recipeById(state.shoppingRecipeId);
  if (!recipe) return;
  const ingredients = recipe.ingredients || [];
  const items = [
    ...document.querySelectorAll("[data-shopping-item]:checked"),
  ].map((el) => {
    const ing = ingredients[Number(el.dataset.shoppingItem)];
    return {
      itemName: ing.amount ? `${ing.name} ${ing.amount}` : ing.name,
      memo:
        ing.kind === "main" ? "" : ing.kind === "sub" ? "サブ材料" : "＋α材料",
    };
  });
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
    result.innerHTML = '<p class="muted">送る材料が選ばれていません。</p>';
    return;
  }

  // 開発環境・モックでは実送信しない（プレビューのみ）
  if (state.env === "dev" || state.isMock) {
    result.innerHTML = `<h3>送信プレビュー（実際には送っていません）</h3>
      <pre class="preview">${esc(
        `フォルダ: ${payload.folderName || "(未選択)"}\nメモ: ${payload.title}\n` +
          items
            .map((i) => `・${i.itemName}${i.memo ? `（${i.memo}）` : ""}`)
            .join("\n"),
      )}</pre>`;
    return;
  }
  result.innerHTML = '<p class="muted">送信中…</p>';
  try {
    const res = await gasPost("sendToShopping", payload);
    if (res.duplicate) {
      result.innerHTML = `<p class="status-msg">同じフォルダに「${esc(payload.title)}」というメモが既にあります。</p>
        <div class="btn-row"><button class="btn btn-primary" type="button" id="shopping-force"><i class="fa-solid fa-plus" aria-hidden="true"></i>それでも新しく作る</button></div>`;
      $("shopping-force").addEventListener("click", () => sendShopping(true));
      return;
    }
    if (res.preview) {
      result.innerHTML =
        '<p class="status-msg">GAS側が開発モード（ENV=dev）のため、送信は行われませんでした。</p>';
      return;
    }
    result.innerHTML = `<p class="status-msg">送信しました（${esc(res.itemCount != null ? res.itemCount : items.length)}件）。shopping-memoで確認してください。</p>`;
  } catch (err) {
    result.innerHTML = `<p class="status-msg">送信エラー: ${esc(err.message)}</p>`;
  }
}

/* ---------- モーダル・画面切り替え ---------- */
function closeModal(name) {
  $(name + "-modal").hidden = true;
}
function bindCloseButtons(root) {
  (root || document).querySelectorAll("[data-close]").forEach((el) => {
    el.addEventListener("click", () => closeModal(el.dataset.close));
  });
}
function switchView(view) {
  document
    .querySelectorAll(".tab")
    .forEach((t) => t.classList.toggle("is-active", t.dataset.view === view));
  ["list", "have", "calendar", "settings"].forEach((v) => {
    $("view-" + v).hidden = v !== view;
  });
}
function renderAll() {
  renderEnvBadge();
  renderIngredientDatalist();
  renderPantry();
  renderList();
  renderHave();
  renderCalendar();
}

/* ---------- 常備材料 ---------- */
function renderPantry() {
  const box = $("pantry-list");
  if (!box) return;
  const names = pantryNames();
  box.innerHTML = names.length
    ? names
        .map(
          (name) =>
            `<span class="chip static">${esc(name)}<button type="button" class="chip-x" data-pantry-remove="${esc(name)}" aria-label="${esc(name)}を常備材料から削除" style="border:none;background:none;cursor:pointer"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button></span>`,
        )
        .join("")
    : '<span class="muted">まだ登録がありません。</span>';
  box.querySelectorAll("[data-pantry-remove]").forEach((el) => {
    el.addEventListener("click", async () => {
      try {
        await apiDeletePantry(el.dataset.pantryRemove);
        renderAll();
        showStatus("常備材料から削除しました");
      } catch (err) {
        alert("エラー: " + err.message);
      }
    });
  });
}
async function addPantryItem() {
  const input = $("pantry-input");
  const raw = input.value.trim();
  if (!raw) return;
  // 表記ゆれ対策: 別名表で代表表記に解決してから保存する
  const name = canonicalName(raw);
  if (pantryNames().some((n) => namesMatch(n, name))) {
    $("pantry-msg").textContent = `「${name}」は既に常備材料に登録されています。`;
    input.value = "";
    return;
  }
  try {
    await apiSavePantry(name);
    input.value = "";
    $("pantry-msg").textContent =
      name !== raw
        ? `「${raw}」を代表表記「${name}」で登録しました。`
        : `「${name}」を常備材料に登録しました。`;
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

  document.querySelectorAll(".tab").forEach((tab) => {
    tab.addEventListener("click", () => switchView(tab.dataset.view));
  });
  $("btn-add").addEventListener("click", () => openForm(null));

  ["search-input"].forEach((id) => $(id).addEventListener("input", renderList));
  ["filter-type", "filter-time", "filter-sort"].forEach((id) =>
    $(id).addEventListener("change", renderList),
  );

  const havePantryToggle = $("have-use-pantry");
  havePantryToggle.checked = state.haveUsePantry;
  havePantryToggle.addEventListener("change", () => {
    state.haveUsePantry = havePantryToggle.checked;
    localStorage.setItem(LS.haveUsePantry, state.haveUsePantry ? "1" : "0");
    renderHave();
  });
  $("pantry-add").addEventListener("click", addPantryItem);
  $("pantry-input").addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      addPantryItem();
    }
  });
  $("have-add").addEventListener("click", addHaveItem);
  $("have-input").addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      addHaveItem();
    }
  });
  function addHaveItem() {
    const value = $("have-input").value.trim();
    if (!value) return;
    // 「玉ねぎ、にんじん」のような複数入力にも対応
    value
      .split(/[、,・\s]+/)
      .filter(Boolean)
      .forEach((v) => {
        if (!state.haveItems.some((h) => namesMatch(h, v)))
          state.haveItems.push(v);
      });
    $("have-input").value = "";
    renderHave();
  }

  $("cal-prev").addEventListener("click", () => {
    state.calCursor = new Date(
      state.calCursor.getFullYear(),
      state.calCursor.getMonth() - 1,
      1,
    );
    renderCalendar();
  });
  $("cal-next").addEventListener("click", () => {
    state.calCursor = new Date(
      state.calCursor.getFullYear(),
      state.calCursor.getMonth() + 1,
      1,
    );
    renderCalendar();
  });
  $("day-add-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!state.selectedDate || !$("day-recipe").value) return;
    try {
      await apiSavePlan({
        id: uid(),
        recipeId: $("day-recipe").value,
        date: state.selectedDate,
        meal: $("day-meal").value,
        status: $("day-status").value,
        memo: "",
      });
      renderAll();
      showStatus("追加しました");
    } catch (err) {
      alert("エラー: " + err.message);
    }
  });

  document.querySelectorAll("[data-add-row]").forEach((el) => {
    el.addEventListener("click", () => addIngredientRow(el.dataset.addRow));
  });
  $("f-photo").addEventListener("input", updatePhotoPreview);
  $("f-fetch-meta").addEventListener("click", async () => {
    const url = $("f-url").value.trim();
    const msg = $("f-meta-msg");
    if (!url) {
      msg.textContent = "先に作り方URLを入力してください。";
      return;
    }
    if (state.isMock) {
      msg.textContent =
        "サンプルモードでは自動取得できません。GASを設定すると使えます。タイトルと写真URLは手入力してください。";
      return;
    }
    msg.textContent = "取得中…";
    try {
      const res = await gasPost("fetchMeta", { url });
      if (res.title && !$("f-title").value.trim())
        $("f-title").value = res.title;
      if (res.image && !$("f-photo").value.trim()) {
        $("f-photo").value = res.image;
        updatePhotoPreview();
      }
      msg.textContent =
        res.title || res.image
          ? "取得しました。内容を確認して、必要なら直してください。"
          : "このサイトからは取得できませんでした。手入力してください。";
    } catch (err) {
      msg.textContent =
        "取得できませんでした（" + err.message + "）。手入力してください。";
    }
  });
  $("recipe-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const recipe = collectFormRecipe();
    if (!recipe.title) {
      alert("タイトルを入力してください");
      return;
    }
    try {
      await apiSaveRecipe(recipe);
      closeModal("form");
      renderAll();
      showStatus("保存しました");
    } catch (err) {
      alert("保存エラー: " + err.message);
    }
  });

  $("settings-save").addEventListener("click", async () => {
    localStorage.setItem(LS.envOverride, $("env-override").value);
    localStorage.setItem(LS.gasDev, $("gas-dev").value.trim());
    localStorage.setItem(LS.gasProd, $("gas-prod").value.trim());
    $("settings-msg").textContent = "読み込み中…";
    try {
      await loadData();
      $("settings-msg").textContent =
        `保存しました。現在の環境：${state.env === "dev" ? "開発" : "本番"}${state.isMock ? "（GAS未設定のためサンプルデータ）" : ""}`;
    } catch (err) {
      $("settings-msg").textContent =
        "読み込みエラー: " + err.message + "（URLを確認してください）";
    }
  });
  $("settings-test").addEventListener("click", async () => {
    const env = detectEnv();
    const url = ($("gas-" + env).value || "").trim();
    if (!url) {
      $("settings-msg").textContent = "現在の環境のGAS URLが未入力です。";
      return;
    }
    $("settings-msg").textContent = "接続テスト中…";
    try {
      const res = await fetch(
        url + (url.includes("?") ? "&" : "?") + "action=list",
      );
      const data = await res.json();
      $("settings-msg").textContent =
        data && !data.error
          ? `接続OK（レシピ ${(data.recipes || []).length}件）`
          : "応答はありましたがエラーでした: " + (data && data.error);
    } catch (err) {
      $("settings-msg").textContent = "接続できませんでした: " + err.message;
    }
  });
  $("mock-reset").addEventListener("click", async () => {
    if (!confirm("サンプルデータを初期状態に戻しますか？")) return;
    localStorage.removeItem(LS.mock);
    await loadData();
    showStatus("サンプルデータを初期化しました");
  });

  loadData().catch((err) => {
    showStatus(
      "データの読み込みに失敗しました: " +
        err.message +
        "（設定画面でGAS URLを確認してください）",
    );
    // 失敗時も画面が真っ白にならないようサンプルで表示
    state.isMock = true;
    state.data = loadMock();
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
    buildAliasMap,
    resolveName,
    namesMatch,
    calcMissing,
    canonicalName,
    isArumonoOk,
    sortPlans,
    MEALS,
    SEED_ALIASES,
  };
}
