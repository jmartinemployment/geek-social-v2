# Geek-News-Aggregator: plan

## Context
- Goal: find news articles by topic, prove each is a real `NewsArticle`, and hand verified URLs plus metadata to downstream consumers (starting with Geek-Crawler via GeekAPI), so full text reaches the RAG library and GeekAPI can write blog posts that cite it.
- The aggregator stores **no article body**. Body text stays the crawler's `blocks`; nothing here makes or reads Markdown.
- Discovery and delivery state is not crawl data, so it lives in Postgres: GeekRepository's database (Supabase), schema `news`. The aggregator opens no database connection. Every store call goes aggregator → GeekAPI → GeekRepository → Supabase (see Store path). The crawl itself stays Mongo, reached through GeekAPI. Nothing on the crawl path reads the `news` schema.
- Standalone and reusable: core discovery tables remain consumer-agnostic; downstream integrations track delivery separately in `article_deliveries` or consume via CLI/query.
- Follows `GeekBackend/AGENTS.md`: Postgres is never called directly, all calls go through GeekAPI → GeekRepository → Supabase. An earlier draft of this plan chose Dapper and a direct connection against that rule; that choice is withdrawn.

## Build status (updated 6 Dec 2026)
| Part | State |
|---|---|
| Rewrite (7 Dec) | Owner decision on 7 Dec: the .NET console app is replaced by a Next.js app on Vercel, using GeekAPI as before. Committed on `main` in `/Users/jeffmartin/development/Geek-News-Aggregator` (`b613be6` removes .NET, `53d0307` adds Next.js), **not pushed, not deployed**. Same rules, skip reasons, `api/news` calls and export line. 272 tests pass. Run end to end on this Mac against a stand-in GeekAPI and news site only. See Stack. |
| M1 Discovery, M2 Verification | Ported to TypeScript in `lib/news/` (7 Dec). The .NET version (`21a910e` to `48f68f2`, 146 tests) is in git history. |
| M3, aggregator side (`article_deliveries`, consumer configuration, batch POST, `export`) | Ported (7 Dec). `export` is now the Articles screen's Export button (`GET /api/export?topic&since`), same lines. Tested against a stand-in consumer. |
| M3, GeekAPI and crawler side | Built, in a different shape from section 4: GeekAPI queues each batch (`api/news/batches`, claim, finish) and takes `newsSource` on news runs. Pushed 6 Dec: GeekBackend to `537e48cf`, and the crawler's `news` command (`d5696aa`, with tests in `afe3631`, `e09011f` and `1848c56`) in Geek-Crawler-v2. The crawler suite passes 446 tests. Not run live. See "Resolved by design" below. |
| M4 Quotes, citations, schedule | Not started (no quote code found on 6 Dec); it follows M3. |
| M1a Store path | Done on both sides. Aggregator: `GeekApiNewsStore` replaces the direct Postgres store (`21a910e`). GeekBackend on `main`: the `0118` schema and `NewsDbContext` (`95885f12`), `repo/news/` routes (`1f580f6b`), the GeekAPI `api/news` proxy (`60d7d048`), and the `0119` batch queue with its routes (`29421bce`, `3070876a`, `537e48cf`). Pushed 6 Dec; GeekBackend `main` is at `537e48cf`, and its 6818 unit tests pass at that commit. Both Railway services deployed. GeekAPI `/health` returns 200. GeekRepository's migration run is not yet confirmed. |
| Live run (6 Dec) | Ran end to end through GeekAPI, with no direct database access: a feed was subscribed, `collect` verified 32 articles, `export` returned one, the crawler's `news` command created one run (published, nothing failed), and the verified list read back the article. Consumer delivery to the batch queue works with the aggregator's `X-API-Key` header (`9c53a03`): 45 verified articles were accepted. Not yet run: the batch claim step, which needs a `geek-crawler-news` caller. |
| Fixes (6 Dec) | Aggregator: the BBC's `at_medium` and `at_campaign` tracking parameters are stripped (`a11c6c0`), and one article GeekAPI refuses no longer stops a run (`48f68f2`). GeekRepository: a verified publication date is stored in UTC (committed locally as the latest commit on `main`, **not pushed**; the push deploys to production and needs approval). |
| Sources (6 Dec) | 43 feeds added under topic `ai-news`: 35 news and AI feeds, and 8 organisation blogs flagged as trusted publishers (Hugging Face, NVIDIA, Microsoft AI, Mistral, Cohere, Anthropic research, Claude news, TLDR AI). Personal blogs are excluded. Earlier checks found about 40 feeds that pass the news-markup check, against a target of 100 to 200. The GeekAPI integration tests for the news tables have not run, because they connect directly to the database, which is not allowed. |

