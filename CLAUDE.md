# Fieldwork maintenance

Read CEDRIC_JUDGMENT.md first. It supersedes older job-title guidance. See docs/UPDATE-AUDIT.md for the pre-change audit.

## Boundaries

- index.html starts src/fieldwork/main.js. The hosted tag selects the authenticated Node API. Local Vite mode fetches the bundled JSON asset and stores fieldwork.workspace.v1. The public demo must not load private records.
- Keep src/app.js, src/views.js, src/style.css, src/demo.js and src/pdf.js frozen. Shared blank workspace defaults and validators must remain compatible.
- Public research contains only employer and board records. Never put private notes, credentials, receipts, workspace exports or applicant history in Git. Do not stage HANDOFF_AUDIT files.
- No LLM is required. Decisions are deterministic. Quote evidence and leave unsupported claims unresolved. State payroll, qualifications and documented base pay matter. Exclude below $72,000 or $75,000 for Kentucky public work. Require full-time and Kentucky-eligible remote or local commute. Respect sector, practice, sales, credential and classroom gates. Evaluate academy curriculum, implementation coaching and product diagnosis by duties.
- Discovery, stale records, user feedback and hypothetical previews cannot confer Ready. Preferences affect exploration only. Keep newest-first default and undated jobs last. Count confirmed human replies only. Use Eastern calendar dates. Preserve receipts and revision conflicts.

## Runtime

- Node 22.16+ with SQLite FTS5, Node 24 recommended. npm ci --include=dev installs build and test dependencies. npm run dev serves local mode. npm start serves dist with WORKPRINT_PASSWORD. Public deployment requires DATABASE_URL or WORKPRINT_DATA_DIR. Configure WORKPRINT_ORIGIN if Render's origin differs.
- SQLite or PostgreSQL owns one private workspace. GET and PUT /api/workspace use revision checks. Merge independent fields only. Never silently overwrite another device's changes.
- node research/collect.js makes public network calls and replaces research/results.json. Run deliberately. Workday serializes per tenant, other hosts use three workers. Require a healthy majority. Quarantine losses over 70% on boards with at least three open records. Validate large changes manually.
- Sync .github/workflows/fieldwork-hourly.yml to main. It runs at minute 17 UTC, checks out workprint-free and writes fieldwork-data. Install beautifulsoup4 and optional playwright-core with Chromium for local collection. CHROME_PATH may identify the browser.
- Catalog reads return cached data during revalidation. Conditional ETags, a three-minute cooldown and a six-second timeout protect the feed. HTTPS enables polling by default. FIELDWORK_CATALOG_URL overrides the public JSON URL, empty disables. POST /api/catalog/refresh checks the published file, never starts collection. Inspect /status and /healthz independently.
- Leave TRUST_PROXY off unless exactly one trusted proxy overwrites or appends the connecting client address and direct access is blocked. Then use TRUST_PROXY=1. No secrets in status or logs.

## Verification

- npm test runs the full Node suite including temporary SQLite and PGlite databases.
- npm run build emits dist. npm run verify checks syntax, unsafe links and credential patterns, runs tests and build, verifies assets, then exercises loopback HTTP and a disposable workspace. Python syntax and browser checks report missing tools. Install playwright-core and Chromium for interaction coverage.
- .claude/settings.json calls scripts/hook-check.mjs. PostToolUse checks edited source and runs focused tests. Stop runs npm run verify. Exit 2 reports a blocking failure. Correct the cause and rerun.
- Never enable third-party credentials for smoke tests. Browser and HTTP tests must use synthetic data and loopback endpoints.

## Release checkpoints

- Preserve research/results.json byte for byte during verification. Use temporary fixtures, never run a real collection as a check.
- Run npm ci --include=dev && npm test && npm run build on Render Free. Keep /healthz independent of Neon. Authenticated /api/health checks SELECT 1 and feed health. Await the initial remote attempt, serve warm data while refreshing.
- Use external CSS and JS. No inline style attributes, event handlers or script URLs. Add optional workspace fields through maybe(...) in server/validation.js.
- Check /context at stage boundaries when supported. Save the audit delta in AUDIT_PLAN.md and record checks before /clear. Resume from the last verified stage. The Stop hook skips a recursive stop_hook_active request.
