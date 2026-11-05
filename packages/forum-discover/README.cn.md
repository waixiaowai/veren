# @veren/forum-discover

让内容重新可被找到——并且在做不到时无害降级。

## 什么时候用它

当话题、文章或成员需要可被检索，当内容变化后需要刷新检索索引，当运营者触发完整重建，或当需要站点地图与导航资产（节点树、标签、友链）时，依赖本包。

**不要**为了正确性而依赖它。这些都是投影：权威数据是内容表，索引随时可以从它重建。

## 它包含什么

| 模块 | 内容 |
| --- | --- |
| `search.ts` | `search`（降级）、`refreshDocument`、`dropDocument`、`Reindexer`、`snippetOf` |
| `sitemap.ts` | `generateSitemap`、`renderShard`、`renderIndex`、`escapeXml`、`sitemapEntryPoint` |
| `nav.ts` | `categoryTree`、`flattenCategories`、`tagList`、`linkList` |
| `ports.ts` | `SearchIndex`、`NavStore`、`SitemapSink`、`DiscoverLog` |

## 它强制执行的规范

- **索引不可用返回空页并记一条日志**，绝不返回服务器错误——空结果错但无害；5xx 会告诉读者站点坏了。
- **不再公开的文档被移除**而不是跳过：「行在发布与索引之间消失了」正是陈旧条目必须清掉的时刻。
- **索引更新从不阻塞写入。** 它们在提交之后运行，并吞掉自己的失败。
- **第二次重建合并到第一次**而不是再启动一次扫描，因此不耐烦的运营者无法对同一张表启动五次遍历。
- **站点地图写进存储**，不从内存提供，因此 CDN 可以直接托管；入口在尚未生成时报告「未生成」而不是伪造一张空地图。
- **站点地图 XML 被转义。** 社区天天写 `&`，一个未转义的与号就会让整个文件静默无法解析。

## 开发

```bash
pnpm --filter @veren/forum-discover test
pnpm --filter @veren/forum-discover typecheck
pnpm --filter @veren/forum-discover build
```

源码的 JSDoc 一律双语（中/英）。