**Resolved by design: GeekAPI does not start crawls.** The blocker was `GeekCrawlerService.StartCrawlAsync` throwing `InProcessCrawlUnavailableException`. The design that replaced it: GeekAPI queues each batch (`api/news/batches`, with claim and finish routes). The operator's `news` command in Geek-Crawler-v2 claims the batch and starts one `news` crawl per article through `POST /api/geek-crawler/ingest/runs`, sending `newsSource` and `newsBatchId`. Moving crawl control to GeekAPI is separate open work (`Geek-Crawler-v2/plans/move-crawl-reads-to-geekapi.md`, item 4); this design does not need it.
- The `news` command is committed as `d5696aa`, with its tests in `afe3631`, in Geek-Crawler-v2. The crawler's suite passed (440 tests) on 6 Dec. The aggregator pushes to nothing; `NEWS_CONSUMERS` is `[]` for this consumer.
- Section 4's request shape, `NewsSource` on the run, the `news` crawl type and the quote rules stand either way.
- Under `plans/manual-release.md` (decision 5), an operator releases each batch with the `news` command. GeekAPI receives each batch and queues it; it does not start crawls. See `plans/manual-release.md`, "Crawls (decided)".

**Differences from the tables below, as built**
- `discovered_articles` also has `resolved_url_hash` (unique; two links to one article verify it once, the second ends
  `duplicate_article`), `skip_detail` and `discovered_at`. `collection_run_feeds` also has `skip_detail` and `items_without_link`.
- robots.txt is read for every address requested, redirect hops included, not only the final one.
- A feed item whose link is not http(s) is recorded `invalid_url`.
- A fourth command, `add-feed`, subscribes to a feed.
- A `datePublished` with no offset is read as UTC and may be up to 14 hours ahead of now.
- A wrapper link that answers 200 with a page (Google News) ends `jsonld_missing` or a robots reason, not `unresolved_redirect`.

## Next steps (6 Dec 2026)

Work through these in order. Each gate needs the one before it.

1. **Confirm the migrations ran.** Read GeekRepository's Railway deploy log for `SqlMigrationRunner`: 0118 and 0119 applied, with no critical errors. Then check GeekRepository's `/health`. It has no public domain, so check it through GeekAPI's logs. GeekAPI's `/health` already returns 200 with `database: ok`, but that does not show the news tables exist.
   *6 Dec:* the GeekRepository deploy log (`ef803ceb-917a-48d0-9190-ba02492445e2`, 14:21 UTC) shows `Applying SQL migration` for both `0118_news_schema.sql` and `0119_news_batch_queue.sql`, with no error line. The runner logs no success line, so "applied" is inferred from the absence of errors. GeekRepository has no public domain (checked 6 Dec), so its `/health` is reachable only inside Railway. GeekAPI's logs show `geek-repository.railway.internal:5050/health` returning 200 at 15:30 UTC on 6 Dec. The news tables themselves are still unchecked.
