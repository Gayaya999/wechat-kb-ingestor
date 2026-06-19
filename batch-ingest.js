#!/usr/bin/env node

const path = require("path");
const {
  FAILED_LINKS_FILE,
  LINK_QUEUE_FILE,
  ROOT,
  appendJsonl,
  ingest,
  loadImportedSources,
  readJsonl,
  updateQueueRecord,
} = require("./lib/article");

function usage() {
  console.log(`Usage:
  node wechat-kb/batch-ingest.js
  node wechat-kb/batch-ingest.js --limit 20
  node wechat-kb/batch-ingest.js --retry-failed
`);
}

function getArg(args, name) {
  const idx = args.indexOf(name);
  if (idx === -1) return "";
  return args[idx + 1] || "";
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes("--help") || args.includes("-h")) {
    usage();
    return;
  }

  const limit = Number(getArg(args, "--limit") || 0);
  const retryFailed = args.includes("--retry-failed");
  const queue = readJsonl(LINK_QUEUE_FILE);
  const importedSources = loadImportedSources();
  const candidates = queue.filter((record) => record.status === "pending" || (retryFailed && record.status === "failed"));
  const selected = limit > 0 ? candidates.slice(0, limit) : candidates;

  if (!selected.length) {
    console.log("[info] No pending links in knowledge/link_queue.jsonl.");
    return;
  }

  let imported = 0;
  let skipped = 0;
  let failed = 0;

  for (const record of selected) {
    if (importedSources.has(record.source)) {
      updateQueueRecord(record.source, {
        status: "imported",
        importedAt: new Date().toISOString(),
        skipped: true,
      });
      skipped += 1;
      console.log(`[skip] already imported ${record.source}`);
      continue;
    }

    try {
      const result = await ingest(record.source);
      updateQueueRecord(record.source, {
        status: "imported",
        importedAt: new Date().toISOString(),
        title: result.article.title,
        path: path.relative(ROOT, result.outputPath),
      });
      importedSources.add(record.source);
      imported += 1;
      console.log(`[ok] ${result.article.title}`);
      console.log(`     ${path.relative(ROOT, result.outputPath)}`);
    } catch (error) {
      const failure = {
        source: record.source,
        query: record.query || "",
        failedAt: new Date().toISOString(),
        error: error.message,
      };
      updateQueueRecord(record.source, {
        status: "failed",
        failedAt: failure.failedAt,
        error: failure.error,
      });
      appendJsonl(FAILED_LINKS_FILE, failure);
      failed += 1;
      console.log(`[fail] ${record.source}`);
      console.log(`       ${error.message}`);
    }
  }

  console.log(`[done] imported=${imported} skipped=${skipped} failed=${failed}`);
}

main().catch((error) => {
  console.error(`[error] ${error.message}`);
  process.exit(1);
});

