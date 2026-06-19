const { extractWechatLinks } = require("./article");

function buildTopicQuery(topic) {
  return `site:mp.weixin.qq.com/s ${topic}`.trim();
}

function buildAccountQuery(account, topic = "") {
  return `site:mp.weixin.qq.com/s "${account}" ${topic}`.trim();
}

function getProvider(name) {
  if (name === "serpapi") return searchSerpApi;
  if (name === "google") return searchGoogleCse;
  if (name === "none") return null;
  if (process.env.SERPAPI_KEY) return searchSerpApi;
  if (process.env.GOOGLE_API_KEY && process.env.GOOGLE_CSE_ID) return searchGoogleCse;
  return null;
}

async function searchProvider({ providerName = "auto", query, limit = 20 }) {
  const provider = getProvider(providerName);
  if (!provider) {
    return {
      provider: "none",
      query,
      links: [],
      rawCount: 0,
      note: "No search provider configured. Set SERPAPI_KEY, or GOOGLE_API_KEY + GOOGLE_CSE_ID.",
    };
  }
  return await provider({ query, limit });
}

async function searchSerpApi({ query, limit }) {
  const apiKey = process.env.SERPAPI_KEY;
  if (!apiKey) throw new Error("SERPAPI_KEY is required for provider=serpapi");

  const links = new Set();
  let rawCount = 0;
  for (let start = 0; links.size < limit; start += 10) {
    const url = new URL("https://serpapi.com/search.json");
    url.searchParams.set("engine", "google");
    url.searchParams.set("q", query);
    url.searchParams.set("api_key", apiKey);
    url.searchParams.set("num", "10");
    url.searchParams.set("start", String(start));

    const response = await fetch(url);
    if (!response.ok) throw new Error(`SerpApi HTTP ${response.status}`);
    const data = await response.json();
    const results = data.organic_results || [];
    rawCount += results.length;
    if (!results.length) break;
    for (const item of results) {
      for (const link of extractWechatLinks([item.link, item.title, item.snippet].filter(Boolean).join("\n"))) {
        links.add(link);
        if (links.size >= limit) break;
      }
      if (links.size >= limit) break;
    }
  }

  return { provider: "serpapi", query, links: [...links], rawCount };
}

async function searchGoogleCse({ query, limit }) {
  const apiKey = process.env.GOOGLE_API_KEY;
  const cseId = process.env.GOOGLE_CSE_ID;
  if (!apiKey || !cseId) throw new Error("GOOGLE_API_KEY and GOOGLE_CSE_ID are required for provider=google");

  const links = new Set();
  let rawCount = 0;
  for (let start = 1; links.size < limit; start += 10) {
    const url = new URL("https://www.googleapis.com/customsearch/v1");
    url.searchParams.set("key", apiKey);
    url.searchParams.set("cx", cseId);
    url.searchParams.set("q", query);
    url.searchParams.set("num", String(Math.min(10, limit - links.size)));
    url.searchParams.set("start", String(start));

    const response = await fetch(url);
    if (!response.ok) throw new Error(`Google CSE HTTP ${response.status}`);
    const data = await response.json();
    const results = data.items || [];
    rawCount += results.length;
    if (!results.length) break;
    for (const item of results) {
      for (const link of extractWechatLinks([item.link, item.title, item.snippet].filter(Boolean).join("\n"))) {
        links.add(link);
        if (links.size >= limit) break;
      }
      if (links.size >= limit) break;
    }
  }

  return { provider: "google", query, links: [...links], rawCount };
}

module.exports = {
  buildAccountQuery,
  buildTopicQuery,
  getProvider,
  searchProvider,
};

