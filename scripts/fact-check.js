require("dotenv").config();

const OpenAI = require("openai");
const fs = require("fs");
const path = require("path");

// ========================================
// 設定
// ========================================

const ROOT_DIR = path.join(__dirname, "..");

const INPUT_FILE = path.join(
  ROOT_DIR,
  "data",
  "enriched-news.json"
);

const OUTPUT_FILE = path.join(
  ROOT_DIR,
  "data",
  "fact-checked-news.json"
);

const MODEL = "gpt-4.1-mini";

const client = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
  timeout: 60000,
  maxRetries: 2
});

// ========================================
// ファイル読み込み
// ========================================

function loadNews() {

  if (!fs.existsSync(INPUT_FILE)) {
    throw new Error(
      "enriched-news.jsonが見つかりません"
    );
  }

  const news = JSON.parse(
    fs.readFileSync(INPUT_FILE, "utf8")
  );

  if (!Array.isArray(news) || news.length === 0) {
    throw new Error(
      "ニュースデータが存在しません"
    );
  }

  return news;
}

// ========================================
// AIファクトチェック
// ========================================

async function factCheckArticle(article) {

  console.log("");
  console.log(`確認中: ${article.title}`);

  // 本文取得に失敗した場合は検証しない
  if (
    article.fetchStatus !== "success" ||
    !article.content?.trim()
  ) {
    return {
      ...article,
      factCheckStatus: "UNVERIFIED",
      verifiedClaims: [],
      rejectedClaims: [],
      reviewRequired: true,
      reason: "公式記事本文を取得できていません"
    };
  }

  const instructions = `
あなたはIT技術記事のファクトチェッカーです。

提供された公式記事の本文だけを根拠として、
技術的な主張を抽出・検証してください。

特に以下を重点確認してください。

- 技術名称
- バージョン番号
- リリース日
- サポート終了日
- 新機能の説明
- セキュリティ関連情報
- コマンドや設定方法

## 判定基準

VERIFIED:
提供された本文に明確な根拠がある。

CONFLICT:
本文の記述と明確に矛盾する。

UNVERIFIED:
本文から確認できない。

## 重要ルール

- 本文にない事実を追加しない
- 推測を事実として扱わない
- 根拠となる本文の短い引用を示す
- 引用文は本文に実在するものだけを使う
- 根拠が不十分な主張はUNVERIFIEDにする
- 記事本文自体の真偽までは保証しない

## 出力形式

必ずJSON形式で返してください。

{
  "claims": [
    {
      "claim": "技術的な主張",
      "status": "VERIFIED",
      "evidence": "根拠となる本文の短い引用",
      "reason": "判定理由"
    }
  ],
  "summary": "記事全体の確認結果"
}
`;

  const input = `
以下の記事について、主要な技術的主張を
最大10件抽出し、根拠を確認してください。

タイトル:
${article.title}

記事URL:
${article.url}

記事本文:
${article.content}
`;

  const response = await client.responses.create({
    model: MODEL,
    instructions,
    input,

    text: {
      format: {
        type: "json_schema",
        name: "fact_check_result",
        strict: true,
        schema: {
          type: "object",
          additionalProperties: false,
          properties: {
            claims: {
              type: "array",
              items: {
                type: "object",
                additionalProperties: false,
                properties: {
                  claim: {
                    type: "string"
                  },
                  status: {
                    type: "string",
                    enum: [
                      "VERIFIED",
                      "CONFLICT",
                      "UNVERIFIED"
                    ]
                  },
                  evidence: {
                    type: "string"
                  },
                  reason: {
                    type: "string"
                  }
                },
                required: [
                  "claim",
                  "status",
                  "evidence",
                  "reason"
                ]
              }
            },
            summary: {
              type: "string"
            }
          },
          required: [
            "claims",
            "summary"
          ]
        }
      }
    }
  });

  if (!response.output_text) {
    throw new Error(
      "AIから検証結果が返されませんでした"
    );
  }

  const result = JSON.parse(response.output_text);

  // ========================================
  // 根拠引用の存在を機械的に確認
  // ========================================

  const claims = result.claims.slice(0, 10).map(
    item => {

      const evidence = item.evidence.trim();

      // 引用が元本文に存在するか確認
      const evidenceExists =
        evidence.length > 0 &&
        article.content.includes(evidence);

      // VERIFIEDでも根拠引用が存在しなければ不採用
      if (
        item.status === "VERIFIED" &&
        !evidenceExists
      ) {
        return {
          ...item,
          status: "UNVERIFIED",
          reason:
            "根拠引用が取得本文に存在しないため未確認"
        };
      }

      return item;
    }
  );

  const verifiedClaims = claims.filter(
    item => item.status === "VERIFIED"
  );

  const rejectedClaims = claims.filter(
    item => item.status !== "VERIFIED"
  );

  // 矛盾や未確認があればレビュー対象
  const reviewRequired =
    rejectedClaims.length > 0 ||
    verifiedClaims.length === 0;

  const factCheckStatus =
    reviewRequired ? "REVIEW_REQUIRED" : "VERIFIED";

  console.log(
    `確認済み: ${verifiedClaims.length}件`
  );

  console.log(
    `要確認: ${rejectedClaims.length}件`
  );

  return {
    ...article,

    factCheckStatus,
    verifiedClaims,
    rejectedClaims,
    reviewRequired,

    factCheckSummary: result.summary,
    factCheckedAt: new Date().toISOString()
  };
}

// ========================================
// メイン処理
// ========================================

async function main() {

  console.log("================================");
  console.log("AIファクトチェック 開始");
  console.log("================================");

  if (!process.env.OPENAI_API_KEY) {
    throw new Error(
      "OPENAI_API_KEYが設定されていません"
    );
  }

  const news = loadNews();

  console.log(`対象ニュース: ${news.length}件`);

  const results = [];

  for (const article of news) {

    try {

      const result = await factCheckArticle(article);

      results.push(result);

    } catch (error) {

      console.error(
        `確認失敗: ${article.title}`,
        error.message
      );

      // エラー時は安全側に倒す
      results.push({
        ...article,
        factCheckStatus: "ERROR",
        verifiedClaims: [],
        rejectedClaims: [],
        reviewRequired: true,
        reason: error.message
      });

    }

  }

  // JSON保存
  fs.mkdirSync(
    path.dirname(OUTPUT_FILE),
    { recursive: true }
  );

  fs.writeFileSync(
    OUTPUT_FILE,
    JSON.stringify(results, null, 2),
    "utf8"
  );

  // ========================================
  // 集計
  // ========================================

  const verifiedCount = results.filter(
    item => item.factCheckStatus === "VERIFIED"
  ).length;

  const reviewCount = results.filter(
    item => item.reviewRequired
  ).length;

  console.log("");
  console.log("================================");
  console.log("ファクトチェック完了");
  console.log("================================");

  console.log(`対象記事: ${results.length}件`);
  console.log(`確認済み記事: ${verifiedCount}件`);
  console.log(`要確認記事: ${reviewCount}件`);

  console.log(`保存先: ${OUTPUT_FILE}`);
}

// ========================================
// 実行
// ========================================

main().catch(error => {

  console.error(
    "処理エラー:",
    error.message
  );

  process.exitCode = 1;

});