2. **Test the news schema and batch queue through GeekRepository, against production Supabase.** The direct-database test file is removed. `GeekBackend.IntegrationTests/NewsRoutesLiveTests.cs` calls the batch route through GeekAPI. Its two refusal cases (wrong key, batch without its run) pass against production. Test rows stay in production, scoped to topic `ai-news-test`.
   *6 Dec, two production runs:* a third case sent a batch naming an article GeekAPI never verified, and GeekAPI accepted it (202). A fourth attempt with a malformed article id was also accepted. Each run queued one batch for `ai-news-test` in production. Both cases were removed from the test. Finding: the batch route does not check that the articles were verified. No route removes queued batches, so the two stay queued unless you decide otherwise.
3. **Live check of M3.** Done 6 Dec through GeekAPI (see Build status). The run's report read back as `complete`, `Published`, with no failures.
4. **Check the M3 tests against the plan.** Done 6 Dec. The mixed accepted, duplicate and rejected batch is tested (`tests/GeekNewsAggregator.Tests/CollectorTests.cs`, `AcceptedAndDuplicatesAreHandedOffAndRejectedIsRefused`). `dotnet test` passes 146 of 146.
5. **M4: quotes, citations and the Railway cron.** Step 3 has passed, so M4 can start. It needs decisions first: where the cron runs, and which key it uses.

**Still open at 6 Dec (each needs a decision or access from the owner)**
- **Refused articles.** 316 articles were refused by GeekAPI with a 500 on verify (a publication date with a non-UTC offset). The fix is in `GeekRepository` (`eeea2945`, pushed) and was deployed after that run. Those 316 rows are still `discovered`, and collect skips URLs it has seen, so they are not re-verified. No route removes them. Decide: add a removal route, or leave them.
- **Batch claim.** Needs a `geek-crawler-news` caller and key in production. Decide whether to add it.
- **Failed posts.** The block on rescheduling a failed post's draft is pushed (`4419d109`). It has not been run against the live database. Confirm with one failed post.
- **Source target.** 43 feeds are subscribed under `ai-news`, with 633 articles verified across 19 publishers. The target is 100 to 200, and most verified volume so far is general tech. More candidates need checking, and each new feed is a production row.
- **Cleanup.** The aggregator's production key and the `flow-test` and `ai-news` test data are still live. Decide when to remove them.
- **Database tests.** Step 2 is rewritten to run through GeekRepository's routes against production. The tests are not yet written or run.

**Outside this plan (pushed 6 Dec)**
- GeekBackend is pushed to `91939dae`. That includes the post timer removal, the release route and the Reel preparation removal (`0025da9d` to `2b99f309`), and the billing sweep removal (`91939dae`).
- Geek-Social-v2 planner: pushed to `36a818d`, with the Release button. The GeekAPI route it calls, `POST api/publishing/posts/{id}/release`, is now on `origin/main`.

Still open: how a Reel release waits for Meta (my recommendation is a bounded status poll), and what happens to failed posts. Production GeekAPI no longer sends scheduled posts at their time, so they go out when released by hand.

## Stack (decided 7 Dec 2026: Next.js on Vercel)
The first version was a .NET console app meant for a Railway cron job, which was never set up. On 7 Dec the owner had it
replaced: Next.js apps here are hosted on Vercel, and Railway is for the .NET backend only.

| Choice | Reason |
|---|---|
| Next.js 16 app, screens Articles, Feeds, Collect; GeekOAuth sign-in limited to `ALLOWED_USERS` | The same stack and hosting as Geek-Social-v2. The server calls GeekAPI with the aggregator's `X-API-Key`; the browser never does. No database driver: see Store path |
| Collect is a button: `POST /api/collect` runs one collection and streams its events back as JSON lines | Matches manual release (`plans/manual-release.md`). No timer, no schedule, no polling |
| `maxDuration` 300 s; no new feed or article after 200 s; feeds read four at a time, one request per host at a time | A Vercel function's limit. A cut-off run completes with what it did, and what it did not reach is still new to the next Collect |
| fast-xml-parser (RSS/Atom), parse5 (HTML), `JSON.parse` (JSON-LD) | No custom parsers |
| Schema lives in GeekRepository: a SQL file under `GeekRepository/Migrations/Sql/` and `NewsDbContext` (EF, no EF migrations) | As `geek_gtm` is done; GeekRepository's `SqlMigrationRunner` applies the file |
| Repo: `/Users/jeffmartin/development/Geek-News-Aggregator` | Standalone; topic lives in `feeds` rows, not code |

