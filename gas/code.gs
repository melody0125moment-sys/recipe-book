/**
 * Recipe Book GAS（完全版1ファイル）
 *
 * 使い方:
 * 1. スプレッドシートを開き、拡張機能 > Apps Script を開く
 * 2. このファイルの内容を丸ごと貼り付ける（既存コードは全て消してから）
 * 3. 関数 setupSheets を1回実行して、シートと見出し・別名初期データを作る
 * 4. プロジェクトの設定 > スクリプトプロパティに以下を設定する
 *    - ENV : 開発用は "dev"、本番用は "prod"
 *    - SHOPPING_GAS_URL : shopping-memo の GAS WebアプリURL（本番用のみでOK）
 *    - SHOPPING_OWNER_ID : shopping-memo 側で必要な場合のみ（任意）
 * 5. デプロイ > 新しいデプロイ > ウェブアプリ
 *    （実行ユーザー: 自分 / アクセスできるユーザー: 全員）
 * 6. 発行されたURLを、アプリの設定画面に貼る（開発用・本番用を間違えないこと）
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
  ],
  ingredients: ["id", "recipeId", "kind", "name", "amount", "subForId", "sort"],
  aliases: ["canonical", "aliases"],
  plans: [
    "id",
    "recipeId",
    "date",
    "status",
    "memo",
    // meal（朝/ブランチ/昼/夜）は既存シートのデータがずれないよう末尾に追加する。
    // 既存シートでも setupSheets を再実行すれば見出しの末尾に足される。
    "meal",
  ],
  pantry: ["name", "createdAt"],
};

// 別名表の初期データ（アプリ側 SEED_ALIASES と同じ内容）
var SEED_ALIASES = [
  ["ねぎ", "葱,ネギ,青ねぎ,青葱,小ねぎ,万能ねぎ"],
  ["長ねぎ", "長葱,白ねぎ,白葱"],
  ["玉ねぎ", "玉葱,たまねぎ,タマネギ,オニオン"],
  ["にんじん", "人参,ニンジン,キャロット"],
  ["じゃがいも", "馬鈴薯,ジャガイモ,ポテト"],
  ["さつまいも", "薩摩芋,サツマイモ"],
  ["たまご", "鶏卵,卵,玉子,タマゴ"],
  ["鶏もも肉", "鶏モモ肉,とりもも肉,チキンもも"],
  ["鶏むね肉", "鶏ムネ肉,鶏胸肉,とりむね肉"],
  ["豚バラ肉", "豚ばら肉,豚バラ"],
  ["ひき肉", "挽き肉,ミンチ,合いびき肉,合挽き肉"],
  ["しょうゆ", "醤油,しょう油,ショウユ"],
  ["みりん", "味醂,ミリン"],
  ["砂糖", "さとう,サトウ,上白糖,グラニュー糖"],
  ["塩", "しお,食塩"],
  ["にんにく", "大蒜,ニンニク,ガーリック"],
  ["しょうが", "生姜,ショウガ,ジンジャー"],
  ["きゅうり", "胡瓜,キュウリ"],
  ["なす", "茄子,ナス"],
  ["ピーマン", "ぴーまん"],
  ["トマト", "とまと"],
  ["キャベツ", "きゃべつ,甘藍"],
  ["レタス", "れたす"],
  ["ほうれん草", "ほうれんそう,ホウレンソウ"],
  ["もやし", "モヤシ"],
  ["豆腐", "とうふ,トウフ"],
  ["牛乳", "ぎゅうにゅう,ミルク"],
  ["バター", "ばたー"],
  ["チーズ", "ちーず"],
  ["小麦粉", "こむぎこ,薄力粉"],
  ["片栗粉", "かたくりこ"],
  ["ごま油", "胡麻油,ゴマ油"],
  ["サラダ油", "植物油"],
  ["お米", "米,こめ,ごはん,白米"],
  ["味噌", "みそ,ミソ"],
  ["だし", "出汁,ダシ,和風だし"],
  ["カレールー", "カレールウ"],
  ["えび", "海老,エビ,シュリンプ"],
  ["いか", "烏賊,イカ"],
  ["鮭", "さけ,シャケ,サーモン"],
  ["さば", "鯖,サバ"],
  ["きのこ", "キノコ,茸"],
  ["しめじ", "シメジ"],
  ["えのき", "榎,エノキ"],
  ["しいたけ", "椎茸,シイタケ"],
  ["ブロッコリー", "ぶろっこりー"],
  ["アボカド", "あぼかど"],
  ["レモン", "れもん,檸檬"],
];

/* ---------- セットアップ ---------- */
function setupSheets() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  Object.keys(SHEETS).forEach(function (name) {
    var sheet = ss.getSheetByName(name) || ss.insertSheet(name);
    var headers = SHEETS[name];
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.setFrozenRows(1);
  });
  var aliasSheet = ss.getSheetByName("aliases");
  if (aliasSheet.getLastRow() < 2) {
    aliasSheet.getRange(2, 1, SEED_ALIASES.length, 2).setValues(SEED_ALIASES);
  }
  return "セットアップ完了";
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
  var pantrySheet = sheet_("pantry");
  if (pantrySheet.getLastRow() < 2) {
    ["塩", "砂糖", "しょうゆ", "みりん", "お米", "たまご"].forEach(function (name) {
      pantrySheet.appendRow([name, today]);
    });
  }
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
          withLock_(function () {
            return saveRecipe_(payload);
          }),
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
          }),
        );
      case "deletePantry":
        return json_(
          withLock_(function () {
            return deletePantry_(payload);
          }),
        );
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
function withLock_(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}
function prop_(key) {
  return PropertiesService.getScriptProperties().getProperty(key) || "";
}

