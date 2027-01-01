/**
 * Recipe Book GAS（完全版1ファイル）
 *
 * 使い方:
 * 1. スプレッドシートを開き、拡張機能 > Apps Script を開く
 * 2. このファイルの内容を丸ごと貼り付ける（既存コードは全て消してから）
 * 3. 関数 setupSheets を1回実行して、シートと見出しを作る
 * 4. プロジェクトの設定 > スクリプトプロパティに以下を設定する
 *    - ENV : 開発用は "dev"、本番用は "prod"
 *    - SHOPPING_GAS_URL : shopping-memo の GAS WebアプリURL
 *      （開発用・本番用の両方に設定する。開発用はフォルダ一覧の取得と、
 *        名前に「テスト」を含むフォルダへの送信テストに必要）
 *    - SHOPPING_OWNER_ID : shopping-memo 側で必要な場合のみ（任意）
 * 5. デプロイ > 新しいデプロイ > ウェブアプリ
 *    （実行ユーザー: 自分 / アクセスできるユーザー: 全員）
 * 6. 発行されたURLを、アプリの設定画面に貼る（開発用・本番用を間違えないこと）
 *
 * 写真アップロードについて:
 * - アプリで選んだ写真は、Googleドライブのフォルダ
 *   （開発用: recipe-book-photos-dev / 本番用: recipe-book-photos-prod、無ければ自動作成）
 *   に保存され、レシピには表示用URLだけが入る。
 * - 保存した写真ファイルは「リンクを知っている人が閲覧できる」共有設定になる
 *   （アプリの画面で表示するために必要）。フォルダ自体は共有されない。
 * - 初めて写真を保存するときに、ドライブへのアクセス許可が追加で求められることがある。
 *
 * コードを直したときは、貼り直したあと
 * デプロイ > デプロイを管理 > 編集 > 新しいバージョン で再デプロイすること。
 * （新しいデプロイを作るとURLが変わってしまう）
 */

var SHEETS = {
  recipes: [
    "id",
    "title",
    "url",
    "photoUrl",
    "type",
    "tags",
    "timeMin",
    "memo",
    "createdAt",
    "updatedAt",
    // author は既存シートのデータがずれないよう末尾に追加する。
    // 既存シートでも setupSheets を再実行すれば見出しの末尾に足される。
    "author",
    // servings（何人前か、デフォルト2）も末尾追加。旧データは空→2として扱う。
    "servings",
    // wantToMake（作りたいフラグ、TRUEで有効）も末尾追加。旧データは空＝オフ。
    "wantToMake",
    // genre（ジャンル名。genresシートで管理）も末尾追加。旧データは空。
    "genre",
  ],
  // ingredients の note（材料ごとの補足）は既存シートのデータが
  // ずれないよう末尾に追加する。旧データは空として扱う。
  ingredients: [
    "id",
    "recipeId",
    "kind",
    "name",
    "amount",
    "subForId",
    "sort",
    "note",
  ],
  // aliases: canonical=食品名（1食品に1つ）, aliases=旧データの別名（互換用）,
  // parent=親項目の食品名, category=カテゴリ。
  // parent / category は既存シートのデータがずれないよう末尾に追加する。
  // 既存シートでも setupSheets を再実行すれば見出しの末尾に足される。
  aliases: ["canonical", "aliases", "parent", "category"],
  plans: [
    "id",
    "recipeId",
    "date",
    "status",
    "memo",
    // meal（朝/ブランチ/昼/夜/おやつ）は既存シートのデータがずれないよう末尾に追加する。
    // 既存シートでも setupSheets を再実行すれば見出しの末尾に足される。
    "meal",
  ],
  pantry: [
    "name",
    "createdAt",
    // matchName（照合名）は既存シートのデータがずれないよう末尾に追加する。
    // 既存シートでも setupSheets を再実行すれば見出しの末尾に足される。
    // 旧データ（matchNameなし）はアプリ側で名前から自動導出して扱う。
    "matchName",
    // low（なくなりそう、TRUEで有効）も末尾追加。旧データは空＝十分として扱う。
    "low",
  ],
  // アプリ共通の設定（key/value）。例: pantryFolderId / pantryFolderName
  settings: ["key", "value"],
  // ジャンルマスタ（和食・イタリアン等）。setupSheetsで初期ジャンルを入れる。
  genres: ["name"],
};
var DEFAULT_GENRES_ = ["和食", "イタリアン", "中華", "韓国", "フレンチ", "タイ"];

// 文字列として保存する列。分量「1/4」やタイトル・メモ等が、
// スプレッドシートに日付・数値・数式として解釈されて化けないよう、
// 書き込む前にセル書式を文字列（@）にしてから値を入れる。
// 数値・真偽値の列（timeMin / servings / wantToMake / sort）だけ除く。
// 日付列（createdAt / updatedAt / date）も yyyy-MM-dd の文字列で持つ。
var TEXT_COLUMNS_ = {
  recipes: [
    "id", "title", "url", "photoUrl", "type", "tags", "memo",
    "createdAt", "updatedAt", "author", "genre",
  ],
  ingredients: ["id", "recipeId", "kind", "name", "amount", "subForId", "note"],
  aliases: ["canonical", "aliases", "parent", "category"],
  plans: ["id", "recipeId", "date", "status", "memo", "meal"],
  pantry: ["name", "createdAt", "matchName", "low"],
  settings: ["key", "value"],
  genres: ["name"],
};
// 行を書き込む。テキスト列は文字列書式にしてから入れるため、
// 「1/4」が日付（1月4日）に、「=1+1」が数式に化けない。
// 既に日付化したセルへ上書きする場合も、書式を先に変えることで直る。
function writeRows_(sheet, sheetName, startRow, startCol, rows) {
  if (!rows || !rows.length) return;
  var headers = SHEETS[sheetName] || [];
  var textCols = TEXT_COLUMNS_[sheetName] || [];
  var width = rows[0].length;
  var out = rows.map(function (row) {
    return row.map(function (value, i) {
      var header = headers[startCol - 1 + i];
      if (textCols.indexOf(header) < 0) return value;
      return value == null ? "" : String(value);
    });
  });
  // 連続するテキスト列はまとめて書式設定する（シート往復を減らす）
  var runStart = -1;
  for (var i = 0; i <= width; i++) {
    var isText =
      i < width && textCols.indexOf(headers[startCol - 1 + i]) >= 0;
    if (isText && runStart < 0) runStart = i;
    if (!isText && runStart >= 0) {
      sheet
        .getRange(startRow, startCol + runStart, rows.length, i - runStart)
        .setNumberFormat("@");
      runStart = -1;
    }
  }
  sheet.getRange(startRow, startCol, rows.length, width).setValues(out);
}
function writeCell_(sheet, sheetName, row, col, value) {
  writeRows_(sheet, sheetName, row, col, [[value]]);
}
// 読み取り時の文字列化。旧データで「1/4」が日付セルに化けている場合は、
// 日付文字列（Sun Jan 04 2026 ...）をそのまま返さず、元の分数に戻す。
// テキスト列に日付型が入るのはシートの自動解釈によるものだけのため。
function textValue_(value) {
  if (value == null) return "";
  if (Object.prototype.toString.call(value) === "[object Date]") {
    if (isNaN(value.getTime())) return "";
    return value.getMonth() + 1 + "/" + value.getDate();
  }
  return String(value);
}

