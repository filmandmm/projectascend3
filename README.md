# Workprint

Workprint is a private, single-owner career workspace. Review opportunities, record source-backed career claims, draft applications, and compare your decisions with the ranking.

## Deploy on the free plans

1. Open [Neon Console](https://console.neon.tech/) and create a project named `workprint` on the **Free** plan. Keep the default database (usually `neondb`). Open the project’s **Connect** dialog and copy its PostgreSQL connection string. Keep the entire string private.
2. In the [Render dashboard](https://dashboard.render.com/), use **New → Blueprint**. Connect the GitHub repository `filmandmm/projectascend3`, set **Blueprint Name** to `Workprint Free`, and choose the `workprint-free` branch. Leave **Blueprint Path** blank so Render loads the root `render.yaml`.
3. Confirm the preview lists one **Free** web service, with a $0 estimate and no persistent disk. Enter the Neon connection string in **DATABASE_URL**. Enter a new unique passphrase of 16–256 characters in **WORKPRINT_PASSWORD**. Both values go in Render’s secret fields.
4. Deploy the Blueprint. Once the service is **Live**, open the HTTPS URL Render assigns and sign in with the Workprint passphrase.
5. Check `/healthz` for `{"status":"ok"}`. Save a test note in **Career evidence**, then sign in on another device and confirm it appears.

Render’s free service can sleep when idle, so the first visit may take time. Neon persists records and sessions across service restarts. Each provider applies its own free tier limits. The service uses verified TLS to connect to PostgreSQL.

The Blueprint discovers the origin from `RENDER_EXTERNAL_URL`. Set `WORKPRINT_ORIGIN` to the canonical HTTPS origin when using a custom domain. Updating `WORKPRINT_PASSWORD` and restarting invalidates old sessions. Use **Preferences → Export workspace JSON** to make a portable backup and **Restore workspace JSON** to restore it. Export files contain private records.

## Windows PowerShell

Extract the release ZIP or clone the `workprint-free` branch, then enter the extracted project directory before running npm. The directory should contain `package.json` and `package-lock.json`. This example assumes you extracted the release into Downloads.

```powershell
Set-Location "$env:USERPROFILE\Downloads\workprint-hosted"
Get-Item package.json, package-lock.json
npm.cmd ci
npm.cmd run build
$secret = Read-Host "Workprint passphrase (at least 16 characters)" -AsSecureString
$env:WORKPRINT_PASSWORD = [System.Net.NetworkCredential]::new('', $secret).Password
npm.cmd start
```

Open `http://localhost:3000`. This local server listens on loopback and uses the `.workprint` directory. For cross-device access, use the Render service. Node.js 22.16 or later is required.

## Develop and test

```sh
npm ci
npm run dev
npm test
npm run build
```

The Vite development server is a browser-local sandbox. The hosted server starts with `npm start` after building and requires `WORKPRINT_PASSWORD`. It stores personal workspace changes in PostgreSQL when `DATABASE_URL` is set and in SQLite for local Windows use, uses optimistic revisions to protect newer edits, and reloads synchronized records when a signed-in browser regains focus or polls the service. If an edit encounters a conflict, review the refreshed record before resubmitting.

## Use

- The demo uses fictional records and stores its edits in the current browser. Switch to the personal workspace to use the hosted database. To migrate an earlier browser-local workspace, export its JSON and restore it while signed into the hosted personal workspace.
- Add a posting manually or import a public Greenhouse Job Board API JSON response. A board import is a snapshot. Review the posting on its official site and link decision-driving fields to exact source quotes. Imported update dates and first-seen times never count as posting dates.
- Confirmed dealbreakers take priority over the score. Apply now can include promising roles with unresolved facts. Role details show first-contact questions and the priority calculation. Use **Start review** to work through the filtered queue and **Try a what-if** to see how different answers change priority before you edit a posting.
- Import a text-based PDF, text file, or pasted notes. Verify excerpts before confirming claims. Link confirmed claims to role requirements to draft application messages and export single-column résumés as Word, text, or PDF via browser print.
- Drag an application to another stage on the application board or change its stage using the card menu. Switch to List for a condensed tracker.
- Use Decision review to label a weekly sample, inspect agreement, and see imported board coverage. Compare proposed criteria changes from Preferences.

This release uses manual posting review and board snapshot imports. Automated discovery and application submission are outside this release.