/* ---------- シート読み書き ---------- */
function sheet_(name) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(name);
  if (!sheet) {
    setupSheets();
    sheet = ss.getSheetByName(name);
  }
  return sheet;
}
function readRows_(name) {
  var sheet = sheet_(name);
  var values = sheet.getDataRange().getValues();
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
  var values = sheet.getDataRange().getValues();
  for (var i = 1; i < values.length; i++) {
    if (String(values[i][0]) === String(id)) {
      sheet.getRange(i + 1, 1, 1, rowValues.length).setValues([rowValues]);
      return;
    }
  }
  sheet.appendRow(rowValues);
}
function deleteRowsWhere_(name, columnIndex, value) {
  var sheet = sheet_(name);
  var values = sheet.getDataRange().getValues();
  for (var i = values.length - 1; i >= 1; i--) {
    if (String(values[i][columnIndex]) === String(value))
      sheet.deleteRow(i + 1);
  }
}

/* ---------- レシピ ---------- */
function listAll_() {
  var ingredients = readRows_("ingredients");
  var byRecipe = {};
  ingredients
    .sort(function (a, b) {
      return Number(a.sort || 0) - Number(b.sort || 0);
    })
    .forEach(function (ing) {
      (byRecipe[ing.recipeId] = byRecipe[ing.recipeId] || []).push({
        id: String(ing.id),
        kind: String(ing.kind),
        name: String(ing.name),
        amount: String(ing.amount || ""),
        subForId: String(ing.subForId || ""),
      });
    });
  var recipes = readRows_("recipes").map(function (r) {
    return {
      id: String(r.id),
      title: String(r.title),
      url: String(r.url || ""),
      photoUrl: String(r.photoUrl || ""),
      type: String(r.type || "その他"),
      tags: String(r.tags || "")
        .split(",")
        .map(function (t) {
          return t.trim();
        })
        .filter(Boolean),
      timeMin: r.timeMin === "" ? "" : Number(r.timeMin),
      memo: String(r.memo || ""),
      author: String(r.author || ""),
      servings: Number(r.servings) > 0 ? Number(r.servings) : 2,
      createdAt: dateStr_(r.createdAt),
      ingredients: byRecipe[r.id] || [],
    };
  });
  var plans = readRows_("plans").map(function (p) {
    return {
      id: String(p.id),
      recipeId: String(p.recipeId),
      date: dateStr_(p.date),
      status: String(p.status),
      memo: String(p.memo || ""),
      meal: String(p.meal || ""),
    };
  });
  var pantry = readRows_("pantry")
    .map(function (row) {
      return {
        name: String(row.name || ""),
        createdAt: dateStr_(row.createdAt),
      };
    })
    .filter(function (row) {
      return row.name;
    });
  var aliases = readRows_("aliases")
    .map(function (a) {
      return {
        canonical: String(a.canonical),
        aliases: String(a.aliases || "")
          .split(",")
          .map(function (t) {
            return t.trim();
          })
          .filter(Boolean),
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
    pantry: pantry,
  };
}

function saveRecipe_(payload) {
  var r = payload.recipe || {};
  if (!r.title) throw new Error("タイトルがありません");
  var id = r.id || Utilities.getUuid();
  var today = Utilities.formatDate(new Date(), "Asia/Tokyo", "yyyy-MM-dd");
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
  ]);
  deleteRowsWhere_("ingredients", 1, id); // recipeId列
  var sheet = sheet_("ingredients");
  (r.ingredients || []).forEach(function (ing, idx) {
    sheet.appendRow([
      ing.id || Utilities.getUuid(),
      id,
      ing.kind || "main",
      ing.name || "",
      ing.amount || "",
      ing.subForId || "",
      idx,
    ]);
  });
  return { ok: true, id: id };
}