/* ---------- セットアップ ---------- */
function setupSheets() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  Object.keys(SHEETS).forEach(function (name) {
    var sheet = ss.getSheetByName(name) || ss.insertSheet(name);
    var headers = SHEETS[name];
    writeRows_(sheet, name, 1, 1, [headers]);
    sheet.setFrozenRows(1);
  });
  seedDefaultGenres_();
  bumpListCacheVersion_();
  return "セットアップ完了";
}

// ジャンルシートが空のときだけ初期ジャンルを入れる。
// ユーザーが全部削除した後にsetupSheetsを再実行すると初期分が戻る点に注意
// （通常の保存・読み取りでは勝手に復活させない）。
function seedDefaultGenres_() {
  var sheet = spreadsheet_().getSheetByName("genres");
  if (!sheet || sheet.getLastRow() > 1) return;
  writeRows_(
    sheet,
    "genres",
    2,
    1,
    DEFAULT_GENRES_.map(function (name) {
      return [name];
    }),
  );
}

// 開発用シートにだけ実行する想定のサンプル投入（任意）
function setupSampleData() {
  setupSheets();
  var today = Utilities.formatDate(new Date(), "Asia/Tokyo", "yyyy-MM-dd");
  saveRecipe_({
    recipe: {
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
      memo: "サンプルです。",
      createdAt: today,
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
          name: "カレールー",
          amount: "1/2箱",
          subForId: "",
        },
        { id: "c4", kind: "main", name: "お米", amount: "2合", subForId: "" },
        {
          id: "c5",
          kind: "sub",
          name: "鶏むね肉",
          amount: "300g",
          subForId: "c1",
        },
        {
          id: "c6",
          kind: "plus",
          name: "にんにく",
          amount: "1かけ",
          subForId: "",
        },
      ],
    },
  });
  var aliasesSheet = sheet_("aliases");
  if (aliasesSheet.getLastRow() < 2) {
    saveAliases_({
      aliases: [
        { canonical: "鶏もも肉", aliases: [], category: "肉" },
        { canonical: "鶏むね肉", aliases: [], category: "肉" },
        { canonical: "玉ねぎ", aliases: [], category: "野菜" },
        { canonical: "カレールー", aliases: [], category: "加工食品" },
        { canonical: "お米", aliases: [], category: "主食" },
        { canonical: "にんにく", aliases: [], category: "野菜" },
        { canonical: "塩", aliases: [], category: "調味料" },
        { canonical: "砂糖", aliases: [], category: "調味料" },
        { canonical: "しょうゆ", aliases: [], category: "調味料" },
        { canonical: "みりん", aliases: [], category: "調味料" },
        { canonical: "たまご", aliases: [], category: "乳製品・卵" },
      ],
    });
  }
  var pantrySheet = sheet_("pantry");
  if (pantrySheet.getLastRow() < 2) {
    ["塩", "砂糖", "しょうゆ", "みりん", "お米", "たまご"].forEach(function (name) {
      writeRows_(pantrySheet, "pantry", pantrySheet.getLastRow() + 1, 1, [
        [name, today, name, ""],
      ]);
    });
  }
  bumpListCacheVersion_();
  return "サンプル投入完了";
}

/* ---------- 入口 ---------- */
function doGet(e) {
  try {
    var action = (e && e.parameter && e.parameter.action) || "list";
    if (action === "list") return json_(listAll_());
    return json_({ error: "不明なアクションです: " + action });
  } catch (err) {
    return json_({ error: String((err && err.message) || err) });
  }
}

function doPost(e) {
  try {
    var body = JSON.parse((e && e.postData && e.postData.contents) || "{}");
    var action = body.action;
    var payload = body.payload || {};
    switch (action) {
      case "saveRecipe":
        return json_(
          withLock_(
            function () {
              return saveRecipe_(payload);
            },
            // 長く待たせるとブラウザ側が先に切れて「Load failed」になりやすい。
            // 競合時は早めに返し、フロントが同じレシピIDで再送する。
            30000,
          ),
        );
      case "saveRecipeWithPhoto":
        // 写真アップロード（Drive、ロック外）とレシピ保存（ロック内）を
        // 1回の実行で行い、フロントとの往復を1回にする。
        return json_(saveRecipeWithPhoto_(payload));
      case "setWantToMake":
        return json_(
          withLock_(
            function () {
              return setWantToMake_(payload);
            },
            15000,
          ),
        );
      case "deleteRecipe":
        return json_(
          withLock_(function () {
            return deleteRecipe_(payload);
          }),
        );
      case "savePlan":
        return json_(
          withLock_(function () {
            return savePlan_(payload);
          }),
        );
      case "deletePlan":
        return json_(
          withLock_(function () {
            return deletePlan_(payload);
          }),
        );
      case "savePantry":
        return json_(
          withLock_(function () {
            return savePantry_(payload);
          }, 15000),
        );
      case "deletePantry":
        return json_(
          withLock_(function () {
            return deletePantry_(payload);
          }, 15000),
        );
      case "saveGenres":
        return json_(
          withLock_(function () {
            return saveGenres_(payload);
          }),
        );
      case "saveAliases":
        return json_(
          withLock_(function () {
            return saveAliases_(payload);
          }),
        );
      case "saveSettings":
        return json_(
          withLock_(function () {
            return saveSettings_(payload);
          }),
        );
      // 写真アップロード（Drive）と補充送信（shopping-memoへの外部通信）は
      // 時間がかかるため、シート書き込み用ロックを持たせない。
      // ロックを保持したままだと、並行したレシピ保存が待ち切れず
      // 「ロックのタイムアウト」になる。
      case "sendPantryLow":
        return json_(sendPantryLow_(payload));
      case "uploadPhoto":
        return json_(uploadPhoto_(payload));
      case "fetchMeta":
        return json_(fetchMeta_(payload));
      case "shoppingFolders":
        return json_(shoppingFolders_());
      case "sendToShopping":
        return json_(sendToShopping_(payload));
      default:
        return json_({ error: "不明なアクションです: " + action });
    }
  } catch (err) {
    return json_({ error: String((err && err.message) || err) });
  }
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON,
  );
}
function withLock_(fn, waitMs) {
  var lock = LockService.getScriptLock();
  try {
    // シート書き込みだけをロックする。外部通信はロック外で行う前提。
    // 長く待たせると並行したレシピ保存が待ち切れず再試行になるため、
    // どの書き込みも30秒程度で区切り、フロント側で再送する。
    lock.waitLock(waitMs || 30000);
  } catch (err) {
    throw new Error(
      "他の保存が終わるまで少し待って、もう一度保存してください",
    );
  }
  try {
    var result = fn();
    bumpListCacheVersion_();
    return result;
  } finally {
    lock.releaseLock();
  }
}
function prop_(key) {
  return PropertiesService.getScriptProperties().getProperty(key) || "";
}

