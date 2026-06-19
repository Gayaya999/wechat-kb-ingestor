const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const ROOT = process.cwd();
const KNOWLEDGE_DIR = path.join(ROOT, "knowledge");
const WECHAT_DIR = path.join(KNOWLEDGE_DIR, "wechat");
const INDEX_FILE = path.join(KNOWLEDGE_DIR, "index.jsonl");
const LINK_QUEUE_FILE = path.join(KNOWLEDGE_DIR, "link_queue.jsonl");
const FAILED_LINKS_FILE = path.join(KNOWLEDGE_DIR, "failed_links.jsonl");

const TRACKING_PARAMS = new Set([
  "scene",
  "subscene",
  "clicktime",
  "enterid",
  "ascene",
  "devicetype",
  "version",
  "nettype",
  "abtest_cookie",
  "lang",
  "fontScale",
  "pass_ticket",
  "wx_header",
  "from",
  "isappinstalled",
  "key",
  "uin",
  "exportkey",
]);

function ensureDirs() {
  fs.mkdirSync(WECHAT_DIR, { recursive: true });
}

function readJsonl(filePath) {
  if (!fs.existsSync(filePath)) return [];
  return fs
    .readFileSync(filePath, "utf8")
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => JSON.parse(line));
}

function writeJsonl(filePath, records) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const body = records.length ? records.map((record) => JSON.stringify(record)).join("\n") + "\n" : "";
  fs.writeFileSync(filePath, body, "utf8");
}

function appendJsonl(filePath, record) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.appendFileSync(filePath, JSON.stringify(record) + "\n", "utf8");
}

