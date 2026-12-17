const fs = require("fs");
const path = require("path");
const cheerio = require("cheerio");

// ========================================
// 設定
// ========================================

const ROOT_DIR = path.join(__dirname, "..");

const INPUT_FILE = path.join(
  ROOT_DIR,
  "data",
  "selected-news.json"
);

const OUTPUT_FILE = path.join(
  ROOT_DIR,
  "data",
  "enriched-news.json"
);

const TIMEOUT = 15000;
const MAX_CONTENT_LENGTH = 12000;

// ========================================
// HTMLから記事本文を抽出
// ========================================

function extractArticle(html) {

  const $ = cheerio.load(html);

  // 不要な要素を削除
  $(
    "script, style, nav, footer, header, aside, " +
    "iframe, form, noscript, .advertisement, " +
    ".sidebar, .related-posts, .comments"
  ).remove();

  // 記事本文の候補
  const selectors = [
    "article",
    "main article",
    ".entry-content",
    ".post-content",
    ".article-content",
    "main"
  ];

  let content = "";

  for (const selector of selectors) {

    const element = $(selector).first();

    if (element.length) {

      const text = element.text().trim();

      if (text.length > content.length) {
        content = text;
      }

    }

  }

  // 本文が見つからなければ取得失敗
  if (!content || content.length < 100) {
    return null;
  }

  // 空白・改行を整理
  content = content
    .replace(/\r/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n/g, "\n\n")
    .trim();

  return content.slice(0, MAX_CONTENT_LENGTH);
}

// ========================================
// URLからHTML取得
// ========================================

async function fetchArticle(url) {

  const controller = new AbortController();

  const timer = setTimeout(() => {
    controller.abort();
  }, TIMEOUT);

  try {

    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        "User-Agent": "QiitaAutoWriter/1.0",
        "Accept": "text/html"
      }
    });

    if (!response.ok) {
      throw new Error(
        `HTTP ${response.status}`
      );
    }

    const contentType =
      response.headers.get("content-type") || "";

    if (!contentType.includes("text/html")) {
      throw new Error(
        "HTML形式ではありません"
      );
    }

    const html = await response.text();

    return extractArticle(html);

  } finally {

    clearTimeout(timer);

  }
}

// ========================================
// メイン処理
// ========================================

async function main() {

  console.log("================================");
  console.log("公式ニュース記事本文取得 開始");
  console.log("================================");

  if (!fs.existsSync(INPUT_FILE)) {
    throw new Error(
      "selected-news.jsonが見つかりません"
    );
  }

  // 選定済みニュースを読み込む
  const news = JSON.parse(
    fs.readFileSync(INPUT_FILE, "utf8")
  );

  if (!Array.isArray(news)) {
    throw new Error(
      "ニュースデータの形式が不正です"
    );
  }

  console.log(`対象ニュース: ${news.length}件`);

  const enrichedNews = [];

  for (const article of news) {

    console.log("");
    console.log(`取得中: ${article.title}`);

    let content = null;
    let status = "failed";

    try {

      content = await fetchArticle(article.url);

      if (content) {

        status = "success";

        console.log(
          `本文取得成功: ${content.length}文字`
        );

      } else {

        console.log(
          "本文を抽出できませんでした"
        );

      }

    } catch (error) {

      console.error(
        "本文取得失敗:",
        error.message
      );

    }

    // 取得結果を保存
    enrichedNews.push({
      ...article,

      content: content || article.summary || "",

      fetchStatus: status,

      fetchedAt: new Date().toISOString()
    });

  }

  // JSON保存
  fs.mkdirSync(
    path.dirname(OUTPUT_FILE),
    { recursive: true }
  );

  fs.writeFileSync(
    OUTPUT_FILE,
    JSON.stringify(enrichedNews, null, 2),
    "utf8"
  );

  const successCount = enrichedNews.filter(
    item => item.fetchStatus === "success"
  ).length;

  console.log("");
  console.log("================================");
  console.log("記事本文取得 完了");
  console.log("================================");

  console.log(
    `成功: ${successCount}/${news.length}件`
  );

  console.log(
    `保存先: ${OUTPUT_FILE}`
  );

}

main().catch(error => {

  console.error(
    "処理エラー:",
    error.message
  );

  process.exitCode = 1;

});
