---
title: UI and UX Design Deconstruction Workflow
description: Turn an inspiring website into evidence, reusable principles, and a validated product design, using Zhihu as a guided exercise.
sidebar:
  order: 19
  label: UI Design Deconstruction
  hidden: false
draft: false
lastUpdated: 2026-11-06
---

English | [中文](./ui-design-deconstruction.cn/)

This tutorial teaches a repeatable sequence: **observe evidence, explain decisions, abstract principles, transfer them to your product, and validate the result through user tasks**. Its outcome is a design rationale, not a look-alike screenshot.

## 1. Core Idea

### 1.1 Essence

The essence of a design is not its blue, radii, or cards. It is **how information priority, layout, and feedback reduce the cost of a particular user's task**.

Replace “it looks good” with a testable statement:

> When [target user] performs [task], the interface uses [observable technique] to emphasize [primary information or action], reducing [specific cost]. Transfer [principle], not [surface styling].

Zhihu exercise: a person browsing a content feed may scan titles first, use excerpts to judge value, and treat engagement controls as secondary. The supplied home-page screenshot supports this interpretation; motion and end-to-end task outcomes still require validation.

### 1.2 Three Levels

| Level | Question | Transferable result |
| --- | --- | --- |
| Surface | Which colors, typography, spacing, and controls are present? | Tokens and component specifications |
| Structure | What appears first, what recedes, and how is content grouped? | Hierarchy, layout patterns, and page skeletons |
| Strategy | Which user goal does this arrangement serve? | Design principles and decision rules |

Collecting only the surface creates a page that resembles Zhihu. Understanding structure and strategy creates a design appropriate to your product.

### 1.3 Boundaries

- Study hierarchy and interaction patterns. Do not copy brand marks, illustrations, copy, or complete visual assets.
- Bind every observation to a screenshot, URL, date, viewport, and account state. Websites vary across versions and users.
- Automated access was restricted, but the user supplied four desktop screenshots. The case separates **visible facts, design interpretations, and unverified behavior**. Exact colors, spacing, and motion still require browser measurement.
- This is a design-method tutorial, not a complete product requirements or system architecture specification.

## 2. Final Deliverables

| ID | Deliverable | Minimum content | Acceptance criterion |
| --- | --- | --- | --- |
| D1 | Task definition | User, context, core task, and exclusions | One sentence explains the investigation |
| D2 | Evidence board | Screenshots, URL, date, viewport, and annotations | Every conclusion links to evidence |
| D3 | Task and information map | Main path, page responsibilities, priorities | User goals replace menu-driven analysis |
| D4 | Deconstruction report | Layout, hierarchy, type, color, components, feedback | Observation, interpretation, and hypothesis are distinct |
| D5 | Design principles | Three to seven actionable rules | Each rule guides a tradeoff |
| D6 | Transfer brief | Your users, task, retained and rejected patterns | No objective merely says “copy Zhihu” |
| D7 | Grayscale wireframes | Landing page and one core-task page | Hierarchy works without color |
| D8 | Tokens and components | Color, type, spacing, and component states | Equivalent elements follow equivalent rules |
| D9 | Clickable prototype | Success, loading, empty, failure, and return paths | One end-to-end task can be completed |
| D10 | Validation record | Heuristics, user tasks, problems, and revisions | Outcomes, not designer preference, drive acceptance |

## 3. Workflow

Allow two to three hours for a first pass. Keep the order: **task before screenshots, structure before color, principles before transfer**.

### 3.1 Step One Define

**Ten minutes.** Write your product type, one user, one frequent task, and the experience problem to solve. Add exclusions and select one reference scenario rather than an entire website.

For the Zhihu exercise, study web content discovery: choose an item worth reading, open it, and return. Observe navigation, feed items, and supporting regions. Do not attempt to reproduce branding, recommendation algorithms, authentication, or every page.

**Produce D1.** Narrow any definition containing “all users” or “all features.”

### 3.2 Step Two Capture