## 1. Architecture and data flow
| Step | What happens | On failure |
|---|---|---|
| 1. Start | `collect` creates a `collection_runs` row, `running`, through the store | Exception: run ends `failed` with its error, exit code 1 |
| 2. Read feeds | One GET per enabled feed; parse items to candidate URLs | Feed recorded `skipped` with reason; other feeds continue |
| 3. Resolve | Follow up to 5 redirects; normalise (lower-case host, drop fragment and `utm_*`) | `unresolved_redirect` |
| 4. Dedup | Store call `TryInsertDiscoveredAsync`: inserts if `url_hash` is new; an existing row ends the item | A URL is fetched once, ever |
| 5. Robots | GET `/robots.txt` once per host per run | `robots_missing`, `robots_unavailable`, `robots_disallowed` |
| 6. Fetch | One GET of the article; no retry | `http_403`, `http_429`, `http_other`, `fetch_error`, `not_html` |
| 7. Extract | Section 3 rules | A skip reason from section 3 |
| 8. Persist | `discovered_articles` row becomes `verified` with metadata, or `skipped` with reason | — |
| 9. Hand off | One batch POST per `topic` of the run's `verified` rows to each configured consumer (section 4) | `article_deliveries` row recorded `refused` with the response; not retried |
| 10. Finish | Counts written; run `completed` | — |

- Every HTTP call is made once. A skipped or refused row is final; the operator re-queues it by hand (`DELETE` the row). Search feeds must give links that redirect over plain HTTP (Bing News RSS, direct publisher feeds). Google News RSS is not supported: its links are encoded pages, not redirects, so none reaches its article; they are not decoded.

## Store path: through GeekAPI, never a direct connection
- `INewsStore` stays the seam. `GeekApiNewsStore` (an HTTP client) replaces `PostgresNewsStore`. The in-memory store stays for tests.
- Chain: the aggregator calls GeekAPI with its own key (caller `geek-news-aggregator`, listed in `GEEK_API_CALLERS`, as `geek-social-media` is in `geek-social-vps/DEPLOY.md`). GeekAPI calls GeekRepository with the short-lived ES256 token it signs per request. GeekRepository alone reaches Supabase.
- Settings: `NEWS_DATABASE_URL` and the `migrate` command are removed. `GEEK_API_URL` and `GEEK_API_KEY` are added, with the names the media server's `.env` uses.
- `news.schema_migrations` is dropped. GeekRepository's `SqlMigrationRunner` records each file.
- Proposed routes. GeekAPI serves them under `api/news/` as an internal proxy, as `GeekAPI/Controllers/Gtm/GtmInternalProxyController.cs` does. GeekRepository serves them under `repo/news/` through `NewsDbContext`, as `GtmDbContext` does.

| `INewsStore` method | Route (proposed) | Behaviour |
|---|---|---|
| `AddFeedAsync`, `GetEnabledFeedsAsync` | `POST feeds`, `GET feeds?enabled=true` | |
| `CreateRunAsync`, `CompleteRunAsync`, `FailRunAsync` | `POST runs`, `POST runs/{id}/complete`, `POST runs/{id}/fail` | |
| `RecordFeedResultAsync` | `POST runs/{id}/feeds` | |
| `TryInsertDiscoveredAsync` | `POST articles` | Inserts when `url_hash` is new; answers `false` when it is not |
| `TryClaimResolvedUrlAsync` | `POST articles/{id}/resolved-url` | Answers `false` when another article holds the address |
| `MarkSkippedAsync`, `MarkVerifiedAsync` | `POST articles/{id}/skipped`, `POST articles/{id}/verified` | |
| `GetVerifiedForRunAsync`, `GetVerifiedSinceAsync` | `GET runs/{id}/verified`, `GET verified?topic=&since=` | |
| `RecordDeliveriesAsync` | `POST deliveries` | |

