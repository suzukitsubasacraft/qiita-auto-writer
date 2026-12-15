require('dotenv').config();
const axios = require('axios');

const token = process.env.QIITA_TOKEN;

async function main() {
  try {
    const response = await axios.post(
      'https://qiita.com/api/v2/items',
      {
        title: '自動投稿テスト',
        body: '# テスト\n\nGitHub Actionsから投稿予定',
        tags: [
    {
      name: 'Qiita'
    }
  ],
        private: true
      },
      {
        headers: {
          Authorization: `Bearer ${token}`
        }
      }
    );

    console.log(response.data.url);
} catch (err) {
  console.log("status", err.response?.status);
  console.log("data", JSON.stringify(err.response?.data, null, 2));
  console.log(JSON.stringify(response.data, null, 2));
}
}

main();