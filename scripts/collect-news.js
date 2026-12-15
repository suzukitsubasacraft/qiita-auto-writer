const Parser = require("rss-parser");
const fs = require("fs");
const path = require("path");

const parser = new Parser({
  timeout: 15000
});

// 収集対象
const feeds = [
  {
    name: "React",
    url: "https://react.dev/rss.xml"
  },
  {
    name: ".NET",
    url: "https://devblogs.microsoft.com/dotnet/feed/"
  },
  {
    name: "Azure",
    url: "https://azure.microsoft.com/en-us/updates/feed/"
  },
  {
    name: "GitHub",
    url: "https://github.blog/feed/"
  },
  {
    name: "OpenAI",
    url: "https://openai.com/news/rss.xml"
  }
];

async function collectNews() {

  const news = [];

  const sevenDaysAgo = new Date();

  sevenDaysAgo.setDate(
    sevenDaysAgo.getDate() - 7
  );

  for (const feed of feeds) {

    try {

      console.log(`取得中: ${feed.name}`);

      const result = await parser.parseURL(feed.url);

      for (const item of result.items) {

        const published = new Date(
          item.isoDate || item.pubDate
        );

        if (
          !Number.isNaN(published.getTime()) &&
          published >= sevenDaysAgo
        ) {

          news.push({
            source: feed.name,
            title: item.title,
            url: item.link,
            published: published.toISOString(),
            summary:
              item.contentSnippet || ""
          });

        }

      }

    } catch (error) {

      console.error(
        `${feed.name}取得失敗:`,
        error.message
      );

    }

  }

  // URLで重複除外
  const uniqueNews = [
    ...new Map(
      news.map(item => [item.url, item])
    ).values()
  ];

  const outputDir = path.join(
    __dirname,
    "../data"
  );

  fs.mkdirSync(outputDir, {
    recursive: true
  });

  fs.writeFileSync(
    path.join(outputDir, "news.json"),
    JSON.stringify(uniqueNews, null, 2),
    "utf8"
  );

  console.log(
    `${uniqueNews.length}件のニュースを保存しました`
  );

}

collectNews()
  .then(() => {
    console.log("RSS収集処理が正常終了しました");
    process.exit(0);
  })
  .catch(error => {
    console.error("RSS収集エラー:", error);
    process.exit(1);
  });