- One HTTP call per store call. That is acceptable at feed volume; batch the per-article writes if volume grows. Volume is not yet measured.
- If GeekAPI cannot be reached, a store call fails and the process exits 1. The run's `failed` row cannot be written either, so the cron's exit status is the only record. A later run does not repair it.

## 2. Schema `news` (GeekRepository's Postgres, Supabase)
The tables below are the aggregator's as built. The DDL is `GeekRepository/Migrations/Sql/0118_news_schema.sql` (pushed 6 Dec), and the batch queue is `0119_news_batch_queue.sql`.

**`feeds`**
| Column | Type | Notes |
|---|---|---|
| `id` | uuid PK | |
| `name` | text not null | |
| `topic` | text not null | For example `ai`, `accounting`; scopes feeds and deliveries by vertical. No default: a feed without a topic is refused |
| `url` | text not null unique | |
| `kind` | text not null | check: `rss`, `atom`, `search` |
| `allow_article_type` | boolean not null | `true` only for a trusted publisher feed; a check constraint refuses it on `kind = 'search'` |
| `enabled` | boolean not null | |
| `created_at` | timestamptz not null | |

**`collection_runs`**
| Column | Type | Notes |
|---|---|---|
| `id` | uuid PK | |
| `started_at`, `finished_at` | timestamptz | `finished_at` null while running |
| `status` | text not null | check: `running`, `completed`, `failed` |
| `error` | text | set only when `failed` |
| `feeds_read`, `feeds_skipped`, `items_seen`, `items_new`, `verified`, `skipped`, `handed_off`, `handoff_refused` | int not null | |

**`collection_run_feeds`** (one row per feed per run, so a feed that failed is on record)
| Column | Type | Notes |
|---|---|---|
| `run_id`, `feed_id` | uuid FK, joint PK | |
| `status` | text not null | check: `read`, `skipped` |
| `skip_reason` | text | `http_403`, `http_429`, `http_other`, `fetch_error`, `feed_unparseable` |
| `http_status`, `items` | int | |

