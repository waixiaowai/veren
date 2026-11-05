# @veren/forum-media

Byte intake, storage adaptation, and attachment billing.

## When To Use It

Depend on this package when a member uploads an image or an attachment, when attachments are bound to a topic, or when someone downloads one that costs points.

Do **not** use it to decide whether content may be published. Media holds no topic state; it only reads whether a topic is still readable so a deleted topic's files stop being downloadable.

## What It Contains

| Module | Contents |
| --- | --- |
| `upload.ts` | `uploadImage` (sniffed type), `uploadAttachment` (whitelisted), `updateDownloadScore` |
| `download.ts` | `downloadAttachment` — the authorise-then-charge path |
| `policy.ts` | Extension whitelist, size cap, file name, image signature sniffing |
| `ports.ts` | `StorageDriver` (the five backends behind one interface) and `AttachmentStore` |

## The Rules It Enforces

- **先鉴权再出地址.** A storage URL is never handed to someone who has not paid for it.
- **扣分与下载记录同事务.** The deduction, the ledger entry and the purchase record commit together, so a member is never charged without a receipt — and a concurrent second request finds the receipt and is charged once.
- **Extension whitelist, default deny.** An empty whitelist refuses everything rather than allowing everything, because a site that switched attachments off should not silently accept them.
- **Images are sniffed, never trusted.** The bytes decide the type; a client that names an executable `a.png` is refused.
- **The uploader downloads their own file free**, and so does anyone when the price is zero.
- **A storage failure creates no row.** The attachment record is written only after the object landed.
- **Only the uploader changes a price**, so an operator cannot quietly make someone else's file expensive.

## Development

```bash
pnpm --filter @veren/forum-media test
pnpm --filter @veren/forum-media typecheck
pnpm --filter @veren/forum-media build
```

Source files carry bilingual (Chinese/English) JSDoc.