function decodeEntities(value) {
  return String(value || "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x([\da-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)));
}

function stripTags(html) {
  return decodeEntities(
    String(html || "")
      .replace(/<script[\s\S]*?<\/script>/gi, "")
      .replace(/<style[\s\S]*?<\/style>/gi, "")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/p>/gi, "\n")
      .replace(/<\/div>/gi, "\n")
      .replace(/<\/section>/gi, "\n")
      .replace(/<[^>]+>/g, "")
  )
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function getById(html, id) {
  const re = new RegExp(`<[^>]+id=["']${id}["'][^>]*>([\\s\\S]*?)<\\/[^>]+>`, "i");
  const match = html.match(re);
  return match ? stripTags(match[1]) : "";
}

function getMeta(html, name) {
  const patterns = [
    new RegExp(`<meta[^>]+property=["']${name}["'][^>]+content=["']([^"']+)["'][^>]*>`, "i"),
    new RegExp(`<meta[^>]+name=["']${name}["'][^>]+content=["']([^"']+)["'][^>]*>`, "i"),
    new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${name}["'][^>]*>`, "i"),
  ];
  for (const re of patterns) {
    const match = html.match(re);
    if (match) return decodeEntities(match[1]).trim();
  }
  return "";
}

function getVar(html, name) {
  const re = new RegExp(`var\\s+${name}\\s*=\\s*["']([^"']*)["']`, "i");
  const match = html.match(re);
  return match ? decodeEntities(match[1]).trim() : "";
}

function getNumberByPatterns(html, patterns) {
  for (const pattern of patterns) {
    const match = html.match(pattern);
    if (!match) continue;
    const value = String(match[1] || "").replace(/,/g, "").trim();
    if (/^\d+$/.test(value)) return Number(value);
  }
  return null;
}

function parseMetrics(html) {
  const metrics = {
    readCount: getNumberByPatterns(html, [
      /["']read_num["']\s*:\s*["']?([\d,]+)/i,
      /["']readCount["']\s*:\s*["']?([\d,]+)/i,
      /阅读(?:量|数)?\s*[:：]?\s*([\d,]+)/i,
    ]),
    likeCount: getNumberByPatterns(html, [
      /["']like_num["']\s*:\s*["']?([\d,]+)/i,
      /["']likeCount["']\s*:\s*["']?([\d,]+)/i,
      /点赞(?:量|数)?\s*[:：]?\s*([\d,]+)/i,
    ]),
    oldLikeCount: getNumberByPatterns(html, [
      /["']old_like_num["']\s*:\s*["']?([\d,]+)/i,
      /["']oldLikeCount["']\s*:\s*["']?([\d,]+)/i,
    ]),
    wowCount: getNumberByPatterns(html, [
      /["']wow_num["']\s*:\s*["']?([\d,]+)/i,
      /["']wowCount["']\s*:\s*["']?([\d,]+)/i,
      /在看(?:量|数)?\s*[:：]?\s*([\d,]+)/i,
    ]),
    shareCount: getNumberByPatterns(html, [
      /["']share_num["']\s*:\s*["']?([\d,]+)/i,
      /["']shareCount["']\s*:\s*["']?([\d,]+)/i,
      /转发(?:量|数)?\s*[:：]?\s*([\d,]+)/i,
      /分享(?:量|数)?\s*[:：]?\s*([\d,]+)/i,
    ]),
    commentCount: getNumberByPatterns(html, [
      /["']comment_num["']\s*:\s*["']?([\d,]+)/i,
      /["']commentCount["']\s*:\s*["']?([\d,]+)/i,
      /评论(?:量|数)?\s*[:：]?\s*([\d,]+)/i,
    ]),
    playCount: getNumberByPatterns(html, [
      /["']play_num["']\s*:\s*["']?([\d,]+)/i,
      /["']playCount["']\s*:\s*["']?([\d,]+)/i,
      /播放(?:量|数)?\s*[:：]?\s*([\d,]+)/i,
    ]),
  };
  metrics.status = Object.values(metrics).some((value) => typeof value === "number")
    ? "found_in_source"
    : "not_in_static_html";
  return metrics;
}

function metricsToFrontmatter(metrics) {
  return {
    read_count: metrics.readCount,
    like_count: metrics.likeCount,
    old_like_count: metrics.oldLikeCount,
    wow_count: metrics.wowCount,
    share_count: metrics.shareCount,
    comment_count: metrics.commentCount,
    play_count: metrics.playCount,
    metrics_status: metrics.status,
  };
}

function frontmatterToMetrics(frontmatter) {
  return {
    readCount: parseMetricValue(frontmatter.read_count),
    likeCount: parseMetricValue(frontmatter.like_count),
    oldLikeCount: parseMetricValue(frontmatter.old_like_count),
    wowCount: parseMetricValue(frontmatter.wow_count),
    shareCount: parseMetricValue(frontmatter.share_count),
    commentCount: parseMetricValue(frontmatter.comment_count),
    playCount: parseMetricValue(frontmatter.play_count),
    status: frontmatter.metrics_status || "unknown",
  };
}

function getContentHtml(html) {
  const re = /<div[^>]+id=["']js_content["'][^>]*>([\s\S]*?)<\/div>\s*<script/i;
  const match = html.match(re);
  if (match) return match[1];

  const fallback = /<div[^>]+id=["']js_content["'][^>]*>([\s\S]*?)<\/div>/i.exec(html);
  return fallback ? fallback[1] : html;
}

function slugify(input) {
  const cleaned = String(input || "wechat-article")
    .normalize("NFKC")
    .replace(/[\\/:*?"<>|#%{}[\]^~`]/g, " ")
    .replace(/\s+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
  return cleaned || "wechat-article";
}

function sha256(input) {
  return crypto.createHash("sha256").update(String(input)).digest("hex");
}

function parseWechatArticle(html, source) {
  const canonicalSource = normalizeWechatUrl(source) || source;
  const title =
    getById(html, "activity-name") ||
    getMeta(html, "og:title") ||
    getMeta(html, "twitter:title") ||
    "Untitled WeChat Article";
  const author =
    getById(html, "js_name") ||
    getById(html, "profileBt") ||
    getVar(html, "nickname") ||
    getMeta(html, "author");
  const publishedAt =
    getById(html, "publish_time") ||
    getVar(html, "publish_time") ||
    getMeta(html, "article:published_time");
  const content = stripTags(getContentHtml(html));
  const excerpt = content.slice(0, 240).replace(/\s+/g, " ");
  const metrics = parseMetrics(html);

  return {
    id: sha256(canonicalSource + "\n" + title + "\n" + content).slice(0, 16),
    source: canonicalSource,
    sourceType: /^https?:\/\//i.test(canonicalSource) ? "url" : "file",
    title: title.trim(),
    author: author.trim(),
    publishedAt: publishedAt.trim(),
    ingestedAt: new Date().toISOString(),
    excerpt,
    metrics,
    content,
  };
}

function yamlValue(value) {
  return JSON.stringify(value == null ? "" : value);
}

function toMarkdown(article) {
  const frontmatter = {
    id: article.id,
    source: article.source,
    source_type: article.sourceType,
    title: article.title,
    author: article.author,
    published_at: article.publishedAt,
    ingested_at: article.ingestedAt,
    ...metricsToFrontmatter(article.metrics),
  };

  const yaml = Object.entries(frontmatter)
    .map(([key, value]) => `${key}: ${yamlValue(value)}`)
    .join("\n");

  return `---\n${yaml}\n---\n\n# ${article.title}\n\n${article.author ? `作者：${article.author}\n\n` : ""}${article.publishedAt ? `发布时间：${article.publishedAt}\n\n` : ""}来源：${article.source}\n\n---\n\n${article.content}\n`;
}

async function loadInput(target) {
  if (/^https?:\/\//i.test(target)) {
    const response = await fetch(target, {
      headers: {
        "user-agent": "Mozilla/5.0 WeChatKnowledgeIngestor/1.0",
        accept: "text/html,application/xhtml+xml",
      },
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status} fetching ${target}`);
    }
    return await response.text();
  }
  return fs.readFileSync(path.resolve(ROOT, target), "utf8");
}

function indexRecordForArticle(article, outputPath) {
  return {
    id: article.id,
    type: "wechat_article",
    title: article.title,
    author: article.author,
    publishedAt: article.publishedAt,
    ingestedAt: article.ingestedAt,
    source: article.source,
    path: path.relative(ROOT, outputPath),
    excerpt: article.excerpt,
    metrics: article.metrics,
  };
}

function upsertIndex(record) {
  const records = readJsonl(INDEX_FILE);
  const next = records.filter((item) => item.id !== record.id && item.source !== record.source);
  next.push(record);
  writeJsonl(INDEX_FILE, next);
}

async function ingest(target) {
  ensureDirs();
  const canonicalTarget = normalizeWechatUrl(target) || target;
  const html = await loadInput(canonicalTarget);
  const article = parseWechatArticle(html, canonicalTarget);
  const date = (article.publishedAt || article.ingestedAt).slice(0, 10).replace(/[^\d-]/g, "") || "undated";
  const filename = `${date}-${slugify(article.title)}-${article.id}.md`;
  const outputPath = path.join(WECHAT_DIR, filename);

  fs.writeFileSync(outputPath, toMarkdown(article), "utf8");
  const indexRecord = indexRecordForArticle(article, outputPath);
  upsertIndex(indexRecord);

  return { article, outputPath, indexRecord };
}

function splitFrontmatter(markdown) {
  const match = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(markdown);
  if (!match) return { frontmatter: {}, body: markdown, hasFrontmatter: false };
  return { frontmatter: parseFrontmatter(match[1]), body: match[2], hasFrontmatter: true };
}

function parseFrontmatter(yaml) {
  const result = {};
  for (const line of yaml.split(/\r?\n/)) {
    const match = /^([A-Za-z0-9_]+):\s*(.*)$/.exec(line);
    if (!match) continue;
    const raw = match[2].trim();
    try {
      result[match[1]] = JSON.parse(raw);
    } catch {
      result[match[1]] = raw.replace(/^["']|["']$/g, "");
    }
  }
  return result;
}

function renderFrontmatter(frontmatter) {
  return Object.entries(frontmatter)
    .map(([key, value]) => `${key}: ${yamlValue(value)}`)
    .join("\n");
}

function updateMarkdownFrontmatter(markdownPath, updates) {
  const markdown = fs.readFileSync(markdownPath, "utf8");
  const parsed = splitFrontmatter(markdown);
  const nextFrontmatter = { ...parsed.frontmatter, ...updates };
  return fs.writeFileSync(markdownPath, `---\n${renderFrontmatter(nextFrontmatter)}\n---\n${parsed.body}`, "utf8");
}

function parseMetricValue(value) {
  if (value == null || value === "") return null;
  if (typeof value === "number" && Number.isFinite(value)) return value;
  const cleaned = String(value).replace(/,/g, "").trim();
  if (!/^\d+$/.test(cleaned)) return null;
  return Number(cleaned);
}

function metricsFromRecord(record) {
  const metrics = {
    readCount: parseMetricValue(record.read_count),
    likeCount: parseMetricValue(record.like_count),
    oldLikeCount: parseMetricValue(record.old_like_count),
    wowCount: parseMetricValue(record.wow_count),
    shareCount: parseMetricValue(record.share_count),
    commentCount: parseMetricValue(record.comment_count),
    playCount: parseMetricValue(record.play_count),
    status: "merged_from_csv",
  };
  return metrics;
}

function normalizeWechatUrl(rawValue) {
  const decoded = decodeEntities(String(rawValue || "")).trim();
  if (!decoded) return "";
  let url;
  try {
    url = new URL(decoded);
  } catch {
    return "";
  }
  if (url.hostname.toLowerCase() !== "mp.weixin.qq.com") return "";
  if (url.pathname !== "/s" && !url.pathname.startsWith("/s/")) return "";

  url.protocol = "https:";
  url.hash = "";
  for (const key of [...url.searchParams.keys()]) {
    if (TRACKING_PARAMS.has(key) || key.startsWith("utm_")) {
      url.searchParams.delete(key);
    }
  }
  url.searchParams.sort();
  return url.toString();
}

function extractWechatLinks(text) {
  const decoded = decodeEntities(String(text || ""));
  const candidates = new Set();
  const directRe = /https?:\/\/mp\.weixin\.qq\.com\/s(?:\/[^\s"'<>）)\]}]+|\?[^\s"'<>）)\]}]+)/gi;
  for (const match of decoded.matchAll(directRe)) {
    const normalized = normalizeWechatUrl(match[0].replace(/[，。；、,.!?]+$/g, ""));
    if (normalized) candidates.add(normalized);
  }

  const paramRe = /(?:url|target|u|link)=([^&\s"'<>]+)/gi;
  for (const match of decoded.matchAll(paramRe)) {
    try {
      const normalized = normalizeWechatUrl(decodeURIComponent(match[1]));
      if (normalized) candidates.add(normalized);
    } catch {
      // Ignore malformed encoded URLs from search result snippets.
    }
  }

  return [...candidates];
}

function loadImportedSources() {
  return new Set(readJsonl(INDEX_FILE).map((record) => record.source).filter(Boolean));
}

function upsertQueueLinks(links, query, extra = {}) {
  const records = readJsonl(LINK_QUEUE_FILE);
  const bySource = new Map(records.map((record) => [record.source, record]));
  const now = new Date().toISOString();
  let added = 0;
  let existing = 0;

  for (const source of links) {
    const current = bySource.get(source);
    if (current) {
      bySource.set(source, {
        ...current,
        query: current.query || query || "",
        ...Object.fromEntries(Object.entries(extra).filter(([, value]) => value !== "" && value != null)),
        lastSeenAt: now,
      });
      existing += 1;
      continue;
    }
    bySource.set(source, {
      source,
      query: query || "",
      discoveredAt: now,
      status: "pending",
      ...Object.fromEntries(Object.entries(extra).filter(([, value]) => value !== "" && value != null)),
    });
    added += 1;
  }

  const next = [...bySource.values()];
  writeJsonl(LINK_QUEUE_FILE, next);
  return { added, existing, total: next.length };
}

function updateQueueRecord(source, updates) {
  const records = readJsonl(LINK_QUEUE_FILE);
  const next = records.map((record) => (record.source === source ? { ...record, ...updates } : record));
  writeJsonl(LINK_QUEUE_FILE, next);
}

module.exports = {
  ROOT,
  KNOWLEDGE_DIR,
  WECHAT_DIR,
  INDEX_FILE,
  LINK_QUEUE_FILE,
  FAILED_LINKS_FILE,
  appendJsonl,
  decodeEntities,
  ensureDirs,
  extractWechatLinks,
  frontmatterToMetrics,
  ingest,
  loadImportedSources,
  metricsFromRecord,
  metricsToFrontmatter,
  normalizeWechatUrl,
  parseMetricValue,
  parseWechatArticle,
  readJsonl,
  splitFrontmatter,
  toMarkdown,
  updateMarkdownFrontmatter,
  updateQueueRecord,
  upsertIndex,
  upsertQueueLinks,
  writeJsonl,
};
