# Knowledge Base

Agent 读取本地知识库时，优先读取：

- `index.jsonl`：文章元数据和摘要索引
- `wechat/`：微信公众号文章正文 Markdown
- `link_queue.jsonl`：待导入或已导入的公众号链接队列
- `failed_links.jsonl`：导入失败的链接和错误原因

每篇文章的 Markdown frontmatter 里会包含统计字段：

- `read_count`
- `like_count`
- `old_like_count`
- `wow_count`
- `share_count`
- `comment_count`
- `play_count`
- `metrics_status`

如果 `metrics_status` 是 `not_in_static_html`，说明原始 HTML 里没有这些统计数据，需要用公众号后台导出数据或带登录态的合规数据源补齐。

如果 `metrics_status` 是 `merged_from_csv`，说明统计数据来自 `wechat-kb/merge-metrics.js` 合并的后台 CSV/JSON。

推荐召回流程：

1. 用 `wechat-kb-search "关键词"` 查找相关文章。
2. 读取搜索结果里的 Markdown 文件。
3. 根据 Markdown frontmatter 追溯原始来源。
