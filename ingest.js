#!/usr/bin/env node

const fs = require("fs");
const path = require("path");
const { ROOT, ingest } = require("./lib/article");

function usage() {
  console.log(`Usage:
  node wechat-kb/ingest.js <url-or-html-file> [...]
  node wechat-kb/ingest.js --list urls.txt
`);
}

async function main() {
  const args = process.argv.slice(2);
  if (!args.length || args.includes("--help") || args.includes("-h")) {
    usage();
    return;
  }

  let targets = args;
  const listIdx = args.indexOf("--list");
  if (listIdx !== -1) {
    const listFile = args[listIdx + 1];
    if (!listFile) throw new Error("--list requires a file path");
    targets = fs
      .readFileSync(path.resolve(ROOT, listFile), "utf8")
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith("#"));
  }

  for (const target of targets) {
    const { article, outputPath } = await ingest(target);
    console.log(`[ok] ${article.title}`);
    console.log(`     ${path.relative(ROOT, outputPath)}`);
  }
}

main().catch((error) => {
  console.error(`[error] ${error.message}`);
  process.exit(1);
});
