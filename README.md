# Path

A quiet place to keep goals and the steps that get you there. Goals, reasons, dates, and steps stay in this browser. A step can wait on other steps, and the same path can be read as a list or a graph.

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

`npm test` checks the dependency and route logic. `npm run build` writes the static site to `dist/`. `npm run preview` serves that build on port 4721.

## Deploy on Vercel

Import this repository and use these settings:

- Framework: Vite
- Build command: `npm run build`
- Output directory: `dist`

Routes use the URL hash (`#/`, `#/goal/...`, `#/now`, `#/map`), so the host only has to serve `index.html`. No rewrite is required, and there is no `vercel.json`. The web app manifest, icons, and service worker are part of the build, so the deployed site can be added to an iPhone home screen from Safari.
