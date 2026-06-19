#!/usr/bin/env node

const fs = require("fs");
const path = require("path");

const ROOT = process.cwd();
const INDEX_FILE = path.join(ROOT, "knowledge", "index.jsonl");

function usage() {
  console.log(`Usage:
  node wechat-kb/search.js "keyword1 keyword2"
`);
}

function tokenize(text) {
  const normalized = String(text || "").toLowerCase();
  const ascii = normalized.match(/[a-z0-9_+-]{2,}/g) || [];
  const chinese = normalized.match(/[\u4e00-\u9fff]{2,}/g) || [];
  const chars = chinese.flatMap((chunk) => {
    const out = [];
    for (let i = 0; i < chunk.length - 1; i++) out.push(chunk.slice(i, i + 2));
    return out;
  });
  return [...ascii, ...chinese, ...chars];
}

function loadIndex() {
  if (!fs.existsSync(INDEX_FILE)) return [];
  return fs
    .readFileSync(INDEX_FILE, "utf8")
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => JSON.parse(line));
}

function scoreRecord(record, queryTokens) {
  const haystack = `${record.title}\n${record.author}\n${record.excerpt}`.toLowerCase();
  let score = 0;
  for (const token of queryTokens) {
    if (haystack.includes(token)) score += token.length >= 4 ? 3 : 1;
  }
  return score;
}

function main() {
  const query = process.argv.slice(2).join(" ").trim();
  if (!query) {
    usage();
    return;
  }

  const queryTokens = tokenize(query);
  const results = loadIndex()
    .map((record) => ({ record, score: scoreRecord(record, queryTokens) }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 10);

  for (const { record, score } of results) {
    console.log(`- [${score}] ${record.title}`);
    console.log(`  path: ${record.path}`);
    if (record.author) console.log(`  author: ${record.author}`);
    if (record.publishedAt) console.log(`  published: ${record.publishedAt}`);
    console.log(`  excerpt: ${record.excerpt}`);
  }

  if (!results.length) {
    console.log("No matches.");
  }
}

main();

