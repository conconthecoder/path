# Path

A quiet place to keep goals and the steps that get you there. One list, stored in the browser, with no account.

Each goal can have a short reason and a target date. Steps stay in order. Checking one off moves the progress line and brings the next step forward. Finished goals can be archived. Export a JSON file when you want a backup, and import it on another browser.

## Run it locally

```bash
npm install
npm run dev
```

Open [http://localhost:4721](http://localhost:4721). The dev server listens on all interfaces at that port.

```bash
npm test
npm run build
npm run preview
```

`npm run build` writes a static site to `dist/`. `npm run preview` serves that build on port 4721.

## Add it to an iPhone

Deploy it over HTTPS, or use the local preview. In Safari, open the site, tap Share, then Add to Home Screen. The icon, name, and black status bar come from the web app manifest.

## Deploy

Path is a static site. Publish the `dist/` folder.

- Cloudflare Pages, Netlify, or any static host: build command `npm run build`, output directory `dist`.
- GitHub Pages works the same way. Routes use the URL hash (`#/goal/...`), so the host does not need a single-page rewrite.

The app is usable offline after the first visit. A service worker caches the shell. Goals themselves stay in `localStorage` on that device. Export before you switch browsers or phones, then import the file.

To serve the app from a subpath, set `base` in `vite.config.ts` and build again.

## Backup file

Export downloads `path-YYYY-MM-DD.json`.

```json
{
  "app": "path",
  "version": 1,
  "exportedAt": "2026-11-30T18:00:00.000Z",
  "goals": [
    {
      "id": "goal-id",
      "title": "Finish the thesis draft",
      "why": "so the spring isn't a scramble",
      "targetDate": "2027-04-18",
      "archived": false,
      "createdAt": "2026-11-30T18:00:00.000Z",
      "steps": [
        { "id": "step-id", "title": "Outline the chapters", "done": true }
      ]
    }
  ]
}
```

Import replaces the goals on that device. If anything is already saved, Path asks first.

## Keyboard

On the home view, `n` starts a new goal. On a step’s reorder handle, Alt and the up or down arrow moves it. Space on the handle also starts a keyboard drag.
