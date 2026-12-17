require("dotenv").config();

const OpenAI = require("openai");
const fs = require("fs");
const path = require("path");

// ========================================
// 設定
// ========================================

const ROOT_DIR = path.resolve(__dirname, "..");

const INPUT_FILE = path.join(
  ROOT_DIR,
  "data",
  "fact-checked-news.json"
);

const DRAFTS_DIR = path.join(ROOT_DIR, "drafts");

const MODEL = "gpt-4.1-mini";

// ========================================
// ファイル読み込み
// ========================================

function readFile(relativePath) {
  return fs.readFileSync(
    path.join(ROOT_DIR, relativePath),
    "utf8"
  );
}

// ========================================
// VERIFIED情報の抽出
// ========================================

function loadVerifiedNews() {
  if (!fs.existsSync(INPUT_FILE)) {
    throw new Error(
      "fact-checked-news.json が見つかりません"
    );
  }

  const data = JSON.parse(
    fs.readFileSync(INPUT_FILE, "utf8")
  );

  if (!Array.isArray(data)) {
    throw new Error("ニュースデータの形式が不正です");
  }

  const verifiedNews = [];

  for (const article of data) {
    // 取得に失敗した記事は除外
    if (
      article.fetchStatus !== "success" ||
      typeof article.content !== "string"
    ) {
      continue;
    }

    const claims = Array.isArray(article.verifiedClaims)
      ? article.verifiedClaims
      : [];

    const verifiedClaims = claims
      .filter((claim) => {
        if (claim.status !== "VERIFIED") {
          return false;
        }

        if (typeof claim.claim !== "string") {
          return false;
        }

        if (typeof claim.evidence !== "string") {
          return false;
        }

        const evidence = claim.evidence.trim();

        return (
          evidence.length > 0 &&
          article.content.includes(evidence)
        );
      })
      .map((claim) => ({
        claim: claim.claim,
        evidence: claim.evidence,
        reason: claim.reason || ""
      }));

    if (verifiedClaims.length === 0) {
      continue;
    }

    verifiedNews.push({
      title: article.title,
      source: article.source,
      url: article.url,
      published: article.published,
      verifiedClaims
    });
  }

  if (verifiedNews.length === 0) {
    throw new Error(
      "確認済みの情報がありません。記事生成を停止します"
    );
  }

  return verifiedNews;
}

// ========================================
// OpenAI API呼び出し
// ========================================

async function callOpenAI(client, instructions, input) {
  const response = await client.responses.create({
    model: MODEL,
    instructions,
    input
  });

  const text = response.output_text;

  if (!text || !text.trim()) {
    throw new Error(
      "OpenAI APIから文章が返されませんでした"
    );
  }

  return text.trim();
}

// ========================================
// ニュース要約
// ========================================

async function summarizeNews(client, news) {
  console.log("確認済みニュースを要約しています...");

  const basePrompt = readFile(
    "prompts/summarize.md"
  );

  const instructions = [
    basePrompt,
    "",
    "追加ルール:",
    "- VERIFIEDの主張のみを使用する",
    "- 根拠のない技術情報を追加しない",
    "- バージョン番号や日付を推測しない",
    "- 公式記事URLを保持する",
    "- 不明な情報を補完しない",
    "- 日本語で出力する"
  ].join("\n");

  const input = JSON.stringify(news, null, 2);

  const summary = await callOpenAI(
    client,
    instructions,
    input
  );

  console.log("ニュース要約完了");

  return summary;
}

// ========================================
// Qiita記事生成
// ========================================

