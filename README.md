# Fieldwork

Fieldwork is the application desk at [workprint.onrender.com](https://workprint.onrender.com). The Render service and Neon database carry over from Workprint. Fieldwork has a new interface, research snapshot, and application log. Earlier Workprint data remains in the workspace backup.

- **Dashboard** opens the reviewed shortlist, follow-up questions, and saved roles. Every reviewed role includes an employer link and a rationale.
- **Jobs** lists open postings from the configured employer sources. Employer posting dates determine order. Undated postings appear last.
- **Applications** records date applied, rationale, first reply, current stage, and follow-up notes. Response rate and median time use recorded replies.
- **Settings** shows research coverage and supports private notes, a target count, application import, and workspace export.

## Architecture

The employer collector keeps a versioned public-source snapshot. At startup the app indexes it in SQLite with full-text search and status, source, date, and track indexes. The private application log uses PostgreSQL and optimistic version checks. Open results need a current source check. An unsuccessful fetch preserves the previous record in the catalog without confirming that it is still open.

The [portfolio demo](https://workprint.onrender.com/?demo=1) uses fictional roles and runs the same published eligibility rules. It can be opened without access to the private workspace. [Deployment status](https://workprint.onrender.com/status) shows source and catalog counts without disclosing application history.

## Research

`node research/collect.js` reads the employers in `research/sources.json`. It preserves data when a source is unavailable and closes postings only after a successful full-board read, a confirmed closure, or a known deadline. Changed postings return to review. New jobs are unreviewed until evaluated against the candidate record.

The workflow on the default branch runs the `workprint-free` collector at 17 minutes past each hour and writes the result to `fieldwork-data`. The hosted app validates and loads the new snapshot from that branch independently of deployment. GitHub may delay scheduled runs. Jobs and Settings show the latest published snapshot and source coverage. The configured source list is a bounded employer watchlist.

Private application histories and résumé material belong in the signed-in workspace, outside repository files. To import an application JSON export, use **Settings → Import application log**.

## Develop

Node.js 22.16 or later is required. Install with `npm ci`, run `npm test`, and build with `npm run build`. Use `npm run dev` for browser-local development. For the sign-in flow, set `WORKPRINT_PASSWORD` to a private passphrase and run `npm start` after building. That local server uses SQLite. The hosted version uses PostgreSQL from `DATABASE_URL`.

For a new free deployment, use the `workprint-free` branch with the repository’s `render.yaml`. Configure a Neon Free connection string as `DATABASE_URL` and enter a separate Workprint passphrase in `WORKPRINT_PASSWORD`. Both fields are secrets. The existing live service already has these settings.

See [current matching decisions](CEDRIC_JUDGMENT.md). The authenticated workspace owns the application log, history and response metrics. Verified receipts take precedence over imported dates. A response date records a substantive reply only.

For the optional public board readers, install beautifulsoup4 with Python and playwright-core with Node. Set CHROME_PATH to the Chrome executable. The hourly workflow prepares those tools independently. Run python3 research/boards.py to inspect public results or node research/collect.js to refresh together with employer feeds. Review coverage and the number of matches before drawing conclusions from an empty feed.
