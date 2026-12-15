const fs = require("fs");
const path = require("path");

const dataDir = path.join(__dirname, "../data");

const news = JSON.parse(
  fs.readFileSync(
    path.join(dataDir, "news.json"),
    "utf8"
  )
);

const keywords = [
  { word: "react", score: 3 },
  { word: "typescript", score: 3 },
  { word: "c#", score: 4 },
  { word: ".net", score: 4 },
  { word: "azure", score: 3 },
  { word: "copilot", score: 4 },
  { word: "generative ai", score: 3 },
  { word: "security", score: 3 },
  { word: "breaking change", score: 5 },
  { word: "laravel", score: 3 }
];

function calculateScore(article) {

  let score = 0;

  const text = (
    article.title + " " +
    article.summary
  ).toLowerCase();

  for (const keyword of keywords) {

    if (text.includes(keyword.word)) {
      score += keyword.score;
    }

  }

  const published = new Date(article.published);

  const daysAgo =
    (Date.now() - published.getTime()) /
    (1000 * 60 * 60 * 24);

  if (daysAgo >= 0 && daysAgo <= 3) {
    score += 2;
  }

  return score;
}

const selectedNews = news
  .map(article => ({
    ...article,
    score: calculateScore(article)
  }))
  .filter(article => article.score > 0)
  .sort((a, b) =>
    b.score - a.score ||
    new Date(b.published) - new Date(a.published)
  )
  .slice(0, 5);

fs.writeFileSync(
  path.join(dataDir, "selected-news.json"),
  JSON.stringify(selectedNews, null, 2),
  "utf8"
);

console.log("選定したニュース:");

selectedNews.forEach((article, index) => {

  console.log(
    `${index + 1}. [${article.score}点] ${article.title}`
  );

});