# Company search

Search 600 synthetic Indian companies by name, former name or registration number (CIN), with state and status filters. Built for the FileSure internship assignment.

**Live site:** https://filesure-company-search-three-beta.vercel.app

## Setup

Requires Node 20.9 or later.

```bash
npm install
npm run dev        # http://localhost:3000
```

| Command | What it does |
|---|---|
| `npm run build` / `npm start` | Production build and server |
| `npm run lint` / `npm run typecheck` | ESLint / TypeScript |
| `npm test` | Unit tests |
| `npm run test:e2e` | Production build, then browser tests. First run `npx playwright install chromium firefox` |

## Architecture

```
public/data/companies.csv   The supplied dataset, unmodified
lib/companies.ts            CSV to typed records; throws on malformed rows
lib/normalize.ts            Case, punctuation, suffixes and CIN formatting
lib/search.ts               Matching, ranking and filters; no React
lib/no-results.ts           Wording for each empty state
app/page.tsx                Reads the URL and renders the first results on the server
components/                 Search state, filters, result card, empty state
tests/                      Unit tests; browser tests in tests/e2e
```

The server sends all 600 records with the page (23 KB compressed), and every later search runs in the browser. The query and filters are kept in the URL, so searches can be shared.

## Search ranking

The data has no duplicate records, but 308 companies share their exact name with another. The main job is telling them apart, so results are never merged and the CIN is always shown.

A match in a higher tier always ranks above one in a lower tier:

1. Exact CIN or LLPIN, then part of one, then a full CIN with up to two errors (labelled as similar)
2. Exact current name
3. Exact former name
4. Name starts with the query
5. Every query word matches, in any order, within one name
6. Spelling mistakes, tried only when nothing above matched

Within tiers 4 to 6, current names come before former names. Remaining ties sort by name, Active first, then CIN.

**Typos.** The first word of a name identifies the company, so it is forgiven most: one typo in 5–6 letters, two in 7 or more. Other words need support from the rest of the query, so "framing" does not return every Trading company. A 4-letter word may have a typo only beside an exact word: "udayan argo" finds Udayan Agro, but "agra" finds nothing.

**Normalisation** is only used for comparison. "Pvt Ltd" equals "Private Limited", but "Limited" and "India" variants stay distinct. Filters run last, so hiding the real matches never triggers guesses.

## Technical decisions

- **No search library.** I benchmarked Fuse.js, MiniSearch and uFuzzy on this data. The required tier order had to be hand-written anyway, and Fuse's fuzzy step returned 102 companies for "agra".
- **Search in the browser.** 600 rows need no database or API. This would need revisiting at tens of thousands of rows.
- **Rendered per request, not static,** so a shared link opens with its results in place, even without JavaScript.
- **TypeScript 6 and ESLint 9,** because Next's lint rules do not support TypeScript 7 yet.

## Testing

Unit tests use real rows, plus sweeps such as finding every company by its CIN, current name and former name. Browser tests run against the production build in Chromium, Firefox and an emulated Pixel 7. They cover the main flows, keyboard use, screen-reader announcements, axe accessibility checks, and overflow from 320 to 1920px and at 200% text size.

## Limitations

- Split words work only at the start of a name: "blue peak infra" works, "infra blue peak" does not.
- Words typed with 3 or fewer letters get no typo tolerance, so "udayan ago" finds nothing.
- Spelling is compared by letters, not sound.
- A location in the search box ("manthan logistics karnataka") finds nothing; use the State filter.
- Typo limits are tuned to this dataset's small vocabulary. Unrelated words close to a brand can still match, such as "mantra" for Manthan.
- The dataset has no LLPs, so LLPIN search is tested only with made-up records.
- Not tested on Safari, a physical phone or with a real screen reader.

## AI use

Built with Claude Code. The full session, with prompts, replies, commands and output, is in [`ai-chats/claude-code-session.md`](ai-chats/claude-code-session.md).