**`discovered_articles`** (discovery and verification only; no consumer's ids)
| Column | Type | Notes |
|---|---|---|
| `id` | uuid PK | |
| `url_hash` | bytea not null unique | SHA-256 of the normalised URL; the dedup key |
| `topic` | text not null | Copied from `feeds.topic` when first discovered |
| `feed_item_url`, `resolved_url` | text | as listed in the feed; after redirects |
| `feed_id`, `run_id` | uuid FK | where and when first seen |
| `status` | text not null | check: `discovered`, `verified`, `skipped` |
| `skip_reason`, `http_status` | text, int | `skip_reason` required when `skipped` (check constraint) |
| `schema_type` | text | the exact `@type` found |
| `headline`, `publisher_name`, `publisher_url` | text | |
| `date_published` | timestamptz | |
| `author_names` | text[] | empty when the page names none |
| `json_ld` | jsonb | the chosen node, as published |

**`article_deliveries`** (one row per article per consumer, so each consumer is served independently)
| Column | Type | Notes |
|---|---|---|
| `article_id` | uuid FK | `discovered_articles.id`; joint PK with `consumer` |
| `consumer` | text not null | for example `geek-crawler` |
| `status` | text not null | check: `handed_off`, `refused` |
| `external_run_id` | text | the consumer's own id, for example GeekAPI's crawl `runId` |
| `delivered_at` | timestamptz not null | |
| `error` | text | status and body when refused |

## 3. JSON-LD extraction and validation
- Read every `<script type="application/ld+json">`. Flatten top-level arrays and `@graph` into one node list. Resolve `author`
  and `publisher` given as `{"@id": ...}` against that list.
- Accepted `@type` (string or array): `NewsArticle`, `ReportageNewsArticle`, `AnalysisNewsArticle`, `BackgroundNewsArticle`, `OpinionNewsArticle`, `ReviewNewsArticle`. `Article` and `BlogPosting` are accepted only from a feed with `allow_article_type`; from any other feed they end `not_news_article`.
- **Page URL matching.** Exactly one accepted node must match the resolved URL after normalising:
  1. its `url` (string) or `mainEntityOfPage` (string, or the `@id` of an object);
  2. if the page has a single accepted node with neither field, the page's `<link rel="canonical">` is matched instead.
  3. Open Graph, `<title>` and `<meta>` tags are never read in place of missing JSON-LD fields.

| Field | Rule | Skip reason |
|---|---|---|
| Blocks | At least one parses | `jsonld_missing`, `jsonld_invalid` |
| Type | A type accepted for this article's feed is present | `not_news_article` |
| Node | Exactly one accepted node matches the page | `news_article_ambiguous`, `url_mismatch` |
| `headline` | Non-empty string | `headline_missing` |
| `datePublished` | Parses as ISO 8601; not in the future | `date_invalid` |
| `publisher` | `name` is a non-empty string | `publisher_missing` |
| `author` | Optional. Person, Organization, string or array; names kept in order | — |

## 4. Geek-Crawler integration contract
- The crawler's own `POST /crawls` is loopback-only, unauthenticated and due for deletion, so the handoff was planned to go to **GeekAPI**. As written this does not work: see "Resolved by design" under Build status.
- **One request per `collect` run and topic; one crawl run per article.** GeekAPI refuses a run with more than one seed ("One crawl covers one URL", `GeekCrawlerService.cs:137`), and so does the crawler (`server.ts`). The batch is kept together by `newsBatchId` (the `collectionRunId`) stored on every run it creates.
- Consumers are listed in configuration (name, URL, credential, topics). Another app reuses the aggregator by being listed there, or by `export --topic <topic> --since <iso-date>`, which writes verified articles as JSON lines.

| Work | Where |
|---|---|
| Add crawl type `news` | `Geek-Crawler-v2/src/crawl/types.ts` (`CrawlTypes`) and GeekAPI's `CrawlTypes` |
| A `news` run fetches the seed only: no sitemap, no link harvest | `Geek-Crawler-v2/src/crawl/orchestrator.ts`, `crawl-limits.ts` |
| New endpoint `POST geek-crawler/news-crawls` | GeekAPI `Controllers/GeekCrawler/GeekCrawlerController.cs`, beside `StartCrawl` (`:69`) |
| `NewsSource` and `NewsBatchId` stored on each run | `GeekCrawlerRun` (Mongo, `BsonClassMap`), `CreateGeekCrawlerRunCommand` |
| Store behind GeekAPI (`news` schema) | GeekBackend: `GeekRepository/Controllers/News`, `Data/NewsDbContext.cs`, `Migrations/Sql/0118_news_schema.sql`, GeekAPI `Controllers/News` proxy, caller `geek-news-aggregator` in `GEEK_API_CALLERS`. Aggregator: `GeekApiNewsStore` |

> Superseded in part (6 Dec): the `news-crawls` endpoint and its answers below were not built as written. Their work is the batch queue (`api/news/batches`) and `newsSource` on `ingest/runs`. See Build status.

Request (service credential, per GeekBackend `AGENTS.md`):
```json
{ "collectionRunId": "9a4b...", "topic": "ai", "articles": [
  { "url": "https://example.com/ai/story", "aggregatorArticleId": "6f1c...",
    "source": { "schemaType": "NewsArticle", "headline": "…", "datePublished": "2026-12-04T14:00:00Z",
                "authors": ["Name One"], "publisher": { "name": "Example News", "url": "https://example.com" } } } ] }
```
| Answer | Meaning | `article_deliveries` rows |
|---|---|---|
| `202 { "newsBatchId", "accepted": [{ "aggregatorArticleId", "runId" }], "duplicates": [{ "aggregatorArticleId", "runId" }], "rejected": [{ "aggregatorArticleId", "reason" }] }` | A `pending` `news` run per accepted article; a duplicate names the run that already holds the URL | accepted and duplicates `handed_off` with their `runId`; rejected `refused` with the reason |
| `400` | Whole payload refused; body says why | every article `refused` |
| Other | GeekAPI failed | every article `refused` |

**Quotes and `citation` on the generated post** (GeekAPI, `Services/ContentCreator`)
- **Selection:** the News Quote agent picks one verbatim, notable quote per source article from that run's stored `blocks`, paired with the source's `resolved_url`.
- **Verification:** before rendering or saving, GeekAPI sends each quote and its source's `blocks` to the RAG library's `POST /v1/verify` (already called by `HttpGeekCrawlerRagClient`). The service runs `verify_quote`, which cleans escaped markup and collapses empty table cells, then `quote_in_text`, which lower-cases and collapses whitespace. Curly quotes, dashes and non-breaking spaces are NOT folded: a quote must match the page's characters. A failed quote halts that article and surfaces the mismatch for review: no silent drop, no retry.
- **Rendering:** the agent returns a `QuoteParagraph` node, `{ "text": "...", "citeUrl": "..." }`, never tags. It is a new `Paragraph` record in `ContentDocument`. `SectionHtmlRenderer` alone renders it as `<blockquote cite="<resolved_url>">`, with the visible source attribution linked from that source's `citation` entry.
- **Parity:** every verified blockquote has exactly one `citation` entry, and a source with no verified blockquote is left out. Code builds the array from `NewsSource`; the model never writes it.
- **Entry shape:** `{"@type", "headline", "url", "datePublished", "author": [{"@type":"Person","name"}], "publisher": {"@type":"Organization","name","url"}}`. `@type` is `NewsArticle` for every NewsArticle subtype; `Article` and `BlogPosting` keep their own. `discovered_articles.schema_type` keeps the type as published. A field the source did not publish is left out, never filled in. A post with no entries is not published as a news post.

## 5. Build order
| Milestone | Built | Tested by |
|---|---|---|
| M1 Discovery | Repo, SQL file (with indexes on `topic`, `status`, `run_id`, `date_published`; to move to GeekRepository), `migrate` (to be removed), feed reading, redirect resolution, dedup, run and feed records | Unit tests on fixture RSS/Atom files against an in-memory store; no test touches a database |
| M1a Store path | `GeekApiNewsStore`; GeekAPI proxy; GeekRepository `news` routes, `NewsDbContext` and the SQL file. `PostgresNewsStore`, `Migrator` and `Sql/` deleted from the aggregator | Aggregator tests against a stub HTTP handler for each route; GeekBackend tests under its own rules. No write to Supabase until reviewed |
| M2 Verification | Robots gate, article fetch, JSON-LD rules, all skip reasons | Unit tests on fixture HTML: one per row of the section 3 table and per HTTP outcome; `Article` accepted and refused by the feed's flag; canonical-link match |
| M3 Handoff | `news` crawl type, batch `news-crawls` endpoint, `NewsSource` and `NewsBatchId` on the run, `article_deliveries`, consumer configuration, `export` | GeekBackend and crawler unit tests; aggregator tests against a stub HTTP handler for each answer, including a mixed accepted/duplicate/rejected batch |
| M4 Quotes, citations and schedule | `QuoteParagraph`, its rendering, the quote check, the citation builder; Railway cron service | Unit tests: a failed quote halts, blockquote and `citation` match one to one; one live `collect`, checked by reading the run's rows |
