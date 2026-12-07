# Path

A quiet place to keep goals and the steps that get you there. A step can wait on other steps, and the same path can be read as a list or a graph. The Now view also holds a short to-do list that is not tied to a goal. Goals stay in this browser, and can also sync to one shared hub so Mark, the exec setup, and coding agents can update the same list.

## Run it

```bash
npm install
npm run dev
```

Open [http://localhost:4721](http://localhost:4721).

```bash
npm test
npm run build
```

`npm test` checks the dependency, merge, and API logic. `npm run build` writes the static site to `dist/`. `npm run preview` serves that build on port 4721. Neither command builds the Mac app.

## Mac menu bar

Path can live in the macOS menu bar. The app loads [https://path-sage.vercel.app](https://path-sage.vercel.app), so a deploy from main shows up without a new desktop build. Goals stay on that Mac between launches.

Download the latest `.dmg` from [GitHub Releases](https://github.com/conconthecoder/path/releases/latest). Drag Path to Applications. The build is unsigned: the first time, right-click Path and choose Open, then Open in the dialog. Path does not ask for any permissions.

Click the menu-bar mark to show or hide a compact window under the menu bar. The menu has Show/Hide, Keep on top, Launch at login, Reload, and Quit. ⌥⌘3 shows the window on the current Space from anywhere; press it again while Path is focused, or press Escape, to hide it.

The project is in `desktop/` (Tauri). It is not part of the Vercel build. The Desktop workflow builds a universal (Apple Silicon and Intel) unsigned `.dmg` on a `desktop-v*` tag, such as `desktop-v0.1.0`, and when the workflow is run by hand.

On launch the Mac app reads `~/.config/path/token` (one line, trimmed) and talks to [https://path-sage.vercel.app](https://path-sage.vercel.app), so sync is on without pasting the token. If that file is missing, paste the token in Sync as usual. The menu bar app does not write a local goals file.

## Sync

The deployed app can share one hub. Open **Sync** and paste `PATH_API_TOKEN` once, or open a setup link from a device that already has it. The link looks like `https://path-sage.vercel.app/#/settings?key=...`. It contains the token. Opening it saves the key, starts sync, and strips the key from the address bar. Without a token, nothing leaves the browser. With it, this device pulls while the tab is visible — on open, on focus, and about every 90 seconds — and pushes local edits. A conflict or a failed request stops sync until you tap **Try again** or reload.

In Chrome or Edge, Sync can also **Link local file**. Path keeps that `path.json` updated and reads it when you come back. A higher revision, or the same revision with a later `updatedAt`, is applied and pushed. Invalid JSON is left alone. Safari cannot link a file. The shape of the file is the hub document in [API.md](API.md).

Other writers use the HTTP API in [API.md](API.md), or:

```bash
export PATH_API_URL=https://path-sage.vercel.app
export PATH_API_TOKEN=...
node scripts/path-cli.mjs list
node scripts/path-cli.mjs pull
node scripts/path-cli.mjs push
node scripts/path-cli.mjs add-goal --title "Call the clinic" --source agent:t3
node scripts/path-cli.mjs add-todo --title "Email Dana" --source agent:t3
```

`pull` and `push` use `~/Path/path.json` unless you pass `--file`. The token can also live in `~/.config/path/token`. Link that same path from Chrome if both should share one file.

## Deploy on Vercel

Import this repository and use these settings:

- Framework: Vite
- Build command: `npm run build`
- Output directory: `dist`

Routes use the URL hash (`#/now`, `#/goals`, `#/graph`, `#/goal/...`, `#/activity`, `#/history`, `#/modeling`, `#/cs`, `#/money`, `#/archive`, `#/settings`), so the host only has to serve `index.html` for the app. Files in `/api` are the sync functions. There is no `vercel.json`. The project already has `PATH_API_TOKEN` and `BLOB_READ_WRITE_TOKEN`. The web app manifest, icons, and service worker are part of the build, so the deployed site can be added to an iPhone home screen from Safari.

History (`#/history`) lists one hub snapshot per day, kept for 30 days, taken on the first save of that day. A save checks today’s snapshot with one read and does not list the blob. Opening History is what lists them and drops days older than 30. Restore asks first. A failed hub call, including these pages, stops sync and shows “Sync error — look at later” until you try again.

Modeling and CS (`#/modeling`, `#/cs`) are empty area pages. A goal can later be filed there by setting `area` to `modeling` or `cs` on the goal API. The pages stay empty until something does.

## Teller

Money (`#/money`) reads balances from [Teller](https://teller.io/docs). The browser never sees an access token. Connect posts the enrollment to `/api/finance/enrollments`, and the function stores it in the private blob.

Path does not invent balances. Until the variables below are set, Money says **Not connected**. `#/money?sample=1` is a labeled layout preview, not a bank.

1. Create a Teller account and an application at [teller.io](https://teller.io).
2. Copy the application id.
3. For development or production, download the application certificate and private key. Sandbox can run with the application id and `TELLER_ENV=sandbox` and no certificate.
4. On the Vercel project `path`, set these environment variables. Do not commit them, and do not put the key in the client.

   - `TELLER_APP_ID` — application id
   - `TELLER_ENV` — `sandbox`, `development`, or `production`
   - `TELLER_CERT` — certificate PEM, or base64 of that PEM. Newlines may be `\n`.
   - `TELLER_KEY` — private key PEM, or base64 of that PEM.

5. Redeploy. Open Money and choose **Connect bank**.

`PATH_API_TOKEN` still guards every finance route. Enrollment tokens live only in the private blob (`path/finance/enrollments.json`). A future Google Sheets import of brand deals is stubbed at `src/server/brand-deals.ts` (`googleSheetsBrandDeals`) and is not wired up. Add payouts by hand, or with `POST /api/payouts`. Details are in [API.md](API.md).