/* ---------- シート読み書き ---------- */
var spreadsheetCache_ = null;
var sheetCache_ = {};
function spreadsheet_() {
  if (!spreadsheetCache_)
    spreadsheetCache_ = SpreadsheetApp.getActiveSpreadsheet();
  return spreadsheetCache_;
}
function sheet_(name) {
  if (sheetCache_[name]) return sheetCache_[name];
  var ss = spreadsheet_();
  var sheet = ss.getSheetByName(name);
  if (!sheet) {
    setupSheets();
    sheet = ss.getSheetByName(name);
  }
  sheetCache_[name] = sheet;
  return sheet;
}
function readRows_(name) {
  var sheet = sheet_(name);
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];
  // 定義済みの列だけ読む。シート右側にメモ等があっても全列は読まない。
  var columnCount = Math.min(
    sheet.getLastColumn(),
    (SHEETS[name] || []).length || sheet.getLastColumn(),
  );
  var values = sheet.getRange(1, 1, lastRow, columnCount).getValues();
  if (values.length < 2) return [];
  var headers = values[0].map(String);
  return values
    .slice(1)
    .filter(function (row) {
      return row.some(function (c) {
        return c !== "" && c !== null;
      });
    })
    .map(function (row) {
      var obj = {};
      headers.forEach(function (h, i) {
        obj[h] = row[i];
      });
      return obj;
    });
}
function dateStr_(value) {
  if (!value) return "";
  if (Object.prototype.toString.call(value) === "[object Date]") {
    return Utilities.formatDate(value, "Asia/Tokyo", "yyyy-MM-dd");
  }
  return String(value).slice(0, 10);
}
function upsertRow_(name, id, rowValues) {
  var sheet = sheet_(name);
  var lastRow = sheet.getLastRow();
  // ID列だけ読む。レシピ保存のたびにシート全体（全列）を読まない。
  var ids =
    lastRow > 1 ? sheet.getRange(2, 1, lastRow - 1, 1).getValues() : [];
  for (var i = 0; i < ids.length; i++) {
    if (String(ids[i][0]) === String(id)) {
      writeRows_(sheet, name, i + 2, 1, [rowValues]);
      return;
    }
  }
  writeRows_(sheet, name, Math.max(lastRow, 1) + 1, 1, [rowValues]);
}
function deleteRowsWhere_(name, columnIndex, value) {
  var sheet = sheet_(name);
  var lastRow = sheet.getLastRow();
  // 判定に必要な1列だけ読む（材料シート全体を読まない）。
  var values =
    lastRow > 1
      ? sheet.getRange(2, columnIndex + 1, lastRow - 1, 1).getValues()
      : [];
  // 対象行を集め、連続している分はまとめて消す
  // （deleteRowを1行ずつ呼ぶと材料が多いレシピで遅くなるため）
  var rows = [];
  for (var i = 0; i < values.length; i++) {
    if (String(values[i][0]) === String(value)) rows.push(i + 2);
  }
  for (var j = rows.length - 1; j >= 0; ) {
    var end = rows[j];
    var start = end;
    while (j > 0 && rows[j - 1] === start - 1) {
      j--;
      start = rows[j];
    }
    sheet.deleteRows(start, end - start + 1);
    j--;
  }
}

/* ---------- レシピ ---------- */
// 初回表示の全データ取得はGASの往復自体が数秒かかることがあるため、
// 短時間だけCacheServiceに置く。シート書き込み（withLock_）のたびに
// 保存のたびにキャッシュを消すので、アプリからの保存直後は古い内容を返さない。
// シートを手で直接編集した場合は最大45秒だけ反映が遅れることがある。
function bumpListCacheVersion_() {
  // スクリプトプロパティの読み書きは保存のたびに走るため、
  // キャッシュのキー自体を消すだけにする（プロパティ往復を無くす）。
  try {
    CacheService.getScriptCache().remove(listCacheKey_());
  } catch (err) {
    // キャッシュ無効化に失敗しても保存自体は成功として扱う
  }
}
function listCacheKey_() {
  return "recipe-book-list:" + spreadsheet_().getId();
}
function listAll_() {
  var cache = null;
  var cacheKey = "";
  try {
    cache = CacheService.getScriptCache();
    cacheKey = listCacheKey_();
    var cached = cache.get(cacheKey);
    if (cached) return JSON.parse(cached);
  } catch (err) {
    cache = null;
  }
  var result = listAllUncached_();
  try {
    var text = JSON.stringify(result);
    // CacheServiceの1件上限（約100KB）を超える場合は入れない
    if (cache && text.length < 90000) cache.put(cacheKey, text, 45);
  } catch (err) {
    // キャッシュできなくても通常応答する
  }
  return result;
}
function listAllUncached_() {
  var ingredients = readRows_("ingredients");
  var byRecipe = {};
  ingredients
    .sort(function (a, b) {
      return Number(a.sort || 0) - Number(b.sort || 0);
    })
    .forEach(function (ing) {
      (byRecipe[ing.recipeId] = byRecipe[ing.recipeId] || []).push({
        id: textValue_(ing.id),
        kind: textValue_(ing.kind),
        name: textValue_(ing.name),
        amount: textValue_(ing.amount),
        note: textValue_(ing.note),
        subForId: textValue_(ing.subForId),
      });
    });
  var recipes = readRows_("recipes").map(function (r) {
    return {
      id: textValue_(r.id),
      title: textValue_(r.title),
      url: textValue_(r.url),
      photoUrl: textValue_(r.photoUrl),
      type: textValue_(r.type) || "その他",
      tags: textValue_(r.tags)
        .split(",")
        .map(function (t) {
          return t.trim();
        })
        .filter(Boolean),
      timeMin: r.timeMin === "" ? "" : Number(r.timeMin),
      memo: textValue_(r.memo),
      author: textValue_(r.author),
      servings: Number(r.servings) > 0 ? Number(r.servings) : 2,
      wantToMake: parseFlag_(r.wantToMake),
      genre: textValue_(r.genre),
      createdAt: dateStr_(r.createdAt),
      ingredients: byRecipe[r.id] || [],
    };
  });
  var plans = readRows_("plans").map(function (p) {
    return {
      id: textValue_(p.id),
      recipeId: textValue_(p.recipeId),
      date: dateStr_(p.date),
      status: textValue_(p.status),
      memo: textValue_(p.memo),
      meal: textValue_(p.meal),
    };
  });
  var pantry = readRows_("pantry")
    .map(function (row) {
      return {
        name: textValue_(row.name),
        matchName: textValue_(row.matchName),
        createdAt: dateStr_(row.createdAt),
        low: parseLow_(row.low),
      };
    })
    .filter(function (row) {
      return row.name;
    });
  var aliases = readRows_("aliases")
    .map(function (a) {
      return {
        canonical: textValue_(a.canonical),
        aliases: textValue_(a.aliases)
          .split(",")
          .map(function (t) {
            return t.trim();
          })
          .filter(Boolean),
        parent: textValue_(a.parent),
        category: textValue_(a.category),
      };
    })
    .filter(function (a) {
      return a.canonical;
    });
  return {
    ok: true,
    env: prop_("ENV") || "",
    recipes: recipes,
    plans: plans,
    aliases: aliases,
    genres: readGenres_(),
    pantry: pantry,
    settings: readSettings_(),
  };
}

