require("dotenv").config();

const axios = require("axios");
const fs = require("fs");
const path = require("path");

// ========================================
// 設定
// ========================================

const ROOT_DIR = path.join(__dirname, "..");
const DRAFTS_DIR = path.join(ROOT_DIR, "drafts");

const QIITA_API_URL = "https://qiita.com/api/v2/items";

// ========================================
// 最新のMarkdownファイルを取得
// ========================================

function getLatestMarkdownFile() {

  if (!fs.existsSync(DRAFTS_DIR)) {
    throw new Error("draftsフォルダが存在しません");
  }

  const files = fs.readdirSync(DRAFTS_DIR)
    .filter(file => file.endsWith(".md"))
    .map(file => ({
      name: file,
      path: path.join(DRAFTS_DIR, file),
      modified: fs.statSync(
        path.join(DRAFTS_DIR, file)
      ).mtimeMs
    }))
    .sort((a, b) => b.modified - a.modified);

  if (files.length === 0) {
    throw new Error("Markdown記事が見つかりません");
  }

  return files[0];
}

// ========================================
// タイトル抽出
// ========================================

function extractTitle(markdown) {

  const match = markdown.match(/^#\s+(.+)$/m);

  if (!match) {
    throw new Error(
      "Markdownにタイトル（# タイトル）がありません"
    );
  }

  return match[1].trim();
}

// ========================================
// Qiitaへ限定共有投稿
// ========================================

async function publishToQiita(title, body) {

  const token = process.env.QIITA_TOKEN;

  if (!token) {
    throw new Error("QIITA_TOKENが設定されていません");
  }

  const response = await axios.post(
    QIITA_API_URL,
    {
      title: title,
      body: body,

      tags: [
        { name: "Qiita" },
        { name: "CSharp" },
        { name: "Azure" },
        { name: "生成AI" }
      ],

      // 必ず限定共有で投稿
      private: true
    },
    {
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json"
      },
      timeout: 30000
    }
  );

  if (response.data.private !== true) {
    throw new Error(
      "投稿結果が限定共有ではありません。Qiitaの公開状態を直ちに確認してください"
    );
  }

  return response.data;
}

// ========================================
// メイン処理
// ========================================

async function main() {

  console.log("================================");
  console.log("Qiita限定共有投稿 開始");
  console.log("================================");

  // ① Markdown取得
  const file = getLatestMarkdownFile();

  console.log(`対象ファイル: ${file.name}`);

  // ② 本文取得
  const markdown = fs.readFileSync(
    file.path,
    "utf8"
  );

  if (!markdown.trim()) {
    throw new Error("Markdownファイルが空です");
  }

  // ③ タイトル取得
  const title = extractTitle(markdown);

  console.log(`記事タイトル: ${title}`);

  // ④ Qiita投稿
  console.log("Qiitaへ限定共有投稿しています...");

  const result = await publishToQiita(
    title,
    markdown
  );

  // ⑤ 結果表示
  console.log("================================");
  console.log("限定共有記事の投稿が完了しました！");
  console.log(`記事ID: ${result.id}`);
  console.log(`記事URL: ${result.url}`);
  console.log("公開状態: 限定共有");
  console.log("================================");

}

main().catch(error => {

  console.error("投稿エラー:", error.message);

  if (error.response) {
    console.error(
      "HTTPステータス:",
      error.response.status
    );

    console.error(
      "Qiita APIエラー:",
      JSON.stringify(error.response.data, null, 2)
    );
  }

  process.exitCode = 1;
});