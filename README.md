# Workprint

Workprint is a private, single-owner career workspace. Review opportunities, record source-backed career claims, draft applications, and compare your decisions with the ranking.

## Deploy on Render

1. In Render, open **New → Blueprint** and select the GitHub repository `filmandmm/projectascend3`. Select the `workprint-hosted` branch and the root `render.yaml` Blueprint.
2. Review the paid web service and persistent disk shown by Render. The Blueprint uses one Node service and a 1 GB disk. The disk preserves the workspace across restarts and deployments.
3. Enter a unique passphrase of 16–256 characters in Render’s **WORKPRINT_PASSWORD** secret field and deploy. The passphrase is used for Workprint sign-in. Use Render's generated HTTPS address on each device.
4. Once Render reports the service live, confirm `/healthz` returns `{"status":"ok"}`. Open the root address on two devices, sign in, and verify the second device can read a record saved on the first. Each device signs in separately.

The Blueprint discovers the origin from `RENDER_EXTERNAL_URL`. Set `WORKPRINT_ORIGIN` to the canonical HTTPS origin when using a custom domain. Updating `WORKPRINT_PASSWORD` and restarting invalidates old sessions. Use **Preferences → Export workspace JSON** to make a portable backup and **Restore workspace JSON** to restore it. Export files contain private records.

## Windows PowerShell

Extract the release ZIP or clone the `workprint-hosted` branch, then enter the extracted project directory before running npm. The directory should contain `package.json` and `package-lock.json`. This example assumes you extracted the release into Downloads.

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

The Vite development server is a browser-local sandbox. The hosted server starts with `npm start` after building and requires `WORKPRINT_PASSWORD`. It stores personal workspace changes in SQLite, uses optimistic revisions to protect newer edits, and reloads synchronized records when a signed-in browser regains focus or polls the service. If an edit encounters a conflict, review the refreshed record before resubmitting.

## Use

- The demo uses fictional records and stores its edits in the current browser. Switch to the personal workspace to use the hosted database. To migrate an earlier browser-local workspace, export its JSON and restore it while signed into the hosted personal workspace.
- Add a posting manually or import a public Greenhouse Job Board API JSON response. A board import is a snapshot. Review the posting on its official site and link decision-driving fields to exact source quotes. Imported update dates and first-seen times never count as posting dates.
- Confirmed dealbreakers take priority over the score. Apply now can include promising roles with unresolved facts. Role details show first-contact questions and the priority calculation.
- Import a text-based PDF, text file, or pasted notes. Verify excerpts before confirming claims. Link confirmed claims to role requirements to draft application messages and export single-column résumés as Word, text, or PDF via browser print.
- Use Decision review to label a weekly sample, inspect agreement, and see imported board coverage. Compare proposed criteria changes from Preferences.

This release uses manual posting review and board snapshot imports. Automated discovery and application submission are outside this release.