function saveRecipe_(payload) {
  var r = payload.recipe || {};
  if (!r.title) throw new Error("タイトルがありません");
  var id = r.id || Utilities.getUuid();
  var today = Utilities.formatDate(new Date(), "Asia/Tokyo", "yyyy-MM-dd");
  ensureHeaders_("recipes");
  upsertRow_("recipes", id, [
    id,
    r.title,
    r.url || "",
    r.photoUrl || "",
    r.type || "その他",
    (r.tags || []).join(","),
    r.timeMin === "" || r.timeMin == null ? "" : Number(r.timeMin),
    r.memo || "",
    r.createdAt || today,
    today,
    r.author || "",
    Number(r.servings) > 0 ? Number(r.servings) : 2,
    parseFlag_(r.wantToMake) ? true : "",
    String(r.genre || "").trim(),
  ]);
  // 既存シートに note 列が無ければ見出し末尾へ足す
  var sheet = ensureHeaders_("ingredients");
  var ingredientRows = (r.ingredients || []).map(function (ing, idx) {
    return [
      ing.id || Utilities.getUuid(),
      id,
      ing.kind || "main",
      ing.name || "",
      ing.amount || "",
      ing.subForId || "",
      idx,
      ing.note || "",
    ];
  });
  replaceIngredientRows_(sheet, id, ingredientRows);
  // フロントは保存後に全件再取得しないため、確定した日付を応答に含める
  return {
    ok: true,
    id: id,
    createdAt: r.createdAt || today,
    updatedAt: today,
  };
}

// 材料行を置き換える。従来は既存行を deleteRows で消して末尾へ
// 追記していたが、行削除はシート全体の行ずらしが走って遅い。
// 既存行が連続していればその場で上書きし、増えた分だけ末尾へ足し、
// 減った分だけ余りを消す。連続していない場合だけ従来方式に落とす。
function replaceIngredientRows_(sheet, recipeId, rows) {
  var lastRow = sheet.getLastRow();
  var values =
    lastRow > 1 ? sheet.getRange(2, 2, lastRow - 1, 1).getValues() : [];
  var existing = [];
  for (var i = 0; i < values.length; i++) {
    if (String(values[i][0]) === String(recipeId)) existing.push(i + 2);
  }
  var contiguous =
    existing.length === 0 ||
    existing[existing.length - 1] - existing[0] === existing.length - 1;
  if (!contiguous) {
    deleteRowsWhere_("ingredients", 1, recipeId);
    if (rows.length) {
      writeRows_(sheet, "ingredients", sheet.getLastRow() + 1, 1, rows);
    }
    return;
  }
  if (existing.length && rows.length) {
    var overwrite = Math.min(existing.length, rows.length);
    writeRows_(sheet, "ingredients", existing[0], 1, rows.slice(0, overwrite));
  }
  if (rows.length > existing.length) {
    var extra = rows.slice(existing.length);
    writeRows_(sheet, "ingredients", sheet.getLastRow() + 1, 1, extra);
  } else if (existing.length > rows.length) {
    // 余った既存行だけ消す（全部消す場合もここで消える）
    var surplusStart = existing[0] + rows.length;
    sheet.deleteRows(surplusStart, existing.length - rows.length);
  }
}

// 写真アップロードとレシピ保存を1回の実行で行う。
// アップロードはロック外、シート書き込みだけロック内。
// 同じuploadId・同じレシピIDでの再送は再利用・上書きになる。
function saveRecipeWithPhoto_(payload) {
  var recipe = payload.recipe || {};
  var photo = payload.photo || {};
  var uploaded = uploadPhoto_(photo);
  recipe.photoUrl = uploaded.photoUrl || uploaded.url || recipe.photoUrl || "";
  var saved = withLock_(function () {
    return saveRecipe_({ recipe: recipe });
  }, 30000);
  saved.photoUrl = recipe.photoUrl;
  return saved;
}

// 「作りたい」フラグだけを更新する（レシピ全体・材料は触らない）。
// 既存シートに wantToMake 列が無ければ見出しをそろえて末尾に足す。
function setWantToMake_(payload) {
  var id = payload.id;
  if (!id) throw new Error("idがありません");
  var want = parseFlag_(payload.wantToMake);
  var sheet = ensureHeaders_("recipes");
  var col = SHEETS.recipes.indexOf("wantToMake") + 1;
  var lastRow = sheet.getLastRow();
  var ids =
    lastRow > 1 ? sheet.getRange(2, 1, lastRow - 1, 1).getValues() : [];
  for (var i = 0; i < ids.length; i++) {
    if (String(ids[i][0]) === String(id)) {
      sheet.getRange(i + 2, col).setValue(want ? true : "");
      return { ok: true, id: id, wantToMake: want };
    }
  }
  throw new Error("レシピが見つかりませんでした");
}

function deleteRecipe_(payload) {
  var id = payload.id;
  if (!id) throw new Error("idがありません");
  deleteRowsWhere_("recipes", 0, id);
  deleteRowsWhere_("ingredients", 1, id);
  deleteRowsWhere_("plans", 1, id);
  return { ok: true, id: id };
}

/* ---------- 予定・記録 ---------- */
function savePlan_(payload) {
  var p = payload.plan || {};
  if (!p.recipeId || !p.date) throw new Error("レシピと日付が必要です");
  var id = p.id || Utilities.getUuid();
  upsertRow_("plans", id, [
    id,
    p.recipeId,
    p.date,
    p.status || "planned",
    p.memo || "",
    p.meal || "",
  ]);
  return { ok: true, id: id };
}
function deletePlan_(payload) {
  if (!payload.id) throw new Error("idがありません");
  deleteRowsWhere_("plans", 0, payload.id);
  return { ok: true, id: payload.id };
}

/* ---------- 常備食品 ---------- */
// low列の値を真偽値にそろえる（TRUE / true / 1 / "low" を有効とする）
// 真偽値列の値をそろえる（TRUE / true / 1 を有効とする。空はオフ）
function parseFlag_(value) {
  return value === true || value === 1 || value === "TRUE" || value === "true" || value === "1";
}
function parseLow_(value) {
  return (
    value === true ||
    value === 1 ||
    value === "TRUE" ||
    value === "true" ||
    value === "low"
  );
}
// 既存シートに新しい見出し列が無い場合に備え、見出し行だけを最新にそろえる
// （既存データは消えない・ずれない。新しい列は末尾に追加される）
function ensureHeaders_(name) {
  var sheet = sheet_(name);
  var headers = SHEETS[name];
  var current =
    sheet.getLastRow() > 0
      ? sheet.getRange(1, 1, 1, headers.length).getValues()[0]
      : [];
  var matches = headers.every(function (header, i) {
    return String(current[i] || "") === header;
  });
  // 見出しが既に合っていれば書き直さない。
  // 常備食品の保存ごとに無駄なシート書き込みをしないため。
  if (!matches) writeRows_(sheet, name, 1, 1, [headers]);
  return sheet;
}

