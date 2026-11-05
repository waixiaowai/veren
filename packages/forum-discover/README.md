# @veren/forum-discover

Making content findable again — and degrading harmlessly when it cannot.

## When To Use It

Depend on this package when a topic, article or member must be searchable, when the search index must be refreshed after a content change, when an operator triggers a full rebuild, or when a sitemap and the navigation assets (category tree, tags, links) are needed.

Do **not** need it for correctness. Every one of these is a projection: the authoritative data is the content table, and the index can always be rebuilt from it.

## What It Contains

| Module | Contents |
| --- | --- |
| `search.ts` | `search` (degrading), `refreshDocument`, `dropDocument`, `Reindexer`, `snippetOf` |
| `sitemap.ts` | `generateSitemap`, `renderShard`, `renderIndex`, `escapeXml`, `sitemapEntryPoint` |
| `nav.ts` | `categoryTree`, `flattenCategories`, `tagList`, `linkList` |
| `ports.ts` | `SearchIndex`, `NavStore`, `SitemapSink`, `DiscoverLog` |

## The Rules It Enforces

- **An unavailable index returns an empty page and a log line**, never a server error — an empty result is wrong but harmless; a 5xx tells the reader the site is broken.
- **A document that is no longer public is removed**, not skipped: "the row vanished between publish and indexing" is exactly when a stale entry must go.
- **Index updates never block a write.** They run after commit and swallow their own failures.
- **A second rebuild joins the first** instead of starting another scan, so an impatient operator cannot launch five passes over the same table.
- **Sitemaps are written to storage**, not served from memory, so a CDN can host them; the entry point reports "not generated yet" rather than inventing an empty map.
- **Sitemap XML is escaped.** A community writes `&` constantly, and one unescaped ampersand silently makes the whole file unparseable.

## Development

```bash
pnpm --filter @veren/forum-discover test
pnpm --filter @veren/forum-discover typecheck
pnpm --filter @veren/forum-discover build
```

Source files carry bilingual (Chinese/English) JSDoc.
