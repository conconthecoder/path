# Path

A quiet place to keep goals and the steps that get you there. A step can wait on other steps, and the same path can be read as a list or a graph. Goals stay in this browser, and can also sync to one shared hub so Mark, the exec setup, and coding agents can update the same list.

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

## Sync

The deployed app can share one hub. Open **Sync** in the app and paste `PATH_API_TOKEN` once. Without that token, nothing leaves the browser. With it, this device pulls when you open or focus Path and pushes local edits. Other writers use the HTTP API in [API.md](API.md), or:

```bash
export PATH_API_URL=https://path-sage.vercel.app
export PATH_API_TOKEN=...
node scripts/path-cli.mjs list
node scripts/path-cli.mjs add-goal --title "Call the clinic" --source agent:t3
```

## Deploy on Vercel

Import this repository and use these settings:

- Framework: Vite
- Build command: `npm run build`
- Output directory: `dist`

Routes use the URL hash (`#/`, `#/goal/...`, `#/now`, `#/map`, `#/activity`, `#/settings`), so the host only has to serve `index.html` for the app. Files in `/api` are the sync functions. There is no `vercel.json`. The project already has `PATH_API_TOKEN` and `BLOB_READ_WRITE_TOKEN`. The web app manifest, icons, and service worker are part of the build, so the deployed site can be added to an iPhone home screen from Safari.
