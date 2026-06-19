const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");

const repoRoot = path.resolve(__dirname, "..");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "wechat-kb-ingestor-"));
const fixtures = path.join(tmp, "fixtures");
fs.mkdirSync(fixtures, { recursive: true });

const articlePath = path.join(fixtures, "article.html");
fs.writeFileSync(
  articlePath,
  [
    "<html><body>",
    '<h1 id="activity-name">跨境电商杯垫选品分析</h1>',
    '<span id="js_name">样例公众号</span>',
    '<em id="publish_time">2026-06-19</em>',
    '<div id="js_content"><p>这是一篇关于杯垫产品、欧美用户偏好和社交媒体内容策略的文章。</p></div>',
    "<script></script>",
    "</body></html>",
  ].join("\n"),
  "utf8"
);

function run(args, input) {
  return execFileSync("node", args, {
    cwd: tmp,
    input,
    encoding: "utf8",
    env: { ...process.env },
  });
}

run([path.join(repoRoot, "discover.js"), "--query", "杯垫"], "https://mp.weixin.qq.com/s/e1oIZOG4zuH0RQi-jZR_9A");
run(
  [path.join(repoRoot, "auto-ingest.js"), "--topic", "杯垫", "--file", articlePath],
  "https://mp.weixin.qq.com/s/e1oIZOG4zuH0RQi-jZR_9A?utm_source=test"
);
run([path.join(repoRoot, "ingest.js"), articlePath]);

const metricsPath = path.join(tmp, "metrics.csv");
fs.writeFileSync(
  metricsPath,
  [
    "source,title,read_count,like_count,wow_count,share_count,comment_count,play_count",
    `${articlePath},跨境电商杯垫选品分析,1234,56,7,8,9,10`,
  ].join("\n"),
  "utf8"
);

run([path.join(repoRoot, "merge-metrics.js"), metricsPath]);
const searchOutput = run([path.join(repoRoot, "search.js"), "杯垫 欧美"]);
if (!searchOutput.includes("跨境电商杯垫选品分析")) {
  throw new Error("Smoke test failed: search did not find ingested article");
}

const markdown = fs.readFileSync(path.join(tmp, "knowledge", "wechat", fs.readdirSync(path.join(tmp, "knowledge", "wechat"))[0]), "utf8");
if (!markdown.includes('metrics_status: "merged_from_csv"') || !markdown.includes("read_count: 1234")) {
  throw new Error("Smoke test failed: metrics were not merged into Markdown");
}

console.log("smoke ok");
