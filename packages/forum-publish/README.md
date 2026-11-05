# @veren/forum-publish

Turning a submission into content with an owner, a category, tags, and an admission decision.

## When To Use It

Depend on this package when a member publishes or edits a topic, a tweet, a question or an article, and when an administrator approves, rejects, pins, recommends or removes one.

Do **not** use it to decide whether content is allowed. That is `@veren/forum-trust`, and this package's only admission logic is a call to its gate. It also sends no notification and grants no reward: it emits an event after the transaction commits.

## What It Contains

| Module | Contents |
| --- | --- |
| `create.ts` | `PublishService.publishTopic` — validate everything, take the admission decision, then write once |
| `lifecycle.ts` | `editTopic`, `removeTopic`, `approveTopic`, `rejectTopic`, `setTopicSticky`, `setTopicRecommend`, `approveArticle`, `removeArticle` |
| `tags.ts` | Title, tag, vote-draft and bounty validation plus tag normalisation |
| `ports.ts` | `PublishStore` — the transactional seams |

## The Rules It Enforces

- **Every check runs before the first write.** A rejection leaves no row behind: no topic, no counter bump, no deducted points.
- **The admission decision is taken before the transaction.** Review content is *born* `pendingReview`; it is never published and then hidden.
- **The bounty is escrowed with the content.** A question can never carry a bounty its author never paid, and an unaffordable bounty refuses the whole publish.
- **A category must accept the kind.** A discussion cannot land in a question-only node, nor a question in a discussion node.
- **An author never edits pending content.** That is the obvious way to smuggle content past review, so the state machine refuses it.
- **Deletion refunds only what makes sense.** An unanswered question returns its bounty; an answered one does not — the answer already earned it.
- **Approval is idempotent.** Approving an already-published topic is a no-op, so a double-click cannot inflate a member's topic count.

## Development

```bash
pnpm --filter @veren/forum-publish test
pnpm --filter @veren/forum-publish typecheck
pnpm --filter @veren/forum-publish build
```

Source files carry bilingual (Chinese/English) JSDoc.
