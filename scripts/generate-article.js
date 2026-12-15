require("dotenv").config();

const OpenAI = require("openai");
const fs = require("fs");
const path = require("path");

// ========================================
// 設定
// ========================================

const client = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY
});

const ROOT_DIR = path.join(__dirname, "..");

const MODEL = "gpt-4.1-mini";

// ========================================
// ファイル読み込み
// ========================================

function readFile(filePath) {
  return fs.readFileSync(
    path.join(ROOT_DIR, filePath),
    "utf8"
  );
}

// ========================================
// AIによるニュース要約
// ========================================

async function summarizeNews(news) {

  console.log("ニュースの要約を開始します...");

  const prompt = readFile(
    "prompts/summarize.md"
  );

  const response = await client.responses.create({
    model: MODEL,

    instructions: prompt,

    input: `
以下のITニュースを日本語で要約してください。

${JSON.stringify(news, null, 2)}

注意事項：
- 各ニュースの重要ポイントを整理
- 業務システム開発への影響を説明
- 事実と推測を区別
- 参考URLを保持
- 情報が不足する場合は推測で補完しない
`
  });

  const summary = response.output_text;

  if (!summary) {
    throw new Error("ニュース要約に失敗しました");
  }

  console.log("ニュース要約が完了しました");

  return summary;
}

// ========================================
// Qiita記事生成
// ========================================

async function generateArticle(summary) {

  console.log("Qiita記事を生成しています...");

  const prompt = readFile(
    "prompts/article.md"
  );

  const response = await client.responses.create({
    model: MODEL,

    instructions: prompt,

    input: `
以下のニュース要約をもとに、
Qiita向けのMarkdown記事を作成してください。

${summary}

記事作成条件：

1. タイトルを付ける
2. ニュースの概要を説明
3. 技術的な変更点を整理
4. 業務システム開発への影響を説明
5. 実務での注意点を記載
6. 参考資料URLを記載

重要：
- Markdown形式で出力
- 1500〜2500文字程度
- 読者はITエンジニア
- 未確認情報を断定しない
- 実際に検証していない内容を検証済みと書かない
- 執筆者本人の体験談を創作しない
- Markdown本文のみ出力する
`
  });

  let article = response.output_text;

// 先頭・末尾の余分な空白を削除
article = article.trim();

// Markdownコードブロックを除去
article = article
  .replace(/^```(?:markdown|md)?[ \t]*\r?\n/i, "")
  .replace(/\r?\*```[ \t]*$/, "")
  .trim();

  if (!article) {
    throw new Error("記事生成に失敗しました");
  }

  console.log("Qiita記事生成が完了しました");

  return article;
}

// ========================================
// Markdownファイル保存
// ========================================

function saveArticle(article) {

  const draftsDir = path.join(
    ROOT_DIR,
    "drafts"
  );

  fs.mkdirSync(draftsDir, {
    recursive: true
  });

  const date = new Date().toLocaleDateString(
    "sv-SE",
    {
      timeZone: "Asia/Tokyo"
    }
  );

  const fileName = `${date}-weekly.md`;

  const outputPath = path.join(
    draftsDir,
    fileName
  );

  fs.writeFileSync(
    outputPath,
    article,
    "utf8"
  );

  console.log("記事を保存しました！");
  console.log(`保存先: ${outputPath}`);
}

// ========================================
// メイン処理
// ========================================

async function main() {

  console.log("================================");
  console.log("Qiita記事自動生成 開始");
  console.log("================================");

  if (!process.env.OPENAI_API_KEY) {
    throw new Error(
      "OPENAI_API_KEYが設定されていません"
    );
  }

  // ① 選定済みニュース取得
  const news = JSON.parse(
    readFile("data/selected-news.json")
  );

  if (!Array.isArray(news) || news.length === 0) {
    throw new Error(
      "選定済みニュースがありません"
    );
  }

  console.log(`ニュース取得件数: ${news.length}件`);

  // ② ニュース要約
  const summary = await summarizeNews(news);

  // ③ Qiita記事生成
  const article = await generateArticle(summary);

  // ④ Markdown保存
  saveArticle(article);

  console.log("================================");
  console.log("すべての処理が完了しました！");
  console.log("================================");
}

// ========================================
// 実行
// ========================================

main().catch(error => {

  console.error(
    "エラーが発生しました:",
    error.message
  );

  process.exitCode = 1;
});