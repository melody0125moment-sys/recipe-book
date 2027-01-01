"use strict";

/* Recipe Book v1
- 開発/本番のGAS URLは端末のlocalStorageに保存（リポジトリには書かない）
- GAS URL未設定時はサンプルデータ（モック）で全画面が動く
*/

const RECIPE_TYPES = ["主食", "主菜", "副菜", "汁物", "デザート", "その他"];
// ジャンルの初期候補。マスタ（genresシート／モック）に保存され、
// マスタ登録タブで名前変更・削除できる。古いGAS・旧モックで
// genresが返らない場合だけ、この初期候補を表示・選択できるようにする。
const DEFAULT_GENRES = ["和食", "イタリアン", "中華", "韓国", "フレンチ", "タイ"];
// 一覧のジャンル絞り込みで「ジャンル未設定のレシピだけ」を選ぶための表示名と内部値。
// 空欄（全て）と区別するため、state.filterGenre には内部値を入れる。
const GENRE_UNSET_LABEL = "未設定";
const GENRE_UNSET_FILTER = "__genre_unset__";
function normalizeGenreNames(names) {
  const result = [];
  const seen = new Set();
  (names || []).forEach((name) => {
    const clean = String((name && name.name) || name || "").trim();
    if (!clean || seen.has(normalizeName(clean))) return;
    seen.add(normalizeName(clean));
    result.push(clean);
  });
  return result;
}
// 表示・選択に使うジャンル一覧。保存済みマスタがあればそれを正とし、
// 無い場合（旧データ）は初期候補＋既存レシピのジャンルを出す。
function effectiveGenres(data) {
  const d = data || {};
  if (Array.isArray(d.genres)) return normalizeGenreNames(d.genres);
  return normalizeGenreNames([
    ...DEFAULT_GENRES,
    ...((d.recipes || []).map((r) => r && r.genre)),
  ]);
}
function findGenre(name, genres) {
  const key = normalizeName(name || "");
  if (!key) return "";
  return (
    normalizeGenreNames(genres).find(
      (genre) => normalizeName(genre) === key,
    ) || ""
  );
}
function genreCandidates(query, genres) {
  const q = normalizeName(query || "");
  if (!q) return [];
  return normalizeGenreNames(genres)
    .filter((genre) => normalizeName(genre).includes(q))
    .sort((a, b) => {
      const ka = normalizeName(a);
      const kb = normalizeName(b);
      const score = (k) => (k === q ? 0 : k.startsWith(q) ? 1 : 2);
      return score(ka) - score(kb) || a.localeCompare(b, "ja");
    })
    .slice(0, 20)
    .map((name) => ({
      type: "existing",
      name,
      exactMatch: normalizeName(name) === q,
    }));
}
// 一覧のジャンル絞り込み用候補。各ジャンルの後ろに「未設定」を並べる。
// 空欄のときは全ジャンル＋未設定を出し、入力中は部分一致するものだけ出す。
function genreFilterCandidates(query, genres) {
  const q = normalizeName(query || "");
  const unset = {
    type: "unset",
    name: GENRE_UNSET_LABEL,
    exactMatch: q === normalizeName(GENRE_UNSET_LABEL),
  };
  if (!q) {
    return [
      ...normalizeGenreNames(genres)
        .filter((genre) => normalizeName(genre) !== normalizeName(GENRE_UNSET_LABEL))
        .slice(0, 20)
        .map((name) => ({ type: "existing", name, exactMatch: false })),
      unset,
    ];
  }
  const matched = genreCandidates(query, genres).filter(
    (candidate) => normalizeName(candidate.name) !== normalizeName(GENRE_UNSET_LABEL),
  );
  if (normalizeName(GENRE_UNSET_LABEL).includes(q)) matched.push(unset);
  return matched;
}
// ジャンル絞り込みの判定。空欄=全て、内部値=未設定のレシピだけ、それ以外は完全一致。
function recipeMatchesGenreFilter(recipeGenre, filterGenre) {
  if (!filterGenre) return true;
  if (filterGenre === GENRE_UNSET_FILTER) return !normalizeName(recipeGenre);
  return normalizeName(recipeGenre) === normalizeName(filterGenre);
}
// 一覧の目安時間絞り込みで「目安時間未設定のレシピだけ」を選ぶための内部値。
// 空欄（全て）・分数（○分以内）と区別する。
const TIME_UNSET_FILTER = "unset";
// 目安時間絞り込みの判定。空欄=全て、内部値=未設定のレシピだけ、
// それ以外は分数として「○分以内」（未設定は含まない）。
function recipeMatchesTimeFilter(timeMin, filterValue) {
  if (!filterValue) return true;
  const n = Number(timeMin);
  if (filterValue === TIME_UNSET_FILTER) return !(n > 0);
  const limit = Number(filterValue);
  return n > 0 && n <= limit;
}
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
  "ズボラ飯",
  "簡単",
  "ちょっと大変",
  "作り置き",
  "お弁当",
  "小腹満たし",
  "おつまみ",
  "節約",
];
// 旧タグ名は、新しいタグ名として表示・絞り込みする。
// 編集保存時には新しい名前で保存される。
const RENAMED_RECIPE_TAGS = {
  火不使用: "ズボラ飯",
};
function normalizeRecipeTags(tags) {
  const normalized = [];
  (tags || []).forEach((tag) => {
    const name = String(tag || "").trim();
    if (!name) return;
    const renamed = RENAMED_RECIPE_TAGS[name] || name;
    if (!normalized.includes(renamed)) normalized.push(renamed);
  });
  return normalized;
}
// 分量「1/4」がスプレッドシートで日付に化けると、古いGASからは
// "Sun Jan 04 2026 00:00:00 GMT+0900 (...)" のような日付文字列で返る。
// そのまま表示せず、元の分数（月/日）に戻す。日付として読めない
// 文字列はそのまま返す。新しいGASでは文字列書式で保存するため化けない。
const MONTH_NAMES = {
  Jan: 1, Feb: 2, Mar: 3, Apr: 4, May: 5, Jun: 6,
  Jul: 7, Aug: 8, Sep: 9, Oct: 10, Nov: 11, Dec: 12,
};
function normalizeAmountText(value) {
  const text = String(value == null ? "" : value).trim();
  if (!text) return "";
  // Date#toString 形式（例: Sun Jan 04 2026 00:00:00 GMT+0900 (日本標準時)）
  let m = text.match(
    /^(?:Sun|Mon|Tue|Wed|Thu|Fri|Sat)\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+(\d{1,2})\s+\d{4}\s+\d{2}:\d{2}:\d{2}\s+GMT[+-]\d{4}(?:\s+\(.*\))?$/,
  );
  if (m) return `${MONTH_NAMES[m[1]]}/${Number(m[2])}`;
  // ISO形式・スラッシュ形式の日付だけが返ってきた場合も分数に戻す
  m = text.match(/^\d{4}[-\/](\d{1,2})[-\/](\d{1,2})(?:[T ].*)?$/);
  if (m) return `${Number(m[1])}/${Number(m[2])}`;
  return text;
}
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
  "果物",
  "きのこ",
  "乳製品・卵",
  "主食",
  "加工食品",
  "飲料",
  "調味料",
  "粉類",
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
  主食: ["お米", "パスタ", "うどん", "そば", "パン", "麺"],
  粉類: [
    "片栗粉", "小麦粉", "米粉", "パン粉", "きな粉", "薄力粉", "強力粉",
    "中力粉", "コーンスターチ", "上新粉", "白玉粉", "全粒粉", "そば粉",
    "タピオカ粉", "葛粉", "くず粉",
  ],
  飲料: [
    "水", "コーヒー", "紅茶", "緑茶", "麦茶", "ほうじ茶", "ウーロン茶",
    "お茶", "ジュース", "オレンジジュース", "りんごジュース", "炭酸水",
    "ミネラルウォーター", "豆乳", "ワイン", "ビール", "甘酒", "ココア",
    "抹茶",
  ],
  調味料: [
    "しょうゆ", "みりん", "砂糖", "塩", "味噌", "だし", "ごま油", "サラダ油",
    "こしょう", "胡椒", "酒", "酢", "ケチャップ", "マヨネーズ",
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

// 既存の材料・常備食品を自動で食品マスタ化するときだけ使う、
// カテゴリ推測用の対応表。食品そのものの固定辞書ではなく、
// 分からない名前は未分類（空）にして、後から編集できるようにする。
const FOOD_CATEGORY_GUESS_GROUPS = {
  肉: [
    "豚バラ", "豚こま", "豚ロース", "豚肩ロース", "豚ヒレ", "豚もも",
    "牛こま", "牛ロース", "牛バラ", "牛すじ", "牛タン", "牛もも",
    "鶏もも", "鶏むね", "鶏ささみ", "鶏皮", "鶏レバー", "手羽先",
    "手羽元", "合挽き肉", "豚ひき肉", "牛ひき肉", "鶏ひき肉",
    "ベーコン", "ハム", "生ハム", "ソーセージ", "ウインナー",
    "サラミ", "ラム肉", "鴨肉",
  ],
  魚介: [
    "鮭", "サーモン", "さば", "あじ", "いわし", "さんま", "たら",
    "たい", "ぶり", "まぐろ", "かつお", "えび", "いか", "たこ",
    "かに", "あさり", "しじみ", "はまぐり", "ほたて", "うなぎ",
    "しらす", "ちりめんじゃこ", "ツナ", "ツナ缶", "かまぼこ",
    "ちくわ", "はんぺん", "塩鮭", "塩さば", "干物", "刺身",
  ],
  野菜: [
    "長ねぎ", "青ねぎ", "万能ねぎ", "赤玉ねぎ", "にら", "大根",
    "かぶ", "ごぼう", "れんこん", "たけのこ", "里芋", "山芋",
    "長芋", "白菜", "小松菜", "水菜", "春菊", "青梗菜", "チンゲン菜",
    "ブロッコリー", "カリフラワー", "アスパラ", "アスパラガス",
    "さやえんどう", "スナップエンドウ", "枝豆", "そら豆",
    "グリーンピース", "とうもろこし", "コーン", "パプリカ",
    "なす", "きゅうり", "ズッキーニ", "かぼちゃ", "冬瓜", "オクラ",
    "ゴーヤ", "セロリ", "パセリ", "バジル", "大葉", "しそ",
    "みょうが", "唐辛子", "赤唐辛子", "青唐辛子",
  ],
  果物: [
    "レモン", "りんご", "バナナ", "みかん", "いちご", "ぶどう",
    "桃", "梨", "キウイ", "パイナップル", "マンゴー", "オレンジ",
    "グレープフルーツ", "すいか", "メロン", "柿", "さくらんぼ",
    "ブルーベリー", "ラズベリー", "いちじく", "びわ", "ゆず",
    "かぼす", "すだち", "ライム", "グレープ", "チェリー",
  ],
  きのこ: [
    "なめこ", "マッシュルーム", "きくらげ", "ひらたけ", "ぶなしめじ",
    "干ししいたけ",
  ],
  "乳製品・卵": [
    "卵", "鶏卵", "うずらの卵", "温泉卵", "マーガリン", "練乳",
    "コンデンスミルク", "粉チーズ", "クリームチーズ", "モッツァレラチーズ",
  ],
  主食: [
    "米", "ご飯", "ごはん", "玄米", "雑穀米", "食パン",
    "スパゲッティ", "ラーメン", "そうめん", "ひやむぎ", "餅",
    "切り餅", "シリアル", "オートミール", "餃子の皮", "春巻きの皮",
    "ワンタンの皮", "ピザ生地", "トルティーヤ", "ナン", "春雨",
  ],
  加工食品: [
    "豆腐", "あんこ", "つぶあん", "こしあん", "カレールー",
    "シチュールー", "うまかっちゃん", "どん兵衛",
  ],
  飲料: [
    "水", "紅茶", "アールグレイ", "豆乳", "コーヒー",
    "ソーダ", "アーモンドミルク", "オーツミルク", "スムージー",
    "カフェラテ", "ミルクティー", "炭酸飲料", "スポーツドリンク",
  ],
  調味料: [
    "醤油", "濃口醤油", "薄口醤油", "オリーブオイル", "菜種油",
    "米油", "ラー油", "ドレッシング", "ポン酢", "めんつゆ",
    "焼肉のたれ", "コンソメ", "鶏ガラスープの素", "中華スープの素",
    "だしの素", "カレー粉", "山椒", "七味", "一味", "わさび",
    "からし", "マスタード", "はちみつ", "メープルシロップ",
    "塩麹", "醤油麹", "酒粕", "白だし", "つゆ", "たれ",
    "ごま", "白ごま", "黒ごま", "すりごま", "練りごま", "レモン汁",
  ],
  粉類: [
    "片栗粉", "小麦粉", "米粉", "パン粉", "きな粉", "薄力粉", "強力粉",
    "中力粉", "コーンスターチ", "上新粉", "白玉粉", "全粒粉", "そば粉",
    "タピオカ粉", "葛粉", "くず粉",
  ],
  その他: [
    "納豆", "こんにゃく", "しらたき", "海苔", "焼き海苔", "昆布",
    "ひじき", "もずく", "寒天", "ゼラチン", "油揚げ", "厚揚げ",
    "がんもどき", "高野豆腐", "くるみ", "アーモンド",
    "カシューナッツ", "ピーナッツ", "塩昆布",
    "大豆", "黒豆", "小豆", "ひよこ豆", "レンズ豆", "餃子",
    "シュウマイ", "焼売", "アイスクリーム", "チョコレート",
    "クッキー", "ポテトチップス",
  ],
};
const FOOD_CATEGORY_GUESS = new Map();
Object.entries(FOOD_CATEGORY_GUESS_GROUPS).forEach(([category, names]) => {
  names.forEach((name) => {
    FOOD_CATEGORY_GUESS.set(normalizeName(name), category);
  });
});
ALIAS_AUTO_CATEGORY.forEach((category, key) => {
  if (!FOOD_CATEGORY_GUESS.has(key)) FOOD_CATEGORY_GUESS.set(key, category);
});
// 完全一致で分からない名前は、よくある語を含んでいるかで推測する。
// 牛乳（乳製品・卵）と牛肉（肉）のような取り違えを避けるため、
// 完全一致を先に見て、キーワードも順番を決めて判定する。
const FOOD_CATEGORY_KEYWORD_RULES = [
  ["乳製品・卵", ["牛乳", "チーズ", "バター", "ヨーグルト", "生クリーム", "卵", "たまご", "練乳", "マーガリン"]],
  ["飲料", ["コーヒー", "紅茶", "緑茶", "麦茶", "ほうじ茶", "ウーロン茶", "ジュース", "ソーダ", "炭酸水", "ミネラルウォーター", "豆乳", "ワイン", "ビール", "甘酒", "スムージー", "ミルクティー", "カフェラテ", "アールグレイ"]],
  ["きのこ", ["きのこ", "しめじ", "えのき", "しいたけ", "まいたけ", "エリンギ", "なめこ", "マッシュルーム", "きくらげ"]],
  ["調味料", ["しょうゆ", "醤油", "みりん", "ドレッシング", "ケチャップ", "マヨネーズ", "ソース", "ポン酢", "めんつゆ", "コンソメ", "スープの素", "だしの素", "カレー粉", "胡椒", "こしょう", "山椒", "わさび", "からし", "マスタード", "はちみつ", "オリーブオイル", "ごま油", "サラダ油", "ラー油", "酢", "味噌", "だし", "塩麹", "醤油麹", "ごま", "レモン汁"]],
  ["粉類", ["片栗粉", "小麦粉", "米粉", "パン粉", "きな粉", "薄力粉", "強力粉", "中力粉", "コーンスターチ", "上新粉", "白玉粉", "全粒粉", "そば粉", "タピオカ粉", "葛粉", "くず粉"]],
  ["魚介", ["鮭", "サーモン", "さば", "あじ", "いわし", "さんま", "たら", "ぶり", "まぐろ", "かつお", "えび", "いか", "たこ", "かに", "あさり", "しじみ", "はまぐり", "ほたて", "うなぎ", "しらす", "ツナ", "かまぼこ", "ちくわ", "はんぺん", "魚"]],
  ["肉", ["豚", "牛肉", "牛こま", "牛ロース", "牛バラ", "牛すじ", "牛タン", "鶏肉", "鶏もも", "鶏むね", "鶏ささみ", "鶏皮", "手羽", "ひき肉", "ミンチ", "ベーコン", "ハム", "ソーセージ", "ウインナー", "サラミ", "ラム肉", "鴨肉"]],
  ["野菜", ["玉ねぎ", "ねぎ", "にんじん", "じゃがいも", "さつまいも", "大根", "ごぼう", "れんこん", "たけのこ", "キャベツ", "レタス", "白菜", "ほうれん草", "小松菜", "水菜", "春菊", "もやし", "ブロッコリー", "カリフラワー", "アスパラ", "枝豆", "とうもろこし", "コーン", "ピーマン", "パプリカ", "なす", "きゅうり", "ズッキーニ", "トマト", "かぼちゃ", "オクラ", "ゴーヤ", "セロリ", "パセリ", "バジル", "大葉", "みょうが", "しょうが", "にんにく", "アボカド"]],
  ["主食", ["ご飯", "ごはん", "食パン", "パスタ", "スパゲッティ", "うどん", "そば", "ラーメン", "そうめん", "切り餅", "シリアル", "オートミール", "餃子の皮", "春巻きの皮", "ワンタンの皮", "トルティーヤ"]],
  ["加工食品", ["豆腐", "あんこ", "カレールー", "シチュールー", "うまかっちゃん", "どん兵衛"]],
  ["果物", ["レモン", "りんご", "バナナ", "みかん", "いちご", "ぶどう", "キウイ", "パイナップル", "マンゴー", "オレンジ", "グレープフルーツ", "すいか", "メロン", "さくらんぼ", "ブルーベリー", "ライム"]],
  ["その他", ["納豆", "こんにゃく", "しらたき", "海苔", "わかめ", "昆布", "ひじき", "もずく", "寒天", "ゼラチン", "油揚げ", "厚揚げ", "くるみ", "アーモンド", "ピーナッツ"]],
];
function guessFoodCategory(name) {
  const raw = String(name || "").trim();
  if (!raw) return "";
  const exact =
    FOOD_CATEGORY_GUESS.get(normalizeName(raw)) ||
    FOOD_CATEGORY_GUESS.get(normalizeName(stripParenthetical(raw)));
  if (exact) return exact;
  const key = normalizeName(stripParenthetical(raw));
  for (const [category, keywords] of FOOD_CATEGORY_KEYWORD_RULES) {
    if (keywords.some((keyword) => key.includes(normalizeName(keyword))))
      return category;
  }
  if (key.endsWith(normalizeName("粉"))) return "粉類";
  if (key.endsWith(normalizeName("菜"))) return "野菜";
  if (key.endsWith(normalizeName("芋"))) return "野菜";
  if (key.endsWith(normalizeName("麺"))) return "主食";
  if (key.endsWith(normalizeName("油"))) return "調味料";
  return "";
}

// 別名の1行をそろえる。aliases は配列でもカンマ区切り文字列でも受ける。
// canonical = 食品名（1食品に1つ）、aliases = 旧データの別名（読み取り・照合用のみ）、
// parent = 親項目の食品名、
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
// 保存されている行をそろえる。同じ食品名の行は1行にまとめる。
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
// 実効の別名表を作る。名前の取り合いは食品名を優先し、
// 別名同士が重なった場合は先の行を優先して、負けた側の別名表示を外す。
// 親は食品名にそろえ、存在しない親・自分自身・循環は外す。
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

let aliasMap = new Map(); // 正規化した別名 -> 正規化した食品名
let canonicalDisplayMap = new Map(); // 正規化した食品名 -> 表示用の食品名
let aliasParentMap = new Map(); // 正規化した食品名 -> 正規化した親の食品名
let aliasMapVersion = 0;
function buildAliasMap(aliases) {
  aliasMapVersion += 1;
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
// 食品名の祖先（自分自身を含む）を返す。循環があっても止まる。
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
// 項目の子孫（食品名の正規化キー）の集合。親選択の循環防止に使う。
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
// 入力された食品名を並びにする（複数名の検証用）。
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
  if (!cleanNames.length) return { error: "食品名を入力してください" };
  if (new Set(cleanNames.map((n) => normalizeName(n))).size > 1)
    return { error: "食品名は1つだけ登録できます" };
  const canonical = cleanNames[0];
  const canonicalKey = normalizeName(canonical);
  const editingKey = normalizeName(editingCanonical || "");
  const parentName = String(parent || "").trim();
  const parentKey = normalizeName(parentName);
  const categoryName = String(category || "").trim();
  const effective = rows || [];

  for (const name of cleanNames) {
    const key = normalizeName(name);
    // 重複判定も食品マスタの食品名だけを正とする
    // （旧別名だけが一致する名前は食品名として登録できる）。
    const duplicatedRow = effective.find(
      (row) =>
        normalizeName(row.canonical) !== editingKey &&
        normalizeName(row.canonical) === key,
    );
    if (duplicatedRow)
      return {
        error: `「${name}」は登録済みです`,
        duplicateName: name,
        duplicateCanonical: duplicatedRow.canonical,
        duplicateNames: [duplicatedRow.canonical],
      };
  }
  let parentCanonical = "";
  let missingParent = "";
  if (parentName) {
    if (normalizeName(canonical) === parentKey)
      return { error: "自分自身は所属にできません" };
    // 所属は食品マスタの食品名で指定する（旧別名では寄せない）。
    const parentRow = effective.find(
      (row) => normalizeName(row.canonical) === parentKey,
    );
    if (!parentRow) {
      // 未登録の所属は、保存時に確認して新規作成する
      missingParent = parentName;
      parentCanonical = parentName;
    } else {
      const parentRowKey = normalizeName(parentRow.canonical);
      if (parentRowKey === canonicalKey || parentRowKey === editingKey)
        return { error: "自分自身は所属にできません" };
      const descendants = aliasDescendantKeys(
        effective,
        editingCanonical || canonical,
      );
      if (descendants.has(parentRowKey))
        return { error: "所属している食品は所属先にできません" };
      parentCanonical = parentRow.canonical;
    }
  }
  return {
    row: {
      canonical,
      aliases: [],
      parent: parentCanonical,
      category: categoryName,
    },
    missingParent,
  };
}
// 所属入力の候補。所属を持たない食品だけを出し、選択中のカテゴリで絞り、
// 入力途中の文字列で食品マスタの食品名だけを部分一致検索する
// （旧別名・既存レシピの材料名・常備食品名は候補に使わない）。
// 編集中の項目とその子孫（循環になるもの）、フォームで入力中の名前は除く。
// 前方一致・食品名の一致を先に出し、カテゴリの定番順で並べる。
function aliasParentCandidates(query, rows, editingCanonical, formNames, categoryFilter) {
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
    if (row.parent) return;
    const canonicalKey = normalizeName(row.canonical);
    if (excluded.has(canonicalKey)) return;
    if (formNameKeys.has(canonicalKey)) return;
    if (q && !canonicalKey.includes(q)) return;
    const score =
      (q && canonicalKey === q ? 0 : q && canonicalKey.startsWith(q) ? 1 : 2) *
      10;
    const category = aliasEffectiveCategory(row, effective);
    if (categoryFilter && category !== categoryFilter) return;
    candidates.push({
      canonical: row.canonical,
      aliases: [],
      names: [row.canonical],
      matchedName: row.canonical,
      exactMatch: !!q && canonicalKey === q,
      parent: row.parent || "",
      category,
      score,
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
// 食品マスタの候補。既存レシピの材料名・常備食品名・旧別名は使わず、
// 食品マスタの食品名だけを正規化して部分一致検索する。
// 表示・選択とも食品名そのものにする。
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
    const canonicalKey = normalizeName(row.canonical);
    if (!canonicalKey.includes(q)) return;
    const score =
      (canonicalKey === q ? 0 : canonicalKey.startsWith(q) ? 1 : 2) * 10;
    const category = aliasEffectiveCategory(row, effective);
    candidates.push({
      type: "existing",
      name: row.canonical,
      matchedName: row.canonical,
      exactMatch: canonicalKey === q,
      canonical: row.canonical,
      aliases: [],
      names: [row.canonical],
      parent: row.parent || "",
      category,
      isCanonical: true,
      score,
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
// 食品名そのものが食品マスタにある項目を返す。
// 旧データの別名だけが一致する名前は、選択済みとはみなさない。
function findFoodMasterItem(name, rows) {
  const key = normalizeName(name || "");
  if (!key) return null;
  const effective = prepareAliasRows(rows || []);
  const row = effective.find(
    (item) => normalizeName(item.canonical) === key,
  );
  if (!row) return null;
  return {
    canonical: row.canonical,
    aliases: [],
    names: [row.canonical],
    matchedName: row.canonical,
    parent: row.parent || "",
    category: aliasEffectiveCategory(row, effective),
  };
}
function isFoodMasterName(name, rows) {
  return !!findFoodMasterItem(name, rows);
}
// 食品名・旧別名のどちらかと正規化一致する既存項目を返す。
// 旧別名を含む照合確認用で、候補表示・その場登録の判定には使わない。
function findKnownFoodMasterItem(name, rows) {
  const key = normalizeName(name || "");
  if (!key) return null;
  const effective = prepareAliasRows(rows || []);
  const row = effective.find((item) =>
    aliasRowNames(item).some((itemName) => normalizeName(itemName) === key),
  );
  if (!row) return null;
  return {
    canonical: row.canonical,
    aliases: [],
    names: [row.canonical],
    matchedName: row.canonical,
    parent: row.parent || "",
    category: aliasEffectiveCategory(row, effective),
  };
}
// 材料・常備食品の入力で、候補の最後に出す「その場で登録」候補。
// 食品マスタの食品名と正規化一致する名前では出さない。
// 旧別名だけが一致する名前は、食品名として登録できるよう候補を出す。
function foodMasterRegisterCandidate(name, rows) {
  const trimmed = String(name || "").trim();
  if (!trimmed || findFoodMasterItem(trimmed, rows)) return null;
  return {
    type: "register",
    name: trimmed,
    matchedName: trimmed,
    exactMatch: false,
    canonical: trimmed,
    aliases: [],
    names: [trimmed],
    parent: "",
    category: guessFoodCategory(trimmed),
    isCanonical: true,
  };
}
// その場登録用の行を末尾に足す。食品名として既にある名前なら
// 足さず既存項目を返す（旧別名だけの名前は食品名として新規登録する）。
// カテゴリ・所属を指定でき、未登録の所属は missingParent として返す
// （呼び出し側で確認してから保存すると、所属も一緒に新規作成される）。
function appendFoodMasterRow(rows, name, options = {}) {
  const currentRows = normalizeAliasRows(rows);
  const existing = findFoodMasterItem(name, currentRows);
  if (existing) return { rows: currentRows, item: existing, created: false };
  const candidate = foodMasterRegisterCandidate(name, currentRows);
  if (!candidate) return { rows: currentRows, item: null, created: false };
  const category =
    options.category !== undefined
      ? String(options.category || "").trim()
      : candidate.category;
  const parent = String(options.parent || "").trim();
  const result = validateAliasInput(
    [candidate.name],
    parent,
    category,
    "",
    currentRows,
  );
  if (result.error) {
    return {
      rows: currentRows,
      item: null,
      created: false,
      error: result.error,
    };
  }
  const row = result.row;
  const rowsToSave = [...currentRows];
  if (result.missingParent) {
    const parentCategory =
      row.category || guessFoodCategory(result.missingParent) || "";
    rowsToSave.push({
      canonical: result.missingParent,
      aliases: [],
      parent: "",
      category: parentCategory,
    });
    if (!row.category) row.category = parentCategory;
  } else if (!row.category && row.parent) {
    const parentRow = currentRows.find(
      (item) => normalizeName(item.canonical) === normalizeName(row.parent),
    );
    if (parentRow) {
      const parentCategory = aliasEffectiveCategory(parentRow, currentRows);
      row.category = parentCategory === "未分類" ? "" : parentCategory;
    }
  }
  rowsToSave.push(row);
  return {
    rows: rowsToSave,
    item: {
      canonical: row.canonical,
      aliases: [],
      names: [row.canonical],
      matchedName: row.canonical,
      parent: row.parent || "",
      category: row.category || "未分類",
    },
    created: true,
    missingParent: result.missingParent || "",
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
        error: `「${name}」は食品マスタにありません。候補の一番下から、カテゴリ・所属を選んで登録してください。`,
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
      genre: "和食",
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
      genre: "和食",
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
      genre: "和食",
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
      genre: "和食",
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
        { id: "o2", kind: "main", name: "玉ねぎ", amount: "1/2個", subForId: "" },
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
    { canonical: "鶏もも肉", aliases: [], parent: "", category: "肉" },
    { canonical: "鶏むね肉", aliases: [], parent: "", category: "肉" },
    { canonical: "玉ねぎ", aliases: [], parent: "", category: "野菜" },
    { canonical: "にんじん", aliases: [], parent: "", category: "野菜" },
    { canonical: "じゃがいも", aliases: [], parent: "", category: "野菜" },
    { canonical: "キャベツ", aliases: [], parent: "", category: "野菜" },
    { canonical: "レタス", aliases: [], parent: "", category: "野菜" },
    { canonical: "ねぎ", aliases: [], parent: "", category: "野菜" },
    { canonical: "三つ葉", aliases: [], parent: "", category: "野菜" },
    { canonical: "にんにく", aliases: [], parent: "", category: "野菜" },
    { canonical: "しょうが", aliases: [], parent: "", category: "野菜" },
    { canonical: "豆腐", aliases: [], parent: "", category: "加工食品" },
    { canonical: "わかめ", aliases: [], parent: "", category: "その他" },
    { canonical: "塩昆布", aliases: [], parent: "", category: "その他" },
    { canonical: "カレールー", aliases: [], parent: "", category: "加工食品" },
    { canonical: "お米", aliases: [], parent: "", category: "主食" },
    { canonical: "たまご", aliases: [], parent: "", category: "乳製品・卵" },
    { canonical: "味噌", aliases: [], parent: "", category: "調味料" },
    { canonical: "だし", aliases: [], parent: "", category: "調味料" },
    { canonical: "ごま油", aliases: [], parent: "", category: "調味料" },
    { canonical: "塩", aliases: [], parent: "", category: "調味料" },
    { canonical: "砂糖", aliases: [], parent: "", category: "調味料" },
    { canonical: "しょうゆ", aliases: [], parent: "", category: "調味料" },
    { canonical: "みりん", aliases: [], parent: "", category: "調味料" },
  ];
  return {
    recipes,
    plans,
    aliases,
    genres: [...DEFAULT_GENRES],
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
  data: {
    recipes: [],
    plans: [],
    aliases: [],
    genres: null, // null=旧データ（初期候補を表示）。配列ならマスタが正
    pantry: [],
    settings: {},
  },
  masterTab: "food", // マスタ登録タブ内の切り替え（food / genre）
  genreEditingName: "", // ジャンル編集中の元の名前
  filterGenre: "", // ジャンル絞り込み（空欄=全て、GENRE_UNSET_FILTER=未設定、それ以外は完全一致したジャンル名）
  // 保存されている食品マスタ項目（保存対象）。
  // data.aliases は旧別名の取り合い等をそろえた実効表（照合用）。
  aliasRows: [],
  aliasEditingCanonical: "", // マスタ登録（食品）で編集中の項目（食品名）
  aliasOpenCategories: new Set(), // 開いているカテゴリ（初期は全部閉じ）
  aliasParentSuggestions: [], // 所属入力で表示中の候補
  aliasParentActiveIndex: -1, // 所属候補でキーボード選択中の位置
  folderOptions: [],
  pantryLowMsg: "",
  pantryLowMsgType: "",
  pantrySendErrors: [],
  pantryFolderPrompt: null,
  pantryLowPending: new Set(), // 処理中の常備食品（名前のキー）
  filterTags: new Set(),
  filterIngredients: new Set(), // 材料で絞り込む（食品名。すべて含むAND条件）
  filterWant: false, // 「作りたい」フラグ付きだけ表示
  lastRandomRecipeId: "", // 直前にランダムで出したレシピ（次は避ける）
  detailRandom: false, // 詳細をランダムで開いているか（引き直しボタン表示用）
  currentView: "list",
  shoppingFoldersLoadedFor: "", // フォルダ一覧キャッシュの接続先キー
  calCursor: null, // Date（カレンダーの基準日。月表示ではその月、週表示ではその週）
  calPeriodMonth: "", // YYYY-MM（週が月をまたいでも、選択中の年月を保持する）
  selectedDate: "",
  detailRecipeId: "",
  shoppingRecipeId: "",
};
// 登録・編集フォームで選んだ写真（縮小済みdataURL）。
// 保存時にGASへアップロードするか、モックではそのまま photoUrl に入れる。
let pendingPhoto = null; // { dataUrl, mimeType, name, bytes } | null
// フォームで保持する既存／自動取得した写真URL。入力欄は無く、表示と保存だけに使う。
let formPhotoUrl = "";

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
// shopping-memo連携の送り先は基本「スーパー」なので、フォルダ一覧に
// あれば初期選択にする（開発環境のテストフォルダ制限は別途そのまま）。
const DEFAULT_SHOPPING_FOLDER_NAME = "スーパー";
function defaultShoppingFolder(folders) {
  return (
    (folders || []).find(
      (f) => String((f && f.name) || "").trim() === DEFAULT_SHOPPING_FOLDER_NAME,
    ) || null
  );
}
// 送信時の送り先の初期選択。基本の補充先が設定されていればそれ、
// 未設定なら「スーパー」（無ければ null で呼び出し側が先頭等に落とす）。
function preferredShoppingFolder(folders, settings) {
  const list = folders || [];
  const s = settings || (state.data && state.data.settings) || {};
  if (s.pantryFolderId) {
    const found = list.find((f) => f && f.folderId === s.pantryFolderId);
    if (found) return found;
  }
  return defaultShoppingFolder(list);
}
// フォルダ一覧に基本の補充先が含まれていなければ先頭に足す
// （一覧取得に失敗しても、設定済みの送り先へは送れるように）。
function shoppingFolderOptions(folders, settings) {
  const options = [...(folders || [])];
  const s = settings || (state.data && state.data.settings) || {};
  if (
    s.pantryFolderId &&
    !options.some((f) => f && f.folderId === s.pantryFolderId)
  ) {
    options.unshift({
      folderId: s.pantryFolderId,
      name: s.pantryFolderName || s.pantryFolderId,
    });
  }
  return options;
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
  // ロック競合はサーバー側で書き込まれていないことが確定しているため短めに、
  // 通信失敗・タイムアウトは元の処理がサーバー側で続いている可能性があるため
  // 長めに待ってから再送する（重なって実行されるとロック競合が増えるため）。
  const lockWaits = [800, 1600, 3200];
  const commWaits = [2500, 5000, 10000];
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await gasPost(action, payload, options);
    } catch (err) {
      const lockConflict = isLockConflictError(err);
      if (
        (!lockConflict && !isRetryableCommunicationError(err)) ||
        attempt >= lockWaits.length
      )
        throw friendlyError(err);
      // 1回目の再送は通常の保存の範囲として表示を変えず、
      // 2回目以降だけ呼び出し側に知らせる（「再試行中」が頻繁に出ないように）。
      if (onRetry && attempt >= 1) onRetry(attempt + 1);
      await delay(lockConflict ? lockWaits[attempt] : commWaits[attempt]);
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
      if (!Array.isArray(data.genres)) data.genres = [...DEFAULT_GENRES];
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
  if (typeof document !== "undefined" && $("list-count"))
    $("list-count").textContent = "読み込み中…";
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
      genres: Array.isArray(data.genres) ? data.genres : null,
      pantry: data.pantry || [],
      settings: data.settings || {},
    };
  }
  (state.data.recipes || []).forEach((r) => {
    r.tags = normalizeRecipeTags(r.tags);
    r.wantToMake = isWantToMake(r);
    // 旧データで日付に化けた分量は、表示・編集の前に分数へ戻す
    // （編集して保存し直せば、シート側も文字列として直る）
    (r.ingredients || []).forEach((ing) => {
      if (ing) ing.amount = normalizeAmountText(ing.amount);
    });
  });
  state.aliasRows = normalizeAliasRows(state.data.aliases);
  state.data.aliases = prepareAliasRows(state.aliasRows);
  buildAliasMap(state.data.aliases);
  state.pantryLowPending.clear();
  prunePantryFolderPrompt();
  renderAll();
  // 既存の材料・常備食品を食品マスタ化する。画面表示を待たせないよう
  // バックグラウンドで実行し、失敗してもアプリはそのまま使える。
  void autoRegisterMissingFoods();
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
    genre: String(recipe.genre || "").trim(),
    tags: normalizeRecipeTags(recipe.tags),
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
      amount: normalizeAmountText(ing.amount),
      note: String(ing.note || ""),
      subForId: String(ing.subForId || ""),
    })),
  };
  const idx = state.data.recipes.findIndex((x) => x.id === saved.id);
  if (idx >= 0) state.data.recipes[idx] = saved;
  // 新規は末尾へ足す。state.data.recipes の並びはシートの行順
  // （＝登録順）として扱い、並び順の同点判定に使うため。
  else state.data.recipes.push(saved);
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
    // 短すぎるタイムアウトで打ち切ると、サーバー側で処理中の保存と
    // 再送分が重なってロック競合・再試行が増えるため、長めに待つ。
    // 打ち切った場合も同じレシピIDで再送し、上書きになる。
    timeoutMs: 90000,
  });
  applyRecipeLocal(recipe, res);
  return res;
}
// 写真アップロードとレシピ保存を1往復で行う。
// 従来は uploadPhoto → saveRecipe と直列に2往復していたため、
// GASの起動・リダイレクト待ちが2回分かかっていた。
// 同じレシピID・同じuploadIdで再送するため、応答だけ失われても
// レシピは上書き、写真は既存ファイル再利用で重複しない。
async function apiSaveRecipeWithPhoto(recipe, photo, onRetry) {
  assertEnvWritable();
  if (!photo.uploadId) photo.uploadId = uid();
  let res;
  try {
    res = await gasPostWithLockRetry(
      "saveRecipeWithPhoto",
      { recipe, photo: photoUploadPayload(photo) },
      onRetry,
      { timeoutMs: 120000 },
    );
  } catch (err) {
    // 古いGAS（アクション未対応）の場合は従来の2往復に落とす。
    if (!String(err.message || "").includes("不明なアクション")) throw err;
    recipe.photoUrl = await apiUploadPhoto(photo, onRetry);
    return apiSaveRecipe(recipe, onRetry);
  }
  if (res.photoUrl) {
    recipe.photoUrl = res.photoUrl;
    photo.uploadedUrl = res.photoUrl;
  }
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
  const res = await gasPostWithLockRetry("deleteRecipe", { id }, null, {
    timeoutMs: 60000,
  });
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
  const res = await gasPostWithLockRetry("savePlan", { plan }, null, {
    timeoutMs: 60000,
  });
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
  const res = await gasPostWithLockRetry("deletePlan", { id }, null, {
    timeoutMs: 60000,
  });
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
async function loadShoppingFolders(force = false) {
  if (state.isMock) {
    state.folderOptions = [
      { folderId: "mock-super", name: "スーパー" },
      { folderId: "mock-drug", name: "ドラッグストア" },
    ];
    state.shoppingFoldersLoadedFor = "mock";
    return state.folderOptions;
  }
  const cacheKey = `${state.env}:${state.gasUrl}`;
  // 買い物モーダルを開くたびにGASを2段（Recipe Book→shopping-memo）経由して
  // フォルダ一覧を取り直すと数秒待つため、同じ接続先では画面を開いている間
  // キャッシュを使う。設定画面の「フォルダ取得」だけ強制再取得する。
  if (!force && state.shoppingFoldersLoadedFor === cacheKey)
    return state.folderOptions;
  const res = await gasPost("shoppingFolders", {});
  state.folderOptions = res.folders || [];
  state.shoppingFoldersLoadedFor = cacheKey;
  return state.folderOptions;
}
// folder を渡すと、その回だけそのフォルダへ送る（基本の補充先は変えない）。
async function apiSendPantryLow(name, folder) {
  assertEnvWritable();
  const settings = state.data.settings || {};
  const chosen = folder && folder.folderId ? folder : null;
  const payload = {
    name,
    matchName: "",
    folderId: chosen ? chosen.folderId : settings.pantryFolderId || "",
    folderName: chosen ? chosen.folderName || "" : settings.pantryFolderName || "",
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
  const res = await gasPostWithLockRetry(
    "saveAliases",
    { aliases: userRows },
    null,
    { timeoutMs: 90000 },
  );
  applyAliasesLocal(userRows);
  return res;
}
// ジャンルマスタを全件置き換えで保存する。rename/removeがあれば
// 既存レシピのジャンルも追随させる（モックはローカルで、GASはシート側で）。
async function apiSaveGenres(names, options = {}) {
  assertEnvWritable();
  const genres = normalizeGenreNames(names);
  const applyLocal = () => {
    state.data.genres = genres;
    const rename = options.rename;
    const remove = String(options.remove || "").trim();
    if ((rename && rename.from) || remove) {
      (state.data.recipes || []).forEach((recipe) => {
        const current = String(recipe.genre || "").trim();
        if (rename && current === String(rename.from).trim())
          recipe.genre = String(rename.to || "").trim();
        else if (remove && current === remove) recipe.genre = "";
      });
      if (rename && state.filterGenre === String(rename.from).trim())
        state.filterGenre = String(rename.to || "").trim();
      if (remove && state.filterGenre === remove) state.filterGenre = "";
      const filterInput =
        typeof document !== "undefined" ? $("filter-genre") : null;
      if (filterInput)
        filterInput.value =
          state.filterGenre === GENRE_UNSET_FILTER
            ? GENRE_UNSET_LABEL
            : state.filterGenre;
    }
  };
  if (state.isMock) {
    applyLocal();
    saveMock();
    return { ok: true, genres };
  }
  const res = await gasPostWithLockRetry(
    "saveGenres",
    { genres, rename: options.rename || null, remove: options.remove || "" },
    null,
    { timeoutMs: 60000 },
  );
  applyLocal();
  return res;
}
// ジャンルを1件登録する（既にあればその名前を返す）。
async function apiRegisterGenre(name) {
  const clean = String(name || "").trim();
  if (!clean) throw new Error("ジャンルを入力してください。");
  const existing = findGenre(clean, effectiveGenres(state.data));
  if (existing && Array.isArray(state.data.genres)) return existing;
  const genres = normalizeGenreNames([...effectiveGenres(state.data), clean]);
  await apiSaveGenres(genres);
  return findGenre(clean, genres) || clean;
}

// 材料・常備食品の入力から、その場で食品マスタへ1件登録する。
// カテゴリ・所属は登録パネルで選んだ値を使い、未指定のカテゴリは
// 名前から推測する。既にある名前は重複登録しない。
async function apiRegisterFoodMasterItem(name, options = {}) {
  if (autoFoodMasterRegistrationPromise)
    await autoFoodMasterRegistrationPromise;
  const appended = appendFoodMasterRow(state.aliasRows, name, options);
  if (appended.error) throw new Error(appended.error);
  if (!appended.item) throw new Error("食品名を入力してください。");
  if (!appended.created) return appended.item;
  await apiSaveAliases(appended.rows);
  return findFoodMasterItem(appended.item.canonical, state.data.aliases) ||
    appended.item;
}

// 既存レシピの材料（メイン・代替・＋α）と常備食品のうち、
// 食品マスタに無い名前を集める。旧データの別名と一致する名前も
// 登録済みとして扱い、重複登録しない。所属は付けず、
// カテゴリは名前から推測する（分からなければ未分類）。
function collectMissingFoodMasterRows(data, aliasRows) {
  const known = new Set();
  (aliasRows || []).forEach((row) => {
    aliasRowNames(row).forEach((name) => {
      const key = normalizeName(name);
      if (key) known.add(key);
    });
  });
  const seen = new Set();
  const names = [];
  const addName = (value) => {
    const name = String(value || "").trim();
    if (!name) return;
    const key = normalizeName(name);
    if (!key || known.has(key) || seen.has(key)) return;
    seen.add(key);
    names.push(name);
  };
  ((data && data.recipes) || []).forEach((recipe) => {
    (recipe.ingredients || []).forEach((ingredient) =>
      addName(ingredient && ingredient.name),
    );
  });
  ((data && data.pantry) || []).forEach((item) =>
    addName(pantryItemName(item)),
  );
  return names.map((name) => ({
    canonical: name,
    aliases: [],
    parent: "",
    category: guessFoodCategory(name),
  }));
}

// 既に食品マスタにある食品のうち、カテゴリが「その他」または
// 未分類（空）のものだけ、名前から推測できるカテゴリへ移す。
// それ以外のカテゴリは、ユーザーが意図して付けたものとして変えない。
// 所属先のカテゴリを引き継いで表示されている子項目も、そのままにする。
function recategorizeOtherOrUnclassifiedFoods(aliasRows) {
  const rows = normalizeAliasRows(aliasRows);
  let changedCount = 0;
  const updatedRows = rows.map((row) => {
    const category = String(row.category || "").trim();
    const isOtherOrUnclassified =
      !category || category === "その他" || category === "未分類";
    if (!isOtherOrUnclassified) return row;
    if (!category) {
      const effectiveCategory = aliasEffectiveCategory(row, rows);
      if (
        effectiveCategory &&
        effectiveCategory !== "その他" &&
        effectiveCategory !== "未分類"
      ) {
        return row;
      }
    }
    const guessedCategory =
      guessFoodCategory(row.canonical) ||
      row.aliases.map((alias) => guessFoodCategory(alias)).find(Boolean) ||
      "";
    if (!guessedCategory || guessedCategory === category) return row;
    changedCount += 1;
    return { ...row, category: guessedCategory };
  });
  return { rows: updatedRows, changedCount };
}

let autoFoodMasterRegistrationPromise = null;
// 読み込み時に、既存の材料・常備食品を自動で食品マスタ化し、
// あわせて「その他」・未分類の既存食品を推測できるカテゴリへ移す。
// 開発・本番・サンプル（モック）のどれでも同じ動きで、
// 登録に失敗してもアプリはそのまま使える（次回読み込み時に再試行する）。
async function autoRegisterMissingFoods() {
  if (autoFoodMasterRegistrationPromise) {
    await autoFoodMasterRegistrationPromise;
    return autoRegisterMissingFoods();
  }
  autoFoodMasterRegistrationPromise = (async () => {
    const recategorized = recategorizeOtherOrUnclassifiedFoods(
      state.aliasRows,
    );
    const newRows = collectMissingFoodMasterRows(
      state.data,
      recategorized.rows,
    );
    const changedCount = recategorized.changedCount;
    if ((!newRows.length && !changedCount) || state.envMismatch) return 0;
    await apiSaveAliases([...recategorized.rows, ...newRows]);
    renderAll();
    const messages = [];
    if (newRows.length)
      messages.push(`食品マスタに${newRows.length}件登録しました`);
    if (changedCount)
      messages.push(`${changedCount}件のカテゴリを移しました`);
    showStatus(messages.join("。"));
    return newRows.length + changedCount;
  })().catch((err) => {
    console.warn("食品マスタへの自動登録に失敗しました", err);
    return 0;
  });
  try {
    return await autoFoodMasterRegistrationPromise;
  } finally {
    autoFoodMasterRegistrationPromise = null;
  }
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
// 材料（メイン）が常備食品＋代替材料の代替で全部揃うか（＋αは含めない）
function isArumonoOk(recipe, pantryItems) {
  const mains = (recipe.ingredients || []).filter((i) => i.kind === "main");
  if (!mains.length) return false;
  const items = pantryItems === undefined ? state.data.pantry || [] : pantryItems;
  return calcMissing(recipe, items).missing.length === 0;
}
function arumonoBadgeHtml(recipe, precomputedOk) {
  return (precomputedOk === undefined ? isArumonoOk(recipe) : precomputedOk)
    ? `<span class="tag tag-auto"><i class="fa-solid fa-basket-shopping" aria-hidden="true"></i>${ARUMONO_LABEL}</span>`
    : "";
}
function manualTags(recipe) {
  // 既存データに手動タグとして混ざっていても無視する
  return normalizeRecipeTags(recipe.tags).filter((t) => t !== ARUMONO_LABEL);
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
function addPantrySendError(name, message, folder) {
  const id = ++pantryErrorSeq;
  // 同じ材料の古いエラーは置き換え、最大3件までにする。
  (state.pantrySendErrors || [])
    .filter((e) => e.name === name)
    .forEach((e) => clearPantrySendErrorTimer(e.id));
  state.pantrySendErrors = (state.pantrySendErrors || []).filter(
    (e) => e.name !== name,
  );
  state.pantrySendErrors.push({
    id,
    name,
    message,
    folderId: folder && folder.folderId ? folder.folderId : "",
    folderName: folder && folder.folderName ? folder.folderName : "",
  });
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
    "genre-msg",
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
function authorNames() {
  return [
    ...new Set(
      state.data.recipes
        .map((r) => String(r.author || "").trim())
        .filter(Boolean),
    ),
  ].sort((a, b) => a.localeCompare(b, "ja"));
}
function authorCandidates(query) {
  const q = normalizeName(query);
  return authorNames()
    .filter((name) => !q || normalizeName(name).includes(q))
    .slice(0, 20);
}
function updateAuthorFilterClear() {
  $("filter-author-clear").hidden = !$("filter-author").value;
}

/* ---------- 一覧 ---------- */
// 検索のたびに全レシピの文字列正規化・材料照合を繰り返さないよう、
// レシピごとに検索用インデックスを覚える。食品マスタが変わったら作り直す。
const recipeSearchIndexCache = new WeakMap();
function recipeSearchIndex(recipe) {
  const cached = recipeSearchIndexCache.get(recipe);
  if (cached && cached.aliasMapVersion === aliasMapVersion) return cached;
  const ingredientNames = (recipe.ingredients || []).map((i) => i.name || "");
  const index = {
    aliasMapVersion,
    haystacks: [
      recipe.title,
      recipe.type,
      recipe.genre,
      recipe.author,
      ...normalizeRecipeTags(recipe.tags),
    ].map((h) => normalizeName(h)),
    ingredientKeys: ingredientNames.map((name) => normalizeName(name)),
    ingredientResolved: ingredientNames.map((name) => resolveName(name)),
    ingredientAncestors: ingredientNames.map((name) =>
      aliasAncestors(resolveName(name)),
    ),
  };
  recipeSearchIndexCache.set(recipe, index);
  return index;
}
function recipeMatchesKeyword(recipe, query) {
  if (!query) return true;
  const q = normalizeName(query);
  const rq = resolveName(query);
  const index = recipeSearchIndex(recipe);
  if (index.haystacks.some((h) => h.includes(q))) return true;
  const queryAncestors = aliasAncestors(rq);
  return index.ingredientKeys.some(
    (key, i) =>
      key.includes(q) ||
      index.ingredientResolved[i] === rq ||
      index.ingredientAncestors[i].has(rq) ||
      queryAncestors.has(index.ingredientResolved[i]),
  );
}
// 材料で絞り込む。選択した材料をすべて含むレシピだけを残す（AND条件）。
// 親子関係も考慮する（例: 「豚肉」を選ぶと「豚バラ」のレシピも出る）。
// メイン・代替・＋αのどの材料でも「含む」とみなす。
function recipeMatchesIngredientFilters(recipe, selectedNames) {
  const selected = [...(selectedNames || [])].filter(Boolean);
  if (!selected.length) return true;
  const ingredientNames = (recipe.ingredients || []).map((i) => i.name || "");
  return selected.every((selectedName) =>
    ingredientNames.some((ingredientName) =>
      namesMatch(ingredientName, selectedName),
    ),
  );
}
function filterRecipesByIngredients(recipes, selectedNames) {
  return (recipes || []).filter((recipe) =>
    recipeMatchesIngredientFilters(recipe, selectedNames),
  );
}

// 登録順の比較。createdAt は日付のみ（yyyy-MM-dd）なので、
// 同日に登録したレシピは同点になる。その場合はシートの行順
// （orderIndex、末尾ほど後に登録）で並べる。
// direction: 1=古い順、-1=新しい順。
function compareRecipesByRegistration(a, b, orderIndex, direction) {
  const byDate = String(a.createdAt || "").localeCompare(
    String(b.createdAt || ""),
  );
  if (byDate !== 0) return byDate * direction;
  const ia = orderIndex && orderIndex.has(a.id) ? orderIndex.get(a.id) : 0;
  const ib = orderIndex && orderIndex.has(b.id) ? orderIndex.get(b.id) : 0;
  return (ia - ib) * direction;
}

function filteredRecipes() {
  const query = $("search-input").value.trim();
  const type = $("filter-type").value;
  const time = $("filter-time").value;
  const author = normalizeName($("filter-author").value);
  const sort = $("filter-sort").value;
  let list = state.data.recipes.filter((r) => {
    if (!recipeMatchesKeyword(r, query)) return false;
    if (type && r.type !== type) return false;
    if (!recipeMatchesGenreFilter(r.genre, state.filterGenre)) return false;
    if (author && !normalizeName(r.author).includes(author)) return false;
    if (!recipeMatchesTimeFilter(r.timeMin, time)) return false;
    if (state.filterWant && !isWantToMake(r)) return false;
    if (!recipeMatchesIngredientFilters(r, state.filterIngredients))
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
  // state.data.recipes はシートの行順（登録順）。同点判定に使う。
  const orderIndex = new Map(
    state.data.recipes.map((r, i) => [r.id, i]),
  );
  if (sort === "time") {
    list.sort(
      (a, b) =>
        (Number(a.timeMin) || 9999) - (Number(b.timeMin) || 9999) ||
        compareRecipesByRegistration(a, b, orderIndex, -1),
    );
  } else if (sort === "old") {
    list.sort((a, b) => compareRecipesByRegistration(a, b, orderIndex, 1));
  } else if (sort === "old-cooked") {
    list.sort(
      (a, b) =>
        (cookedStats(a.id).last || "0000-00-00").localeCompare(
          cookedStats(b.id).last || "0000-00-00",
        ) || compareRecipesByRegistration(a, b, orderIndex, -1),
    );
  } else {
    list.sort((a, b) => compareRecipesByRegistration(a, b, orderIndex, -1));
  }
  return list;
}

/* ---------- ランダム ---------- */
// 絞り込み条件に合うレシピから1件選ぶ。
// 直前と同じものは避ける（該当が1件だけならそれを返す）。
function pickRandomRecipe(recipes, excludeId = "", randomFn = Math.random) {
  const list = recipes || [];
  if (!list.length) return null;
  let candidates =
    list.length > 1 ? list.filter((r) => r.id !== excludeId) : list;
  if (!candidates.length) candidates = list;
  const index = Math.min(
    candidates.length - 1,
    Math.max(0, Math.floor(randomFn() * candidates.length)),
  );
  return candidates[index];
}
function openRandomRecipe() {
  const list = filteredRecipes();
  if (!list.length) {
    state.lastRandomRecipeId = "";
    state.detailRandom = false;
    closeModal("detail");
    showStatus("条件に合うレシピがありません", "error");
    return;
  }
  const recipe = pickRandomRecipe(list, state.lastRandomRecipeId);
  state.lastRandomRecipeId = recipe.id;
  openDetail(recipe.id, { random: true });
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

function cardHtml(recipe, precomputed = {}) {
  const photo = recipe.photoUrl
    ? `<img class="card-photo" src="${esc(recipe.photoUrl)}" alt="" loading="lazy" onerror="this.outerHTML='<div class=&quot;card-photo-placeholder&quot;>${esc((recipe.title || "?").slice(0, 1))}</div>'">`
    : `<div class="card-photo-placeholder">${esc((recipe.title || "?").slice(0, 1))}</div>`;
  // 一覧カードは時間バッジをタイトル文字のすぐ後ろに続け、開発者をその下に出す。
  // 種類・ジャンル・人前・調理回数は詳細画面で見る。
  const author = String(recipe.author || "").trim();
  const time = formatTimeMin(recipe.timeMin);
  const timeBadge = time
    ? `<span class="card-meta-time"><i class="fa-solid fa-clock" aria-hidden="true"></i>${esc(time)}</span>`
    : "";
  const meta = `<div class="card-meta">${author ? `<span class="card-meta-author">${esc(author)}</span>` : ""}</div>`;
  const allTags = manualTags(recipe);
  const tags =
    arumonoBadgeHtml(recipe, precomputed.arumonoOk) +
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
        <p class="card-title"><span class="card-title-text" data-full-title="${esc(recipe.title)}">${esc(recipe.title)}</span>${timeBadge ? ` ${timeBadge}` : ""}</p>
        ${meta}
        <div class="tag-list">${tags}</div>
      </div>
    </button>
    ${wantButtonHtml(recipe, "card")}
  </div>`;
}

// 一覧カードのタイトルは時間バッジ込みで2行に収まる長さまで表示し、
// 2行を超える場合だけタイトル末尾に「…」を付けて切る。
// line-clampだとバッジの後ろに「…」が出るため使わない。
let cardTitleMeasureCtx = null;
function fitCardTitles() {
  const titles = document.querySelectorAll("#recipe-grid .card-title");
  if (!titles.length) return;
  if (!cardTitleMeasureCtx) {
    cardTitleMeasureCtx = document.createElement("canvas").getContext("2d");
  }
  const ctx = cardTitleMeasureCtx;
  if (!ctx) return;
  titles.forEach((titleEl) => {
    const textEl = titleEl.querySelector(".card-title-text");
    if (!textEl) return;
    const full = textEl.dataset.fullTitle || "";
    const width = titleEl.clientWidth;
    if (!width) return;
    const style = getComputedStyle(textEl);
    ctx.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    const badge = titleEl.querySelector(".card-meta-time");
    const badgeWidth = badge
      ? badge.offsetWidth + ctx.measureText(" ").width
      : 0;
    const chars = Array.from(full);
    const charWidths = chars.map((ch) => ctx.measureText(ch).width);
    const ellipsisWidth = ctx.measureText("…").width;
    // text（先頭count文字）＋「…」（省略時のみ）＋バッジが2行に収まるか
    const fits = (count, withEllipsis) => {
      let lines = 1;
      let lineWidth = 0;
      for (let i = 0; i < count; i += 1) {
        const w = charWidths[i];
        if (lineWidth > 0 && lineWidth + w > width) {
          lines += 1;
          if (lines > 2) return false;
          lineWidth = chars[i] === " " ? 0 : w;
        } else {
          lineWidth += w;
        }
      }
      const tailWidth = (withEllipsis ? ellipsisWidth : 0) + badgeWidth;
      if (tailWidth && lineWidth + tailWidth > width) lines += 1;
      return lines <= 2;
    };
    if (fits(chars.length, false)) {
      textEl.textContent = full;
      return;
    }
    let lo = 0;
    let hi = chars.length;
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      if (fits(mid, true)) lo = mid;
      else hi = mid - 1;
    }
    textEl.textContent = `${chars.slice(0, lo).join("").trimEnd()}…`;
  });
}
let fitCardTitlesTimer = null;
window.addEventListener("resize", () => {
  clearTimeout(fitCardTitlesTimer);
  fitCardTitlesTimer = setTimeout(fitCardTitles, 120);
});

function renderList() {
  const list = filteredRecipes();
  $("recipe-grid").innerHTML = list
    .map((recipe) =>
      cardHtml(recipe, {
        arumonoOk: isArumonoOk(recipe),
      }),
    )
    .join("");
  fitCardTitles();
  $("list-empty").hidden = list.length > 0;
  $("list-count").textContent = `${list.length}件`;
  document.querySelectorAll("[data-recipe-id]").forEach((el) => {
    el.addEventListener("click", () =>
      openDetail(el.dataset.recipeId, { random: false }),
    );
  });
  bindWantButtons($("recipe-grid"));
}
function renderFilterIngredients() {
  const box = $("filter-ingredient-chips");
  if (!box) return;
  box.innerHTML = [...state.filterIngredients]
    .map(
      (name) =>
        `<span class="chip static filter-ingredient-chip">${esc(name)}<button type="button" class="chip-x" data-filter-ingredient-remove="${esc(name)}" aria-label="${esc(name)}の絞り込みを外す"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button></span>`,
    )
    .join("");
  box.querySelectorAll("[data-filter-ingredient-remove]").forEach((el) => {
    el.addEventListener("click", () => {
      state.filterIngredients.delete(el.dataset.filterIngredientRemove);
      renderFilterIngredients();
      renderList();
    });
  });
}
function addFilterIngredient(name) {
  const clean = String(name || "").trim();
  if (!clean || state.filterIngredients.has(clean)) return;
  state.filterIngredients.add(clean);
  renderFilterIngredients();
  renderList();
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

// 検索・絞り込み条件をすべて初期状態に戻す。並び順は検索条件ではないため残す。
function resetSearchFilters() {
  $("search-input").value = "";
  $("filter-type").value = "";
  $("filter-time").value = "";
  $("filter-author").value = "";
  updateAuthorFilterClear();
  const genreInput = $("filter-genre");
  genreInput.value = "";
  state.filterGenre = "";
  updateGenreSelectionState(genreInput);
  const ingredientInput = $("filter-ingredient");
  ingredientInput.value = "";
  clearIngredientSelection(ingredientInput);
  state.filterIngredients.clear();
  state.filterTags.clear();
  state.filterWant = false;
  closeAuthorSuggestions();
  closeGenreSuggestions();
  closeIngredientNameSuggestions();
  renderFilterIngredients();
  renderFilterTags();
  renderList();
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
// 材料セクション。代替材料があるメイン材料には「代替可」ボタンを付け、
// 押すと材料行の下に代替候補（名前＋分量、常備表示付き）が展開表示される。
// 代替先が紐付いていない代替材料は、消えないようセクション末尾に残す。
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
    ? `<p class="sub-orphan-title">代替材料</p><ul class="ingredient-list">${orphanSubs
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

function openDetail(id, options = {}) {
  const recipe = recipeById(id);
  if (!recipe) return;
  // ランダムで開いたときだけ引き直しボタンを出す。
  // 予定・記録の追加後の描き直し（optionsなし）では状態を保つ。
  if ("random" in options) state.detailRandom = !!options.random;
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
    ${state.detailRandom ? `<div class="random-reroll"><button class="btn btn-primary btn-random" type="button" id="detail-random"><i class="fa-solid fa-shuffle" aria-hidden="true"></i>もう一回ランダム</button></div>` : ""}
    ${recipe.photoUrl ? `<img class="detail-photo" src="${esc(recipe.photoUrl)}" alt="" decoding="async">` : ""}
    <h2 style="margin-top:.8rem">${esc(recipe.title)}</h2>
    <div class="card-meta">
      <span>${esc(recipe.type || "")}</span>
      ${recipe.genre ? `<span>${esc(recipe.genre)}</span>` : ""}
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
        <button class="btn" type="button" id="detail-shopping"><i class="fa-solid fa-cart-shopping" aria-hidden="true"></i>買い物リストへ</button>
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

  const detailRandom = $("detail-random");
  if (detailRandom)
    detailRandom.addEventListener("click", openRandomRecipe);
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
  if (!input || !input.value.trim()) return false;
  if (
    input.dataset.foodConfirmed === "1" &&
    input.value.trim() === input.dataset.foodSelectedName
  )
    return true;
  // 最後まで打って食品マスタと完全一致していれば、候補を押さなくても通す。
  return isFoodMasterName(input.value, state.data.aliases);
}
// 完全一致した入力を選択済みとしてそろえる（表示名はマスタの食品名）。
function confirmExactFoodMasterInput(input) {
  if (!input) return false;
  const item = findFoodMasterItem(input.value, state.data.aliases);
  if (!item) return false;
  input.dataset.foodConfirmed = "1";
  input.dataset.foodCanonical = item.canonical;
  input.dataset.foodSelectedName = input.value.trim();
  return true;
}
function updateIngredientSelectionState(input) {
  if (!input) return;
  confirmExactFoodMasterInput(input);
  const name = input.value.trim();
  const confirmed = isIngredientSelectionConfirmed(input);
  const unconfirmed = !!name && !confirmed;
  input.classList.toggle("is-unconfirmed", unconfirmed);
  input.setAttribute("aria-invalid", unconfirmed ? "true" : "false");
  const row = input.closest(".ingredient-row");
  const status = row ? row.querySelector(".ingredient-selection-status") : null;
  if (!status) return;
  status.hidden = !unconfirmed;
  const registerPanel = foodRegisterPanelStates.recipe;
  const registerPanelOpenForInput =
    registerPanel &&
    !registerPanel.panel.hidden &&
    registerPanel.targetInput === input;
  status.textContent = unconfirmed
    ? registerPanelOpenForInput
      ? "材料欄の一番上の登録パネルで、カテゴリ・所属を選んで登録してください。"
      : "候補から選ぶか、一番下からカテゴリ・所属を選んで登録してください。"
    : "";
}

/* ---------- その場で食品マスタへ登録するパネル ---------- */
// 材料欄の一番上に1つだけ表示する。
// 複数の未登録材料がある場合は、対象を表示して1件ずつ登録し、
// 登録できたら次の未登録材料へ進む。
const foodRegisterPanelStates = { recipe: null };
function foodRegisterPanelKeyForInput() {
  return "recipe";
}
function ensureFoodRegisterPanel(key) {
  if (foodRegisterPanelStates[key]) return foodRegisterPanelStates[key];
  const prefix = "ingredient-food-register";
  const panel = $(prefix);
  if (!panel) return null;
  const stateForPanel = {
    key,
    panel,
    title: panel.querySelector(".food-register-title"),
    targetLabel: panel.querySelector(".food-register-target"),
    nameInput: panel.querySelector(".food-register-name"),
    categorySelect: panel.querySelector(".food-register-category"),
    parentInput: panel.querySelector(".food-register-parent"),
    parentBox: panel.querySelector(".food-register-parent-suggestions"),
    pantryCheckbox: panel.querySelector(".food-register-pantry-checkbox"),
    message: panel.querySelector(".food-register-msg"),
    submitButton: panel.querySelector(".food-register-submit"),
    cancelButton: panel.querySelector(".food-register-cancel"),
    targetInput: null,
    sourceName: "",
    nameTouched: false,
    categoryTouched: false,
    parentCandidates: [],
    parentActiveIndex: -1,
    parentCloseTimer: null,
    registering: false,
    scrollSnapshot: null,
  };
  foodRegisterPanelStates[key] = stateForPanel;
  return stateForPanel;
}
function foodRegisterTargetLabel(input, name) {
  if (!input) return "";
  const row = input.closest(".ingredient-row");
  const kind = row ? row.dataset.rowKind : "main";
  const label =
    kind === "sub" ? "代替材料" : kind === "plus" ? "＋α材料" : "材料";
  return `対象：${label}「${name}」`;
}
function updateFoodRegisterPanelTarget(panelState) {
  if (!panelState || !panelState.targetLabel) return;
  const name =
    panelState.nameInput.value.trim() || panelState.sourceName || "";
  panelState.targetLabel.textContent = foodRegisterTargetLabel(
    panelState.targetInput,
    name,
  );
}
function setFoodRegisterPanelMessage(panelState, message, type = "") {
  if (!panelState || !panelState.message) return;
  panelState.message.textContent = message || "";
  panelState.message.classList.toggle("is-error", type === "error");
}
function populateFoodRegisterCategoryOptions(panelState, selected) {
  const select = panelState.categorySelect;
  if (!select) return;
  const selectedCategory = String(selected || "").trim();
  const categories = aliasCategoryOrder([
    ...new Set([
      ...ALIAS_CATEGORIES,
      ...(state.data.aliases || [])
        .map((row) => normalizeAliasRow(row).category)
        .filter((category) => category && category !== "未分類"),
      ...(selectedCategory ? [selectedCategory] : []),
      "未分類",
    ]),
  ]);
  select.innerHTML = categories
    .map(
      (category) =>
        `<option value="${category === "未分類" ? "" : esc(category)}">${esc(category)}</option>`,
    )
    .join("");
  select.value = selectedCategory;
}
function closeFoodRegisterParentSuggestions(panelState) {
  if (!panelState) return;
  if (panelState.parentCloseTimer) {
    clearTimeout(panelState.parentCloseTimer);
    panelState.parentCloseTimer = null;
  }
  panelState.parentCandidates = [];
  panelState.parentActiveIndex = -1;
  if (panelState.parentBox) {
    panelState.parentBox.classList.remove("is-closing");
    panelState.parentBox.hidden = true;
    panelState.parentBox.innerHTML = "";
    panelState.parentBox.style.maxHeight = "";
  }
  if (panelState.parentInput) {
    panelState.parentInput.setAttribute("aria-expanded", "false");
    panelState.parentInput.removeAttribute("aria-activedescendant");
  }
}
function setFoodRegisterParentActiveIndex(panelState, index) {
  const candidates = panelState.parentCandidates || [];
  panelState.parentActiveIndex = candidates.length
    ? Math.max(0, Math.min(index, candidates.length - 1))
    : -1;
  const box = panelState.parentBox;
  if (!box) return;
  box.querySelectorAll(".alias-parent-option").forEach((el, idx) => {
    const active = idx === panelState.parentActiveIndex;
    el.classList.toggle("is-active", active);
    el.setAttribute("aria-selected", active ? "true" : "false");
    if (active) {
      // 候補リストの中だけをスクロールさせ、パネルやモーダルを動かさない
      const boxRect = box.getBoundingClientRect();
      const elRect = el.getBoundingClientRect();
      if (elRect.top < boxRect.top) box.scrollTop -= boxRect.top - elRect.top;
      else if (elRect.bottom > boxRect.bottom)
        box.scrollTop += elRect.bottom - boxRect.bottom;
    }
  });
  if (panelState.parentActiveIndex >= 0)
    panelState.parentInput.setAttribute(
      "aria-activedescendant",
      `${panelState.parentBox.id}-option-${panelState.parentActiveIndex}`,
    );
  else panelState.parentInput.removeAttribute("aria-activedescendant");
}
function selectFoodRegisterParentSuggestion(panelState, index, deferClose = false) {
  const candidate = (panelState.parentCandidates || [])[index];
  if (!candidate) return;
  panelState.parentInput.value = candidate.canonical;
  if (!deferClose) {
    closeFoodRegisterParentSuggestions(panelState);
    panelState.parentInput.focus({ preventScroll: true });
    return;
  }
  // タップ直後に候補を消すと後続clickが下のボタンへ抜けるため、
  // 透明な候補を少し残して受け止める（食品マスタの所属候補と同じ）。
  panelState.parentActiveIndex = -1;
  panelState.parentInput.setAttribute("aria-expanded", "false");
  panelState.parentInput.removeAttribute("aria-activedescendant");
  panelState.parentBox.classList.add("is-closing");
  if (panelState.parentCloseTimer)
    clearTimeout(panelState.parentCloseTimer);
  panelState.parentCloseTimer = setTimeout(
    () => closeFoodRegisterParentSuggestions(panelState),
    400,
  );
  panelState.parentInput.focus({ preventScroll: true });
}
function renderFoodRegisterParentSuggestions(panelState, force = false) {
  if (!panelState || panelState.panel.hidden || panelState.registering)
    return;
  if (panelState.parentCloseTimer && !force) return;
  if (panelState.parentCloseTimer) {
    clearTimeout(panelState.parentCloseTimer);
    panelState.parentCloseTimer = null;
  }
  panelState.parentBox.classList.remove("is-closing");
  const candidates = aliasParentCandidates(
    panelState.parentInput.value,
    state.data.aliases,
    "",
    [panelState.nameInput.value.trim()].filter(Boolean),
    panelState.categorySelect.value || "",
  );
  panelState.parentCandidates = candidates;
  if (
    panelState.parentActiveIndex >= candidates.length ||
    panelState.parentActiveIndex < -1
  )
    panelState.parentActiveIndex = -1;
  if (!candidates.length) {
    panelState.parentBox.hidden = true;
    panelState.parentBox.innerHTML = "";
    panelState.parentBox.style.maxHeight = "";
    panelState.parentInput.setAttribute("aria-expanded", "false");
    panelState.parentInput.removeAttribute("aria-activedescendant");
    return;
  }
  panelState.parentBox.innerHTML = candidates
    .map(
      (candidate, idx) => `<button type="button" class="alias-parent-option${idx === panelState.parentActiveIndex ? " is-active" : ""}" id="${panelState.parentBox.id}-option-${idx}" role="option" aria-selected="${idx === panelState.parentActiveIndex}" data-food-register-parent-option="${idx}">
        <span class="alias-parent-option-main">
          <span class="alias-parent-option-name">${esc(candidate.canonical)}</span>
          <span class="alias-parent-option-category">${esc(candidate.category)}</span>
        </span>
      </button>`,
    )
    .join("");
  panelState.parentBox.hidden = false;
  panelState.parentInput.setAttribute("aria-expanded", "true");
  if (panelState.parentActiveIndex >= 0)
    panelState.parentInput.setAttribute(
      "aria-activedescendant",
      `${panelState.parentBox.id}-option-${panelState.parentActiveIndex}`,
    );
  else panelState.parentInput.removeAttribute("aria-activedescendant");
  panelState.parentBox
    .querySelectorAll("[data-food-register-parent-option]")
    .forEach((el) => {
      const idx = Number(el.dataset.foodRegisterParentOption);
      el.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        e.stopPropagation();
        const snapshot = captureIngredientInputScroll(
          panelState.parentInput,
        );
        selectFoodRegisterParentSuggestion(panelState, idx, true);
        scheduleIngredientInputScrollRestore(snapshot);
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
        setFoodRegisterParentActiveIndex(panelState, idx),
      );
    });
  ensureSuggestionBoxVisible(panelState.parentInput, panelState.parentBox);
  scheduleSuggestionVisibilityChecks(
    panelState.parentInput,
    panelState.parentBox,
  );
}
function setFoodRegisterPanelDisabled(panelState, disabled) {
  [
    panelState.nameInput,
    panelState.categorySelect,
    panelState.parentInput,
    panelState.pantryCheckbox,
    panelState.submitButton,
    panelState.cancelButton,
  ].forEach((el) => {
    if (el) el.disabled = disabled;
  });
}
function closeFoodRegisterPanel(key, options = {}) {
  const panelState = ensureFoodRegisterPanel(key);
  if (!panelState || (panelState.registering && !options.force)) return false;
  const targetInput = panelState.targetInput;
  closeFoodRegisterParentSuggestions(panelState);
  panelState.panel.hidden = true;
  panelState.targetInput = null;
  if (targetInput && targetInput.isConnected)
    updateIngredientSelectionState(targetInput);
  panelState.sourceName = "";
  panelState.nameTouched = false;
  panelState.categoryTouched = false;
  if (panelState.pantryCheckbox) panelState.pantryCheckbox.checked = false;
  setFoodRegisterPanelMessage(panelState, "");
  setFoodRegisterPanelDisabled(panelState, false);
  return true;
}
function closeFoodRegisterPanelForInput(input) {
  if (!input) return;
  const key = foodRegisterPanelKeyForInput(input);
  const panelState = ensureFoodRegisterPanel(key);
  if (panelState && panelState.targetInput === input)
    closeFoodRegisterPanel(key);
}
// 登録候補を押したときは、登録パネルが見える位置までスクロールする。
// レシピ登録・編集ではモーダルのシート内だけを動かし、常備食品では
// ページ側を動かす。
function scrollFoodRegisterPanelIntoView(panelState) {
  if (!panelState || panelState.panel.hidden) return;
  requestAnimationFrame(() => {
    if (panelState.panel.hidden) return;
    const panel = panelState.panel;
    const sheet = panel.closest(".modal-sheet");
    if (sheet) {
      const sheetRect = sheet.getBoundingClientRect();
      const panelRect = panel.getBoundingClientRect();
      const top =
        sheet.scrollTop + panelRect.top - sheetRect.top - 12;
      sheet.scrollTo({
        top: Math.max(0, top),
        behavior: scrollBehavior(),
      });
    } else {
      panel.scrollIntoView({
        behavior: scrollBehavior(),
        block: "start",
      });
    }
  });
}
function openFoodRegisterPanel(input, candidate = {}, options = {}) {
  if (!input || !canRegisterFoodMasterFromInput(input)) return false;
  if (
    Object.values(foodRegisterPanelStates).some(
      (panelState) => panelState && panelState.registering,
    )
  )
    return false;
  const key = foodRegisterPanelKeyForInput(input);
  const panelState = ensureFoodRegisterPanel(key);
  if (!panelState) return false;
  const name = String(candidate.name || input.value || "").trim();
  if (!name) return false;
  panelState.targetInput = input;
  panelState.sourceName = name;
  panelState.nameTouched = false;
  panelState.categoryTouched = false;
  panelState.nameInput.value = name;
  populateFoodRegisterCategoryOptions(
    panelState,
    candidate.category !== undefined
      ? candidate.category
      : guessFoodCategory(name),
  );
  panelState.parentInput.value = candidate.parent || "";
  // 意図せず常備食品へ入らないよう、チェックはオフから始める。
  if (panelState.pantryCheckbox) panelState.pantryCheckbox.checked = false;
  setFoodRegisterPanelMessage(panelState, "");
  setFoodRegisterPanelDisabled(panelState, false);
  closeFoodRegisterParentSuggestions(panelState);
  updateFoodRegisterPanelTarget(panelState);
  panelState.panel.hidden = false;
  updateIngredientSelectionState(input);
  if (options.focus !== false && panelState.title) {
    // フォーカス自体ではスクロールさせず、下の明示スクロールで
    // パネルの位置まで移動する。
    panelState.title.focus({ preventScroll: true });
  }
  if (options.scroll !== false) {
    // 候補選択時の「元のスクロール位置へ戻す」処理と競合しないよう止める。
    cancelIngredientInputScrollRestore();
    scrollFoodRegisterPanelIntoView(panelState);
  }
  return true;
}
function syncFoodRegisterPanelWithInput(input) {
  if (!input) return;
  const key = foodRegisterPanelKeyForInput(input);
  const panelState = ensureFoodRegisterPanel(key);
  if (
    !panelState ||
    panelState.panel.hidden ||
    panelState.targetInput !== input ||
    panelState.registering
  )
    return;
  const name = input.value.trim();
  if (!name || isIngredientSelectionConfirmed(input)) {
    closeFoodRegisterPanel(key);
    return;
  }
  panelState.sourceName = name;
  if (!panelState.nameTouched) {
    panelState.nameInput.value = name;
    if (!panelState.categoryTouched)
      populateFoodRegisterCategoryOptions(panelState, guessFoodCategory(name));
    if (!panelState.parentBox.hidden)
      renderFoodRegisterParentSuggestions(panelState, true);
  }
  updateFoodRegisterPanelTarget(panelState);
}
// 「常備食品に入れる」チェック時の常備食品追加。
// 既に入っている場合は重複追加せず、その旨だけ返す
// （「なくなりそう」状態も変えない）。
async function addFoodToPantry(name) {
  const canonical = String(name || "").trim();
  if (
    (state.data.pantry || []).some((item) =>
      isSamePantryItem(item, canonical),
    )
  )
    return { already: true };
  await apiSavePantry(canonical);
  return { added: true };
}
function completeFoodRegisterPanel(panelState, item, created, options = {}) {
  const key = panelState.key;
  const targetInput = panelState.targetInput;
  const pantryResult = options.pantryResult || null;
  const pantryError = options.pantryError || null;
  closeFoodRegisterPanel(key, { force: true });
  if (targetInput && targetInput.isConnected) {
    if (key === "pantry" && pantryResult) {
      // 常備食品へ入れた場合は追加入力を空けて、続けて登録できるようにする。
      targetInput.value = "";
      clearIngredientSelection(targetInput);
    } else {
      targetInput.value = item.canonical;
      setIngredientSelection(targetInput, item.canonical, item.canonical);
    }
    ingredientNameSelecting = true;
    targetInput.dispatchEvent(new Event("input", { bubbles: true }));
    ingredientNameSelecting = false;
  }
  let message;
  if (pantryResult && pantryResult.added) {
    message = created
      ? `「${item.canonical}」を食品マスタと常備食品に登録しました。`
      : `「${item.canonical}」は食品マスタに登録済みのため選択し、常備食品に入れました。`;
  } else if (pantryResult && pantryResult.already) {
    message = created
      ? `「${item.canonical}」を食品マスタに登録しました。常備食品には登録済みです。`
      : `「${item.canonical}」は食品マスタ・常備食品とも登録済みのため選択しました。`;
  } else {
    message = created
      ? `「${item.canonical}」を食品マスタに登録しました。`
      : `「${item.canonical}」は登録済みのため選択しました。`;
  }
  if (pantryError) {
    message +=
      "常備食品への追加に失敗しました。" +
      friendlyErrorMessage(pantryError);
  }
  showStatus(message, pantryError ? "error" : undefined);
  if (pantryResult) renderPantryRelated();
  if (key === "pantry") {
    setInlineMessage(
      "pantry-msg",
      message,
      pantryError ? "error" : undefined,
    );
    if (targetInput && targetInput.isConnected)
      targetInput.focus({ preventScroll: true });
    return;
  }
  // 複数の未登録材料がある場合は、次の1件を同じパネルで続けて登録できる。
  const next = formIngredientEntries().find(
    (entry) => entry.name && !entry.confirmed,
  );
  if (next) {
    openFoodRegisterPanel(next.input, {
      name: next.name,
      category: guessFoodCategory(next.name),
    });
  } else if (targetInput && targetInput.isConnected) {
    targetInput.focus({ preventScroll: true });
  }
}
async function submitFoodRegisterPanel(key) {
  const panelState = ensureFoodRegisterPanel(key);
  if (!panelState || panelState.panel.hidden || panelState.registering)
    return;
  const targetInput = panelState.targetInput;
  if (!targetInput || !targetInput.isConnected) {
    closeFoodRegisterPanel(key, { force: true });
    return;
  }
  const name = panelState.nameInput.value.trim();
  const category = panelState.categorySelect.value || "";
  const parent = panelState.parentInput.value.trim();
  const addToPantry = !!(
    panelState.pantryCheckbox && panelState.pantryCheckbox.checked
  );
  if (!name) {
    setFoodRegisterPanelMessage(panelState, "食品名を入力してください。", "error");
    panelState.nameInput.focus({ preventScroll: true });
    return;
  }
  const preview = appendFoodMasterRow(state.aliasRows, name, {
    category,
    parent,
  });
  if (preview.error) {
    setFoodRegisterPanelMessage(panelState, preview.error, "error");
    (parent && preview.error.includes("所属")
      ? panelState.parentInput
      : panelState.nameInput
    ).focus({ preventScroll: true });
    return;
  }
  if (!preview.created && preview.item) {
    if (!addToPantry) {
      completeFoodRegisterPanel(panelState, preview.item, false);
      return;
    }
    panelState.registering = true;
    setFoodRegisterPanelDisabled(panelState, true);
    setFoodRegisterPanelMessage(
      panelState,
      `「${preview.item.canonical}」を常備食品に入れています…`,
    );
    showBusy(`「${preview.item.canonical}」を常備食品に入れています…`);
    try {
      const pantryResult = await addFoodToPantry(preview.item.canonical);
      panelState.registering = false;
      completeFoodRegisterPanel(panelState, preview.item, false, {
        pantryResult,
      });
    } catch (err) {
      panelState.registering = false;
      setFoodRegisterPanelDisabled(panelState, false);
      const message =
        `「${preview.item.canonical}」を常備食品に入れられませんでした。` +
        friendlyErrorMessage(err);
      setFoodRegisterPanelMessage(panelState, message, "error");
      showStatus(message, "error");
      if (key === "pantry")
        setInlineMessage("pantry-msg", message, "error");
    } finally {
      panelState.registering = false;
      hideBusy();
    }
    return;
  }
  if (
    preview.missingParent &&
    !confirm(
      `所属「${preview.missingParent}」は未登録です。新規作成しますか？`,
    )
  ) {
    setFoodRegisterPanelMessage(
      panelState,
      "所属が未登録のため登録しませんでした。",
      "error",
    );
    panelState.parentInput.focus({ preventScroll: true });
    return;
  }
  panelState.registering = true;
  closeFoodRegisterParentSuggestions(panelState);
  setFoodRegisterPanelDisabled(panelState, true);
  setFoodRegisterPanelMessage(panelState, `「${name}」を登録中…`);
  showBusy(`「${name}」を食品マスタに登録中…`);
  try {
    const item = await apiRegisterFoodMasterItem(name, { category, parent });
    renderAliases();
    let pantryResult = null;
    let pantryError = null;
    if (addToPantry) {
      try {
        pantryResult = await addFoodToPantry(item.canonical);
      } catch (err) {
        // 食品マスタ登録自体は完了しているため、パネルは閉じて
        // 材料・常備食品の選択確定はそのまま進める。
        pantryError = err;
      }
    }
    panelState.registering = false;
    completeFoodRegisterPanel(panelState, item, true, {
      pantryResult,
      pantryError,
    });
  } catch (err) {
    panelState.registering = false;
    setFoodRegisterPanelDisabled(panelState, false);
    const message =
      `「${name}」を食品マスタに登録できませんでした。` +
      friendlyErrorMessage(err);
    setFoodRegisterPanelMessage(panelState, message, "error");
    showStatus(message, "error");
    if (key === "pantry") setInlineMessage("pantry-msg", message, "error");
    panelState.nameInput.focus({ preventScroll: true });
  } finally {
    panelState.registering = false;
    hideBusy();
  }
}
function bindFoodRegisterPanels() {
  ["recipe"].forEach((key) => {
    const panelState = ensureFoodRegisterPanel(key);
    if (!panelState || panelState.panel.dataset.bound === "1") return;
    panelState.panel.dataset.bound = "1";
    [
      panelState.nameInput,
      panelState.categorySelect,
      panelState.parentInput,
      panelState.pantryCheckbox,
    ].forEach((field) => {
      field.addEventListener("pointerdown", () => {
        panelState.scrollSnapshot = captureIngredientInputScroll(field);
      });
      field.addEventListener("focusin", () => {
        const snapshot =
          panelState.scrollSnapshot &&
          Date.now() - panelState.scrollSnapshot.capturedAt < 500
            ? panelState.scrollSnapshot
            : captureIngredientInputScroll(field);
        scheduleIngredientInputScrollRestore(snapshot);
      });
      field.addEventListener("focusout", () => {
        scheduleIngredientInputScrollRestore(
          captureIngredientInputScroll(field),
        );
      });
    });
    panelState.nameInput.addEventListener("input", () => {
      panelState.nameTouched =
        panelState.nameInput.value.trim() !== panelState.sourceName;
      if (!panelState.categoryTouched)
        populateFoodRegisterCategoryOptions(
          panelState,
          guessFoodCategory(panelState.nameInput.value),
        );
      updateFoodRegisterPanelTarget(panelState);
      setFoodRegisterPanelMessage(panelState, "");
      if (!panelState.parentBox.hidden)
        renderFoodRegisterParentSuggestions(panelState, true);
    });
    panelState.nameInput.addEventListener("keydown", (e) => {
      if (e.isComposing) return;
      if (e.key === "Enter") {
        e.preventDefault();
        submitFoodRegisterPanel(key);
      } else if (e.key === "Escape") {
        e.preventDefault();
        closeFoodRegisterPanel(key);
      }
    });
    panelState.categorySelect.addEventListener("change", () => {
      const snapshot =
        panelState.scrollSnapshot &&
        Date.now() - panelState.scrollSnapshot.capturedAt < 5000
          ? panelState.scrollSnapshot
          : captureIngredientInputScroll(panelState.categorySelect);
      panelState.categoryTouched = true;
      panelState.parentActiveIndex = -1;
      // カテゴリを選んだだけでは所属欄へ移らず、候補も出さない。
      // 所属欄にカーソルを当てる／タップ／フォーカスしたときに初めて候補を表示する。
      closeFoodRegisterParentSuggestions(panelState);
      scheduleIngredientInputScrollRestore(snapshot);
    });
    panelState.categorySelect.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.isComposing) {
        e.preventDefault();
        submitFoodRegisterPanel(key);
      }
    });
    panelState.parentInput.addEventListener("focus", () =>
      renderFoodRegisterParentSuggestions(panelState),
    );
    panelState.parentInput.addEventListener("click", () =>
      renderFoodRegisterParentSuggestions(panelState),
    );
    // カーソルを当てただけでも候補を出す（カテゴリ選択直後には出さない）。
    // フォーカスしていない状態で候補ごと離れたら閉じる。
    panelState.parentInput.addEventListener("mouseenter", () =>
      renderFoodRegisterParentSuggestions(panelState),
    );
    const parentCombo = panelState.parentInput.closest(
      ".food-register-parent-combo",
    );
    if (parentCombo) {
      parentCombo.addEventListener("mouseleave", () => {
        if (document.activeElement !== panelState.parentInput)
          closeFoodRegisterParentSuggestions(panelState);
      });
    }
    panelState.parentInput.addEventListener("input", () => {
      panelState.parentActiveIndex = -1;
      renderFoodRegisterParentSuggestions(panelState, true);
    });
    panelState.parentInput.addEventListener("keydown", (e) => {
      if (e.isComposing) return;
      const open =
        !panelState.parentBox.hidden &&
        !panelState.parentBox.classList.contains("is-closing") &&
        panelState.parentCandidates.length;
      if (e.key === "ArrowDown") {
        e.preventDefault();
        if (!open) renderFoodRegisterParentSuggestions(panelState, true);
        setFoodRegisterParentActiveIndex(
          panelState,
          panelState.parentActiveIndex + 1,
        );
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        if (!open) renderFoodRegisterParentSuggestions(panelState, true);
        setFoodRegisterParentActiveIndex(
          panelState,
          panelState.parentActiveIndex < 0
            ? panelState.parentCandidates.length - 1
            : panelState.parentActiveIndex - 1,
        );
      } else if (e.key === "Enter" && open && panelState.parentActiveIndex >= 0) {
        e.preventDefault();
        const snapshot = captureIngredientInputScroll(
          panelState.parentInput,
        );
        selectFoodRegisterParentSuggestion(
          panelState,
          panelState.parentActiveIndex,
        );
        scheduleIngredientInputScrollRestore(snapshot);
      } else if (e.key === "Enter") {
        e.preventDefault();
        submitFoodRegisterPanel(key);
      } else if (e.key === "Escape" && open) {
        e.preventDefault();
        closeFoodRegisterParentSuggestions(panelState);
      } else if (e.key === "Tab") {
        closeFoodRegisterParentSuggestions(panelState);
      }
    });
    panelState.submitButton.addEventListener("click", () =>
      submitFoodRegisterPanel(key),
    );
    panelState.cancelButton.addEventListener("click", () => {
      const targetInput = panelState.targetInput;
      if (closeFoodRegisterPanel(key) && targetInput && targetInput.isConnected)
        targetInput.focus({ preventScroll: true });
    });
  });
  document.addEventListener("pointerdown", (e) => {
    if (e.target.closest(".food-register-parent-combo")) return;
    Object.values(foodRegisterPanelStates).forEach((panelState) => {
      if (panelState) closeFoodRegisterParentSuggestions(panelState);
    });
  });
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
//
// 以前はclick時点で位置を記録していたが、iOS Safariではclickが届く前に
// ①入力欄からフォーカスが外れてキーボードが閉じ始める
// ②ボタンへフォーカスが移ってブラウザがボタン位置へ追従スクロールする
// ため、記録した時点で既にずれた位置を「保持」してしまっていた。
// そのため追加・削除ボタンはpointerdown時点で位置を記録し、
// preventDefaultでフォーカス移動（＝キーボード開閉）自体を起こさない。
let formScrollRestoreTimers = [];
let formScrollRestoreViewportHandler = null;
let formScrollRestoreCancelHandler = null;
function captureFormScroll() {
  const sheet = document.querySelector("#form-modal .modal-sheet");
  return {
    sheet,
    sheetTop: sheet ? sheet.scrollTop : null,
    windowX: typeof window !== "undefined" ? window.scrollX : 0,
    windowY: typeof window !== "undefined" ? window.scrollY : 0,
    capturedAt: Date.now(),
  };
}
function restoreFormScroll(snapshot) {
  if (!snapshot) return;
  if (snapshot.sheet && snapshot.sheet.isConnected)
    snapshot.sheet.scrollTop = snapshot.sheetTop;
  if (
    typeof window !== "undefined" &&
    (window.scrollX !== snapshot.windowX ||
      window.scrollY !== snapshot.windowY)
  )
    window.scrollTo(snapshot.windowX, snapshot.windowY);
}
function cancelFormScrollRestore() {
  formScrollRestoreTimers.forEach((timer) => clearTimeout(timer));
  formScrollRestoreTimers = [];
  if (formScrollRestoreViewportHandler && window.visualViewport) {
    window.visualViewport.removeEventListener(
      "resize",
      formScrollRestoreViewportHandler,
    );
    formScrollRestoreViewportHandler = null;
  }
  if (formScrollRestoreCancelHandler) {
    window.removeEventListener(
      "touchmove",
      formScrollRestoreCancelHandler,
    );
    window.removeEventListener("wheel", formScrollRestoreCancelHandler);
    formScrollRestoreCancelHandler = null;
  }
}
function scheduleFormScrollRestore(snapshot) {
  if (!snapshot) return;
  cancelFormScrollRestore();
  // 復元待ちの間に自分でスクロールし始めたら、復元で邪魔しない
  formScrollRestoreCancelHandler = () => cancelFormScrollRestore();
  window.addEventListener("touchmove", formScrollRestoreCancelHandler, {
    passive: true,
  });
  window.addEventListener("wheel", formScrollRestoreCancelHandler, {
    passive: true,
  });
  restoreFormScroll(snapshot);
  requestAnimationFrame(() => restoreFormScroll(snapshot));
  // iOS Safariのキーボード開閉・visualViewportの変化は遅れて来るため、
  // 短い間隔で数回戻し、表示領域が変わった瞬間にも戻す。
  [50, 180, 350, 600].forEach((delay) => {
    formScrollRestoreTimers.push(
      setTimeout(() => restoreFormScroll(snapshot), delay),
    );
  });
  if (window.visualViewport) {
    formScrollRestoreViewportHandler = () =>
      restoreFormScroll(snapshot);
    window.visualViewport.addEventListener(
      "resize",
      formScrollRestoreViewportHandler,
    );
    formScrollRestoreTimers.push(
      setTimeout(() => cancelFormScrollRestore(), 700),
    );
  } else {
    formScrollRestoreTimers.push(
      setTimeout(() => cancelFormScrollRestore(), 700),
    );
  }
}
function withFormScrollPreserved(fn, snapshot) {
  const snap =
    snapshot && snapshot.sheet !== undefined
      ? snapshot
      : captureFormScroll();
  const result = fn();
  scheduleFormScrollRestore(snap);
  return result;
}
// 材料の追加・削除・補足ボタンのように、押してもフォーカスを移したくない
// ボタン用。pointerdownで位置を記録してフォーカス移動を止め、
// pointerupで実行する（clickだけに頼ると、フォーカス移動と
// キーボード開閉によるスクロールがclickより先に起きてしまう）。
// キーボード操作（Enter／Space）や支援技術からのclickは従来通り受ける。
function bindFormActionButton(el, handler) {
  if (!el) return;
  let pointer = null;
  let suppressClickUntil = 0;
  el.addEventListener("pointerdown", (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    pointer = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      snapshot: captureFormScroll(),
    };
    // フォーカスを移さない＝入力中のキーボードも閉じない
    e.preventDefault();
  });
  el.addEventListener("pointerup", (e) => {
    if (!pointer || pointer.id !== e.pointerId) return;
    const pressed = pointer;
    pointer = null;
    e.preventDefault();
    // ボタンから指が大きくずれたら、スクロール操作として実行しない
    if (Math.hypot(e.clientX - pressed.x, e.clientY - pressed.y) > 12)
      return;
    suppressClickUntil = Date.now() + 700;
    handler(pressed.snapshot);
  });
  el.addEventListener("pointercancel", () => {
    pointer = null;
  });
  el.addEventListener("click", (e) => {
    if (Date.now() < suppressClickUntil) {
      e.preventDefault();
      return;
    }
    const snapshot = captureFormScroll();
    el.blur();
    handler(snapshot);
  });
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
      bindFormActionButton(noteButton, (snapshot) => {
        const open = noteField.hidden;
        const noteInput = noteField.querySelector(".ing-note");
        if (!open && noteInput && document.activeElement === noteInput) {
          // 閉じる補足欄にフォーカスが残らないよう、同じ行の材料名へ移す
          // （キーボードを開いたままにし、開閉による移動を避ける）
          const nameInput = row.querySelector(".ing-name");
          if (nameInput) nameInput.focus({ preventScroll: true });
          else noteInput.blur();
        }
        noteField.hidden = !open;
        noteButton.classList.toggle("is-on", open);
        noteButton.setAttribute("aria-expanded", String(open));
        if (open && noteInput)
          noteInput.focus({ preventScroll: true });
        scheduleFormScrollRestore(snapshot);
      });
    }
    bindFormActionButton(row.querySelector(".row-remove"), (snapshot) => {
      const hadFocusInside =
        document.activeElement && row.contains(document.activeElement);
      closeFoodRegisterPanelForInput(row.querySelector(".ing-name"));
      withFormScrollPreserved(() => {
        // フォーカス中の行を消すとキーボードが閉じて画面が動くため、
        // 隣の行の材料名へフォーカスを移してから消す
        let focusTarget = null;
        if (hadFocusInside) {
          const sibling =
            row.nextElementSibling || row.previousElementSibling;
          focusTarget =
            sibling && sibling.querySelector
              ? sibling.querySelector(".ing-name")
              : null;
        }
        row.remove();
        refreshSubForOptions();
        if (focusTarget && focusTarget.isConnected)
          focusTarget.focus({ preventScroll: true });
        else if (hadFocusInside && document.activeElement)
          document.activeElement.blur();
      }, snapshot);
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
  if (options.preserveScroll)
    withFormScrollPreserved(doAdd, options.scrollSnapshot);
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
      box.style.maxHeight = "";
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
function canRegisterFoodMasterFromInput(input) {
  return !!(
    input &&
    input.closest(".ingredient-row")
  );
}
function finishIngredientNameSelection(input, deferClose, options = {}) {
  if (!deferClose) {
    closeIngredientNameSuggestions();
    if (options.focusInput !== false)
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
  if (options.focusInput !== false)
    input.focus({ preventScroll: true });
}
function selectIngredientNameSuggestion(index, deferClose = false) {
  const input = ingredientNameActiveInput;
  const candidate = ingredientNameSuggestionItems[index];
  if (!input || !candidate) return;
  const scrollSnapshot =
    ingredientInputScrollSnapshot &&
    ingredientInputScrollSnapshot.input === input &&
    Date.now() - ingredientInputScrollSnapshot.capturedAt < 500
      ? ingredientInputScrollSnapshot
      : captureIngredientInputScroll(input);
  if (candidate.type === "register") {
    finishIngredientNameSelection(input, deferClose, { focusInput: false });
    // 登録パネルの位置までスクロールするため、元の位置へは戻さない。
    openFoodRegisterPanel(input, candidate);
    return;
  }
  if (input.id === "filter-ingredient") {
    // 材料絞り込みでは、選んだ材料をチップにして入力欄は空に戻す。
    ingredientNameSelecting = true;
    input.value = "";
    clearIngredientSelection(input);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    ingredientNameSelecting = false;
    addFilterIngredient(candidate.canonical || candidate.name);
  } else {
    input.value = candidate.name;
    setIngredientSelection(input, candidate.name, candidate.canonical);
    closeFoodRegisterPanelForInput(input);
    ingredientNameSelecting = true;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    ingredientNameSelecting = false;
  }
  finishIngredientNameSelection(input, deferClose);
  scheduleIngredientInputScrollRestore(scrollSnapshot);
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
  ).filter(
    (candidate) =>
      input.id !== "filter-ingredient" ||
      !state.filterIngredients.has(candidate.canonical || candidate.name),
  );
  if (canRegisterFoodMasterFromInput(input)) {
    const registerCandidate = foodMasterRegisterCandidate(
      input.value,
      state.data.aliases,
    );
    if (registerCandidate)
      ingredientNameSuggestionItems.push(registerCandidate);
  }
  if (ingredientNameActiveIndex >= ingredientNameSuggestionItems.length)
    ingredientNameActiveIndex = -1;
  if (!ingredientNameSuggestionItems.length) {
    const hasQuery = !!input.value.trim();
    box.hidden = !hasQuery;
    box.innerHTML = hasQuery
      ? '<div class="ingredient-name-option ingredient-name-option-empty" role="option" aria-selected="false" aria-disabled="true"><span class="ingredient-name-option-main"><span class="ingredient-name-option-name">食品マスタにありません</span></span></div>'
      : "";
    input.setAttribute("aria-expanded", hasQuery ? "true" : "false");
    input.removeAttribute("aria-activedescendant");
    if (hasQuery) {
      ensureSuggestionBoxVisible(input, box);
      scheduleSuggestionVisibilityChecks(input, box);
    } else {
      box.style.maxHeight = "";
    }
    return;
  }
  box.innerHTML = ingredientNameSuggestionItems
    .map((candidate, idx) => {
      if (candidate.type === "register") {
        const label = `＋「${candidate.name}」を食品マスタに登録…`;
        return `<button type="button" class="ingredient-name-option ingredient-name-option-register${idx === ingredientNameActiveIndex ? " is-active" : ""}" id="ingredient-name-option-${idx}" role="option" aria-selected="${idx === ingredientNameActiveIndex}" data-ingredient-name-option="${idx}">
        <span class="ingredient-name-option-main">
          <span class="ingredient-name-option-name">${esc(label)}</span>
        </span>
      </button>`;
      }
      const meta = [];
      if (candidate.parent) meta.push(`親：${candidate.parent}`);
      return `<button type="button" class="ingredient-name-option${idx === ingredientNameActiveIndex ? " is-active" : ""}" id="ingredient-name-option-${idx}" role="option" aria-selected="${idx === ingredientNameActiveIndex}" data-ingredient-name-option="${idx}">
        <span class="ingredient-name-option-main">
          <span class="ingredient-name-option-name">${esc(candidate.canonical || candidate.name)}</span>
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
  ensureSuggestionBoxVisible(input, box);
  scheduleSuggestionVisibilityChecks(input, box);
}
// 材料名・常備食品の入力開始（フォーカス・候補表示）と終了
// （候補選択・フォーカス外れ）で、モーダルやページが勝手に
// スクロールしないよう、操作前の位置を記録して戻す。
// iOS Safariはキーボードの開閉に合わせて少し遅れてスクロールするため、
// 直後だけでなく短い間隔で数回だけ同じ位置へ戻す。
let ingredientInputScrollSnapshot = null;
let ingredientInputScrollRestoreTimers = [];
function captureIngredientInputScroll(input) {
  if (!input) return null;
  const sheet = input.closest
    ? input.closest("#form-modal .modal-sheet")
    : null;
  return {
    input,
    sheet,
    sheetTop: sheet ? sheet.scrollTop : null,
    windowX: typeof window !== "undefined" ? window.scrollX : 0,
    windowY: typeof window !== "undefined" ? window.scrollY : 0,
    capturedAt: Date.now(),
  };
}
function restoreIngredientInputScroll(snapshot) {
  if (!snapshot) return;
  // 候補が開いている間は、操作前の位置へ戻すより候補が見える位置を優先する。
  // （キーボードが開いて表示領域が狭くなった場合も、戻す処理のタイミングで
  // 入力欄を上へ寄せ直すため、スクロール保持と競合しない）
  if (
    snapshot.input &&
    typeof document !== "undefined" &&
    document.activeElement === snapshot.input
  ) {
    const box = openSuggestionBoxForInput(snapshot.input);
    if (box) {
      ensureSuggestionBoxVisible(snapshot.input, box);
      return;
    }
  }
  if (snapshot.sheet && snapshot.sheet.isConnected)
    snapshot.sheet.scrollTop = snapshot.sheetTop;
  if (
    typeof window !== "undefined" &&
    (window.scrollX !== snapshot.windowX ||
      window.scrollY !== snapshot.windowY)
  )
    window.scrollTo(snapshot.windowX, snapshot.windowY);
}
let ingredientInputScrollViewportHandler = null;
let ingredientInputScrollCancelHandler = null;
function cancelIngredientInputScrollRestore() {
  ingredientInputScrollRestoreTimers.forEach((timer) =>
    clearTimeout(timer),
  );
  ingredientInputScrollRestoreTimers = [];
  if (ingredientInputScrollViewportHandler && window.visualViewport) {
    window.visualViewport.removeEventListener(
      "resize",
      ingredientInputScrollViewportHandler,
    );
    ingredientInputScrollViewportHandler = null;
  }
  if (ingredientInputScrollCancelHandler) {
    window.removeEventListener(
      "touchmove",
      ingredientInputScrollCancelHandler,
    );
    window.removeEventListener(
      "wheel",
      ingredientInputScrollCancelHandler,
    );
    ingredientInputScrollCancelHandler = null;
  }
}
function scheduleIngredientInputScrollRestore(snapshot) {
  if (!snapshot) return;
  cancelIngredientInputScrollRestore();
  ingredientInputScrollCancelHandler = () =>
    cancelIngredientInputScrollRestore();
  window.addEventListener(
    "touchmove",
    ingredientInputScrollCancelHandler,
    { passive: true },
  );
  window.addEventListener("wheel", ingredientInputScrollCancelHandler, {
    passive: true,
  });
  restoreIngredientInputScroll(snapshot);
  requestAnimationFrame(() => restoreIngredientInputScroll(snapshot));
  [50, 180, 350, 600].forEach((delay) => {
    ingredientInputScrollRestoreTimers.push(
      setTimeout(() => restoreIngredientInputScroll(snapshot), delay),
    );
  });
  if (window.visualViewport) {
    ingredientInputScrollViewportHandler = () =>
      restoreIngredientInputScroll(snapshot);
    window.visualViewport.addEventListener(
      "resize",
      ingredientInputScrollViewportHandler,
    );
    ingredientInputScrollRestoreTimers.push(
      setTimeout(() => cancelIngredientInputScrollRestore(), 700),
    );
  } else {
    ingredientInputScrollRestoreTimers.push(
      setTimeout(() => cancelIngredientInputScrollRestore(), 700),
    );
  }
}
function withIngredientInputScrollPreserved(input, fn) {
  const snapshot = captureIngredientInputScroll(input);
  const result = fn();
  restoreIngredientInputScroll(snapshot);
  requestAnimationFrame(() => restoreIngredientInputScroll(snapshot));
  return result;
}

/* ---------- 候補リストをキーボードの上に見せる ---------- */
// スマホでは候補が入力欄の下に出るため、画面下部の入力欄では
// キーボードに被って押せなくなる。候補を上に出すのではなく、
// 入力欄が画面上部寄りに来るようモーダル内（常備食品・食品マスタでは
// ページ）をスクロールし、候補がキーボードの上に見えるようにする。
// 見える範囲は visualViewport で判定する（iOS Safariはキーボードが
// 開いてもレイアウト側の高さが変わらず、visualViewportだけが狭くなる）。
// 入力欄がフォーカスされているときだけ動かす（ホバーで開いた候補では
// ページを勝手にスクロールさせない）。
function suggestionScrollPlan({
  inputTop,
  inputBottom,
  boxHeight,
  visibleTop,
  visibleBottom,
}) {
  const gap = 4;
  const margin = 8;
  const overflow = inputBottom + gap + boxHeight - visibleBottom;
  if (overflow <= 0) return { delta: 0, maxHeight: null };
  // 入力欄の上端が見える範囲の上端＋余白に来るまでがスクロール上限。
  // それでも候補がはみ出す場合は、候補の高さを見える範囲に収めて
  // 候補リストの中だけをスクロールできるようにする。
  const delta = Math.min(
    overflow,
    Math.max(0, inputTop - (visibleTop + margin)),
  );
  const available = visibleBottom - (inputBottom - delta + gap);
  return {
    delta: Math.ceil(delta),
    maxHeight:
      overflow - delta > 0 ? Math.max(44, Math.floor(available)) : null,
  };
}
function openSuggestionBoxForInput(input) {
  if (!input || !input.closest) return null;
  const combo = input.closest(
    ".ingredient-name-combo, .alias-parent-combo",
  );
  if (!combo || combo.querySelector("input") !== input) return null;
  const box = combo.querySelector(
    ".ingredient-name-suggestions, .alias-parent-suggestions",
  );
  return box && !box.hidden && !box.classList.contains("is-closing")
    ? box
    : null;
}
function suggestionVisibleBounds(input) {
  const vv = typeof window !== "undefined" ? window.visualViewport : null;
  let top = vv ? vv.offsetTop : 0;
  let bottom = top + (vv ? vv.height : window.innerHeight || 0);
  const sheet = input.closest ? input.closest(".modal-sheet") : null;
  if (sheet) {
    const rect = sheet.getBoundingClientRect();
    top = Math.max(top, rect.top);
    bottom = Math.min(bottom, rect.bottom);
  } else {
    // ページ側では固定ヘッダーの下が見える範囲になる
    const header = document.querySelector(".app-header");
    if (header) {
      const rect = header.getBoundingClientRect();
      if (rect.bottom > top && rect.top < bottom)
        top = Math.max(top, rect.bottom);
    }
  }
  return { top, bottom, sheet };
}
function ensureSuggestionBoxVisible(input, box) {
  if (!input || !box || box.hidden || box.classList.contains("is-closing"))
    return false;
  // 前回付けた高さ制限を外して、本来の高さで測り直す
  box.style.maxHeight = "";
  if (typeof document === "undefined" || document.activeElement !== input)
    return false;
  const bounds = suggestionVisibleBounds(input);
  const inputRect = input.getBoundingClientRect();
  const plan = suggestionScrollPlan({
    inputTop: inputRect.top,
    inputBottom: inputRect.bottom,
    boxHeight: box.offsetHeight || box.scrollHeight || 0,
    visibleTop: bounds.top,
    visibleBottom: bounds.bottom,
  });
  if (plan.delta <= 0 && plan.maxHeight == null) return false;
  let scrolled = false;
  if (plan.delta > 0) {
    if (bounds.sheet) bounds.sheet.scrollTop += plan.delta;
    else window.scrollBy(0, plan.delta);
    scrolled = true;
  }
  // スクロール上限で計画通りに動けなかった場合は、実際の位置で
  // 候補の高さを見える範囲に収め直す。
  const afterRect = input.getBoundingClientRect();
  const afterBounds = suggestionVisibleBounds(input);
  const available = afterBounds.bottom - (afterRect.bottom + 4);
  const desiredHeight = box.offsetHeight || box.scrollHeight || 0;
  if (desiredHeight > available)
    box.style.maxHeight = `${Math.max(44, Math.floor(available))}px`;
  if (
    scrolled &&
    ingredientInputScrollSnapshot &&
    ingredientInputScrollSnapshot.input === input
  ) {
    // 意図して動かした位置を新しい保持位置にし、後続の復元で戻さない
    ingredientInputScrollSnapshot = captureIngredientInputScroll(input);
  }
  return scrolled;
}
function ensureOpenSuggestionBoxesVisible() {
  if (typeof document === "undefined") return;
  document
    .querySelectorAll(
      ".ingredient-name-suggestions, .alias-parent-suggestions",
    )
    .forEach((box) => {
      if (box.hidden || box.classList.contains("is-closing")) return;
      const combo = box.closest(
        ".ingredient-name-combo, .alias-parent-combo",
      );
      const input = combo ? combo.querySelector("input") : null;
      if (input) ensureSuggestionBoxVisible(input, box);
    });
}
let suggestionVisibilityTimers = [];
let suggestionViewportListenerInstalled = false;
function cancelSuggestionVisibilityChecks() {
  suggestionVisibilityTimers.forEach((timer) => clearTimeout(timer));
  suggestionVisibilityTimers = [];
}
function scheduleSuggestionVisibilityChecks(input, box) {
  if (typeof window === "undefined") return;
  if (!suggestionViewportListenerInstalled) {
    suggestionViewportListenerInstalled = true;
    // キーボードの開閉・回転で見える範囲が変わったら寄せ直す。
    // visualViewportのscroll（ピンチ等）では動かさず、手動スクロールと競合させない。
    const onViewportResize = () => {
      requestAnimationFrame(ensureOpenSuggestionBoxesVisible);
      cancelSuggestionVisibilityChecks();
      suggestionVisibilityTimers.push(
        setTimeout(ensureOpenSuggestionBoxesVisible, 250),
      );
    };
    if (window.visualViewport)
      window.visualViewport.addEventListener("resize", onViewportResize);
    window.addEventListener("resize", onViewportResize);
    // 自分でスクロールし始めたら、遅延チェックで邪魔しない
    window.addEventListener(
      "touchmove",
      cancelSuggestionVisibilityChecks,
      { passive: true },
    );
    window.addEventListener("wheel", cancelSuggestionVisibilityChecks, {
      passive: true,
    });
  }
  if (typeof document === "undefined" || document.activeElement !== input)
    return;
  cancelSuggestionVisibilityChecks();
  // キーボードが開き切るまでの遅れに備え、短い間隔で数回だけ確認する
  [60, 200, 400].forEach((delay) => {
    suggestionVisibilityTimers.push(
      setTimeout(() => {
        if (openSuggestionBoxForInput(input) === box)
          ensureSuggestionBoxVisible(input, box);
      }, delay),
    );
  });
}
function bindIngredientNameSuggestions() {
  // フォーカスが移る前の位置を、タップ／Tabの時点で記録する。
  document.addEventListener(
    "pointerdown",
    (e) => {
      const input = e.target.closest(".ingredient-name-input");
      if (input) {
        ingredientInputScrollSnapshot =
          captureIngredientInputScroll(input);
        return;
      }
      if (
        e.target.closest("[data-ingredient-name-option]") &&
        ingredientNameActiveInput
      ) {
        ingredientInputScrollSnapshot = captureIngredientInputScroll(
          ingredientNameActiveInput,
        );
        return;
      }
      // 入力欄の外をタップした瞬間（フォーカスが外れてキーボードが
      // 閉じ始める前）の位置を記録する。focusout時点で記録すると、
      // 既にずれた位置を保持してしまうことがある。
      const active = document.activeElement;
      if (
        active &&
        active.classList &&
        active.classList.contains("ingredient-name-input")
      )
        ingredientInputScrollSnapshot =
          captureIngredientInputScroll(active);
    },
    true,
  );
  document.addEventListener(
    "keydown",
    (e) => {
      if (e.key !== "Tab") return;
      const input =
        e.target.closest && e.target.closest(".ingredient-name-input");
      ingredientInputScrollSnapshot = captureIngredientInputScroll(
        input || document.activeElement,
      );
    },
    true,
  );
  document.addEventListener("input", (e) => {
    if (ingredientNameSelecting) return;
    const input = e.target.closest(".ingredient-name-input");
    if (!input) return;
    withIngredientInputScrollPreserved(input, () => {
      if (input.value.trim() !== (input.dataset.foodSelectedName || ""))
        clearIngredientSelection(input);
      else updateIngredientSelectionState(input);
      syncFoodRegisterPanelWithInput(input);
      ingredientNameActiveIndex = -1;
      renderIngredientNameSuggestions(input, true);
    });
  });
  document.addEventListener("focusin", (e) => {
    const input = e.target.closest(".ingredient-name-input");
    if (!input) return;
    const snapshot =
      ingredientInputScrollSnapshot &&
      Date.now() - ingredientInputScrollSnapshot.capturedAt < 500
        ? ingredientInputScrollSnapshot
        : captureIngredientInputScroll(input);
    if (input.value.trim() && !isIngredientSelectionConfirmed(input)) {
      withIngredientInputScrollPreserved(input, () =>
        renderIngredientNameSuggestions(input),
      );
    }
    scheduleIngredientInputScrollRestore(snapshot);
  });
  document.addEventListener("focusout", (e) => {
    const input = e.target.closest(".ingredient-name-input");
    if (!input) return;
    const snapshot =
      ingredientInputScrollSnapshot &&
      ingredientInputScrollSnapshot.input === input &&
      Date.now() - ingredientInputScrollSnapshot.capturedAt < 1000
        ? ingredientInputScrollSnapshot
        : captureIngredientInputScroll(input);
    const next = e.relatedTarget;
    if (!next || !next.closest || !next.closest(".ingredient-name-combo"))
      closeIngredientNameSuggestions();
    const registerPanel =
      foodRegisterPanelStates[foodRegisterPanelKeyForInput(input)];
    if (
      registerPanel &&
      !registerPanel.panel.hidden &&
      registerPanel.targetInput === input &&
      next &&
      next.closest &&
      next.closest(".food-register-panel")
    ) {
      // 登録パネルへ移る場合は、パネル位置へのスクロールを優先する。
      cancelIngredientInputScrollRestore();
      return;
    }
    scheduleIngredientInputScrollRestore(snapshot);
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
        // 未確定のままEnterで保存・追加しない。候補を出す。
        // 常備食品で完全一致の候補がある場合だけ、それを選んで追加へ進める。
        e.preventDefault();
        e.stopPropagation();
        renderIngredientNameSuggestions(input, true);
        const exactIndex = ingredientNameSuggestionItems.findIndex(
          (candidate) => candidate.exactMatch,
        );
        if (input.id === "filter-ingredient" && exactIndex >= 0) {
          selectIngredientNameSuggestion(exactIndex);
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
  closeFoodRegisterPanel("recipe", { force: true });
  $("form-title").textContent = recipe ? "レシピ編集" : "レシピ登録";
  $("f-id").value = recipe ? recipe.id : "";
  $("f-url").value = recipe ? recipe.url || "" : "";
  $("f-title").value = recipe ? recipe.title : "";
  // 写真: dataURL（モックで保存した写真）は選択済み写真として扱う。
  // GAS接続時にそのまま保存すれば、ドライブへアップロードされてURLに置き換わる。
  clearPendingPhoto();
  setPhotoMsg("");
  const existingPhoto = recipe ? recipe.photoUrl || "" : "";
  if (existingPhoto.startsWith("data:")) {
    pendingPhoto = {
      dataUrl: existingPhoto,
      sourceDataUrl: existingPhoto,
      sourceWidth: 0,
      sourceHeight: 0,
      mimeType: "image/jpeg",
      name: "photo.jpg",
      bytes: dataUrlBytes(existingPhoto),
      cropRect: null,
      uploadId: uid(),
      uploadedUrl: "",
      uploadPromise: null,
      uploadError: null,
    };
    // トリミング用に元画像の大きさだけ後から測る
    loadImageElement(existingPhoto)
      .then((img) => {
        if (pendingPhoto && pendingPhoto.sourceDataUrl === existingPhoto) {
          pendingPhoto.sourceWidth = img.naturalWidth;
          pendingPhoto.sourceHeight = img.naturalHeight;
        }
      })
      .catch(() => {});
    formPhotoUrl = "";
    setPhotoMsg("登録済みの写真");
  } else {
    formPhotoUrl = existingPhoto;
  }
  $("f-type").value = recipe ? recipe.type || "主菜" : "主菜";
  $("f-author").value = recipe ? recipe.author || "" : "";
  const genreInput = $("f-genre");
  if (genreInput) {
    genreInput.value = recipe ? recipe.genre || "" : "";
    updateGenreSelectionState(genreInput);
  }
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

  const formTags = normalizeRecipeTags(recipe && recipe.tags);
  $("f-tags").innerHTML = RECIPE_TAGS.map((t) => {
    const on = formTags.includes(t);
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
  // 材料欄は最初から10枠表示する。編集時は既存材料＋空枠で
  // 合計10枠以上にし、既存が10件超ならその分だけ表示する。
  // 空枠は保存時に無視される（collectFormRecipe / 検証とも空行を通す）。
  mains.forEach((m) => addIngredientRow("main", m));
  for (let i = mains.length; i < 10; i++) addIngredientRow("main");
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

function canonicalFoodName(name) {
  const item = findFoodMasterItem(name, state.data.aliases);
  return item ? item.canonical : String(name || "").trim();
}
function collectFormRecipe() {
  const existingId = $("f-id").value;
  const existing = existingId ? recipeById(existingId) : null;
  const mainRows = [
    ...document.querySelectorAll("#f-main-rows .ingredient-row"),
  ];
  const mains = [];
  mainRows.forEach((row) => {
    const name = canonicalFoodName(row.querySelector(".ing-name").value);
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
    const name = canonicalFoodName(row.querySelector(".ing-name").value);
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
    const name = canonicalFoodName(row.querySelector(".ing-name").value);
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
    photoUrl: formPhotoUrl.trim(),
    type: $("f-type").value,
    genre: findGenre($("f-genre") ? $("f-genre").value : "", effectiveGenres(state.data)) ||
      ($("f-genre") ? $("f-genre").value.trim() : ""),
    author: $("f-author").value.trim(),
    timeMin: $("f-time").value ? Number($("f-time").value) : "",
    servings: currentFormServings(),
    tags: normalizeRecipeTags(
      [...document.querySelectorAll("[data-form-tag].is-on")].map(
        (el) => el.dataset.formTag,
      ),
    ),
    memo: $("f-memo").value.trim(),
    wantToMake: existing ? isWantToMake(existing) : false,
    createdAt: existing ? existing.createdAt || todayStr() : todayStr(),
    ingredients,
  };
}

/* ---------- 写真アップロード・トリミング ---------- */
const PHOTO_MAX_SIZE = 1000; // アップロードする写真の長辺の最大px
const PHOTO_SOURCE_MAX_SIZE = 1600; // トリミング用に保持する元画像の長辺の最大px
const PHOTO_JPEG_QUALITY = 0.82;
// モック（localStorage）保存時の警告しきい値。dataURLの文字数で見る。
const PHOTO_MOCK_WARN_CHARS = 800000;
const CROP_RATIO_4_3 = 4 / 3;
const CROP_MIN_FRACTION = 0.08; // 枠の最小幅・高さ（画像に対する割合）

function dataUrlBytes(dataUrl) {
  const base64 = String(dataUrl || "").split(",")[1] || "";
  return Math.floor((base64.length * 3) / 4);
}
function formatBytes(bytes) {
  if (!bytes) return "0KB";
  if (bytes < 1024 * 1024) return Math.round(bytes / 1024) + "KB";
  return (bytes / (1024 * 1024)).toFixed(1) + "MB";
}

/* トリミング枠の計算。座標は画像に対する割合（0〜1）で持つ。
   ratio はピクセルでの幅/高さ。null なら自由比率。 */
function cropHeightForWidth(width, srcW, srcH, ratio) {
  return (width * srcW) / (ratio * srcH);
}
function initialCropRect(srcW, srcH, ratio) {
  if (!ratio) return { x: 0, y: 0, w: 1, h: 1 };
  let w = 1;
  let h = cropHeightForWidth(w, srcW, srcH, ratio);
  if (h > 1) {
    h = 1;
    w = (h * ratio * srcH) / srcW;
  }
  return { x: (1 - w) / 2, y: (1 - h) / 2, w, h };
}
function clampCropRect(rect, srcW, srcH, ratio) {
  let w = Math.min(1, Math.max(CROP_MIN_FRACTION, rect.w));
  let h = ratio
    ? cropHeightForWidth(w, srcW, srcH, ratio)
    : Math.min(1, Math.max(CROP_MIN_FRACTION, rect.h));
  if (h > 1) {
    h = 1;
    if (ratio) w = (h * ratio * srcH) / srcW;
  }
  return {
    x: Math.min(Math.max(0, rect.x), 1 - w),
    y: Math.min(Math.max(0, rect.y), 1 - h),
    w,
    h,
  };
}
function moveCropRect(rect, dx, dy, srcW, srcH, ratio) {
  return clampCropRect(
    { ...rect, x: rect.x + dx, y: rect.y + dy },
    srcW,
    srcH,
    ratio,
  );
}
// 四隅（nw/ne/sw/se）をポインター位置（割合座標）まで動かす。
// 反対側の隅は固定し、比率指定時は幅から高さを決める。
function resizeCropRect(rect, handle, point, srcW, srcH, ratio) {
  const anchorX = handle.includes("w") ? rect.x + rect.w : rect.x;
  const anchorY = handle.includes("n") ? rect.y + rect.h : rect.y;
  let w = Math.abs(point.x - anchorX);
  let h = ratio
    ? cropHeightForWidth(w, srcW, srcH, ratio)
    : Math.abs(point.y - anchorY);
  // 画像の外へはみ出さないよう、固定した隅から取れる最大に収める
  const maxW = handle.includes("w") ? anchorX : 1 - anchorX;
  const maxH = handle.includes("n") ? anchorY : 1 - anchorY;
  if (w > maxW) {
    w = maxW;
    if (ratio) h = cropHeightForWidth(w, srcW, srcH, ratio);
  }
  if (h > maxH) {
    h = maxH;
    if (ratio) w = (h * ratio * srcH) / srcW;
  }
  w = Math.max(CROP_MIN_FRACTION, w);
  h = ratio
    ? cropHeightForWidth(w, srcW, srcH, ratio)
    : Math.max(CROP_MIN_FRACTION, h);
  return clampCropRect(
    {
      x: handle.includes("w") ? anchorX - w : anchorX,
      y: handle.includes("n") ? anchorY - h : anchorY,
      w,
      h,
    },
    srcW,
    srcH,
    ratio,
  );
}
function cropRectForRatio(rect, srcW, srcH, ratio) {
  if (!ratio) return clampCropRect(rect, srcW, srcH, null);
  const centerX = rect.x + rect.w / 2;
  const centerY = rect.y + rect.h / 2;
  const fitted = initialCropRect(srcW, srcH, ratio);
  const w = Math.min(rect.w, fitted.w);
  const h = cropHeightForWidth(w, srcW, srcH, ratio);
  return clampCropRect(
    { x: centerX - w / 2, y: centerY - h / 2, w, h },
    srcW,
    srcH,
    ratio,
  );
}

function loadImageElement(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("画像を読み込めませんでした"));
    img.src = src;
  });
}
function drawToJpegDataUrl(source, sx, sy, sw, sh, maxSize, quality) {
  const scale = Math.min(1, maxSize / Math.max(sw, sh));
  const width = Math.max(1, Math.round(sw * scale));
  const height = Math.max(1, Math.round(sh * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  // PNG等の透明部分がJPEGで黒くならないよう白で塗る
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(source, sx, sy, sw, sh, 0, 0, width, height);
  return { dataUrl: canvas.toDataURL("image/jpeg", quality), width, height };
}

// 画像ファイルをトリミング用の元画像（長辺1600px・JPEG）にする。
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
      bitmap = await loadImageElement(objectUrl);
    }
    const srcW = bitmap.width || bitmap.naturalWidth;
    const srcH = bitmap.height || bitmap.naturalHeight;
    if (!srcW || !srcH) throw new Error("画像の大きさが取得できませんでした");
    const drawn = drawToJpegDataUrl(
      bitmap,
      0,
      0,
      srcW,
      srcH,
      PHOTO_SOURCE_MAX_SIZE,
      0.9,
    );
    return {
      sourceDataUrl: drawn.dataUrl,
      sourceWidth: drawn.width,
      sourceHeight: drawn.height,
      mimeType: "image/jpeg",
      name: file.name || "photo.jpg",
    };
  } finally {
    if (bitmap && typeof bitmap.close === "function") bitmap.close();
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }
}

// 元画像から、トリミング範囲（nullなら全体）を長辺1000px・JPEGに仕上げる。
async function renderFinalPhoto(photo, cropRect) {
  const img = await loadImageElement(photo.sourceDataUrl);
  const srcW = img.naturalWidth || photo.sourceWidth;
  const srcH = img.naturalHeight || photo.sourceHeight;
  const rect = cropRect
    ? clampCropRect(cropRect, srcW, srcH, null)
    : { x: 0, y: 0, w: 1, h: 1 };
  const drawn = drawToJpegDataUrl(
    img,
    rect.x * srcW,
    rect.y * srcH,
    Math.max(1, rect.w * srcW),
    Math.max(1, rect.h * srcH),
    PHOTO_MAX_SIZE,
    PHOTO_JPEG_QUALITY,
  );
  photo.dataUrl = drawn.dataUrl;
  photo.width = drawn.width;
  photo.height = drawn.height;
  photo.bytes = dataUrlBytes(drawn.dataUrl);
  photo.cropRect = cropRect ? rect : null;
  return photo;
}

function setPhotoMsg(msg) {
  const el = $("f-photo-msg");
  if (el) el.textContent = msg || "";
}
function clearPendingPhoto() {
  pendingPhoto = null;
  const fileInput = $("f-photo-file");
  if (fileInput) fileInput.value = "";
  updatePhotoPreview();
}
function updatePhotoPreview() {
  const url = formPhotoUrl.trim();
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
function photoAttachedMessage(photo) {
  let msg = `写真を付けました（約${formatBytes(photo.bytes)}）。`;
  if (state.isMock && photo.dataUrl.length > PHOTO_MOCK_WARN_CHARS) {
    msg += " 容量を圧迫する可能性があります。";
  }
  return msg;
}

// ファイル選択・貼り付けのどちらでも、元画像を保持してトリミング画面を開く。
// 読み込めなかった場合は、前に付けていた写真をそのまま残す。
// トリミング画面でキャンセルした場合は、選択前の状態（前の写真）に戻す。
async function acceptPhotoFile(file) {
  if (!file) return false;
  const previousState = {
    pendingPhoto,
    photoUrl: formPhotoUrl,
    photoMsg: ($("f-photo-msg") || {}).textContent || "",
  };
  setPhotoMsg("読み込み中…");
  try {
    const source = await resizeImageFile(file);
    const photo = {
      ...source,
      dataUrl: "",
      width: 0,
      height: 0,
      bytes: 0,
      cropRect: null,
      uploadId: uid(),
      uploadedUrl: "",
      uploadPromise: null,
      uploadError: null,
    };
    await renderFinalPhoto(photo, null);
    pendingPhoto = photo;
    formPhotoUrl = "";
    updatePhotoPreview();
    setPhotoMsg(photoAttachedMessage(photo));
    openPhotoCrop(previousState);
    return true;
  } catch (err) {
    updatePhotoPreview();
    setPhotoMsg("読み込めませんでした: " + err.message);
    return false;
  }
}

/* ---------- 写真トリミング画面 ---------- */
let cropState = null; // { photo, rect, ratio, drag, previousState }
function renderCropBox() {
  if (!cropState) return;
  const box = $("crop-box");
  const { rect } = cropState;
  box.style.left = rect.x * 100 + "%";
  box.style.top = rect.y * 100 + "%";
  box.style.width = rect.w * 100 + "%";
  box.style.height = rect.h * 100 + "%";
}
function renderCropRatioButtons() {
  document.querySelectorAll("[data-crop-ratio]").forEach((btn) => {
    const on =
      (btn.dataset.cropRatio === "4:3") === (cropState.ratio === CROP_RATIO_4_3);
    btn.classList.toggle("is-on", on);
    btn.setAttribute("aria-pressed", on ? "true" : "false");
  });
}
function openPhotoCrop(previousState) {
  if (!pendingPhoto || !pendingPhoto.sourceDataUrl) return;
  const photo = pendingPhoto;
  const ratio = CROP_RATIO_4_3;
  cropState = {
    photo,
    previousState: previousState || null,
    ratio,
    rect: photo.cropRect
      ? cropRectForRatio(
          photo.cropRect,
          photo.sourceWidth,
          photo.sourceHeight,
          ratio,
        )
      : initialCropRect(photo.sourceWidth, photo.sourceHeight, ratio),
    drag: null,
  };
  const img = $("crop-image");
  img.src = photo.sourceDataUrl;
  renderCropRatioButtons();
  renderCropBox();
  $("photo-crop-modal").hidden = false;
}
function closePhotoCrop() {
  $("photo-crop-modal").hidden = true;
  cropState = null;
  updateBackToTopVisibility();
}
// 「完了」で切り抜き範囲を適用して閉じたら、
// 仕上がった写真の先行アップロードを始める（保存時の待ちを減らす）。
function finishPhotoCrop() {
  const photo = cropState && cropState.photo;
  closePhotoCrop();
  if (photo && pendingPhoto === photo) startPhotoPreUpload(photo);
}
// 「キャンセル」（Escキーも同じ）では写真の選択自体を取り消し、
// 選択前の状態に戻す。前に写真があった場合はそれを復元する。
function cancelPhotoCrop() {
  const previousState = cropState && cropState.previousState;
  closePhotoCrop();
  if (!previousState) return;
  pendingPhoto = previousState.pendingPhoto;
  formPhotoUrl = previousState.photoUrl;
  const fileInput = $("f-photo-file");
  if (fileInput) fileInput.value = "";
  updatePhotoPreview();
  setPhotoMsg(previousState.photoMsg);
}
function cropPointFromEvent(e) {
  const stage = $("crop-stage");
  const bounds = stage.getBoundingClientRect();
  return {
    x: Math.min(1, Math.max(0, (e.clientX - bounds.left) / bounds.width)),
    y: Math.min(1, Math.max(0, (e.clientY - bounds.top) / bounds.height)),
  };
}
function bindPhotoCrop() {
  const stage = $("crop-stage");
  const box = $("crop-box");
  if (!stage || !box) return;
  box.addEventListener("pointerdown", (e) => {
    if (!cropState) return;
    e.preventDefault();
    const handle =
      e.target.dataset && e.target.dataset.cropHandle
        ? e.target.dataset.cropHandle
        : "";
    cropState.drag = {
      handle,
      startPoint: cropPointFromEvent(e),
      startRect: { ...cropState.rect },
    };
    box.setPointerCapture(e.pointerId);
  });
  box.addEventListener("pointermove", (e) => {
    if (!cropState || !cropState.drag) return;
    e.preventDefault();
    const { photo, ratio, drag } = cropState;
    const point = cropPointFromEvent(e);
    cropState.rect = drag.handle
      ? resizeCropRect(
          drag.startRect,
          drag.handle,
          point,
          photo.sourceWidth,
          photo.sourceHeight,
          ratio,
        )
      : moveCropRect(
          drag.startRect,
          point.x - drag.startPoint.x,
          point.y - drag.startPoint.y,
          photo.sourceWidth,
          photo.sourceHeight,
          ratio,
        );
    renderCropBox();
  });
  const endDrag = () => {
    if (cropState) cropState.drag = null;
  };
  box.addEventListener("pointerup", endDrag);
  box.addEventListener("pointercancel", endDrag);
  document.querySelectorAll("[data-crop-ratio]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (!cropState) return;
      cropState.ratio =
        btn.dataset.cropRatio === "4:3" ? CROP_RATIO_4_3 : null;
      cropState.rect = cropRectForRatio(
        cropState.rect,
        cropState.photo.sourceWidth,
        cropState.photo.sourceHeight,
        cropState.ratio,
      );
      renderCropRatioButtons();
      renderCropBox();
    });
  });
  // 「完了」で切り抜き範囲を適用して閉じる。
  $("crop-complete").addEventListener("click", async () => {
    if (!cropState) return;
    const { photo, rect } = cropState;
    try {
      await renderFinalPhoto(photo, rect);
      // 切り抜いた写真としてアップロードする
      photo.uploadId = uid();
      photo.uploadedUrl = "";
      photo.uploadPromise = null;
      photo.uploadError = null;
      if (pendingPhoto === photo) {
        updatePhotoPreview();
        setPhotoMsg(photoAttachedMessage(photo));
      }
    } catch (err) {
      setPhotoMsg("切り抜けませんでした: " + err.message);
    }
    finishPhotoCrop();
  });
  $("crop-cancel").addEventListener("click", cancelPhotoCrop);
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
      "このブラウザでは貼り付けボタンが使えません。画像をコピーして長押し／Ctrl+Vで貼り付けるか、写真を選んでください。",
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

function photoUploadPayload(photo) {
  const base64 = String(photo.dataUrl || "").split(",")[1] || "";
  if (!base64) throw new Error("写真データがありません");
  if (!photo.uploadId) photo.uploadId = uid();
  return {
    base64,
    mimeType: photo.mimeType || "image/jpeg",
    fileName: photo.name || "photo.jpg",
    // 同じuploadIdで再送すると、GAS側は同じ名前の既存ファイルを再利用する。
    // 応答だけ失われた場合でもドライブの重複ファイルが増えにくい。
    uploadId: photo.uploadId,
  };
}

// 選んだ写真をGASへ送ってドライブに保存し、表示用URLを受け取る。
// 失敗したら例外を投げ、呼び出し側でレシピ保存自体を止める。
// 同じ写真への同時呼び出しは1つの通信にまとめる。
async function apiUploadPhoto(photo, onRetry) {
  assertEnvWritable();
  // レシピ保存だけ失敗して保存し直す場合は、アップロード済みURLを再利用する。
  if (photo.uploadedUrl) return photo.uploadedUrl;
  if (photo.uploadPromise) return photo.uploadPromise;
  const promise = (async () => {
    const res = await gasPostWithLockRetry(
      "uploadPhoto",
      photoUploadPayload(photo),
      onRetry,
      { timeoutMs: 90000 },
    );
    const url = res.photoUrl || res.url || "";
    if (!url) throw new Error("写真のURLが取得できませんでした");
    photo.uploadedUrl = url;
    photo.uploadError = null;
    return url;
  })();
  photo.uploadPromise = promise;
  try {
    return await promise;
  } catch (err) {
    photo.uploadError = err;
    throw err;
  } finally {
    if (photo.uploadPromise === promise) photo.uploadPromise = null;
  }
}

// 写真を選んだ時点でアップロードを始めておき、保存ボタンを押したときの
// 待ちを減らす。失敗してもここでは止めず、保存時に再試行する。
// 保存せず閉じた場合はドライブに未使用ファイルが残ることがある。
function startPhotoPreUpload(photo) {
  if (!photo || state.isMock || state.envMismatch || !state.gasUrl) return;
  if (photo.uploadedUrl || photo.uploadPromise) return;
  apiUploadPhoto(photo).catch(() => {
    /* 保存時に再試行する */
  });
}

/* ---------- 常備食品 ---------- */
// レシピの材料が、常備食品でどれだけ揃うかを計算する
// （代替材料での代用も「揃っている」扱い。＋α材料は含めない）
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
      <div class="muted">${esc(recipe.type || "")}${recipe.genre ? `・${esc(recipe.genre)}` : ""}・${servingsOf(recipe)}人前${formatTimeMin(recipe.timeMin) ? `・${formatTimeMin(recipe.timeMin)}` : ""}・材料 ${matched}/${total}</div>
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
    el.addEventListener("click", () =>
      openDetail(el.dataset.pantryRecipe, { random: false }),
    );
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
        ${recipe && p.status === "planned" ? `<button class="btn btn-small day-entry-shopping" type="button" data-day-shopping="${esc(recipe.id)}"><i class="fa-solid fa-cart-shopping" aria-hidden="true"></i>買い物リストへ</button>` : ""}
        <button class="btn btn-small btn-danger day-entry-delete" type="button" data-plan-delete="${esc(p.id)}"><i class="fa-solid fa-trash-can" aria-hidden="true"></i>削除</button>
      </div>`;
        })
        .join("")
    : '<p class="muted">この日の予定・記録はありません。</p>';
  $("day-entries")
    .querySelectorAll("[data-day-detail]")
    .forEach((el) => {
      el.addEventListener("click", () =>
        openDetail(el.dataset.dayDetail, { random: false }),
      );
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

  const folderOptions = shoppingFolderOptions(folders);
  const defaultFolder =
    preferredShoppingFolder(folderOptions) || folderOptions[0] || null;
  const basicFolderName =
    (state.data.settings || {}).pantryFolderName || DEFAULT_SHOPPING_FOLDER_NAME;
  body.innerHTML = `
    <p><strong>${esc(recipe.title)}</strong>（${servingsOf(recipe)}人前）<br><span class="muted">常備・代替・＋αは初期オフ。</span></p>
    ${state.envMismatch ? `<p class="env-warning">${esc(envMismatchMessage())}</p>` : ""}
    ${state.env === "dev" && !state.isMock ? '<p class="status-msg">開発では「テスト」フォルダのみ送信可。</p>' : ""}
    ${folderNote && !folderOptions.length ? `<p class="muted">${esc(folderNote)}</p>` : ""}
    <div class="shopping-destination">
      <label class="field">送り先（変更可）
        <select id="shopping-folder">
          ${folderOptions.map((f) => `<option value="${esc(f.folderId)}"${defaultFolder && f.folderId === defaultFolder.folderId ? " selected" : ""}>${esc(f.name)}</option>`).join("")}
        </select>
      </label>
      <p class="muted shopping-destination-note">基本は「${esc(basicFolderName)}」。変更は今回だけ。</p>
    </div>
    <label class="field">レシピ名
      <input id="shopping-title" type="text" value="${esc(recipe.title)}">
    </label>
    <div>${itemsHtml || '<p class="muted">材料がありません。</p>'}</div>
    <div id="shopping-result" aria-live="polite"></div>
    <div class="btn-row">
      <button class="btn btn-primary" type="button" id="shopping-send"><i class="fa-solid fa-cart-shopping" aria-hidden="true"></i><span id="shopping-send-label">${esc(shoppingSendButtonLabel(defaultFolder ? defaultFolder.name : ""))}</span></button>
      <button class="btn" type="button" data-close="shopping"><i class="fa-solid fa-xmark" aria-hidden="true"></i>キャンセル</button>
    </div>
  `;
  bindCloseButtons(body);
  $("shopping-send").addEventListener("click", () => sendShopping());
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

// 送信結果はモーダル下部にありスクロール位置次第で見えないため、
// 結果欄へスクロールして画面上部の通知にも出す。
function setShoppingResult(html, statusMsg, type) {
  const result = $("shopping-result");
  if (result) {
    result.innerHTML = html;
    result.scrollIntoView({ block: "nearest", behavior: scrollBehavior() });
  }
  if (statusMsg) showStatus(statusMsg, type || "success");
}

async function sendShopping() {
  const recipe = recipeById(state.shoppingRecipeId);
  if (!recipe) return;
  try {
    assertEnvWritable();
  } catch (err) {
    setShoppingResult(
      `<p class="status-msg">送信エラー: ${esc(err.message)}</p>`,
      `送信エラー: ${err.message}`,
      "error",
    );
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
                : "代替材料"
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
  };
  if (!items.length) {
    setShoppingResult('<p class="muted">材料を選んでください。</p>');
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
    setShoppingResult(`${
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
      )}</pre>`);
    return;
  }
  setShoppingResult('<p class="muted">送信中…</p>');
  const sendBtn = $("shopping-send");
  if (sendBtn) sendBtn.disabled = true;
  showBusy("送信中…");
  try {
    const res = await gasPost("sendToShopping", payload);
    if (res.preview) {
      setShoppingResult(
        '<p class="status-msg">開発環境のため未送信です。「テスト」フォルダを選んでください。</p>',
        "未送信です。「テスト」フォルダを選んでください",
        "error",
      );
      return;
    }
    if (res.ok === false)
      throw new Error(res.message || "shopping-memo側で送信できませんでした");
    const count = res.itemCount != null ? res.itemCount : items.length;
    setShoppingResult(
      `<p class="status-msg">「${esc(payload.folderName)}」へ送信しました（${esc(count)}件）。</p>`,
      `「${payload.folderName}」へ送信しました（${count}件）`,
    );
  } catch (err) {
    setShoppingResult(
      `<p class="status-msg">送信エラー: ${esc(err.message)}</p>`,
      `送信エラー: ${err.message}`,
      "error",
    );
  } finally {
    hideBusy();
    if (sendBtn) sendBtn.disabled = false;
  }
}

/* ---------- 補充送信の送り先確認 ---------- */
// 「なくなりそう」の補充送信は、毎回送り先を確認してから送る。
// 初期選択は基本の補充先（未設定なら「スーパー」）で、
// ここで変更しても基本の補充先の設定は変えない（その回だけ）。
let pantryDestinationCancel = null;
let pantryDestinationQueue = Promise.resolve();
function cancelPantryDestination() {
  if (pantryDestinationCancel) pantryDestinationCancel();
}
// 確認画面が重ならないよう、複数アイテム分は順番に出す。
function confirmPantryDestination(names, preferredFolder) {
  const task = () => confirmPantryDestinationOnce(names, preferredFolder);
  const result = pantryDestinationQueue.then(task, task);
  pantryDestinationQueue = result.then(
    () => {},
    () => {},
  );
  return result;
}
// 選んだフォルダ { folderId, folderName } を返し、キャンセル時は null。
async function confirmPantryDestinationOnce(names, preferredFolder) {
  const modal = $("pantry-destination-modal");
  const body = $("pantry-destination-body");
  if (!modal || !body) return null;
  const settings = state.data.settings || {};
  const basicFolderName =
    settings.pantryFolderName || DEFAULT_SHOPPING_FOLDER_NAME;
  const namesHtml = (names || [])
    .map((name) => `「${esc(name)}」`)
    .join("・");
  body.innerHTML = `
    <p><strong>${namesHtml}</strong>を補充リストへ送ります。</p>
    <p class="muted">フォルダ取得中…</p>`;
  modal.hidden = false;
  resetModalScroll("pantry-destination");
  updateBackToTopVisibility();
  // フォルダ取得中でも×・Escでキャンセルできるようにする
  let cancelledWhileLoading = false;
  pantryDestinationCancel = () => {
    cancelledWhileLoading = true;
    pantryDestinationCancel = null;
    modal.hidden = true;
    updateBackToTopVisibility();
  };

  let folders = [];
  let loadError = "";
  try {
    folders = await loadShoppingFolders();
  } catch (err) {
    loadError = err.message;
  }
  if (cancelledWhileLoading) return null;
  const options = shoppingFolderOptions(folders);
  if (
    preferredFolder &&
    preferredFolder.folderId &&
    !options.some((f) => f.folderId === preferredFolder.folderId)
  ) {
    options.unshift({
      folderId: preferredFolder.folderId,
      name: preferredFolder.folderName || preferredFolder.folderId,
    });
  }
  const defaultFolder =
    (preferredFolder &&
      options.find((f) => f.folderId === preferredFolder.folderId)) ||
    preferredShoppingFolder(options) ||
    options[0] ||
    null;

  return new Promise((resolve) => {
    let settled = false;
    const finish = (folder) => {
      if (settled) return;
      settled = true;
      pantryDestinationCancel = null;
      modal.hidden = true;
      updateBackToTopVisibility();
      resolve(folder);
    };
    pantryDestinationCancel = () => finish(null);
    body.innerHTML = `
      <p><strong>${namesHtml}</strong>を補充リストへ送ります。</p>
      ${state.env === "dev" && !state.isMock ? '<p class="status-msg">開発では「テスト」フォルダのみ送信可。</p>' : ""}
      ${loadError ? `<p class="muted">取得エラー: ${esc(loadError)}</p>` : ""}
      ${options.length ? "" : '<p class="status-msg">送り先フォルダを取得できませんでした。</p>'}
      <div class="shopping-destination">
        <label class="field">送り先（変更可）
          <select id="pantry-destination-folder">
            ${options.map((f) => `<option value="${esc(f.folderId)}"${defaultFolder && f.folderId === defaultFolder.folderId ? " selected" : ""}>${esc(f.name)}</option>`).join("")}
          </select>
        </label>
        <p class="muted shopping-destination-note">基本は「${esc(basicFolderName)}」。変更は今回だけ。</p>
      </div>
      <div class="btn-row">
        <button class="btn btn-primary" type="button" id="pantry-destination-send"${options.length ? "" : " disabled"}><i class="fa-solid fa-cart-shopping" aria-hidden="true"></i><span id="pantry-destination-send-label">${esc(shoppingSendButtonLabel(defaultFolder ? defaultFolder.name : ""))}</span></button>
        <button class="btn" type="button" id="pantry-destination-cancel"><i class="fa-solid fa-xmark" aria-hidden="true"></i>キャンセル</button>
      </div>`;
    const select = $("pantry-destination-folder");
    if (select) {
      select.addEventListener("change", () => {
        const label = $("pantry-destination-send-label");
        if (label)
          label.textContent = shoppingSendButtonLabel(
            select.selectedOptions[0]
              ? select.selectedOptions[0].textContent
              : "",
          );
      });
    }
    const sendBtn = $("pantry-destination-send");
    if (sendBtn) {
      sendBtn.addEventListener("click", () => {
        if (!select || !select.value) return;
        finish({
          folderId: select.value,
          folderName: select.selectedOptions[0]
            ? select.selectedOptions[0].textContent.trim()
            : "",
        });
      });
    }
    const cancelBtn = $("pantry-destination-cancel");
    if (cancelBtn) cancelBtn.addEventListener("click", () => finish(null));
  });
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
    if (!$("photo-crop-modal").hidden) {
      cancelPhotoCrop();
      return;
    }
    if (!$("pantry-destination-modal").hidden) {
      cancelPantryDestination();
      return;
    }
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
  if (view === "pantry") view = "aliases"; // 旧常備食品タブはマスタ登録へ統合
  state.currentView = view;
  document
    .querySelectorAll(".tab")
    .forEach((t) => t.classList.toggle("is-active", t.dataset.view === view));
  ["list", "calendar", "aliases", "settings"].forEach((v) => {
    $("view-" + v).hidden = v !== view;
  });
  if (view === "aliases") {
    // マスタ登録タブを開くたび、カテゴリは全部閉じた状態から始める
    // （検索中は renderAliases 側で該当カテゴリが開く）。
    state.aliasOpenCategories = new Set();
  }
  renderCurrentView();
  updateBackToTopVisibility();
}
// 表示中のタブだけ描く。初回読み込みや保存のたびに、隠れている
// カレンダー・食品マスタ・常備食品結果まで作り直すとスマホで重いため。
// 隠れているタブは、開いたときに switchView から描き直す。
function renderCurrentView() {
  switch (state.currentView) {
    case "calendar":
      renderCalendar();
      break;
    case "aliases":
      if (state.masterTab === "genre") renderGenres();
      else {
        renderAliases();
        renderPantryLowMsg();
        renderPantryResults();
      }
      break;
    case "settings":
      renderPantryFolderSetting();
      break;
    default:
      renderFilterIngredients();
      renderList();
      break;
  }
}
function renderAll() {
  renderEnvBadge();
  renderEnvWarning();
  renderCurrentView();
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
  renderCurrentView();
  refreshOpenDetail();
}
function pantryItemForFood(name) {
  return (state.data.pantry || []).find((item) =>
    isSamePantryItem(item, name),
  );
}
// マスタ登録（食品）の行から常備の付け外しをする。
async function togglePantryForFood(name) {
  const key = pantryKey(name);
  if (state.pantryLowPending.has(key)) return;
  if (pantryItemForFood(name)) {
    await removePantryByName(name);
    return;
  }
  if (state.envMismatch) {
    alert("エラー: " + envMismatchMessage());
    return;
  }
  state.pantryLowPending.add(key);
  applyPantryLocal(name, false);
  renderPantryRelated();
  showStatus(`「${name}」を常備食品に登録中…`, "progress");
  try {
    await apiSavePantry(name);
    showStatus(`「${name}」を常備食品に入れました。`);
  } catch (err) {
    applyDeletePantryLocal(name);
    alert(
      `「${name}」を常備食品に入れられませんでした。${friendlyErrorMessage(err)}`,
    );
  } finally {
    state.pantryLowPending.delete(key);
    renderPantryRelated();
  }
}
async function removePantryByName(name) {
  const item = pantryItemForFood(name);
  if (!item) return;
  const idx = state.data.pantry.indexOf(item);
  const key = pantryKey(name);
  if (state.pantryLowPending.has(key)) return;
  if (state.envMismatch) {
    alert("エラー: " + envMismatchMessage());
    return;
  }
  state.pantryLowPending.add(key);
  applyDeletePantryLocal(name);
  renderPantryRelated();
  showStatus(`「${name}」を常備食品から削除中…`, "progress");
  try {
    await apiDeletePantry(name);
    removeFromPantryFolderPrompt(name);
    removePantrySendErrorsForName(name);
    showStatus("常備食品から削除しました");
  } catch (err) {
    if (!pantryItemForFood(name)) {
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
}
async function togglePantryLowForFood(name) {
  const idx = (state.data.pantry || []).findIndex((item) =>
    isSamePantryItem(item, name),
  );
  if (idx >= 0) await togglePantryLow(idx);
}
// 常備食品タブは無くし、マスタ登録（食品）の中で扱う。
// 既存の呼び出し（補充送信・プロンプト等）から呼ばれるため、
// 低在庫メッセージと結果だけを描き直す入口として残す。
function renderPantry() {
  renderPantryLowMsg();
  if (state.currentView === "aliases" && state.masterTab !== "genre") {
    renderAliases();
    renderPantryResults();
  }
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
    // 補充先が未設定のときの選択プロンプトでは、「スーパー」があれば
    // 最初から選ばれた状態にする（選択途中の値があればそちらを優先）。
    const promptDefault = defaultShoppingFolder(options);
    const promptSelectedId =
      previousFolderId || (promptDefault ? promptDefault.folderId : "");
    html += `<div class="pantry-low-box status-msg">
      <p>${esc(names)}の基本の補充先を選んでください。</p>
      <label class="field">基本の補充先（デフォルト）
        <select id="pantry-prompt-folder">
          <option value="">選んでください</option>
          ${options.map((f) => `<option value="${esc(f.folderId)}"${f.folderId === promptSelectedId ? " selected" : ""}>${esc(f.name)}</option>`).join("")}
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
        alert("基本の補充先を選んでください");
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
        if (items.length)
          await sendPantryLowItemsWithFeedback(items, {
            folderId,
            folderName: folderName || "",
          });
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
      const preferredFolder = e.folderId
        ? { folderId: e.folderId, folderName: e.folderName || "" }
        : null;
      const folder = await confirmPantryDestination([e.name], preferredFolder);
      if (!folder) {
        // キャンセルしたら送らず、エラー表示は残す（消去タイマーを戻す）
        addPantrySendError(e.name, e.message, preferredFolder);
        renderPantry();
        return;
      }
      state.pantryLowPending.add(key);
      renderPantry();
      try {
        await sendPantryLowWithFeedback(e.name, {
          deferRender: true,
          folder,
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
  const folder = opts.folder && opts.folder.folderId ? opts.folder : null;
  const folderName =
    (folder && folder.folderName) || settings.pantryFolderName || "";
  const actualSend =
    !state.isMock &&
    !(state.env === "dev" && !isTestFolderName(folderName));
  // 常備食品の切替ではチップ側のスピナーで足りるため、
  // 画面全体を覆う表示は出さず、他の材料も操作できるようにする。
  const showOverlay = actualSend && !opts.suppressBusy;
  if (showOverlay) showBusy("補充リストへ送信中…");
  try {
    const res = await apiSendPantryLow(name, folder);
    removePantrySendErrorsForName(name);
    if (res.preview) {
      setPantryLowMsg(
        res.devGuard
          ? `プレビュー（未送信）: 開発では「テスト」フォルダのみ送信可。`
          : `プレビュー（未送信）: 「${folderName || res.folderName || "(未選択)"}」へ「${name}」を入れます。`,
      );
    } else {
      setPantryLowMsg(
        folderName
          ? `「${name}」を「${folderName}」の補充リストに入れました。`
          : `「${name}」を補充リストに入れました。`,
      );
    }
    if (!opts.deferRender) renderPantry();
    return { ok: true, res };
  } catch (err) {
    clearPantryLowMsg();
    addPantrySendError(name, friendlyErrorMessage(err), folder);
    if (!opts.deferRender) renderPantry();
    return { ok: false, error: err };
  } finally {
    if (showOverlay) hideBusy();
  }
}

// 複数アイテムをまとめて送る。folderOverride が無ければ、
// 送る前に1回だけ送り先確認画面を出す（キャンセル時は送らない）。
async function sendPantryLowItemsWithFeedback(items, folderOverride) {
  let folder =
    folderOverride && folderOverride.folderId ? folderOverride : null;
  if (!folder) {
    folder = await confirmPantryDestination(items.map((item) => item.name));
    if (!folder) {
      renderPantry();
      return [];
    }
  }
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
          folder,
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
      folder.folderName
        ? `${names}を「${folder.folderName}」の補充リストに入れました。`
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

  // 「なくなりそう」にする場合は、保存・送信の前に毎回送り先を確認する。
  // キャンセルしたら送信せず、見た目も元の「十分」に戻す
  // （シートへもまだ書いていない）。
  let folder = null;
  if (newLow) {
    folder = await confirmPantryDestination([name]);
    if (!folder) {
      applyPantryLocal(name, oldLow);
      if (state.isMock) saveMock();
      state.pantryLowPending.delete(key);
      renderPantryRelated();
      return;
    }
  }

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
  try {
    await sendPantryLowWithFeedback(name, {
      deferRender: true,
      suppressBusy: true,
      folder,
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

/* ---------- レシピ開発者入力（検索候補） ---------- */
// 登録済みの開発者名を候補に出す。完全一致でなくても自由入力のまま保存できる。
let authorNameActiveInput = null;
let authorNameSuggestionItems = [];
let authorNameActiveIndex = -1;
let authorNameCloseTimer = null;
function authorSuggestionBox(input) {
  const combo = input && input.closest(".ingredient-name-combo");
  return combo ? combo.querySelector(".author-name-suggestions") : null;
}
function closeAuthorSuggestions() {
  if (authorNameCloseTimer) {
    clearTimeout(authorNameCloseTimer);
    authorNameCloseTimer = null;
  }
  document.querySelectorAll(".author-name-suggestions").forEach((box) => {
    box.classList.remove("is-closing");
    box.hidden = true;
    box.innerHTML = "";
    box.style.maxHeight = "";
  });
  document.querySelectorAll(".author-name-input").forEach((input) => {
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
  });
  authorNameActiveInput = null;
  authorNameSuggestionItems = [];
  authorNameActiveIndex = -1;
}
function setAuthorNameActiveIndex(index) {
  const input = authorNameActiveInput;
  const box = authorSuggestionBox(input);
  if (!input || !box || !authorNameSuggestionItems.length) return;
  authorNameActiveIndex = Math.max(
    0,
    Math.min(index, authorNameSuggestionItems.length - 1),
  );
  box.querySelectorAll(".ingredient-name-option").forEach((el, idx) => {
    const active = idx === authorNameActiveIndex;
    el.classList.toggle("is-active", active);
    el.setAttribute("aria-selected", active ? "true" : "false");
    if (active) {
      const boxRect = box.getBoundingClientRect();
      const elRect = el.getBoundingClientRect();
      if (elRect.top < boxRect.top) box.scrollTop -= boxRect.top - elRect.top;
      else if (elRect.bottom > boxRect.bottom)
        box.scrollTop += elRect.bottom - boxRect.bottom;
    }
  });
  input.setAttribute(
    "aria-activedescendant",
    `author-name-option-${authorNameActiveIndex}`,
  );
}
function selectAuthorSuggestion(index, deferClose = false) {
  const input = authorNameActiveInput;
  const name = authorNameSuggestionItems[index];
  if (!input || !name) return;
  input.value = name;
  if (input.id === "filter-author") {
    updateAuthorFilterClear();
    renderList();
  }
  if (!deferClose) {
    closeAuthorSuggestions();
    input.focus({ preventScroll: true });
    return;
  }
  const box = authorSuggestionBox(input);
  authorNameActiveIndex = -1;
  input.setAttribute("aria-expanded", "false");
  input.removeAttribute("aria-activedescendant");
  if (box) box.classList.add("is-closing");
  if (authorNameCloseTimer) clearTimeout(authorNameCloseTimer);
  authorNameCloseTimer = setTimeout(closeAuthorSuggestions, 400);
  input.focus({ preventScroll: true });
}
function renderAuthorSuggestions(input, force = false) {
  const box = authorSuggestionBox(input);
  if (!input || !box) return;
  if (authorNameCloseTimer && authorNameActiveInput === input && !force)
    return;
  if (authorNameCloseTimer) {
    clearTimeout(authorNameCloseTimer);
    authorNameCloseTimer = null;
  }
  if (authorNameActiveInput && authorNameActiveInput !== input)
    closeAuthorSuggestions();
  authorNameActiveInput = input;
  box.classList.remove("is-closing");
  authorNameSuggestionItems = authorCandidates(input.value);
  if (authorNameActiveIndex >= authorNameSuggestionItems.length)
    authorNameActiveIndex = -1;
  if (!authorNameSuggestionItems.length) {
    box.hidden = true;
    box.innerHTML = "";
    box.style.maxHeight = "";
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
    return;
  }
  box.innerHTML = authorNameSuggestionItems
    .map(
      (name, idx) => `<button type="button" class="ingredient-name-option${idx === authorNameActiveIndex ? " is-active" : ""}" id="author-name-option-${idx}" role="option" aria-selected="${idx === authorNameActiveIndex}" data-author-name-option="${idx}">
        <span class="ingredient-name-option-main">
          <span class="ingredient-name-option-name">${esc(name)}</span>
        </span>
      </button>`,
    )
    .join("");
  box.hidden = false;
  input.setAttribute("aria-expanded", "true");
  if (authorNameActiveIndex >= 0)
    input.setAttribute(
      "aria-activedescendant",
      `author-name-option-${authorNameActiveIndex}`,
    );
  else input.removeAttribute("aria-activedescendant");
  box.querySelectorAll("[data-author-name-option]").forEach((el) => {
    const idx = Number(el.dataset.authorNameOption);
    el.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      selectAuthorSuggestion(idx, true);
    });
    el.addEventListener("pointerup", (e) => {
      e.preventDefault();
      e.stopPropagation();
    });
    el.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
    });
    el.addEventListener("mouseenter", () => setAuthorNameActiveIndex(idx));
  });
  ensureSuggestionBoxVisible(input, box);
  scheduleSuggestionVisibilityChecks(input, box);
}
function bindAuthorInputs() {
  document.addEventListener("input", (e) => {
    const input = e.target.closest(".author-name-input");
    if (!input) return;
    authorNameActiveIndex = -1;
    renderAuthorSuggestions(input, true);
  });
  document.addEventListener("focusin", (e) => {
    const input = e.target.closest(".author-name-input");
    if (!input) return;
    renderAuthorSuggestions(input);
  });
  document.addEventListener("focusout", (e) => {
    const input = e.target.closest(".author-name-input");
    if (!input) return;
    const next = e.relatedTarget;
    if (!next || !next.closest || !next.closest(".ingredient-name-combo"))
      closeAuthorSuggestions();
  });
  document.addEventListener(
    "keydown",
    (e) => {
      const input = e.target.closest(".author-name-input");
      if (!input || e.isComposing) return;
      const box = authorSuggestionBox(input);
      const open =
        authorNameActiveInput === input &&
        box &&
        !box.hidden &&
        !box.classList.contains("is-closing") &&
        authorNameSuggestionItems.length;
      if (e.key === "ArrowDown") {
        e.preventDefault();
        e.stopPropagation();
        if (!open) renderAuthorSuggestions(input, true);
        setAuthorNameActiveIndex(authorNameActiveIndex + 1);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        e.stopPropagation();
        if (!open) renderAuthorSuggestions(input, true);
        setAuthorNameActiveIndex(
          authorNameActiveIndex < 0
            ? authorNameSuggestionItems.length - 1
            : authorNameActiveIndex - 1,
        );
      } else if (e.key === "Enter" && open && authorNameActiveIndex >= 0) {
        e.preventDefault();
        e.stopPropagation();
        selectAuthorSuggestion(authorNameActiveIndex);
      } else if (e.key === "Escape" && open) {
        e.preventDefault();
        e.stopPropagation();
        closeAuthorSuggestions();
      }
    },
    true,
  );
}

/* ---------- ジャンル入力（検索候補・その場登録） ---------- */
// 材料と同じく、最後まで打ってマスタと完全一致すれば候補を押さなくても通す。
// レシピ登録では、無いジャンルを候補の一番下からその場で登録できる。
let genreNameActiveInput = null;
let genreNameSuggestionItems = [];
let genreNameActiveIndex = -1;
let genreNameCloseTimer = null;
function genreSuggestionBox(input) {
  const combo = input && input.closest(".ingredient-name-combo");
  return combo ? combo.querySelector(".genre-name-suggestions") : null;
}
function closeGenreSuggestions() {
  if (genreNameCloseTimer) {
    clearTimeout(genreNameCloseTimer);
    genreNameCloseTimer = null;
  }
  document.querySelectorAll(".genre-name-suggestions").forEach((box) => {
    box.classList.remove("is-closing");
    box.hidden = true;
    box.innerHTML = "";
    box.style.maxHeight = "";
  });
  document.querySelectorAll(".genre-name-input").forEach((input) => {
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
  });
  genreNameActiveInput = null;
  genreNameSuggestionItems = [];
  genreNameActiveIndex = -1;
}
function updateGenreSelectionState(input) {
  if (!input) return false;
  const name = input.value.trim();
  // 絞り込み欄では「未設定」も確定した選択として扱う（登録フォームでは対象外）。
  const exact =
    input.dataset.genreContext === "filter" &&
    normalizeName(name) === normalizeName(GENRE_UNSET_LABEL)
      ? GENRE_UNSET_LABEL
      : name
        ? findGenre(name, effectiveGenres(state.data))
        : "";
  const unconfirmed = !!name && !exact;
  input.classList.toggle("is-unconfirmed", unconfirmed);
  input.setAttribute("aria-invalid", unconfirmed ? "true" : "false");
  if (input.id === "f-genre") {
    const msg = $("f-genre-msg");
    if (msg)
      msg.textContent = unconfirmed
        ? "候補から選ぶか、一番下から登録してください。"
        : "";
  }
  return !!exact;
}
function setGenreNameActiveIndex(index) {
  const input = genreNameActiveInput;
  const box = genreSuggestionBox(input);
  if (!input || !box || !genreNameSuggestionItems.length) return;
  genreNameActiveIndex = Math.max(
    0,
    Math.min(index, genreNameSuggestionItems.length - 1),
  );
  box.querySelectorAll(".ingredient-name-option").forEach((el, idx) => {
    const active = idx === genreNameActiveIndex;
    el.classList.toggle("is-active", active);
    el.setAttribute("aria-selected", active ? "true" : "false");
    if (active) {
      const boxRect = box.getBoundingClientRect();
      const elRect = el.getBoundingClientRect();
      if (elRect.top < boxRect.top) box.scrollTop -= boxRect.top - elRect.top;
      else if (elRect.bottom > boxRect.bottom)
        box.scrollTop += elRect.bottom - boxRect.bottom;
    }
  });
  input.setAttribute(
    "aria-activedescendant",
    `genre-name-option-${genreNameActiveIndex}`,
  );
}
function applyGenreFilterFromInput(input) {
  if (!input || input.id !== "filter-genre") return;
  const exact = findGenre(input.value, effectiveGenres(state.data));
  const next =
    normalizeName(input.value) === normalizeName(GENRE_UNSET_LABEL)
      ? GENRE_UNSET_FILTER
      : exact || "";
  if (state.filterGenre !== next) {
    state.filterGenre = next;
    renderList();
  }
}
async function selectGenreSuggestion(index, deferClose = false) {
  const input = genreNameActiveInput;
  const candidate = genreNameSuggestionItems[index];
  if (!input || !candidate) return;
  const finish = () => {
    if (!deferClose) {
      closeGenreSuggestions();
      input.focus({ preventScroll: true });
      return;
    }
    const box = genreSuggestionBox(input);
    genreNameActiveIndex = -1;
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
    if (box) box.classList.add("is-closing");
    if (genreNameCloseTimer) clearTimeout(genreNameCloseTimer);
    genreNameCloseTimer = setTimeout(closeGenreSuggestions, 400);
    input.focus({ preventScroll: true });
  };
  if (candidate.type === "register") {
    finish();
    try {
      const registered = await apiRegisterGenre(candidate.name);
      input.value = registered;
      updateGenreSelectionState(input);
      showStatus(`「${registered}」をジャンルに登録しました。`);
      if (state.currentView === "aliases") renderGenres();
    } catch (err) {
      alert("ジャンルを登録できませんでした。" + friendlyErrorMessage(err));
    }
    return;
  }
  input.value = candidate.name;
  updateGenreSelectionState(input);
  applyGenreFilterFromInput(input);
  finish();
}
function renderGenreSuggestions(input, force = false) {
  const box = genreSuggestionBox(input);
  if (!input || !box) return;
  if (genreNameCloseTimer && genreNameActiveInput === input && !force)
    return;
  if (genreNameCloseTimer) {
    clearTimeout(genreNameCloseTimer);
    genreNameCloseTimer = null;
  }
  if (genreNameActiveInput && genreNameActiveInput !== input)
    closeGenreSuggestions();
  genreNameActiveInput = input;
  box.classList.remove("is-closing");
  genreNameSuggestionItems =
    input.dataset.genreContext === "filter"
      ? genreFilterCandidates(input.value, effectiveGenres(state.data))
      : genreCandidates(input.value, effectiveGenres(state.data));
  const trimmed = input.value.trim();
  if (
    input.dataset.genreContext === "form" &&
    trimmed &&
    !findGenre(trimmed, effectiveGenres(state.data))
  ) {
    genreNameSuggestionItems.push({
      type: "register",
      name: trimmed,
      exactMatch: false,
    });
  }
  if (genreNameActiveIndex >= genreNameSuggestionItems.length)
    genreNameActiveIndex = -1;
  if (!genreNameSuggestionItems.length) {
    const hasQuery = !!trimmed;
    box.hidden = !hasQuery;
    box.innerHTML = hasQuery
      ? '<div class="ingredient-name-option ingredient-name-option-empty" role="option" aria-selected="false" aria-disabled="true"><span class="ingredient-name-option-main"><span class="ingredient-name-option-name">ジャンルにありません</span></span></div>'
      : "";
    input.setAttribute("aria-expanded", hasQuery ? "true" : "false");
    input.removeAttribute("aria-activedescendant");
    if (hasQuery) {
      ensureSuggestionBoxVisible(input, box);
      scheduleSuggestionVisibilityChecks(input, box);
    } else box.style.maxHeight = "";
    return;
  }
  box.innerHTML = genreNameSuggestionItems
    .map((candidate, idx) => {
      const label =
        candidate.type === "register"
          ? `＋「${candidate.name}」をジャンルに登録…`
          : candidate.name;
      return `<button type="button" class="ingredient-name-option${candidate.type === "register" ? " ingredient-name-option-register" : ""}${idx === genreNameActiveIndex ? " is-active" : ""}" id="genre-name-option-${idx}" role="option" aria-selected="${idx === genreNameActiveIndex}" data-genre-name-option="${idx}">
        <span class="ingredient-name-option-main">
          <span class="ingredient-name-option-name">${esc(label)}</span>
        </span>
      </button>`;
    })
    .join("");
  box.hidden = false;
  input.setAttribute("aria-expanded", "true");
  if (genreNameActiveIndex >= 0)
    input.setAttribute(
      "aria-activedescendant",
      `genre-name-option-${genreNameActiveIndex}`,
    );
  else input.removeAttribute("aria-activedescendant");
  box.querySelectorAll("[data-genre-name-option]").forEach((el) => {
    const idx = Number(el.dataset.genreNameOption);
    el.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      void selectGenreSuggestion(idx, true);
    });
    el.addEventListener("pointerup", (e) => {
      e.preventDefault();
      e.stopPropagation();
    });
    el.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
    });
    el.addEventListener("mouseenter", () => setGenreNameActiveIndex(idx));
  });
  ensureSuggestionBoxVisible(input, box);
  scheduleSuggestionVisibilityChecks(input, box);
}
function bindGenreInputs() {
  document.addEventListener("input", (e) => {
    const input = e.target.closest(".genre-name-input");
    if (!input) return;
    updateGenreSelectionState(input);
    applyGenreFilterFromInput(input);
    genreNameActiveIndex = -1;
    renderGenreSuggestions(input, true);
  });
  document.addEventListener("focusin", (e) => {
    const input = e.target.closest(".genre-name-input");
    if (!input) return;
    updateGenreSelectionState(input);
    // 絞り込み欄は空欄でも候補（各ジャンル＋未設定）を出す。
    if (input.value.trim() || input.dataset.genreContext === "filter")
      renderGenreSuggestions(input);
  });
  document.addEventListener("focusout", (e) => {
    const input = e.target.closest(".genre-name-input");
    if (!input) return;
    const next = e.relatedTarget;
    if (!next || !next.closest || !next.closest(".ingredient-name-combo"))
      closeGenreSuggestions();
  });
  document.addEventListener(
    "keydown",
    (e) => {
      const input = e.target.closest(".genre-name-input");
      if (!input || e.isComposing) return;
      const box = genreSuggestionBox(input);
      const open =
        genreNameActiveInput === input &&
        box &&
        !box.hidden &&
        !box.classList.contains("is-closing") &&
        genreNameSuggestionItems.length;
      if (e.key === "ArrowDown") {
        e.preventDefault();
        e.stopPropagation();
        if (!open) renderGenreSuggestions(input, true);
        setGenreNameActiveIndex(genreNameActiveIndex + 1);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        e.stopPropagation();
        if (!open) renderGenreSuggestions(input, true);
        setGenreNameActiveIndex(
          genreNameActiveIndex < 0
            ? genreNameSuggestionItems.length - 1
            : genreNameActiveIndex - 1,
        );
      } else if (e.key === "Enter" && open && genreNameActiveIndex >= 0) {
        e.preventDefault();
        e.stopPropagation();
        void selectGenreSuggestion(genreNameActiveIndex);
      } else if (e.key === "Enter" && input.value.trim()) {
        // 完全一致なら候補を押さなくても確定として閉じる。
        // 一致しない場合は候補（登録含む）を出す。
        e.preventDefault();
        e.stopPropagation();
        if (updateGenreSelectionState(input)) {
          applyGenreFilterFromInput(input);
          closeGenreSuggestions();
        } else {
          renderGenreSuggestions(input, true);
          const exactIndex = genreNameSuggestionItems.findIndex(
            (candidate) => candidate.exactMatch,
          );
          if (exactIndex >= 0) void selectGenreSuggestion(exactIndex);
        }
      } else if (e.key === "Escape" && open) {
        e.preventDefault();
        e.stopPropagation();
        closeGenreSuggestions();
      } else if (e.key === "Tab") {
        closeGenreSuggestions();
      }
    },
    true,
  );
  document.addEventListener("pointerdown", (e) => {
    if (!e.target.closest(".ingredient-name-combo")) closeGenreSuggestions();
  });
}

/* ---------- マスタ登録タブ（食品／ジャンル切り替え） ---------- */
function setMasterTab(tab) {
  state.masterTab = tab === "genre" ? "genre" : "food";
  document.querySelectorAll("[data-master-tab]").forEach((el) => {
    const on = el.dataset.masterTab === state.masterTab;
    el.classList.toggle("is-on", on);
    el.setAttribute("aria-pressed", on ? "true" : "false");
  });
  const foodPanel = $("master-food-panel");
  const genrePanel = $("master-genre-panel");
  if (foodPanel) foodPanel.hidden = state.masterTab !== "food";
  if (genrePanel) genrePanel.hidden = state.masterTab !== "genre";
  if (state.currentView === "aliases") renderCurrentView();
}
function renderGenres() {
  const box = typeof document !== "undefined" ? $("genre-list") : null;
  if (!box) return;
  const query = normalizeName(($("genre-search") || {}).value || "");
  const genres = effectiveGenres(state.data).filter(
    (name) => !query || normalizeName(name).includes(query),
  );
  if (!genres.length) {
    box.innerHTML = `<p class="empty">${query ? "見つかりません。" : "未登録"}</p>`;
    return;
  }
  box.innerHTML = genres
    .map((name) => {
      const count = (state.data.recipes || []).filter(
        (r) => normalizeName(r.genre) === normalizeName(name),
      ).length;
      return `<div class="alias-row">
        <span class="alias-names">${esc(name)}${count ? `<span class="muted">（${count}件）</span>` : ""}</span>
        <span class="alias-actions">
          <button type="button" class="btn btn-small" data-genre-edit="${esc(name)}">編集</button>
          <button type="button" class="btn btn-small btn-danger" data-genre-delete="${esc(name)}">削除</button>
        </span>
      </div>`;
    })
    .join("");
  box.querySelectorAll("[data-genre-edit]").forEach((el) => {
    el.addEventListener("click", () => startEditGenre(el.dataset.genreEdit));
  });
  box.querySelectorAll("[data-genre-delete]").forEach((el) => {
    el.addEventListener("click", () => void deleteGenre(el.dataset.genreDelete));
  });
}
function updateGenreFormUI() {
  const editing = !!state.genreEditingName;
  const saveBtn = $("genre-save");
  if (saveBtn)
    saveBtn.innerHTML = editing
      ? '<i class="fa-solid fa-floppy-disk" aria-hidden="true"></i>保存'
      : '<i class="fa-solid fa-plus" aria-hidden="true"></i>追加';
  const cancelBtn = $("genre-cancel");
  if (cancelBtn) cancelBtn.hidden = !editing;
}
function resetGenreForm() {
  state.genreEditingName = "";
  const input = $("genre-name-input");
  if (input) input.value = "";
  updateGenreFormUI();
}
function startEditGenre(name) {
  const existing = findGenre(name, effectiveGenres(state.data));
  if (!existing) return;
  state.genreEditingName = existing;
  $("genre-name-input").value = existing;
  updateGenreFormUI();
  clearInlineMessage("genre-msg");
  $("genre-name-input").focus();
}
async function submitGenreForm(e) {
  e.preventDefault();
  const name = $("genre-name-input").value.trim();
  if (!name) {
    setInlineMessage("genre-msg", "ジャンル名を入力してください。", "error");
    return;
  }
  const current = effectiveGenres(state.data);
  const editing = state.genreEditingName;
  const duplicate = current.find(
    (genre) =>
      normalizeName(genre) === normalizeName(name) &&
      normalizeName(genre) !== normalizeName(editing),
  );
  if (duplicate) {
    setInlineMessage("genre-msg", `「${duplicate}」は登録済みです。`, "error");
    return;
  }
  const genres = editing
    ? current.map((genre) =>
        normalizeName(genre) === normalizeName(editing) ? name : genre,
      )
    : [...current, name];
  const saveBtn = $("genre-save");
  if (saveBtn) saveBtn.disabled = true;
  try {
    await apiSaveGenres(genres, {
      rename:
        editing && editing !== name ? { from: editing, to: name } : null,
    });
    resetGenreForm();
    setInlineMessage("genre-msg", "保存しました。");
    renderAll();
  } catch (err) {
    setInlineMessage(
      "genre-msg",
      "保存エラー: " + friendlyErrorMessage(err),
      "error",
    );
  } finally {
    if (saveBtn) saveBtn.disabled = false;
  }
}
async function deleteGenre(name) {
  const existing = findGenre(name, effectiveGenres(state.data));
  if (!existing) return;
  const count = (state.data.recipes || []).filter(
    (r) => normalizeName(r.genre) === normalizeName(existing),
  ).length;
  if (
    !confirm(
      `「${existing}」を削除しますか？${count ? `\nこのジャンルのレシピ${count}件はジャンル未設定になります。` : ""}`,
    )
  )
    return;
  const genres = effectiveGenres(state.data).filter(
    (genre) => normalizeName(genre) !== normalizeName(existing),
  );
  try {
    await apiSaveGenres(genres, { remove: existing });
    if (normalizeName(state.genreEditingName) === normalizeName(existing))
      resetGenreForm();
    setInlineMessage("genre-msg", "削除しました。");
    renderAll();
  } catch (err) {
    alert("エラー: " + friendlyErrorMessage(err));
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
// 所属入力の候補リスト。カテゴリと入力途中の文字列で既存項目を検索して表示する。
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
    box.style.maxHeight = "";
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
    input.focus({ preventScroll: true });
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
  input.focus({ preventScroll: true });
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
  const formNames = [$("alias-name-input").value.trim()].filter(Boolean);
  const candidates = aliasParentCandidates(
    input.value,
    state.data.aliases,
    state.aliasEditingCanonical,
    formNames,
    ($("alias-category") || {}).value || "",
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
    box.style.maxHeight = "";
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
    return;
  }
  box.innerHTML = candidates
    .map((candidate, idx) => {
      const names = candidate.canonical;
      return `<button type="button" class="alias-parent-option${idx === state.aliasParentActiveIndex ? " is-active" : ""}" id="alias-parent-option-${idx}" role="option" aria-selected="${idx === state.aliasParentActiveIndex}" data-alias-parent-option="${idx}">
        <span class="alias-parent-option-main">
          <span class="alias-parent-option-name">${esc(names)}</span>
          <span class="alias-parent-option-category">${esc(candidate.category)}</span>
        </span>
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
  ensureSuggestionBoxVisible(input, box);
  scheduleSuggestionVisibilityChecks(input, box);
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
  // カーソルを当てただけでも候補を出す（カテゴリ選択直後には出さない）。
  // フォーカスしていない状態で候補ごと離れたら閉じる。
  input.addEventListener("mouseenter", () => renderAliasParentSuggestions());
  const combo = input.closest(".alias-parent-combo");
  if (combo) {
    combo.addEventListener("mouseleave", () => {
      if (document.activeElement !== input) closeAliasParentSuggestions();
    });
  }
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
      // 食品マスタ検索も食品名・カテゴリだけを対象にする（旧別名は拾わない）
      const haystacks = [row.canonical, aliasEffectiveCategory(row, rows)];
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
          const pantryItem = pantryItemForFood(row.canonical);
          const isPantry = !!pantryItem;
          const low = isPantry && isPantryLow(pantryItem);
          const pending = state.pantryLowPending.has(
            pantryKey(row.canonical),
          );
          const lowIcon = pending
            ? '<i class="fa-solid fa-spinner fa-spin" aria-hidden="true"></i>'
            : '<i class="fa-solid fa-cart-plus" aria-hidden="true"></i>';
          return `<div class="alias-row${low ? " is-low" : ""}" style="margin-left:${Math.min(depth, 6) * 1.2}rem" aria-busy="${pending}">
            <span class="alias-names">${esc(row.canonical)}${low ? '<span class="pantry-low-label">なくなりそう</span>' : ""}</span>
            <span class="alias-actions">
              <button type="button" class="btn btn-small${isPantry ? " is-on" : ""}" data-pantry-food-toggle="${esc(row.canonical)}" aria-pressed="${isPantry}" ${pending ? "disabled" : ""}>${isPantry ? "常備中" : "常備にする"}</button>
              ${isPantry ? `<button type="button" class="btn btn-small${low ? " is-on" : ""}" data-pantry-food-low="${esc(row.canonical)}" aria-pressed="${low}" aria-label="${esc(low ? `${row.canonical}を十分に戻す` : `${row.canonical}を補充リストに入れる`)}" title="${esc(low ? "十分に戻す" : "補充リストに入れる")}" ${pending ? "disabled" : ""}>${lowIcon}</button>` : ""}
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
  box.querySelectorAll("[data-pantry-food-toggle]").forEach((el) => {
    el.addEventListener("click", () =>
      void togglePantryForFood(el.dataset.pantryFoodToggle),
    );
  });
  box.querySelectorAll("[data-pantry-food-low]").forEach((el) => {
    el.addEventListener("click", () =>
      void togglePantryLowForFood(el.dataset.pantryFoodLow),
    );
  });
}
function updateAliasFormUI() {
  const editing = !!state.aliasEditingCanonical;
  $("alias-save").innerHTML = editing
    ? '<i class="fa-solid fa-floppy-disk" aria-hidden="true"></i>保存'
    : '<i class="fa-solid fa-plus" aria-hidden="true"></i>追加';
  $("alias-cancel").hidden = !editing;
}
function showAliasDuplicateMessage(result) {
  const names = result.duplicateCanonical || "";
  const msg = setInlineMessage(
    "alias-msg",
    `<span class="notice-text">「${esc(result.duplicateName)}」は${names ? `「${esc(names)}」として` : ""}登録済みです。
    <span class="alias-msg-actions">
      <button type="button" class="btn btn-small" data-alias-duplicate-edit>既存項目を編集する</button>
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

}
function resetAliasForm() {
  state.aliasEditingCanonical = "";
  $("alias-pantry-checkbox").checked = false;
  $("alias-name-input").value = "";
  $("alias-category").value = "";
  $("alias-parent").value = "";
  closeAliasParentSuggestions();
  updateAliasFormUI();
}
function startEditAlias(canonical) {
  const row = (state.aliasRows || []).find(
    (r) => normalizeName(r.canonical) === normalizeName(canonical),
  );
  if (!row) return;
  state.aliasEditingCanonical = row.canonical;
  $("alias-pantry-checkbox").checked = !!pantryItemForFood(row.canonical);
  $("alias-name-input").value = row.canonical;
  // カテゴリはプルダウン。「未分類」は空の値で表す
  $("alias-category").value =
    row.category && row.category !== "未分類" ? row.category : "";
  $("alias-parent").value = row.parent || "";
  closeAliasParentSuggestions();
  updateAliasFormUI();
  clearInlineMessage("alias-msg");
  $("alias-name-input").focus();
}
async function submitAliasForm(e) {
  e.preventDefault();
  const names = [$("alias-name-input").value.trim()].filter(Boolean);
  const result = validateAliasInput(
    names,
    $("alias-parent").value,
    $("alias-category").value,
    state.aliasEditingCanonical,
    state.data.aliases,
  );
  if (result.error) {
    if (result.duplicateCanonical && !state.aliasEditingCanonical)
      showAliasDuplicateMessage(result);
    else setInlineMessage("alias-msg", result.error, "error");
    return;
  }
  if (
    result.missingParent &&
    !confirm(
      `所属「${result.missingParent}」は未登録です。新規作成しますか？`,
    )
  ) {
    setInlineMessage("alias-msg", "所属が未登録のため保存しませんでした。", "error");
    return;
  }
  // カテゴリ未入力で所属があれば、所属先のカテゴリを引き継ぐ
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
  // 未登録の所属を新規作成する場合も、カテゴリを引き継げるようにする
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
      // 食品名が変わったら、子項目の親も追随させる
      if (normalizeName(row.parent || "") === normalizeName(editing))
        return { ...row, parent: result.row.canonical };
      return row;
    });
  } else {
    rows.push(result.row);
  }
  const saveBtn = $("alias-save");
  const pantryCheckbox = $("alias-pantry-checkbox");
  const addToPantry = !!(pantryCheckbox && pantryCheckbox.checked);
  saveBtn.disabled = true;
  if (pantryCheckbox) pantryCheckbox.disabled = true;
  try {
    await apiSaveAliases(rows);
    let message = "保存しました。";
    let pantryError = null;
    // 食品名を変えたら常備食品の名前も追随させる（なくなりそう状態は保持）。
    if (
      editing &&
      normalizeName(editing) !== normalizeName(result.row.canonical) &&
      pantryItemForFood(editing)
    ) {
      const wasLow = isPantryLow(pantryItemForFood(editing));
      try {
        await apiSavePantry(result.row.canonical, wasLow);
        await apiDeletePantry(editing);
        removeFromPantryFolderPrompt(editing);
      } catch (err) {
        pantryError = err;
      }
    }
    if (addToPantry) {
      try {
        const pantryResult = await addFoodToPantry(result.row.canonical);
        message = pantryResult.added
          ? `「${result.row.canonical}」を保存し、常備食品に入れました。`
          : `「${result.row.canonical}」を保存しました。常備食品には登録済みです。`;
      } catch (err) {
        pantryError = err;
        message =
          `「${result.row.canonical}」を保存しましたが、` +
          "常備食品への追加に失敗しました。" +
          friendlyErrorMessage(err);
      }
    }
    if (
      !addToPantry &&
      editing &&
      pantryItemForFood(result.row.canonical) &&
      !pantryError
    ) {
      try {
        await apiDeletePantry(result.row.canonical);
        removeFromPantryFolderPrompt(result.row.canonical);
        message = "保存し、常備食品から外しました。";
      } catch (err) {
        pantryError = err;
        message =
          "保存しましたが、常備食品から外せませんでした。" +
          friendlyErrorMessage(err);
      }
    }
    if (state.aliasOpenCategories)
      state.aliasOpenCategories.add(aliasCategoryLabel(result.row));
    resetAliasForm();
    setInlineMessage(
      "alias-msg",
      message,
      pantryError ? "error" : undefined,
    );
    renderAll();
  } catch (err) {
    setInlineMessage("alias-msg", "保存エラー: " + err.message, "error");
  } finally {
    saveBtn.disabled = false;
    if (pantryCheckbox) pantryCheckbox.disabled = false;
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
  const deletedNames = (state.aliasRows || [])
    .filter(
      (r) =>
        !rows.some(
          (kept) =>
            normalizeName(kept.canonical) === normalizeName(r.canonical),
        ),
    )
    .map((r) => r.canonical);
  try {
    await apiSaveAliases(rows);
    // 消えた食品が常備食品に残らないよう一緒に外す。
    for (const deletedName of deletedNames) {
      if (pantryItemForFood(deletedName)) {
        await apiDeletePantry(deletedName);
        removeFromPantryFolderPrompt(deletedName);
        removePantrySendErrorsForName(deletedName);
      }
    }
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
    for (const item of [...(state.data.pantry || [])]) {
      await apiDeletePantry(pantryItemName(item));
    }
    state.pantryFolderPrompt = null;
    clearPantrySendErrors();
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
  // 補充先が未設定の場合は、「スーパー」があれば初期選択にする
  // （保存するまでは未設定のままで、設定済みの補充先は変えない）。
  const defaultFolder = currentId ? null : defaultShoppingFolder(options);
  const selectedId = currentId || (defaultFolder ? defaultFolder.folderId : "");
  select.innerHTML =
    '<option value="">未設定</option>' +
    options
      .map(
        (f) =>
          `<option value="${esc(f.folderId)}"${f.folderId === selectedId ? " selected" : ""}>${esc(f.name)}</option>`,
      )
      .join("");
  select.value = selectedId;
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
  renderFilterIngredients();
  renderSettings();
  bindCloseButtons(document);
  bindModalEscape();
  const pantryDestinationClose = $("pantry-destination-close");
  if (pantryDestinationClose)
    pantryDestinationClose.addEventListener("click", cancelPantryDestination);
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
  $("btn-random").addEventListener("click", openRandomRecipe);
  $("btn-reset-filters").addEventListener("click", resetSearchFilters);

  document.querySelectorAll("[data-master-tab]").forEach((el) => {
    el.addEventListener("click", () => setMasterTab(el.dataset.masterTab));
  });
  preventEnterSubmit($("genre-form"));
  updateGenreFormUI();
  $("genre-form").addEventListener("submit", submitGenreForm);
  $("genre-cancel").addEventListener("click", () => {
    resetGenreForm();
    clearInlineMessage("genre-msg");
  });
  $("genre-search").addEventListener("input", renderGenres);
  bindAuthorInputs();
  bindGenreInputs();

  preventEnterSubmit($("alias-form"));
  updateAliasFormUI();
  $("alias-form").addEventListener("submit", submitAliasForm);
  $("alias-category").addEventListener("change", () => {
    state.aliasParentActiveIndex = -1;
    // カテゴリを選んだだけでは所属欄へ移らず、候補も出さない。
    // 所属欄にカーソルを当てる／タップ／フォーカスしたときに初めて候補を表示する。
    closeAliasParentSuggestions();
  });
  $("alias-name-input").addEventListener("keydown", (e) => {
    if (e.isComposing) return;
    if (e.key === "Enter") {
      e.preventDefault();
      $("alias-form").requestSubmit();
    }
  });
  $("alias-cancel").addEventListener("click", () => {
    resetAliasForm();
    clearInlineMessage("alias-msg");
  });
  bindAliasParentInput();
  bindFoodRegisterPanels();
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

  document.querySelectorAll("[data-add-row]").forEach((el) => {
    // click時点で位置を記録しても、フォーカス移動・キーボード開閉による
    // スクロールが先に起きていて間に合わないため、pointerdownで記録し
    // フォーカス自体を移さない（bindFormActionButton）。
    bindFormActionButton(el, (snapshot) => {
      addIngredientRow(el.dataset.addRow, null, null, {
        preserveScroll: true,
        scrollSnapshot: snapshot,
      });
    });
  });
  $("f-photo-file").addEventListener("change", async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    await acceptPhotoFile(file);
  });
  $("f-photo-paste").addEventListener("click", pastePhotoFromClipboard);
  bindPhotoCrop();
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
    formPhotoUrl = "";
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
      if (res.image && !formPhotoUrl.trim() && !pendingPhoto) {
        formPhotoUrl = res.image;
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
        const problemInput = selectionProblem.input;
        const problemName = problemInput.value.trim();
        if (
          problemName &&
          !findFoodMasterItem(problemName, state.data.aliases)
        ) {
          closeIngredientNameSuggestions();
          openFoodRegisterPanel(problemInput, {
            name: problemName,
            category: guessFoodCategory(problemName),
          });
        } else {
          problemInput.focus({ preventScroll: true });
          renderIngredientNameSuggestions(problemInput, true);
        }
      }
      return;
    }
    const genreInput = $("f-genre");
    const genreName = genreInput ? genreInput.value.trim() : "";
    if (
      genreName &&
      !findGenre(genreName, effectiveGenres(state.data))
    ) {
      alert(
        `「${genreName}」はジャンルにありません。候補から選ぶか、一番下から登録してください。`,
      );
      if (genreInput) {
        genreInput.focus({ preventScroll: true });
        renderGenreSuggestions(genreInput, true);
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
    const photoToSave = pendingPhoto;
    showBusy(
      photoToSave && !state.isMock && !photoToSave.uploadedUrl
        ? "写真をアップロード中…"
        : "保存中…",
    );
    try {
      // 環境の取り違え時は、写真アップロードも含めて保存を止める
      assertEnvWritable();
      // 旧データで初期ジャンルだけ表示していた場合は、保存時にマスタへ入れる。
      if (recipe.genre && !Array.isArray(state.data.genres))
        recipe.genre = await apiRegisterGenre(recipe.genre);
      if (photoToSave && state.isMock) {
        // モックでは縮小済みdataURLをそのまま保存して見た目確認できるようにする
        if (photoToSave.dataUrl.length > PHOTO_MOCK_WARN_CHARS) {
          setPhotoMsg(
            `写真が大きいため（約${formatBytes(photoToSave.bytes)}）、容量を圧迫する可能性があります。`,
          );
        }
        recipe.photoUrl = photoToSave.dataUrl;
        await apiSaveRecipe(recipe, () =>
          updateBusy("保存中…（再試行中）"),
        );
      } else if (photoToSave && photoToSave.uploadedUrl) {
        // 先行アップロード済みなら保存だけ送る
        recipe.photoUrl = photoToSave.uploadedUrl;
        await apiSaveRecipe(recipe, () =>
          updateBusy("保存中…（再試行中）"),
        );
      } else if (photoToSave && photoToSave.uploadPromise) {
        // 先行アップロードの完了を待ってから保存する
        setPhotoMsg("アップロード中…");
        recipe.photoUrl = await apiUploadPhoto(photoToSave, () =>
          updateBusy("写真をアップロード中…（再試行中）"),
        );
        updateBusy("保存中…");
        await apiSaveRecipe(recipe, () =>
          updateBusy("保存中…（再試行中）"),
        );
      } else if (photoToSave) {
        // まだアップロードしていない場合は、保存と1往復で行う
        setPhotoMsg("アップロード中…");
        await apiSaveRecipeWithPhoto(recipe, photoToSave, () =>
          updateBusy("保存中…（再試行中）"),
        );
      } else {
        await apiSaveRecipe(recipe, () =>
          updateBusy("保存中…（再試行中）"),
        );
      }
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
      const folders = await loadShoppingFolders(true);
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
          ? `基本の補充先を「${folderName}」に保存しました。`
          : "基本の補充先を未設定に戻しました。",
      );
      renderPantryFolderSetting();
      // フォルダ未設定で止まっていた「なくなりそう」があれば続けて送る
      // （保存中に「十分」へ戻されたアイテムは送らない）
      if (folderId && state.pantryFolderPrompt) {
        const items = pantryPromptItems(prunePantryFolderPrompt());
        state.pantryFolderPrompt = null;
        if (items.length) {
          state.masterTab = "food";
          switchView("aliases");
          await sendPantryLowItemsWithFeedback(items, {
            folderId,
            folderName,
          });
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
    aliasNameCandidates,
    foodMasterCandidates,
    recipeMatchesIngredientFilters,
    filterRecipesByIngredients,
    pickRandomRecipe,
    findFoodMasterItem,
    findKnownFoodMasterItem,
    foodMasterRegisterCandidate,
    appendFoodMasterRow,
    isFoodMasterName,
    validateIngredientSelections,
    ingredientNoteHtml,
    isSamePantryItem,
    isPantryIngredient,
    matchedPantryNames,
    matchedPantryInfo,
    pantryMatchHtml,
    autoAliasCategory,
    guessFoodCategory,
    collectMissingFoodMasterRows,
    recategorizeOtherOrUnclassifiedFoods,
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
    defaultShoppingFolder,
    preferredShoppingFolder,
    shoppingFolderOptions,
    weekStartOf,
    addDays,
    weekTitle,
    monthValue,
    parseMonthValue,
    calendarYearOptions,
    weekRangeLabel,
    weeksForMonth,
    compareRecipesByRegistration,
    suggestionScrollPlan,
    applyRecipeLocal,
    applyDeleteRecipeLocal,
    applyPlanLocal,
    applyDeletePlanLocal,
    applyPantryLocal,
    applyDeletePantryLocal,
    dataUrlBytes,
    initialCropRect,
    clampCropRect,
    moveCropRect,
    resizeCropRect,
    cropRectForRatio,
    gasPostWithLockRetry,
    friendlyErrorMessage,
    isRetryableCommunicationError,
    isLockConflictError,
    MEALS,
    ALIAS_CATEGORIES,
    DEFAULT_GENRES,
    normalizeGenreNames,
    effectiveGenres,
    findGenre,
    genreCandidates,
    genreFilterCandidates,
    recipeMatchesGenreFilter,
    GENRE_UNSET_LABEL,
    GENRE_UNSET_FILTER,
  };
}