function pantryValues_(sheet) {
  var lastRow = sheet.getLastRow();
  if (lastRow < 1) return [];
  // 常備食品に必要な4列だけ読む（シート全体を読まない）。
  return sheet.getRange(1, 1, lastRow, SHEETS.pantry.length).getValues();
}
function savePantry_(payload) {
  var name = String(payload.name || "").trim();
  if (!name) throw new Error("材料名がありません");
  var matchName = String(payload.matchName || "").trim();
  var hasLow = payload.low !== undefined && payload.low !== null;
  var sheet = ensureHeaders_("pantry");
  var values = pantryValues_(sheet);
  var headers = values.length ? values[0].map(String) : SHEETS.pantry;
  var matchCol = headers.indexOf("matchName");
  var lowCol = headers.indexOf("low");
  // 重複は「名前＋照合名」の組み合わせで判定する
  // （パスタ（1.6mm）とパスタ（1.8mm）は照合名が同じでも両方登録できる）。
  // 旧データ（matchNameなし）は、同じ名前なら同じ行として扱う。
  for (var i = 1; i < values.length; i++) {
    if (String(values[i][0] || "").trim() !== name) continue;
    var rowMatch =
      matchCol >= 0 ? String(values[i][matchCol] || "").trim() : "";
    if (rowMatch && matchName && rowMatch !== matchName) continue;
    // 既存行: 照合名が空なら補い、lowが指定されていれば更新する
    if (matchName && matchCol >= 0 && !rowMatch) {
      writeCell_(sheet, "pantry", i + 1, matchCol + 1, matchName);
    }
    if (hasLow && lowCol >= 0) {
      writeCell_(sheet, "pantry", i + 1, lowCol + 1, payload.low ? "TRUE" : "");
    }
    return {
      ok: true,
      name: name,
      matchName: matchName || rowMatch,
      createdAt: dateStr_(values[i][1]),
      low: hasLow
        ? !!payload.low
        : parseLow_(lowCol >= 0 ? values[i][lowCol] : ""),
      duplicate: true,
    };
  }
  var today = Utilities.formatDate(new Date(), "Asia/Tokyo", "yyyy-MM-dd");
  writeRows_(sheet, "pantry", sheet.getLastRow() + 1, 1, [
    [name, today, matchName, hasLow && payload.low ? "TRUE" : ""],
  ]);
  return {
    ok: true,
    name: name,
    matchName: matchName,
    createdAt: today,
    low: hasLow ? !!payload.low : false,
    duplicate: false,
  };
}
function deletePantry_(payload) {
  var name = String(payload.name || "").trim();
  if (!name) throw new Error("材料名がありません");
  var matchName = String(payload.matchName || "").trim();
  var sheet = sheet_("pantry");
  var values = pantryValues_(sheet);
  var headers = values.length ? values[0].map(String) : [];
  var matchCol = headers.indexOf("matchName");
  var rows = [];
  for (var i = 1; i < values.length; i++) {
    if (String(values[i][0]).trim() !== name) continue;
    var rowMatch =
      matchCol >= 0 ? String(values[i][matchCol] || "").trim() : "";
    // 照合名が指定されていれば組み合わせで消す。旧データ（matchNameなし）は
    // 名前が一致すれば消す（照合名はアプリ側で名前から導出されているため）。
    if (!matchName || !rowMatch || rowMatch === matchName) rows.push(i + 1);
  }
  // 連続行はまとめて消す。
  for (var j = rows.length - 1; j >= 0; ) {
    var end = rows[j];
    var start = end;
    while (j > 0 && rows[j - 1] === start - 1) {
      j--;
      start = rows[j];
    }
    sheet.deleteRows(start, end - start + 1);
    j--;
  }
  return { ok: true };
}

/* ---------- ジャンルマスタ（genresシート） ---------- */
function readGenres_() {
  var seen = {};
  var result = [];
  readRows_("genres").forEach(function (row) {
    var name = textValue_(row.name).trim();
    if (!name || seen[name]) return;
    seen[name] = true;
    result.push(name);
  });
  return result;
}
// ジャンルを全件置き換えで保存する。rename（{from,to}）／remove（名前）が
// あれば、既存レシピのgenre列も追随させる（改名は新しい名前へ、
// 削除は空にする）ため、レシピ側が壊れた名前を指したままにならない。
function saveGenres_(payload) {
  var incoming = payload.genres || [];
  var seen = {};
  var names = [];
  incoming.forEach(function (name) {
    var clean = String(name || "").trim();
    if (!clean) return;
    if (seen[clean]) throw new Error("ジャンルが重複しています: " + clean);
    seen[clean] = true;
    names.push(clean);
  });
  var sheet = ensureHeaders_("genres");
  var lastRow = sheet.getLastRow();
  if (lastRow > 1)
    sheet.getRange(2, 1, lastRow - 1, SHEETS.genres.length).clearContent();
  if (names.length)
    writeRows_(
      sheet,
      "genres",
      2,
      1,
      names.map(function (name) {
        return [name];
      }),
    );
  var rename = payload.rename || null;
  var remove = String(payload.remove || "").trim();
  if ((rename && rename.from) || remove) {
    var recipesSheet = ensureHeaders_("recipes");
    var genreCol = SHEETS.recipes.indexOf("genre") + 1;
    var rLast = recipesSheet.getLastRow();
    if (rLast > 1) {
      var values = recipesSheet
        .getRange(2, genreCol, rLast - 1, 1)
        .getValues();
      var changed = false;
      values.forEach(function (row) {
        var current = String(row[0] || "").trim();
        if (rename && current === String(rename.from).trim()) {
          row[0] = String(rename.to || "").trim();
          changed = true;
        } else if (remove && current === remove) {
          row[0] = "";
          changed = true;
        }
      });
      if (changed)
        writeRows_(recipesSheet, "recipes", 2, genreCol, values);
    }
  }
  return { ok: true, genres: names };
}

/* ---------- 食品マスタ（aliasesシート） ---------- */
// 食品マスタ項目を全件置き換えで保存する（アプリのマスタ登録（食品）から）。
// 固定辞書は無く、全部ユーザー登録のみ。
function saveAliases_(payload) {
  var incoming = payload.aliases || [];
  var rows = [];
  var seen = {};
  incoming.forEach(function (row) {
    var canonical = String((row && row.canonical) || "").trim();
    if (!canonical) return;
    if (seen[canonical])
      throw new Error("食品名が重複しています: " + canonical);
    seen[canonical] = true;
    var aliases = Array.isArray(row.aliases)
      ? row.aliases
      : String(row.aliases || "").split(",");
    var aliasText = aliases
      .map(function (a) {
        return String(a || "").trim();
      })
      .filter(function (a) {
        return a && a !== canonical;
      })
      .join(",");
    rows.push([
      canonical,
      aliasText,
      String(row.parent || "").trim(),
      String(row.category || "").trim(),
    ]);
  });
  // 親の循環を防ぐ（食品名の完全一致でたどる）
  var parentByCanonical = {};
  rows.forEach(function (row) {
    parentByCanonical[row[0]] = row[2];
  });
  rows.forEach(function (row) {
    var visited = {};
    var current = row[0];
    while (parentByCanonical[current]) {
      if (visited[current])
        throw new Error("親が循環しています: " + row[0]);
      visited[current] = true;
      current = parentByCanonical[current];
    }
  });
  var sheet = ensureHeaders_("aliases");
  var lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    sheet.getRange(2, 1, lastRow - 1, SHEETS.aliases.length).clearContent();
  }
  if (rows.length) {
    writeRows_(sheet, "aliases", 2, 1, rows);
  }
  return { ok: true, count: rows.length };
}

