# ADR 0030: Cross-Run Topic Unification, Individual Maturity Gating, Macro Theme-Ring Collapse, and Real LLM Re-Evaluation

## Status
Accepted & Implemented (Milestone 15)

## Context
An empirical audit of [`web/public/radar.json`](file:///home/chris/dev/trend_research/web/public/radar.json) (360 active items) and the local PostgreSQL database (`radar-postgres`) revealed four compounding structural defects that cause the **Adopt** ring to be dominated by redundant language-specific mutation testing tools and prevent the **"Canonical Exemplars Only"** toggle from collapsing themes effectively:

### Observed Empirical Distribution (Read-Only DB Probe)

| Metric | Observed Value | Implication |
| :--- | :---: | :--- |
| Active `radar_items` / distinct `topic_name` | `360` items / `9` themes | High corpus density concentrated in 9 themes |
| Rows in `trend_topics` / distinct `topic_id` in `radar_items` | `161` topics / `98` IDs | Severe cross-run topic fragmentation |
| `Automated Mutation Testing & Fault Injection` | `90` items across `4` `topic_id`s | Elects $4 \times 4 = 16$ canonical blips (`12` in Adopt) |
| `Emerging AI Test Architecture` | `70` items across `65` `topic_id`s | `70 / 70` stay canonical (60 singletons) |
| Total canonical items (`is_canonical = true`) | `172 / 360` (`47.8%`) | Far above ADR-0028 target (~35–40 blips) |
| Total `Adopt` items (all / canonical) | `26` / `16` | **22/26 (84.6%)** all & **12/16 (75.0%)** canonical are mutation testing |
| Active GitHub repos (`N = 241`) star percentiles | `p25 = 1`, `p50 = 11`, `p75 = 124`, `p90 = 742` | 51.0% (`123/241`) are below ADR-0028 Stage 1 gate (`< 25` stars & `< 5.0` vel) |
| Active GitHub repos (`N = 241`) velocity percentiles | `p50 = 1.65`, `p75 = 28.05`, `p90 = 362.45` | `31` repos (`12.9%`, ~p87) have `>= 500` stars |
| Evaluations with `skeptic_critique = 'Mock Data'` | `359 / 360` (`99.7%`) | Live corpus was evaluated under `MockProvider` |

### Root Causes Identified
1. **Batch-Isolated Topic Convergence (`TopicConvergenceEngine`):**
   - In [`cli.py`](file:///home/chris/dev/trend_research/src/radar/presentation/cli.py#L358-L362), every `radar sync` / `radar evaluate` creates a fresh, empty in-memory `TopicConvergenceEngine` without hydrating existing topics or dossiers from PostgreSQL.
   - Because [`RadarCategorizer.consolidate_canonical_exemplars()`](file:///home/chris/dev/trend_research/src/radar/pipeline/categorizer.py#L208-L215) partitions by `str(topic_id)` instead of unified theme identity, each fragmented `topic_id` receives its own quota of `max_exemplars_per_topic = 4`.
2. **Topic-Inherited Maturity Leakage into `Adopt`:**
   - In [`categorizer.py`](file:///home/chris/dev/trend_research/src/radar/pipeline/categorizer.py#L71-L72) and [`categorizer.py`](file:///home/chris/dev/trend_research/src/radar/pipeline/categorizer.py#L126-L127), `topic.corroboration_count >= 3` unconditionally grants **every** member of a cluster both `LifecycleStage.CONSOLIDATED` and a `+0.25` validity bonus.
   - Consequently, low-traction hobby repositories predating ADR-0028 (`P4suta/gleam-mutants`: 2 stars, `canblmz1/tautest`: 6 stars, `rogervinas/mutation-testing`: 9 stars, `peter-evans/mutation-testing`: 11 stars) rode the Mutation Testing cluster into **`Adopt`**.
3. **Mock Evaluation Skew & Degenerate `AgyCliProvider` Embeddings:**
   - 359 of 360 live evaluations were produced by [`MockProvider`](file:///home/chris/dev/trend_research/src/radar/providers/mock.py#L318-L338), which only awards `viability >= 0.80` to 9 hardcoded substrings (`stryker`, `pitest`, `mutant`, `keploy`, `sapienz`, `pensive`, `automut`, `jqf`, `reportportal`). Industry standards like `Hypothesis` (9,444 stars), `fast-check` (5,476 stars), and `schemathesis` (3,925 stars) were capped at `0.75` (`Trial`).
   - Meanwhile, [`AgyCliProvider.embed_text()`](file:///home/chris/dev/trend_research/src/radar/providers/agy.py#L124-L128) currently returns `[val] * 1536` — a collinear uniform scalar vector yielding cosine similarity `1.0` between all pairs of texts, which breaks clustering and triggers false wrapper penalties if used directly.
4. **Exemplar Capping vs. True Theme Collapse in UI:**
   - Even after fixing topic fragmentation, [ADR-0028](file:///home/chris/dev/trend_research/docs/adr/0028-canonical-exemplar-consolidation-and-open-source-traction-sieve.md) plots $K=4$ separate tool blips per theme (e.g. `stryker-js`, `pitest`, `mutant`, `mutmut`).
   - Executive radar readers need **technique-level macro blips** (one blip per `(Theme, Ring)` pair) by default so mature practices (`Adopt`) and emerging approaches (`Trial`/`Assess`) within the same theme are immediately legible, with drill-down into ecosystem implementations.

---

## Decision Specification

```mermaid
flowchart TD
    subgraph S1["1. Corpus Hygiene & Persistent Convergence"]
        PRUNE["Stage 1 Re-Sieve\nDeactivate legacy GitHub repos\n< 25 stars AND < 5.0 velocity"] --> HYDRATE["Hydrate TopicConvergenceEngine\nfrom PostgreSQL topics & dossiers"]
        HYDRATE --> MERGE["Cross-Run Centroid Convergence\n+ Duplicate Theme Unification\n(161 topics -> ~9-12 unified themes)"]
    end

    subgraph S2["2. Real LLM Re-Evaluation & Non-Degenerate Embeddings"]
        EMB["AgyCliProvider.embed_text()\n1536-dim L2-Normalized Signed\nFeature Hashing (Unigrams + Bigrams)"] --> EVAL["Bounded-Concurrency Re-Evaluation\n(RADAR_LLM_MAX_CONCURRENCY = 4)\nvia agy / Gemini + Balanced Mock"]
    end

    subgraph S3["3. Individual Maturity Gate (Stage 4 Categorizer)"]
        GATE["Adopt Requires Individual Maturity:\n- GitHub: stars >= 500 OR vel >= 100\n- Academic/Post-Mortem: corrob >= 3\nSub-threshold high-viability -> Trial"] --> CANON["Name-Normalized Exemplar Cap\nmax_exemplars_per_topic = 3\n(Diverse namespaces per theme)"]
    end

    subgraph S4["4. Web UI 3-Level Granularity Switcher"]
        UI1["★ Themes (Default)\n1 Macro Blip per (Theme, Pillar, Ring)\nStrict Native Pillar Isolation + Count Badge\n-> ThemeDetailModal"]
        UI2["◆ Top Exemplars\nMonotonic Top 3 Diverse Tools\nper Active (Theme, Pillar, Ring)"]
        UI3["🌐 All Signals\nFull Active Corpus"]
    end

    MERGE --> EMB
    EVAL --> GATE
    CANON --> UI1 & UI2 & UI3
```

### 1. Cross-Run Topic Unification & Name-Normalized Consolidation
- **Persistent Hydration (`src/radar/pipeline/convergence.py`, `src/radar/db/repository.py`):**
  - Add `TopicConvergenceEngine.hydrate(topics, dossiers)` to preload existing active `TrendTopic` records and embedded `SignalDossier` vectors from PostgreSQL prior to `converge_batch()`.
  - Add `RadarRepository.get_all_topics()` and `RadarRepository.get_all_dossiers_with_embeddings()` using SQLAlchemy 2.0 async conventions.
  - Ensure `save_topic()` performs an upsert by `id` (or updates existing topic metadata when new dossiers converge into an already-persisted topic).
- **Name-Normalized Exemplar Consolidation (`src/radar/pipeline/categorizer.py`, `src/radar/core/config.py`):**
  - Change grouping key in `consolidate_canonical_exemplars()` from `str(topic_id)` to normalized `topic_name.strip().lower()` (falling back to `str(topic_id)` only if `topic_name` is `None`/empty).
  - Tighten default `settings.max_exemplars_per_topic` from `4` to `3` (`RADAR_MAX_EXEMPLARS_PER_TOPIC`).

### 2. Individual Maturity Gate for `Adopt` (`src/radar/pipeline/categorizer.py`)
- **Problem:** Topic-level corroboration (`corroboration_count >= 3`) measures *theme* consensus, not *individual repository* production maturity.
- **Empirical Justification:** Across the 241 active GitHub repositories in PostgreSQL:
  - `stars >= 500` sits at **p87** (`31 / 241` repos), cleanly isolating battle-tested ecosystems (`Hypothesis`, `fast-check`, `schemathesis`, `stryker-js`, `pitest`, `mutant`, `mutmut`, `keploy`, `reportportal`, `JQF`, `lightpanda`, `skyvern`) while excluding hobby scripts (`p50 = 11` stars).
  - `velocity >= 100.0` sits between **p75 (`28.05`)** and **p90 (`362.45`)**, allowing genuinely fast-growing production projects to qualify.
- **New `determine_lifecycle()` & `determine_ring()` Contract:**
  - Add `settings.velocity_consolidated_threshold: float = 100.0` (`RADAR_VELOCITY_CONSOLIDATED_THRESHOLD`).
  - For `EvidenceTier.OPEN_SOURCE_REPO`:
    - `LifecycleStage.CONSOLIDATED` requires `stars >= stars_consolidated_threshold (500.0)` **OR** `velocity >= velocity_consolidated_threshold (100.0)`.
    - A GitHub repository with `< 500` stars and `< 100.0` velocity **cannot** become `CONSOLIDATED` merely because its parent topic has `corroboration_count >= 3`; it routes to `EMERGING` (if `velocity >= velocity_emerging_threshold`) or `Trial`/`Assess` (never `Adopt`).
    - When `stars < 500` and `velocity < 25.0`, the topic corroboration validity bonus (`+0.25`) is dampened to `+0.10` so low-traction repos do not receive artificial zero-hype scores.
  - For `EvidenceTier.ACADEMIC_PEER_REVIEWED` (with reproducible benchmark) and `EvidenceTier.ENGINEERING_POST_MORTEM`:
    - `corroboration_count >= 3` continues to qualify for `LifecycleStage.CONSOLIDATED` (preserving non-GitHub authority channels such as Meta's Sapienz ISSTA paper and Netflix's Pensive post-mortem).

### 3. Non-Degenerate Embeddings, Bounded Concurrency & Real LLM Re-Evaluation
- **Feature-Hashed Embeddings in `AgyCliProvider` (`src/radar/providers/agy.py`):**
  - Replace `[val] * 1536` with a deterministic 1536-dimensional L2-normalized **signed feature-hashing embedding** (Weinberger hashing trick via `hashlib.blake2b`) over lowercased domain unigrams and bigrams (with standard English stopword removal and `2x` weight on bigrams/technical terms).
  - Guarantees: deterministic across Python processes, zero external ML dependencies, non-degenerate unit-hypersphere variance, and genuine cosine separation between distinct QE themes (mutation testing vs. fuzzing vs. property-based testing vs. browser agents vs. LLM red-teaming).
- **Bounded LLM Concurrency (`src/radar/core/config.py`, `extractor.py`, `evaluator.py`):**
  - Add `settings.llm_max_concurrency: int = Field(default=4, ge=1, alias="RADAR_LLM_MAX_CONCURRENCY")`.
  - Guard `DeepExtractor.extract_batch()` and `MultiLensEvaluator.evaluate_batch()` with `asyncio.Semaphore(max_concurrency)` so real LLM providers (`agy`, `gemini`, `openai_compat`) do not spawn unbounded concurrent subprocesses or hit API rate limits.
- **Balanced `MockProvider` (`src/radar/providers/mock.py`):**
  - Expand `CommitteeAuditResult` scoring patterns so representative production benchmarks across all 6 QE pillars (`hypothesis`, `fast-check`, `schemathesis`, `playwright`, `lightpanda`, `skyvern`, `pynguin`, `promptfoo`, `deepeval`, `stryker`, `pitest`, `mutant`, `mutmut`, `keploy`, `reportportal`, `sapienz`, `jqf`, `pensive`) reflect realistic multi-pillar viability during offline/test runs.
- **Corpus Re-Evaluation Command (`radar reevaluate` in `src/radar/presentation/cli.py`):**
  - Add `radar reevaluate [--prune-low-traction] [--provider <type>] [--limit <n>] [--export]` to:
    1. Re-evaluate all `ingested_sources` through Stage 1 `NoiseSieve` (marking sub-traction legacy GitHub items `active = False` on `radar_items`, preserving raw payloads for auditability).
    2. Clear/rebuild fragmented `trend_topics` via a clean unified pass of `TopicConvergenceEngine`.
    3. Re-run Stage 2–4 with the configured LLM provider (defaulting to `settings.llm_provider`, supporting `--provider agy` / `gemini` / `mock`), persist updates, and export fresh `web/public/radar.json` + `data/export/radar.json`.

### 4. Web Dashboard 3-Level Granularity Switcher, `(Theme, Pillar, Ring)` Macro Blips & Responsive Canvas (`web/src/`)
- **Granularity Modes (`GranularityMode = "themes" | "exemplars" | "all"`):**
  - Replace the binary `Executive Radar` / `All Signals` switcher in [`App.tsx`](file:///home/chris/dev/trend_research/web/src/App.tsx#L230-L254) and the sidebar checkbox in [`FilterSidebar.tsx`](file:///home/chris/dev/trend_research/web/src/components/FilterSidebar.tsx#L93-L108) with a unified 3-level control:
    1. **`★ Themes` (Default):** Dynamically collapses the currently filtered `RadarItem[]` into **one `ThemeBlip` per `(topic_name, category, recommended_ring)` cell**, preserving strict native pillar isolation (ADR-0029) so toggling one pillar never mutates or teleports blips in another pillar.
    2. **`◆ Top Exemplars`:** Dynamically expands each active `(Theme, Pillar, Ring)` group into its **top 3 diverse exemplars** (ranked by canonical status, viability, logarithmic velocity, and distinct org namespace), guaranteeing strict per-cell monotonicity ($|\text{Themes}| \le |\text{Top Exemplars}| \le |\text{All Signals}|$) across any Pillar, Ring, Track, or search filter.
    3. **`🌐 All Signals`:** Displays every individual active signal matching active filters.
- **`(Theme, Pillar, Ring)` Aggregation Rules (`web/src/utils/themeAggregation.ts`):**
  - Group filtered items by `(topic_name || "Independent Innovation", category, recommended_ring)`.
  - **Singleton handling:** If a `(Theme, Pillar, Ring)` group contains only 1 item (or falls in `"Independent Innovation"`), display the item's own name (and keep independent singletons distinct so unrelated items are never falsely merged under one label).
  - **Strict Native Pillar Preservation:** Each macro blip inherits the exact `category` of its cell (zero cross-pillar merging or tie-breaking).
  - **Aggregate Metrics:** `maxViability`, `medianViability`, `medianHype`, `totalCorroboration` (unique `corroborating_sources` count across members), `canonicalMembers` (top 3 namespace-diverse exemplars matching `◆ Top Exemplars`), and `allMembers`.
  - **Deterministic Spatial Stability (Scale-Density Invariant):** Compute macro blip coordinates using FNV-1a hash of `theme::${topic_name}::${category}::${recommended_ring}` with strictly unsigned bitwise right shift (`hash >>> 8`) so every blip stays bounded within `[-18°, +18°]` of its `±30°` pillar wedge.
- **Visual & Interactive Ergonomics:**
  - **Responsive Full-Viewport SVG & `getScreenCTM()` Pan/Zoom (`RadarChart.tsx`, `ClusterMap.tsx`, `useZoomPan.ts`):** Replace fixed `800×800` / `760×560` SVG dimensions with full-width, viewport-tall responsive containers (`h-[calc(100vh-165px)]` / `h-[calc(100vh-270px)]`) using `preserveAspectRatio="xMidYMid meet"` and native `svg.getScreenCTM()` coordinate transforms so cursor-centered zoom, 1:1 drag pan, and floating tooltips remain pixel-accurate across laptop, 1440p, and 4K displays.
  - **`RadarChart.tsx`:** In `Themes` mode, render macro blips with a subtle outer ring and an inline member-count pill badge (e.g. `11`) when `memberCount > 1`. Tooltip displays theme summary, top 3 canonical tools, member count, and median viability/hype.
  - **`ThemeDetailModal.tsx`:** Clicking a macro blip opens a structured Theme Dossier showing:
    - Theme title, Ring badge, Pillar badge, aggregate score cards, and synthesized summary (exported in `radar.json` `topic_summaries` map).
    - **Canonical Implementations** cards (tool name, pillar, viability, velocity, external link, click to open full `ItemDetailModal`).
    - **All Member Signals (`N`)** scrollable list with click-to-inspect and a **"Open Full Theme in Matrix Table"** button that switches to `Matrix Table` in `All Signals` mode filtered to that theme.
  - **`ClusterMap.tsx`:** In `Themes` mode, plot theme centroids (`mean(cluster_x)`, `mean(cluster_y)`) with radius scaled logarithmically by member count; clicking opens `ThemeDetailModal`.
  - **`TableView.tsx`:** In `Themes` mode, display one consolidated row per `(Theme, Pillar, Ring)` showing member count, canonical tool previews, aggregate viability/hype, and click-to-inspect `ThemeDetailModal` (while `Top Exemplars` and `All Signals` retain the existing per-item matrix).

---

## Trade-Offs & Failure Modes

| Trade-Off / Risk | Failure Mode | Mitigation |
| :--- | :--- | :--- |
| `(Theme, Pillar, Ring)` macro blips collapse individual tool names on the default chart | Operators looking immediately for a specific tool (e.g. `pitest`) may not see its name on the chart surface | Omnibar search matches member tool names inside `ThemeBlip`s and highlights matching themes; switching to `Top Exemplars` or `All Signals` is one click away |
| Stricter `Adopt` maturity gate (`stars >= 500` or `vel >= 100`) | Brand-new breakthrough OSS tools cannot reach `Adopt` immediately | By design (ADR-0022): `Adopt` is reserved for battle-tested industry standards; promising new tools land in `Trial` or `Assess` |
| Real LLM re-evaluation via `agy` across ~200+ active signals | Slow wall-clock time or transient CLI timeouts | Bounded `asyncio.Semaphore` (`llm_max_concurrency = 4`), Stage 1 pruning drops ~123 low-traction repos first, and `radar reevaluate` persists per-item progress cleanly |
| Signed feature hashing in `AgyCliProvider.embed_text()` | Lexical rather than deep neural embeddings (synonyms like "fault injection" vs. "mutation" rely on shared context claims) | Stage 2 `DeepExtractor` emits rich technical claims & domain terminology before embedding; users with `GEMINI_API_KEY` or Ollama can switch `RADAR_EMBEDDING_PROVIDER` for neural embeddings |

---

## Consequences

### Positive
- **True Theme Collapse:** `Automated Mutation Testing & Fault Injection` collapses from 12 cluttered Adopt blips into **1 single macro blip in `Adopt`** (with Pitest, Stryker, Mutant, Mutmut, etc. cleanly organized inside its Theme Dossier) and **1 macro blip in `Trial`** for emerging mutation tools.
- **Zero Cross-Run Fragmentation:** `trend_topics` converges into ~9–12 unified persistent themes rather than spawning 161 duplicate rows across sync runs.
- **High-Integrity `Adopt` Ring:** 2-star hobby repos are deterministically excluded from `Adopt`; battle-tested frameworks across all QE pillars (`Spec & Model`, `Test Synthesis`, `Execution & Optimization`, `Triage & Self-Healing`, `Agent Systems`, `Governance & Evals`) surface accurately after real LLM re-evaluation.
- **Full Backward Compatibility:** `radar.json` retains all existing item fields and adds an optional `topic_summaries` dictionary; existing consumers continue working unchanged.

### Negative
- Re-evaluating the full pruned corpus (~200–240 qualified items) via `agy` requires ~2 LLM calls per item (Stage 2 extraction + Stage 3 committee) plus topic synthesis, taking several minutes of local execution when triggered manually via `radar reevaluate`.
