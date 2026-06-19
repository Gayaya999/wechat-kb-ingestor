#!/usr/bin/env node

const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");
const { ROOT, extractWechatLinks, upsertQueueLinks } = require("./lib/article");

function usage() {
  console.log(`Usage:
  node wechat-kb/discover.js --query "目标领域关键词"
  pbpaste | node wechat-kb/discover.js --query "目标领域关键词"
  node wechat-kb/discover.js --query "目标领域关键词" --clipboard
  node wechat-kb/discover.js --query "目标领域关键词" --file search-results.html
`);
}

function getArg(args, name) {
  const idx = args.indexOf(name);
  if (idx === -1) return "";
  return args[idx + 1] || "";
}

function hasArg(args, name) {
  return args.includes(name);
}

function readClipboard() {
  const platform = process.platform;
  try {
    if (platform === "darwin") return execFileSync("pbpaste", { encoding: "utf8" });
    if (platform === "win32") {
      return execFileSync("powershell.exe", ["-NoProfile", "-Command", "Get-Clipboard"], { encoding: "utf8" });
    }
    return execFileSync("sh", ["-lc", "xclip -selection clipboard -o 2>/dev/null || wl-paste 2>/dev/null"], {
      encoding: "utf8",
    });
  } catch {
    return "";
  }
}

function readStdinIfPiped() {
  if (process.stdin.isTTY) return "";
  return fs.readFileSync(0, "utf8");
}

function readFiles(files) {
  return files
    .map((file) => fs.readFileSync(path.resolve(ROOT, file), "utf8"))
    .join("\n");
}

function main() {
  const args = process.argv.slice(2);
  if (hasArg(args, "--help") || hasArg(args, "-h")) {
    usage();
    return;
  }

  const query = getArg(args, "--query") || getArg(args, "-q");
  const searchQuery = query ? `site:mp.weixin.qq.com/s ${query}` : "site:mp.weixin.qq.com/s <目标领域关键词>";
  console.log(`[search] ${searchQuery}`);

  const fileArgs = [];
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === "--file" || args[i] === "-f") {
      if (args[i + 1]) fileArgs.push(args[i + 1]);
      i += 1;
    }
  }

  const parts = [];
  if (fileArgs.length) parts.push(readFiles(fileArgs));
  if (hasArg(args, "--clipboard")) parts.push(readClipboard());
  const stdin = readStdinIfPiped();
  if (stdin) parts.push(stdin);

  const input = parts.join("\n");
  if (!input.trim()) {
    console.log("[info] No pasted/file input found. Copy search results or article links, then pipe/paste them into this command.");
    return;
  }

  const links = extractWechatLinks(input);
  if (!links.length) {
    console.log("[info] No mp.weixin.qq.com/s article links found.");
    return;
  }

  const result = upsertQueueLinks(links, query);
  console.log(`[ok] queued=${result.added} existing=${result.existing} total=${result.total}`);
  for (const link of links) console.log(`  ${link}`);
}

main();