/* ---------- アプリ共通の設定（settingsシート key/value） ---------- */
function readSettings_() {
  var settings = {};
  readRows_("settings").forEach(function (row) {
    var key = String(row.key || "").trim();
    if (key) settings[key] = textValue_(row.value);
  });
  return settings;
}
function saveSettings_(payload) {
  var incoming = payload.settings || {};
  var sheet = ensureHeaders_("settings");
  var values = sheet.getDataRange().getValues();
  Object.keys(incoming).forEach(function (key) {
    var value = String(incoming[key] == null ? "" : incoming[key]);
    var found = false;
    for (var i = 1; i < values.length; i++) {
      if (String(values[i][0] || "").trim() === key) {
        writeCell_(sheet, "settings", i + 1, 2, value);
        values[i][1] = value;
        found = true;
        break;
      }
    }
    if (!found) {
      writeRows_(sheet, "settings", sheet.getLastRow() + 1, 1, [[key, value]]);
      values.push([key, value]);
    }
  });
  // 保存した分だけ返す（フロントが既存設定へマージする）。
  // 全件読み直しを避けて応答を速くするため。
  var saved = {};
  Object.keys(incoming).forEach(function (key) {
    saved[key] = String(incoming[key] == null ? "" : incoming[key]);
  });
  return { ok: true, settings: saved };
}

/* ---------- 写真アップロード（Googleドライブ） ---------- */
// アプリで選んで縮小した写真（base64）を、環境ごとのドライブフォルダに保存し、
// 表示用URLを返す。レシピの photoUrl にはこのURLだけが入る。
// 保存したファイルは「リンクを知っている人が閲覧できる」共有設定になる。
function photoFolder_(folderName, isProd) {
  // フォルダIDをスクリプトプロパティに覚えて、毎回の名前検索を避ける。
  var key = isProd ? "PHOTO_FOLDER_ID_PROD" : "PHOTO_FOLDER_ID_DEV";
  var props = PropertiesService.getScriptProperties();
  var folderId = props.getProperty(key) || "";
  if (folderId) {
    try {
      var cached = DriveApp.getFolderById(folderId);
      if (!cached.isTrashed()) return cached;
    } catch (err) {
      // フォルダが消えている場合は下の検索・作成へ進む
    }
  }
  var folders = DriveApp.getFoldersByName(folderName);
  var folder = folders.hasNext()
    ? folders.next()
    : DriveApp.createFolder(folderName);
  props.setProperty(key, folder.getId());
  return folder;
}
function uploadPhoto_(payload) {
  var base64 = String(payload.base64 || "");
  // dataURL形式で来た場合は接頭辞を外す
  var comma = base64.indexOf(",");
  if (base64.indexOf("data:") === 0 && comma >= 0)
    base64 = base64.slice(comma + 1);
  base64 = base64.replace(/\s/g, "");
  if (!base64) throw new Error("写真データがありません");
  // base64文字列の長さで簡易サイズ検証（約6MB相当まで）
  if (base64.length > 8 * 1024 * 1024)
    throw new Error("写真が大きすぎます。もう少し小さい写真を選んでください");
  var mimeType = String(payload.mimeType || "image/jpeg").toLowerCase();
  var extensions = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "image/gif": "gif",
  };
  if (!extensions[mimeType])
    throw new Error("対応していない画像形式です: " + mimeType);
  var bytes;
  try {
    bytes = Utilities.base64Decode(base64);
  } catch (err) {
    throw new Error("写真データを読み取れませんでした");
  }
  if (!bytes || !bytes.length) throw new Error("写真データが空です");
  if (bytes.length > 5 * 1024 * 1024)
    throw new Error("写真が大きすぎます。もう少し小さい写真を選んでください");

  // 環境ごとにフォルダを分ける（開発用と本番用で写真が混ざらないように）
  var isProd = prop_("ENV") === "prod";
  var folderName = isProd
    ? "recipe-book-photos-prod"
    : "recipe-book-photos-dev";
  var folder = photoFolder_(folderName, isProd);

  // フロントが同じuploadIdで再送したら、同じ名前の既存ファイルを再利用する。
  // アップロード自体は成功して応答だけ失われた場合でも重複が増えにくい。
  var uploadId = String(payload.uploadId || "")
    .replace(/[^A-Za-z0-9_-]/g, "")
    .slice(0, 80);
  var fileName = uploadId
    ? "recipe-book-" + uploadId + "." + extensions[mimeType]
    : Utilities.formatDate(new Date(), "Asia/Tokyo", "yyyyMMdd-HHmmss") +
      "-" +
      Utilities.getUuid().slice(0, 8) +
      "." +
      extensions[mimeType];
  if (uploadId) {
    var existingFiles = folder.getFilesByName(fileName);
    if (existingFiles.hasNext()) {
      var existing = existingFiles.next();
      if (
        existing.getSharingAccess() !== DriveApp.Access.ANYONE_WITH_LINK
      ) {
        existing.setSharing(
          DriveApp.Access.ANYONE_WITH_LINK,
          DriveApp.Permission.VIEW,
        );
      }
      var existingId = existing.getId();
      var existingUrl =
        "https://drive.google.com/thumbnail?id=" + existingId + "&sz=w1000";
      return {
        ok: true,
        fileId: existingId,
        url: existingUrl,
        photoUrl: existingUrl,
        reused: true,
      };
    }
  }
  var blob = Utilities.newBlob(bytes, mimeType, fileName);
  var file = folder.createFile(blob);
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  var fileId = file.getId();
  var url = "https://drive.google.com/thumbnail?id=" + fileId + "&sz=w1000";
  return { ok: true, fileId: fileId, url: url, photoUrl: url };
}

