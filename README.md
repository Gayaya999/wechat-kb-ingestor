# WeChat KB Ingestor

A lightweight local CLI pipeline for turning WeChat Official Account articles into an agent-readable Markdown knowledge base.

It supports a compliant semi-automated workflow:

1. Automatically search configured topics or account/IP names when a search provider is configured.
2. Or read browser search results, exported account archives, local HTML, and pasted links.
3. Extract and queue `mp.weixin.qq.com/s/...` links locally.
4. Batch convert article pages into Markdown.
5. Merge metrics exported from your own backend or analytics tools.
6. Let your agent read `knowledge/index.jsonl` and `knowledge/wechat/*.md`.

## Install

Use directly from the repo:

```bash
npm install
npm link
```

Then run the CLI commands from any workspace where you want a `knowledge/` folder:

```bash
wechat-kb-auto --topic "AI FDE 岗位" --ingest
wechat-kb-auto --ip "中新经纬" --ingest
wechat-kb-discover --query "AI FDE 岗位"
wechat-kb-batch-ingest
wechat-kb-search "FDE Palantir OpenAI"
```

Or run without linking:

```bash
node auto-ingest.js --topic "AI FDE 岗位" --ingest
node discover.js --query "AI FDE 岗位"
node batch-ingest.js
node search.js "FDE Palantir OpenAI"
```

## Workflow

### Automatic topic or IP/account ingestion

For topic-based discovery:

```bash
wechat-kb-auto --topic "AI FDE 岗位" --limit 30 --ingest
```

For a specified IP/account name:

```bash
wechat-kb-auto --ip "中新经纬" --limit 50 --ingest
```

For a specified account plus topic filter:

```bash
wechat-kb-auto --ip "中新经纬" --topic "FDE" --limit 50 --ingest
```

Automatic web search requires one of these provider configs:

```bash
export SERPAPI_KEY="..."
```

or:

```bash
export GOOGLE_API_KEY="..."
export GOOGLE_CSE_ID="..."
```

Without a provider, `wechat-kb-auto` still accepts exported files or pasted links:

```bash
wechat-kb-auto --ip "某公众号" --file ./account-history.html --ingest
cat ./links.txt | wechat-kb-auto --topic "AI FDE 岗位" --ingest
```

Important: public WeChat pages generally do not expose a complete account archive. "All articles for an IP/account" means all links discoverable through your configured search provider, or all links present in an account history/export file you provide.

### Browser-assisted discovery

Generate a search query:

```bash
wechat-kb-discover --query "跨境电商 杯垫"
```

Search this in your browser:

```text
site:mp.weixin.qq.com/s 跨境电商 杯垫
```

Copy search result text or a group of article URLs, then queue article links:

```bash
pbpaste | wechat-kb-discover --query "跨境电商 杯垫"
```

You can also read from a file or clipboard:

```bash
wechat-kb-discover --query "跨境电商 杯垫" --file ./search-results.html
wechat-kb-discover --query "跨境电商 杯垫" --clipboard
```

Batch ingest queued links:

```bash
wechat-kb-batch-ingest
wechat-kb-batch-ingest --limit 20
wechat-kb-batch-ingest --retry-failed
```

Ingest one article or one local HTML file:

```bash
wechat-kb-ingest "https://mp.weixin.qq.com/s/xxxx"
wechat-kb-ingest ./article.html
```

Merge metrics exported from your own WeChat backend or third-party analytics:

```bash
wechat-kb-merge-metrics ./examples/metrics.csv
```

Supported CSV/JSON fields:

```csv
source,title,read_count,like_count,old_like_count,wow_count,share_count,comment_count,play_count
https://mp.weixin.qq.com/s/example,Example WeChat Article,1234,56,,7,8,9,10
```

Search the local knowledge base:

```bash
wechat-kb-search "FDE 岗位 AI圈"
```

## Output

Generated local files:

- `knowledge/index.jsonl`: metadata index, one article per line.
- `knowledge/wechat/*.md`: article Markdown files with YAML-style frontmatter.
- `knowledge/link_queue.jsonl`: discovered links and queue status.
- `knowledge/failed_links.jsonl`: failed imports and error messages.

Markdown frontmatter includes:

```yaml
id: "..."
source: "https://mp.weixin.qq.com/s/..."
source_type: "url"
title: "..."
author: "..."
published_at: ""
ingested_at: "..."
read_count: ""
like_count: ""
old_like_count: ""
wow_count: ""
share_count: ""
comment_count: ""
play_count: ""
metrics_status: "not_in_static_html"
```

When metrics are merged from CSV/JSON, `metrics_status` becomes:

```yaml
metrics_status: "merged_from_csv"
```

## Compliance Boundary

This tool is intentionally conservative:

- It processes public article URLs, local HTML files, and metrics you are allowed to export.
- It does not bypass login, simulate the WeChat client, defeat anti-scraping systems, or collect private data.
- Public WeChat HTML often does not include read/like/share metrics. Use exported backend CSV/JSON to merge metrics.

## Development

```bash
npm test
```

The smoke test runs discovery, local HTML ingestion, metric merging, and search in a temporary directory.

## License

MIT
