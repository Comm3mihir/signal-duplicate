# IntelMap specification

IntelMap is the predictive workspace in SIGNAL. The enterprise graph remains at `/dependency-map`.
The overview opens IntelMap with an article already selected. Generate also supports a cluster or up
to eight archive articles. It deduplicates generation by canonical sorted article IDs and pipeline version.

- **Generate** chooses evidence, submits a job, and shows stage and capacity status.
- **Explore** lays out forecasts and causal links in React Flow with Dagre. It provides zoom, pan,
  fullscreen, status filters, collapsible branches, and selectable evidence nodes. Regeneration stores a linked version without replacing an earlier map. The assessment displays actors, source
  excerpts, assumptions, adverse evidence, precedents, resolution criteria, and dated revisions.
- **Track** lists recent forecasts, deadlines, material evidence, statuses, and revisions. A forecast
  opens directly in its map for analyst review. Analysts can archive primary-source metadata and excerpts, then cite the archived record in a resolution.
- **Evaluate** compares originals and fixed-lead revisions. It shows denominator and sample
  sufficiency for each Brier score and calibration curve.
- **Infrastructure** shows configured providers, actual request results, reported token usage,
  local budget, cache hits, failed jobs, and queue depth. Provider quotas and expenditure remain
  unavailable unless reliably measured.

## Analysis contract

Event extraction supplies reported developments, actors, regions, dates, classification, and
unverified claims. Historical retrieval uses a bounded older archive and compatible embeddings
when present. The forecasting stage produces three to five first-order predictions and optional
secondary and tertiary consequences with a hard three-level limit. An adversarial stage checks causal support,
alternatives, missing evidence, and objective resolution criteria before publication. Provisional
probabilities include an explicit marginal or conditional interpretation and supporting article IDs.

The matching stage evaluates only bounded candidates from active forecast terms, dates and available
vectors. An LLM may classify and propose a material revision. An analyst records terminal truth
values against the original criteria. For individual forecast definitions and evaluation, see
[Forecasting methodology](FORECASTING_METHODOLOGY.md).

## Article workflow

Overview links to the archived source by article ID. RSS image metadata is optional. The article
page shows available publisher material and a separately labelled, cached hosted-model briefing.
Briefings are stored under the article ID in the existing intelligence records. The model sees
the headline and locally available excerpt or text, and the page shows that scope. An analyst can
start generation from the same page, where the existing branching graph appears after publication.
The existing Explore view opens the selected scenario for rationale, time horizons, evidence
and review. The existing candidate matcher, verification queue, revisions and resolution rules
apply to these scenarios.

One durable generation job is keyed to each article briefing. The worker receives a bounded
extract of the briefing and the original source. The extract can inform framing and gaps.
Evidence references are still validated against the archived articles. Browser closure does not
interrupt the scheduled worker.

Validation uses an isolated test database. The article lifecycle test exercises protected
generation, cache reuse, snapshot-independent article retrieval, job deduplication, worker
stages and persisted branching forecasts with controlled provider responses. The market tests
cover daily comparison, last-good data and missing quotes. Run `python -m pytest -q` in the
repository root and `npm ci && npm run build` in `frontend/`.

## Country intelligence and public access

The country map combines Natural Earth's 1:50m boundaries via World Atlas with a small
set of 1:10m Natural Earth territory outlines. The country catalogue supplies ISO identifiers,
geographic context and a single dashboard region per entry. Its explicit classification is
in `data/countries.json` and uses metadata from the CC0 Countries dataset. Regional assignment
is a navigation convention. [Natural Earth terms](https://www.naturalearthdata.com/about/terms-of-use/) ·
[Countries dataset](https://github.com/mledoze/countries)

Country analysis reuses archived publisher and saved OSINT records, matched through structured
country tags, aliases, capitals and associated institutions. The job retains its country and
source set, runs the existing assessment, draft and challenge stages, and publishes forecasts
with append-only probability revisions and resolutions. A new source set can trigger a later
assessment. The YES/NO display uses the existing probability and its complement. A child
scenario is conditional on its parent. A subsequent report can support or weaken a forecast.
Resolution still requires an authorized review of objective criteria and subsequent evidence.

Public generation uses PostgreSQL-backed request counters and a shared conservative provider
budget. Public routes have no analyst credential dependency. Administration and scheduler
operations retain their separate credentials. No database alteration is needed for an
initialized deployment. Tests exercise country source matching, anonymous country chat and
follow-up state, safeguarded administration, bounded requests, and country forecast publication.

## Research, calculation and publication

The queue leases and persists five resumable stages. Gemini extracts the event, drafts
scenarios and challenges their evidence. The application then calculates likelihoods
and publishes the map. Requests that repeatedly fail stop after bounded retries.
The requester can retry the same failed job. Existing saved maps and probability revisions
remain readable.

SFE version `sfe-1` uses a neutral 0.5 heuristic prior in the absence of a vetted historical
base-rate dataset. The calculation accepts an explicitly supplied prior for future use.
It deduplicates sources by content fingerprint, weights a distinct source by provenance
and a 30-day evidence half-life, and multiplies or divides prior odds by 1 plus that
weight for supporting or contradictory evidence. A research question alone has zero
evidence weight. The model records the prior, evidence weights, normalization, version
and uncertainty with each new forecast. It normalizes complete mutually exclusive sibling
sets to 100% and caps other mutually exclusive groups only if they exceed 100%.
Child estimates are conditional on their parent. The result is heuristic and uncalibrated.
Public reports can trigger timestamped evidence updates. Human resolution and Brier scoring
still require objectively resolvable outcomes. Automatic single-event updates are disabled
for linked probability groups to preserve their totals.

Private URL, PDF, DOCX, XLSX and UTF-8 uploads use the existing article storage and a
random browser-tab session capability. The API stores its hash and scopes sources,
jobs, maps and new chats to that session. Content retrieval is bounded, lexically ranked
against titles and excerpts, and validated against stored sources. Uploaded documents
never enter the public feed, historical precedents, or public forecast metrics.
Removing a source clears its stored extract and excludes it from new research selection.
Existing private analysis and chat can retain earlier quotations. Scanned PDFs require OCR
before upload. Workbook extraction reads displayed cached values within sheet and row limits.

The world map score is a heuristic measure of recent publisher coverage. Direction and
severity cues in headlines and excerpts are weighted by publisher and a three-day
half-life, with duplicate headlines counted once. Scores shrink toward neutral when
coverage is thin. Country association can include multiple countries mentioned by the
same report. Gaps, uneven coverage and keyword ambiguity affect the result.
