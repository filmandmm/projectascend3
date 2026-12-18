# Fieldwork audit plan

Stage 1 inspection of e2a9d2b on workprint-free. “Present” means the reported defect was absent at this revision. Preserve that behavior under regression checks. No employer collection or private workspace access is needed.

| File | Defect | Impact | Fix |
|---|---|---|---|
| research/collect.js, research/evidence.js | Metadata propagation, shared hourly gate and single base figure handling present. | Losing type or sector changes readiness. | Check nested ATS metadata and single versus variable amounts in fixtures. |
| src/fieldwork/taste.js | Full state dictionary present. Explicit location lists can lack prose keywords. | Possible false KY eligibility. | Cover location lists, keep service territories separate. |
| server/catalog.js, src/fieldwork/main.js, src/fieldwork/workbench.js | Leads are served, searchable and actionable already. Jobs fit sort also uses feedback. | Feedback changes results outside Explore. | Keep leads separate and scope affinity to Explore. |
| research/collect.js | Host throttles, URL isolation, module-relative atomic publication, quorum and drop guard present. Discovery waits for employer collection. | Longer refresh cycle. | Launch independent readers together and test with deferred fixtures. |
| server/catalog-feed.js, test/fieldwork.test.js | Conditional polling and telemetry present. Even first snapshot returns old data. | Original initial-refresh contract broken. | Await first bounded refresh, test non-blocking warm reads. |
| server/http.js | HTTPS defaults, manual refresh and proxy opt-in present. Public health probes storage and private health is missing. | Public probes wake Neon and lack an authenticated diagnostic. | Separate liveness from authenticated storage and feed health. |
| src/fieldwork/main.js | Static URL import already avoids inline JSON. | Unnecessary hosted dependency. | Lazy-load URL module in local mode only and check requests. |
| .github/workflows/fieldwork-hourly.yml | Beautiful Soup and three attempts replaying publication on latest data branch already present on main. | Concurrent updates could otherwise be lost. | Preserve timestamp guard and compare workflow revisions. |
| src/fieldwork/model.js, server/validation.js, src/hosted.js | Chronological Eastern dates, verified replies, stale separation, clone and HTML handling present. | Miscounts or destructive restore on regression. | Retain coverage. |
| src/fieldwork/workspace.js, src/fieldwork/main.js | Recovery copy, full restore or merge, 5,000 limit, paging and focus support present. Overlapping 409s require immediate replacement or export. | Draft lost in UI or concurrent edits overwritten. | Reload remote, keep private draft in memory, explicitly reapply local differences. |
| src/fieldwork/workbench.js, src/fieldwork/main.js | Existing trace, preview, keyboard triage, undo, pipeline, coverage and demo. No named explanation API. Stale label unclear. Metrics use progress. | Harder to audit and interpret. | Share evaluator, label stale pool, use accessible meters. |
| scripts/verify.mjs, scripts/hook.mjs, .claude/settings.json, CLAUDE.md | Missing inline attribute guard, private health smoke and Stop recursion guard. | CSP regressions and repeated verification. | Install checks first and exercise deliberate failure and recovery. |