async function generateArticle(client, summary, news) {
  console.log("Qiita記事を生成しています...");

  const basePrompt = readFile(
    "prompts/article.md"
  );

  const instructions = [
    basePrompt,
    "",
    "追加ルール:",
    "- VERIFIEDの情報だけを使用する",
    "- 根拠のない技術情報を追加しない",
    "- 未検証の内容を検証済みと書かない",
    "- 執筆者の体験談を創作しない",
    "- 不明な情報は推測しない",
    "- 読者が興味を持つタイトルにする",
    "- 業務システム開発への影響を説明する",
    "- Markdown形式で出力する",
    "- 記事全体をコードブロックで囲まない",
    "- Markdown本文のみ出力する"
  ].join("\n");

  const input = ["【ニュース要約】",
    summary,
    "",
    "【確認済み情報】",
    JSON.stringify(news, null, 2)
  ].join("\n");

  let article = await callOpenAI(
    client,
    instructions,
    input
  );

  // Markdownコードフェンスを除去
  // 正規表現の破損を避けるため文字列処理を使用
  const lines = article.split(/\r?\n/);

  if (
    lines.length > 0 &&
    ["```markdown", "```md", "```"].includes(
      lines[0].trim().toLowerCase()
    )
  ) {
    lines.shift();

    if (
      lines.length > 0 &&
      lines[lines.length - 1].trim() === "```"
    ) {
      lines.pop();
    }
  }

  article = lines.join("\n").trim();

  if (!article.startsWith("# ")) {
    throw new Error(
      "生成記事にMarkdownタイトルがありません"
    );
  }

  console.log("Qiita記事生成完了");

  return article;
}
// ========================================
// 参考資料URLの付与
// ========================================

function appendReferences(article, news) {
  // 記事を行単位に分割
  const lines = article.split("\n");

  // 既存の参考資料見出しを検索
  const referenceIndex = lines.findIndex((line) => {
    return line.trim() === "## 参考資料";
  });

  // 既存の参考資料欄を除去
  const body = (
    referenceIndex >= 0
      ? lines.slice(0, referenceIndex)
      : lines
  ).join("\n").trim();

  // 公式記事URLを取得（重複除外）
  const uniqueUrls = [
    ...new Set(
      news
        .map((item) => item.url)
        .filter((url) => typeof url === "string" && url.trim())
    )
  ];

  // 参考資料一覧を作成
  const references = uniqueUrls.map((url) => {
    return "- " + url;
  });

  // 記事本文と参考資料を結合
  return [
    body,
    "",
    "---",
    "",
    "## 参考資料",
    "",
    ...references,
    ""
  ].join("\n");
}

// ========================================
// Markdownファイル保存
// ========================================

function saveArticle(article) {
  fs.mkdirSync(DRAFTS_DIR, {
    recursive: true
  });

  const date = new Date().toLocaleDateString(
    "sv-SE",
    {
      timeZone: "Asia/Tokyo"
    }
  );

  const fileName = date + "-weekly.md";

  const outputPath = path.join(
    DRAFTS_DIR,
    fileName
  );

  fs.writeFileSync(
    outputPath,
    article,
    "utf8"
  );

  console.log("記事保存完了");
  console.log("保存先:", outputPath);

  return outputPath;
}

// ========================================
// メイン処理
// ========================================

async function main() {
  console.log("================================");
  console.log("確認済みニュースから記事生成 開始");
  console.log("================================");

  if (!process.env.OPENAI_API_KEY) {
    throw new Error(
      "OPENAI_API_KEYが設定されていません"
    );
  }

  const client = new OpenAI({
    apiKey: process.env.OPENAI_API_KEY,
    timeout: 60000,
    maxRetries: 2
  });

  // ① VERIFIED情報を取得
  const news = loadVerifiedNews();

  console.log("採用ニュース:", news.length, "件");

  const claimCount = news.reduce(
    (total, article) => {
      return total + article.verifiedClaims.length;
    },
    0
  );

  console.log("確認済み主張:", claimCount, "件");

  // ② ニュース要約
  const summary = await summarizeNews(
    client,
    news
  );

  // ③ Qiita記事生成
  const generatedArticle = await generateArticle(
    client,
    summary,
    news
  );

  // ④ 参考URLを追加
  const finalArticle = appendReferences(
    generatedArticle,
    news
  );

  // ⑤ Markdown保存
  saveArticle(finalArticle);

  console.log("================================");
  console.log("記事生成が完了しました！");
  console.log("================================");
}

// ========================================
// 実行
// ========================================

main().catch((error) => {
  console.error(
    "記事生成エラー:",
    error.message
  );

  process.exitCode = 1;
});