function deleteRecipe_(payload) {
  var id = payload.id;
  if (!id) throw new Error("idがありません");
  deleteRowsWhere_("recipes", 0, id);
  deleteRowsWhere_("ingredients", 1, id);
  deleteRowsWhere_("plans", 1, id);
  return { ok: true };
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
  return { ok: true };
}

/* ---------- 常備材料 ---------- */
function savePantry_(payload) {
  var name = String(payload.name || "").trim();
  if (!name) throw new Error("材料名がありません");
  var exists = readRows_("pantry").some(function (row) {
    return String(row.name || "").trim() === name;
  });
  if (!exists) {
    var today = Utilities.formatDate(new Date(), "Asia/Tokyo", "yyyy-MM-dd");
    sheet_("pantry").appendRow([name, today]);
  }
  return { ok: true, name: name, duplicate: exists };
}
function deletePantry_(payload) {
  var name = String(payload.name || "").trim();
  if (!name) throw new Error("材料名がありません");
  deleteRowsWhere_("pantry", 0, name);
  return { ok: true };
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
function shoppingGet_() {
  var res = UrlFetchApp.fetch(shoppingUrl_(), { muteHttpExceptions: true });
  var data = JSON.parse(res.getContentText());
  if (data && data.error)
    throw new Error("shopping-memo側エラー: " + data.error);
  return data;
}
function shoppingPost_(action, payload) {
  var ownerId = prop_("SHOPPING_OWNER_ID");
  if (ownerId && payload && !payload.ownerId) payload.ownerId = ownerId;
  var res = UrlFetchApp.fetch(shoppingUrl_(), {
    method: "post",
    contentType: "text/plain;charset=utf-8",
    payload: JSON.stringify({ action: action, payload: payload || {} }),
    muteHttpExceptions: true,
  });
  var data = JSON.parse(res.getContentText());
  if (data && data.error)
    throw new Error("shopping-memo側エラー: " + data.error);
  return data;
}

function shoppingFolders_() {
  var data = shoppingGet_();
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

function sendToShopping_(payload) {
  var items = payload.items || [];
  if (!payload.folderId) throw new Error("送り先フォルダが選ばれていません");
  if (!items.length) throw new Error("送る材料がありません");
  var title = String(payload.title || "レシピ").trim();

  // 開発環境では実送信しない（二重ガードのGAS側）
  if (prop_("ENV") === "dev") {
    return { ok: true, preview: true, title: title, itemCount: items.length };
  }

  // 同名メモの重複チェック
  if (!payload.force) {
    var data = shoppingGet_();
    var exists = (data.memos || []).some(function (m) {
      return (
        String(m.folderId || "") === String(payload.folderId) &&
        String(m.title || "") === title
      );
    });
    if (exists) return { ok: false, duplicate: true, title: title };
  }

  var memoRes = shoppingPost_("createMemo", {
    folderId: payload.folderId,
    title: title,
    note: payload.note || "",
  });
  var memoId =
    memoRes.createdMemoId || (memoRes.memo && memoRes.memo.memoId) || "";
  if (!memoId && memoRes.memos) {
    var created = memoRes.memos.filter(function (m) {
      return (
        String(m.folderId || "") === String(payload.folderId) &&
        String(m.title || "") === title
      );
    });
    if (created.length) memoId = created[created.length - 1].memoId;
  }
  if (!memoId) throw new Error("shopping-memoのメモIDが取得できませんでした");

  items.forEach(function (item) {
    shoppingPost_("saveShoppingItem", {
      memoId: memoId,
      itemName: String(item.itemName || ""),
      priority: "中",
      buyPlace: "",
      dueDate: "",
      productUrl: "",
      memo: String(item.memo || ""),
    });
  });
  return { ok: true, memoId: memoId, itemCount: items.length };
}
