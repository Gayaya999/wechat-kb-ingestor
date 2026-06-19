#!/usr/bin/env node

const fs = require("fs");
const path = require("path");
const {
  FAILED_LINKS_FILE,
  ROOT,
  appendJsonl,
  extractWechatLinks,
  ingest,
  loadImportedSources,
  readJsonl,
  updateQueueRecord,
  upsertQueueLinks,
} = require("./lib/article");
const { buildAccountQuery, buildTopicQuery, searchProvider } = require("./lib/search-providers");

function usage() {
  console.log(`Usage:
  wechat-kb-auto --topic "AI FDE 岗位" --ingest
  wechat-kb-auto --ip "中新经纬" --ingest
  wechat-kb-auto --account "中新经纬" --topic "FDE" --limit 50 --provider serpapi --ingest
  wechat-kb-auto --ip "某公众号" --file exported-links.html --ingest

Search provider env:
  SERPAPI_KEY=...
  or GOOGLE_API_KEY=... GOOGLE_CSE_ID=...
`);
}

function getArg(args, name) {
  const idx = args.indexOf(name);
  if (idx === -1) return "";
  return args[idx + 1] || "";
}

function collectFileArgs(args) {
  const files = [];
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === "--file" || args[i] === "-f") {
      if (args[i + 1]) files.push(args[i + 1]);
      i += 1;
    }
  }
  return files;
}

function readFiles(files) {
  return files.map((file) => fs.readFileSync(path.resolve(ROOT, file), "utf8")).join("\n");
}

function readStdinIfPiped() {
  if (process.stdin.isTTY) return "";
  return fs.readFileSync(0, "utf8");
}

async function ingestLinks(links) {
  const importedSources = loadImportedSources();
  let imported = 0;
  let skipped = 0;
  let failed = 0;

  for (const source of links) {
    if (importedSources.has(source)) {
      updateQueueRecord(source, {
        status: "imported",
        importedAt: new Date().toISOString(),
        skipped: true,
      });
      skipped += 1;
      console.log(`[skip] already imported ${source}`);
      continue;
    }

    try {
      const result = await ingest(source);
      updateQueueRecord(source, {
        status: "imported",
        importedAt: new Date().toISOString(),
        title: result.article.title,
        path: path.relative(ROOT, result.outputPath),
      });
      importedSources.add(source);
      imported += 1;
      console.log(`[ok] ${result.article.title}`);
      console.log(`     ${path.relative(ROOT, result.outputPath)}`);
    } catch (error) {
      const failure = {
        source,
        failedAt: new Date().toISOString(),
        error: error.message,
      };
      updateQueueRecord(source, {
        status: "failed",
        failedAt: failure.failedAt,
        error: failure.error,
      });
      appendJsonl(FAILED_LINKS_FILE, failure);
      failed += 1;
      console.log(`[fail] ${source}`);
      console.log(`       ${error.message}`);
    }
  }

  console.log(`[ingest] imported=${imported} skipped=${skipped} failed=${failed}`);
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes("--help") || args.includes("-h")) {
    usage();
    return;
  }

  const topic = getArg(args, "--topic") || getArg(args, "-t");
  const account = getArg(args, "--ip") || getArg(args, "--account") || getArg(args, "-a");
  const provider = getArg(args, "--provider") || "auto";
  const limit = Number(getArg(args, "--limit") || 20);
  const shouldIngest = args.includes("--ingest");
  const files = collectFileArgs(args);
  const stdin = readStdinIfPiped();

  if (!topic && !account && !files.length && !stdin) {
    usage();
    return;
  }

  const scope = account ? "account" : "topic";
  const target = account || topic || "";
  const query = account ? buildAccountQuery(account, topic) : buildTopicQuery(topic);
  const links = new Set();

  if (files.length) {
    for (const link of extractWechatLinks(readFiles(files))) links.add(link);
  }
  if (stdin) {
    for (const link of extractWechatLinks(stdin)) links.add(link);
  }

  if (topic || account) {
    console.log(`[search] ${query}`);
    const result = await searchProvider({ providerName: provider, query, limit });
    if (result.note) console.log(`[info] ${result.note}`);
    console.log(`[provider] ${result.provider} raw=${result.rawCount} links=${result.links.length}`);
    for (const link of result.links) links.add(link);
  }

  const discovered = [...links].slice(0, limit);
  if (!discovered.length) {
    console.log("[info] No links discovered. Provide --file exported links/search results, or configure a search provider.");
    return;
  }

  const queued = upsertQueueLinks(discovered, query, {
    scope,
    target,
    provider,
  });
  console.log(`[queue] added=${queued.added} existing=${queued.existing} total=${queued.total}`);
  for (const link of discovered) console.log(`  ${link}`);

  if (shouldIngest) {
    await ingestLinks(discovered);
  } else {
    console.log("[next] Run wechat-kb-batch-ingest, or add --ingest to import immediately.");
  }
}

main().catch((error) => {
  console.error(`[error] ${error.message}`);
  process.exit(1);
});