/* ---------- レシピURLからタイトル・写真を取得 ---------- */
function fetchMeta_(payload) {
  var url = String(payload.url || "").trim();
  if (!/^https?:\/\//.test(url)) throw new Error("URLの形式が正しくありません");
  var res = UrlFetchApp.fetch(url, {
    muteHttpExceptions: true,
    followRedirects: true,
    headers: { "User-Agent": "Mozilla/5.0 (compatible; RecipeBook/1.0)" },
  });
  var html = res.getContentText() || "";
  function metaContent(property) {
    var patterns = [
      new RegExp(
        "<meta[^>]+property=[\"']" +
          property +
          "[\"'][^>]+content=[\"']([^\"']*)[\"']",
        "i",
      ),
      new RegExp(
        "<meta[^>]+content=[\"']([^\"']*)[\"'][^>]+property=[\"']" +
          property +
          "[\"']",
        "i",
      ),
      new RegExp(
        "<meta[^>]+name=[\"']" +
          property +
          "[\"'][^>]+content=[\"']([^\"']*)[\"']",
        "i",
      ),
    ];
    for (var i = 0; i < patterns.length; i++) {
      var m = html.match(patterns[i]);
      if (m) return decodeHtml_(m[1]);
    }
    return "";
  }
  var title = metaContent("og:title");
  if (!title) {
    var tm = html.match(/<title[^>]*>([^<]*)<\/title>/i);
    if (tm) title = decodeHtml_(tm[1]).trim();
  }
  var image = metaContent("og:image") || metaContent("twitter:image");
  if (image && image.indexOf("//") === 0) image = "https:" + image;
  if (image && image.charAt(0) === "/") {
    var origin = url.match(/^https?:\/\/[^/]+/);
    if (origin) image = origin[0] + image;
  }
  return { ok: true, title: title, image: image };
}
function decodeHtml_(s) {
  return String(s || "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ");
}

/* ---------- shopping-memo連携 ---------- */
function shoppingUrl_() {
  var url = prop_("SHOPPING_GAS_URL");
  if (!url)
    throw new Error("スクリプトプロパティ SHOPPING_GAS_URL が未設定です");
  return url;
}
// shopping-memo側に開発環境が無いため、開発環境（ENV=dev）からの実送信は
// 名前に「テスト」を含むフォルダ宛てだけ許可する（誤送信防止のGAS側ガード）。
// 判定は payload の folderName で行い、渡っていない場合は止める。
function isTestFolderName_(name) {
  return String(name || "").indexOf("テスト") >= 0;
}
function assertShoppingSendAllowed_(folderName) {
  if (prop_("ENV") === "dev" && !isTestFolderName_(folderName)) {
    throw new Error(
      "開発環境では、名前に「テスト」を含むフォルダへだけ実際に送信できます。" +
        "送り先「" +
        (String(folderName || "").trim() || "(フォルダ名なし)") +
        "」は対象外のため、送信を止めました。",
    );
  }
}
function shoppingCacheKey_(kind) {
  // URL自体はキーに残さず、ダイジェストだけ使う
  var digest = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    shoppingUrl_(),
    Utilities.Charset.UTF_8,
  );
  var hex = digest
    .map(function (b) {
      var v = b < 0 ? b + 256 : b;
      return ("0" + v.toString(16)).slice(-2);
    })
    .join("");
  return "shopping-" + kind + ":" + hex;
}
function shoppingGet_(useCache) {
  var cache = null;
  var cacheKey = "";
  if (useCache) {
    try {
      cache = CacheService.getScriptCache();
      cacheKey = shoppingCacheKey_("data");
      var cached = cache.get(cacheKey);
      if (cached) return JSON.parse(cached);
    } catch (err) {
      cache = null;
    }
  }
  var res = UrlFetchApp.fetch(shoppingUrl_(), { muteHttpExceptions: true });
  var text = res.getContentText();
  var data = JSON.parse(text);
  if (data && data.error)
    throw new Error("shopping-memo側エラー: " + data.error);
  if (cache && text.length < 90000) {
    try {
      cache.put(cacheKey, text, 30);
    } catch (err) {}
  }
  return data;
}
function clearShoppingCache_() {
  try {
    CacheService.getScriptCache().remove(shoppingCacheKey_("data"));
  } catch (err) {}
}
function shoppingRequest_(action, payload) {
  // shopping-memo側フロントの既定ownerIdに合わせる（プロパティで上書き可）
  var ownerId = prop_("SHOPPING_OWNER_ID") || "owner_main";
  var body = payload || {};
  if (!body.ownerId) body.ownerId = ownerId;
  return {
    url: shoppingUrl_(),
    method: "post",
    contentType: "text/plain;charset=utf-8",
    payload: JSON.stringify({ action: action, payload: body }),
    muteHttpExceptions: true,
  };
}
function parseShoppingResponse_(res) {
  var status = res.getResponseCode();
  var text = res.getContentText();
  var data;
  try {
    data = JSON.parse(text);
  } catch (err) {
    throw new Error(
      "shopping-memo側の応答を読み取れませんでした（HTTP " + status + "）",
    );
  }
  if (status < 200 || status >= 300)
    throw new Error("shopping-memo側エラー（HTTP " + status + "）");
  if (data && data.error)
    throw new Error("shopping-memo側エラー: " + data.error);
  // error欄が無くても ok:false / success:false は失敗として扱う
  // （成功扱いにすると、送れていないのに「送信しました」と出てしまう）。
  if (data && (data.ok === false || data.success === false))
    throw new Error(
      "shopping-memo側エラー: " +
        (data.message || data.reason || "送信できませんでした"),
    );
  return data;
}
function shoppingPost_(action, payload) {
  var request = shoppingRequest_(action, payload);
  var res = UrlFetchApp.fetch(request.url, request);
  return parseShoppingResponse_(res);
}
// 複数材料を1件ずつ順番に送ると、材料数×2回の往復で非常に遅くなる。
// UrlFetchApp.fetchAllで小さな束（3件ずつ）に分けて並列送信する。
// 全件同時ではなく束に分けるのは、shopping-memo側シートへの同時書き込みを
// 抑えつつ往復回数を減らすため。戻り値は入力順の {data} / {error} 配列。
function shoppingPostAll_(requests) {
  var results = [];
  var batchSize = 3;
  for (var i = 0; i < requests.length; i += batchSize) {
    var batch = requests.slice(i, i + batchSize).map(function (r) {
      return shoppingRequest_(r.action, r.payload);
    });
    var responses = UrlFetchApp.fetchAll(batch);
    responses.forEach(function (res) {
      try {
        results.push({ data: parseShoppingResponse_(res) });
      } catch (err) {
        results.push({ error: String((err && err.message) || err) });
      }
    });
  }
  return results;
}

function shoppingFolders_() {
  var data = shoppingGet_(true);
  var folders = (data.folders || [])
    .map(function (f) {
      return {
        folderId: String(f.folderId || f.id || ""),
        name: String(f.name || f.title || ""),
        parentId: String(f.parentId || ""),
      };
    })
    .filter(function (f) {
      return f.folderId && f.name;
    });
  return { ok: true, folders: folders };
}

