#!/usr/bin/env node

const fs = require("fs");
const path = require("path");
const {
  INDEX_FILE,
  ROOT,
  frontmatterToMetrics,
  metricsFromRecord,
  metricsToFrontmatter,
  normalizeWechatUrl,
  parseMetricValue,
  readJsonl,
  splitFrontmatter,
  updateMarkdownFrontmatter,
  writeJsonl,
} = require("./lib/article");

const METRIC_FIELDS = [
  "read_count",
  "like_count",
  "old_like_count",
  "wow_count",
  "share_count",
  "comment_count",
  "play_count",
];

function usage() {
  console.log(`Usage:
  node wechat-kb/merge-metrics.js ./metrics.csv
  node wechat-kb/merge-metrics.js ./metrics.json

CSV/JSON fields:
  source,title,read_count,like_count,old_like_count,wow_count,share_count,comment_count,play_count
`);
}

function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    const next = text[i + 1];
    if (ch === '"' && inQuotes && next === '"') {
      cell += '"';
      i += 1;
    } else if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === "," && !inQuotes) {
      row.push(cell);
      cell = "";
    } else if ((ch === "\n" || ch === "\r") && !inQuotes) {
      if (ch === "\r" && next === "\n") i += 1;
      row.push(cell);
      if (row.some((value) => value.trim() !== "")) rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }
  row.push(cell);
  if (row.some((value) => value.trim() !== "")) rows.push(row);

  if (!rows.length) return [];
  const headers = rows[0].map((header) => header.trim());
  return rows.slice(1).map((values) => {
    const record = {};
    headers.forEach((header, index) => {
      record[header] = (values[index] || "").trim();
    });
    return record;
  });
}

function loadMetricsFile(filePath) {
  const absolutePath = path.resolve(ROOT, filePath);
  const text = fs.readFileSync(absolutePath, "utf8");
  if (/\.jsonl$/i.test(filePath)) {
    return text
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => JSON.parse(line));
  }
  if (/\.json$/i.test(filePath)) {
    const parsed = JSON.parse(text);
    return Array.isArray(parsed) ? parsed : parsed.records || parsed.items || [];
  }
  return parseCsv(text);
}

function normalizeMetricRecord(record) {
  const normalized = {};
  normalized.source = normalizeWechatUrl(record.source || record.url || record.link || "") || (record.source || "");
  normalized.title = String(record.title || "").trim();
  for (const field of METRIC_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(record, field) && String(record[field]).trim() !== "") {
      normalized[field] = parseMetricValue(record[field]);
    }
  }
  return normalized;
}

function hasMetric(record) {
  return METRIC_FIELDS.some((field) => Object.prototype.hasOwnProperty.call(record, field));
}

function findIndexRecord(indexRecords, metricRecord) {
  if (metricRecord.source) {
    const bySource = indexRecords.find((record) => record.source === metricRecord.source);
    if (bySource) return bySource;
  }
  if (metricRecord.title) {
    return indexRecords.find((record) => record.title === metricRecord.title);
  }
  return null;
}

function updateMarkdownMetrics(indexRecord, metricRecord) {
  const markdownPath = path.resolve(ROOT, indexRecord.path);
  if (!fs.existsSync(markdownPath)) return false;

  const markdown = fs.readFileSync(markdownPath, "utf8");
  const parsed = splitFrontmatter(markdown);
  const currentMetrics = frontmatterToMetrics(parsed.frontmatter);
  const mergedMetricRecord = {
    read_count: metricRecord.read_count ?? currentMetrics.readCount,
    like_count: metricRecord.like_count ?? currentMetrics.likeCount,
    old_like_count: metricRecord.old_like_count ?? currentMetrics.oldLikeCount,
    wow_count: metricRecord.wow_count ?? currentMetrics.wowCount,
    share_count: metricRecord.share_count ?? currentMetrics.shareCount,
    comment_count: metricRecord.comment_count ?? currentMetrics.commentCount,
    play_count: metricRecord.play_count ?? currentMetrics.playCount,
  };
  const metrics = metricsFromRecord(mergedMetricRecord);
  updateMarkdownFrontmatter(markdownPath, metricsToFrontmatter(metrics));
  indexRecord.metrics = metrics;
  return true;
}

function main() {
  const args = process.argv.slice(2);
  if (!args.length || args.includes("--help") || args.includes("-h")) {
    usage();
    return;
  }

  const metricRecords = loadMetricsFile(args[0]).map(normalizeMetricRecord).filter(hasMetric);
  const indexRecords = readJsonl(INDEX_FILE);
  let matched = 0;
  let missing = 0;

  for (const metricRecord of metricRecords) {
    const indexRecord = findIndexRecord(indexRecords, metricRecord);
    if (!indexRecord) {
      missing += 1;
      console.log(`[miss] ${metricRecord.source || metricRecord.title || "(untitled)"}`);
      continue;
    }
    if (updateMarkdownMetrics(indexRecord, metricRecord)) {
      matched += 1;
      console.log(`[ok] ${indexRecord.title}`);
    } else {
      missing += 1;
      console.log(`[miss] markdown not found for ${indexRecord.title}`);
    }
  }

  writeJsonl(INDEX_FILE, indexRecords);
  console.log(`[done] matched=${matched} missing=${missing}`);
}

main();