**Fifteen minutes.** Open the [Zhihu home page](https://www.zhihu.com/). Record URL, date, viewport, login state, and access restrictions. Capture a desktop and a narrow viewport without mixing their rules. Screenshot the first screen, navigation, one feed item, supporting content, and every step of “select, open, return.” Assign evidence IDs such as `ZH-CARD-01`.

| Evidence ID | Page and state | User goal | Observable fact | Possible purpose | Open question |
| --- | --- | --- | --- | --- | --- |
| ZH-CARD-01 | Default feed | Judge whether to read | Fill from your screenshot | Explain from evidence | Does it hold for another item? |

**Supplied evidence register:** IDs follow the order of the four user-provided desktop screenshots. Avatars, notifications, and creator data indicate personalized or signed-in contexts. Exact URLs, viewport dimensions, and capture date were not supplied.

| Evidence ID | Scenario | Directly observable | Not established |
| --- | --- | --- | --- |
| `ZH-HOME-01` | Recommended feed | Global header, central creation and feed, creator and trend rail | Recommendation logic, breakpoints, sticky behavior |
| `ZH-DETAIL-01` | Question detail | Question and actions above answers; main reading column and supporting media | Completion, return-position restoration |
| `ZH-CREATE-01` | Creator center | Creator navigation at left, creation and topic discovery in center, announcements at right | Feature frequency and collapse behavior |
| `ZH-SEARCH-01` | Question search | Creator navigation, query, filters, aligned results, repeated answer actions | Relevance and URL state synchronization |

**Produce D2.** If the page is unavailable, leave unknowns blank rather than inventing observations.

### 3.3 Step Three Tasks

**Ten minutes.** List verbs: discover, judge, open, return, continue. For each step, record what the user needs to know. Mark “judging value” as the critical step in this exercise.

```text
Reader: enter feed → scan titles and excerpts → open question → read → return
Evaluator: view question → assess author context → read → vote, comment, or collapse
Creator: enter creator center → start or seek inspiration → inspect trends → select topic
Answerer: search questions → sort and filter → compare metrics → select → answer
```

The home page does not represent the entire product. Discovery supports selection, detail supports reading, creator center supports starting and finding topics, and search supports comparison and action.

**Produce the task portion of D3.** Losing the previous position on return is an experience defect even when the visuals look polished.

### 3.4 Step Four Structure

**Fifteen minutes.** Zoom the screenshot to 25 percent and note the first three visual regions. Cover detail with rectangles for navigation, primary content, supporting content, and actions. Assign exactly one responsibility to each region. Measure container, columns, gaps, and sticky or scrolling behavior later.

| Page | Skeleton | Primary-task region | Interpretation |
| --- | --- | --- | --- |
| Feed | Header, main column, supporting rail | Central feed | Secondary discovery remains visually subordinate |
| Detail | Header, question summary, answer column, rail | Question and continuous answers | Selection shifts into sustained reading |
| Creator | Header, left navigation, card workspace, rail | Creation, inspiration, and trends | Linear consumption becomes parallel choice |
| Search | Header, left navigation, broad workspace | Result table and row actions | Focused comparison displaces secondary content |

The screenshots establish that structure changes with task. Reduced decision cost remains an interpretation requiring user testing. Do not adopt a column count without the corresponding high-frequency tasks.

**Produce the information portion of D3.** Mark every region essential, supporting, or deferrable.

### 3.5 Step Five Hierarchy

**Fifteen minutes.** For one content item, identify first, second, and third attention. Determine whether the title, media, or metrics dominate; what supports value judgment; and how proximity, alignment, and separation group information. Compare three consecutive items and test long titles, missing media, and promoted content.

Write rules rather than adjectives:

> In discovery, titles support scanning and excerpts support judgment. Engagement actions remain available without unconditionally competing for primary attention.

**Hierarchy evidence from the screenshots:**

- `ZH-HOME-01`: repeated bold titles, excerpts, then lightweight actions. Blue concentrates on navigation and primary actions rather than every field.
- `ZH-DETAIL-01`: the question title is strongest; summary and question actions follow. Answers introduce author and collection context before long-form body text.
- `ZH-CREATE-01`: publish is the strongest left action; start creating occupies the main workspace. Inspiration, trends, and campaigns form distinct card regions.
- `ZH-SEARCH-01`: query precedes filters, filters precede aligned results, and each row ends in a repeated answer action.

**Produce the hierarchy portion of D4.** Revise this candidate against your evidence.

### 3.6 Step Six Measure

**Twenty minutes.** Inspect elements in browser developer tools and verify measurements in Figma. Computed CSS is evidence, not automatically proof of design intent.

| Dimension | What to record |
| --- | --- |
| Color | Actual value and semantic use for text, surface, divider, brand, and focus |
| Typography | Size, weight, line height, fallback, and content role |
| Spacing | Within controls and items, between items, and between major regions |
| Boundaries | When fill, border, radius, or whitespace performs grouping |
| Layout | Container, columns, margins, and changes across viewports |
| Feedback | Trigger, visible response, interruption, and reversal for hover, expand, load, and return |

The following are **exercise starting values, not Zhihu measurements**:

| Semantic token | Starting value | Role |
| --- | --- | --- |
| `color.brand` | `#2563EB` | Brand and primary links, subject to contrast testing |
| `color.text.primary` | `#1F2937` | Titles and body copy |
| `color.text.secondary` | `#64748B` | Supporting copy, subject to contrast testing |
| `color.surface` | `#FFFFFF` | Content surface |
| `color.page` | `#F6F7F9` | Page background |
| `space.1` through `space.6` | `4 / 8 / 12 / 16 / 24 / 32px` | Control internals through region grouping |
| `font.body` | `16px / 1.75` | Initial long-form reading specification |
| `radius.control` | `6px` | Initial control radius |

The screenshots support relational observations: blue navigation and primary actions, near-black body text, lighter secondary text, pale workspaces, and white surfaces. Feed items rely mainly on whitespace, search rows use subtle separators, and creator regions use more cards. These are not exact pixel-color or computed-CSS measurements.

**Produce the specification portion of D4.** Record evidence and viewport; use “unknown” when measurement is unavailable.

### 3.7 Step Seven Components

**Fifteen minutes.** Circle repeated objects and classify them as basic controls, composites, business components, or page regions. State when to use and not use each. Add default, hover, focus, pressed, disabled, and loading states where applicable. Test long text, missing media, empty data, failure, and offline content.

For a content item, define the responsibilities of title, excerpt, source context, optional media, and actions. Titles need explicit wrapping behavior; excerpts should not repeat them; missing media should leave no meaningless hole; icon actions need accessible names and stable geometry.

**Cross-page component map:**

| Component family | Evidence | Reuse rule |
| --- | --- | --- |
| Global navigation | Content navigation in feed and detail; creator context in creator and search | Keep brand and account stable while local navigation changes |
| Creation entry | Lightweight feed prompt, expanded creator workspace | Scale with context while retaining terminology |
| Content item | Feed title and excerpt; detail author, body, and feedback | Share hierarchy, not an identical card for every task |
| Data display | Question metrics and aligned search columns | Align repeated comparisons by column |
| Primary action | Publish and answer | Maintain a clear primary action without making every button equal |
| Supporting entry | Trends, announcements, campaigns, floating help | Do not compete with the main task; test keyboard and narrow screens |

**Produce the component portion of D4.** A default state alone is not a complete component analysis.

### 3.8 Step Eight Principles

**Ten minutes.** Write “When [context], do [action] so that [value]; do not use it when [exception].” The screenshots support these candidate principles, while efficiency claims still require testing:

1. Repeat item order in continuous discovery to create a scanning rhythm; do not force feed density into long-form reading.
2. Prioritize titles over secondary metadata and metrics when judging a topic.
3. Prefer spacing and alignment for grouping before adding cards and borders.
4. Restore browsing context when returning from detail.
5. Remove supporting columns when they do not support the primary task.
6. When browsing becomes comparison, use aligned data and a consistent row-level next action instead of summary cards.
7. Let local navigation and information density change by workspace while brand, account, and basic-control semantics remain stable.

**Produce D5.** Delete untestable statements such as “make it beautiful.”

### 3.9 Step Nine Transfer

**Fifteen minutes.** Before drawing, make a transfer matrix:

| Reference pattern | User value | Does my context match? | My decision |
| --- | --- | --- | --- |
| Continuous feed | Compare candidates | Knowledge users filter often | Retain order, prioritize title and project context |
| Supporting column | Secondary discovery | Users seek specific material | Remove to protect focus |
| Item actions | Save or interact | Saving is frequent; public interaction is not | Retain save, reduce public actions |
| Brand blue | Recognition and link semantics | Brand differs | Transfer semantics, not the color value |

Complete: “For [user], I am designing [page] to accomplish [task]. I transfer [principle], reject [pattern], and judge success through [observable result].”

**Produce D6.** Do not begin visual polishing yet.

### 3.10 Step Ten Wireframe

**Twenty minutes.** Draw the landing page and core-task page in grayscale. Use realistic content before placing containers. Establish three levels with type, weight, and spacing. Prototype the main and return paths plus loading, empty, failure, and long-content variants. Check primary attention at 25 percent zoom.

**Produce D7.** Ask someone unfamiliar with the work what the page does, where to look first, and what to do next. Revise structure if any answer is unclear.

### 3.11 Step Eleven Visualize

**Twenty minutes.** Bind components to semantic tokens rather than selecting isolated colors. Use a compact type scale and `4px × n` as a regular spacing baseline, documenting optical exceptions. Buttons use explicit verbs. Errors explain what happened and what to do next.

Specify trigger, changed properties, duration, easing, interruption, and reduced-motion behavior for microinteractions. Feedback must not shift layout. Check visible focus, focus order, accessible icon names, and non-color status cues. Normal text needs at least 4.5:1 contrast and large text at least 3:1 under the applicable [WCAG 2.2](https://www.w3.org/WAI/WCAG22/quickref/) criteria. Where localization applies, reserve roughly 30 percent text expansion rather than fixing widths to labels.

**Produce D8 and D9.** Visual completion is not usability acceptance.

### 3.12 Step Twelve Validate

**At least thirty minutes.** Review the prototype against [Nielsen's ten heuristics](https://www.nngroup.com/articles/ten-usability-heuristics/). Grade issues from 0 to 4 and prioritize severity 2 and above. Then recruit five target users and state tasks as goals without revealing steps:

> “Find content relevant to your current project that is worth reading later, and save it.”

| Metric | Recording method | Initial target |
| --- | --- | --- |
| Completion | Separate unassisted, assisted, and failed attempts | Suggested core-task target at least 90 percent; interpret with sample size |
| Time | Start to observable end state; report median | Compare with an old version or measured comparable task |
| Errors | Count actions that diverge from the goal | Diagnose causes rather than optimizing a number alone |
| Assistance | Count facilitator hints and external help | Investigate repeated assistance |
| SEQ | Ask task ease immediately on a 1–7 scale | Suggested target at least 5.5 |

Record “evidence, problem, revision, retest.” User tasks reveal usability issues, not commercial value; retention and value require separate post-launch evidence.

**Produce D10.** Deliver principles, tokens, components, a core prototype, and validation records—not a replica.

## 4. Worked Example

### 4.1 Case Synthesis

The screenshots reveal three system-level rules:

1. **One brand, multiple information architectures:** global orientation remains stable while the main region changes for discovery, reading, creation, and filtering.
2. **One visual language, multiple densities:** blue actions, dark titles, and secondary gray persist; feeds use whitespace, workspaces use cards, and search uses a table.
3. **One action, different contexts:** creation is a lightweight start on the home page and a primary workspace task in creator center; answering occurs in both detail and search at different decision stages.

Also record risks rather than only praise:

| Risk | Evidence | Response in your design |
| --- | --- | --- |
| Many creator-workspace entries | Navigation, creation, inspiration, trends, announcements, and campaigns coexist | Reduce by audience frequency and test primary-action discovery |
| Pale, small search metrics may burden reading | Secondary values are visually weaker than question titles | Test contrast and size; light must not mean illegible |
| Supporting rails may distract | Feed and detail contain trends or media | Defer, collapse, or remove during focused tasks |
| Static images prove no interaction completeness | Focus, loading, errors, restoration, and narrow screens are absent | Make them mandatory prototype tests |

### 4.2 Transfer Example

For a freelancer knowledge base, retain title-first scanning, stable item order, secondary context, and return-position restoration. Replace author and engagement metadata with project, update time, and material type. Replace public engagement with save and open. Remove a supporting discovery column when it has no frequent user value. Apply your own brand tokens and test whether users can find and save a specified item without losing list context.

A sound conclusion is:

> I extracted title-led scanning, repeated comparison structure, and secondary judgment cues—not a blue three-column “Zhihu style.” Because my users perform goal-directed retrieval, I retain item hierarchy and remove secondary discovery.

## 5. Review Checklist

### 5.1 Evidence

- [ ] Every case claim has a screenshot ID and visible state; date, URL, and viewport are recorded or explicitly unavailable.
- [ ] Observation, interpretation, and hypothesis remain distinct.
- [ ] The main path, return path, and an exception are covered.
- [ ] Protected brand and content assets are not copied.

### 5.2 Design

- [ ] Tasks precede structure.
- [ ] First, second, and third information levels are explicit.
- [ ] Principles support concrete retain-or-reject decisions.
- [ ] Grayscale hierarchy works without brand color.
- [ ] Tokens are semantic; states and extreme content are complete.
- [ ] Feedback, keyboard operation, contrast, and reduced motion are considered.

### 5.3 Outcome

- [ ] The prototype supports an end-to-end task.
- [ ] Heuristic review and target-user task testing are complete.
- [ ] Metrics have definitions and raw records.
- [ ] One sentence explains what was transferred and why it fits.

## 6. Common Failures

| Symptom | Cause | Correction |
| --- | --- | --- |
| Many screenshots but no direction | No task definition | Return to D1 and retain material for one task |
| Close resemblance but poor product fit | Structure copied without context | Repeat the transfer matrix and reject irrelevant patterns |
| Cards everywhere yet still cluttered | Borders replacing grouping | Establish proximity, alignment, and type first |
| A palette without visual consistency | No semantic or state rules | Define semantic text, surface, and feedback tokens |
| Real content breaks the default state | Missing extreme states | Add long content, empty, loading, and failure cases |
| Designer confidence but user confusion | Taste treated as usability evidence | Run unprompted tasks and revise from evidence |

## 7. References

- [Zhihu home page](https://www.zhihu.com/): observation entry for this exercise; record actual access and version.
- [Nielsen Norman Group usability heuristics](https://www.nngroup.com/articles/ten-usability-heuristics/): design-time review framework.
- [W3C WCAG 2.2 quick reference](https://www.w3.org/WAI/WCAG22/quickref/): contrast, keyboard, and accessible-state criteria.
- [Nielsen Norman Group task success rate](https://www.nngroup.com/articles/success-rate-the-simplest-usability-metric/): an introduction to observable usability outcomes.