// shopping-memoは「フォルダ > メモ（買い物カード1枚）> アイテム」の構造で、
// 一覧カードの名前と重要度はメモ内の先頭アイテムで決まる（shopping-memo側
// js/memo-list.js の renderMemoCardsHtml_、js/create.js の直接メモ作成が
// 「メモ名＝アイテム名、アイテム1件」で作っている）。
// そのため材料は1件ごとにメモを作り、レシピ名と区分はメモ欄（note / memo）
// に入れる。アイテム名に【必須】等の区分は付けない。
function shoppingItemName_(item) {
  if (item.name) {
    return item.amount ? item.name + " " + item.amount : String(item.name);
  }
  // 旧形式（itemNameのみ）の場合は区分プレフィックスを外して使う
  return String(item.itemName || "").replace(/^【[^】]*】/, "");
}
function shoppingKindText_(item) {
  if (item.memo) return String(item.memo);
  if (item.kind === "sub")
    return item.subForName ? item.subForName + "の代替" : "代替材料";
  if (item.kind === "plus") return "＋α材料";
  if (item.kind === "main") return "必須材料";
  return "";
}
function shoppingPriority_(item) {
  var p = String((item && item.priority) || "").trim();
  if (p === "高" || p === "中" || p === "低") return p;
  if (item && item.kind === "sub") return "中";
  if (item && item.kind === "plus") return "低";
  return "高";
}
// 材料ごとのメモ＋アイテムを作る。メモ名＝アイテム名（shopping-memoの
// 直接メモと同じ形）。createMemoを束で並列送信し、返ったメモIDで
// saveShoppingItemも束で並列送信する。すべての応答が返るまで待つため、
// この関数が戻った時点でshopping-memo側シートへの書き込みは終わっている
// （途中で失敗した材料がある場合は、その旨をエラーで返す）。
function createShoppingMemoItems_(folderId, entries) {
  var memoResults = shoppingPostAll_(
    entries.map(function (entry) {
      return {
        action: "createMemo",
        payload: {
          folderId: folderId,
          title: entry.itemName,
          note: entry.note || "",
        },
      };
    }),
  );
  var usedMemoIds = {};
  var memoIds = memoResults.map(function (result, idx) {
    if (result.error) return "";
    var memoRes = result.data || {};
    var memoId =
      memoRes.createdMemoId || (memoRes.memo && memoRes.memo.memoId) || "";
    if (!memoId && memoRes.memos) {
      var created = memoRes.memos.filter(function (m) {
        return (
          String(m.folderId || "") === String(folderId) &&
          String(m.title || "") === entries[idx].itemName &&
          !usedMemoIds[String(m.memoId || "")]
        );
      });
      if (created.length) memoId = created[created.length - 1].memoId;
    }
    if (memoId) usedMemoIds[String(memoId)] = true;
    return memoId ? String(memoId) : "";
  });

  var itemRequests = [];
  var itemEntryIndexes = [];
  memoIds.forEach(function (memoId, idx) {
    if (!memoId) return;
    itemEntryIndexes.push(idx);
    itemRequests.push({
      action: "saveShoppingItem",
      payload: {
        memoId: memoId,
        itemName: entries[idx].itemName,
        priority: entries[idx].priority,
        buyPlace: "",
        dueDate: "",
        productUrl: "",
        memo: entries[idx].memoText || "",
      },
    });
  });
  var itemResults = shoppingPostAll_(itemRequests);
  var itemErrorByIndex = {};
  itemResults.forEach(function (result, i) {
    var entryIndex = itemEntryIndexes[i];
    if (result.error) {
      itemErrorByIndex[entryIndex] = result.error;
      return;
    }
    // 応答にアイテム一覧が含まれる場合は、保存されたアイテムが
    // 実際にあるかまで確認する（無いのに成功扱いにしない）。
    var data = result.data || {};
    if (Array.isArray(data.items)) {
      var saved = data.items.some(function (item) {
        return (
          String(item.memoId || "") === String(memoIds[entryIndex]) &&
          String(item.itemName || item.name || "") ===
            entries[entryIndex].itemName
        );
      });
      if (!saved && !data.createdItemId && !(data.item && data.item.itemId))
        itemErrorByIndex[entryIndex] =
          "shopping-memo側に保存されたアイテムが確認できませんでした";
    }
  });

  var errors = [];
  entries.forEach(function (entry, idx) {
    if (memoResults[idx].error)
      errors.push(entry.itemName + ": " + memoResults[idx].error);
    else if (!memoIds[idx])
      errors.push(entry.itemName + ": shopping-memoのメモIDが取得できませんでした");
    else if (itemErrorByIndex[idx])
      errors.push(entry.itemName + ": " + itemErrorByIndex[idx]);
  });
  clearShoppingCache_();
  if (errors.length)
    throw new Error(
      "一部の材料を送信できませんでした（" +
        errors.length +
        "/" +
        entries.length +
        "件）。" +
        errors.join(" / "),
    );
  return memoIds;
}
function createShoppingMemoItem_(folderId, itemName, note, priority, memoText) {
  return createShoppingMemoItems_(folderId, [
    {
      itemName: itemName,
      note: note,
      priority: priority,
      memoText: memoText,
    },
  ])[0];
}

function sendToShopping_(payload) {
  // 必須→代替→＋αの順に揃える（同区分内は元の順序を保つ）
  var kindOrder = { main: 0, sub: 1, plus: 2 };
  var items = (payload.items || [])
    .map(function (item, i) {
      return { item: item, i: i };
    })
    .sort(function (a, b) {
      var oa = kindOrder[a.item.kind];
      var ob = kindOrder[b.item.kind];
      return (oa == null ? 0 : oa) - (ob == null ? 0 : ob) || a.i - b.i;
    })
    .map(function (x) {
      return x.item;
    });
  if (!payload.folderId) throw new Error("送り先フォルダが選ばれていません");
  if (!items.length) throw new Error("送る材料がありません");
  var title = String(payload.title || "レシピ").trim();

  // 開発環境ではテストフォルダ宛てだけ実送信を許可する（二重ガードのGAS側）
  assertShoppingSendAllowed_(payload.folderName);

  var memoIds = createShoppingMemoItems_(
    payload.folderId,
    items.map(function (item) {
      var kindText = shoppingKindText_(item);
      var note = "レシピ：" + title + (kindText ? "／" + kindText : "");
      return {
        itemName: shoppingItemName_(item),
        note: note,
        priority: shoppingPriority_(item),
        memoText: note,
      };
    }),
  );
  return { ok: true, memoIds: memoIds, itemCount: items.length };
}

/* ---------- 常備食品「なくなりそう」の補充送信 ---------- */
// 補充先フォルダへ、表示名そのままのメモ＋アイテムを1件作る（重要度：高）。
// 重複判定はしない（毎回そのまま送る）。
// 「十分」に戻したときにメモ側のアイテムを消す処理は無い（買い物メモ側でチェックする運用）。
function sendPantryLow_(payload) {
  var name = String(payload.name || "").trim();
  if (!name) throw new Error("材料名がありません");
  var settings = readSettings_();
  var folderId = String(payload.folderId || settings.pantryFolderId || "");
  var folderName = String(payload.folderName || settings.pantryFolderName || "");
  if (!folderId)
    throw new Error(
      "常備食品の基本の補充先（デフォルト）が未設定です。設定画面で選んでください（基本は「スーパー」で、ほかのフォルダも選べます）",
    );
  var note = "常備食品の補充";

  // 開発環境ではテストフォルダ宛てだけ実送信を許可する（二重ガードのGAS側）。
  // 判定は payload の folderName で行う（設定値へのフォールバックでは判定しない）。
  assertShoppingSendAllowed_(payload.folderName);

  var memoId = createShoppingMemoItem_(folderId, name, note, "高", note);
  return {
    ok: true,
    memoId: memoId,
    title: name,
    folderId: folderId,
    folderName: folderName,
    itemName: name,
    priority: "高",
  };
}
