# Path API

One private hub for Path. The app, Mark, the exec setup, and coding agents all read and write the same goals. The store is a private Vercel Blob. Every request needs the bearer token in `PATH_API_TOKEN`.

Base URL in production: `https://path-sage.vercel.app`

```bash
export PATH_API_URL=https://path-sage.vercel.app
export PATH_API_TOKEN=...
```

```bash
curl -sS "$PATH_API_URL/api/state" \
  -H "Authorization: Bearer $PATH_API_TOKEN"
```

Deployment protection on the Path project is off, so this host answers with JSON when the bearer token is valid. If Vercel Authentication is turned back on for `*.vercel.app`, requests never reach the function: they get a login page instead. A custom domain would stay open under the current “all except custom domains” setting, but the production alias is `path-sage.vercel.app`.

## Sources

`source` is an open lowercase token, up to 40 characters (`a-z`, `0-9`, `:`, `_`, `-`). It is the origin of a goal or step and the actor on a write.

| Token | Where it shows in Path |
| --- | --- |
| `app` | No label. These are the goals created in Path. |
| `mark` | Mark |
| `exec` | Exec function |
| `agent:t3` | Agents, tagged T3 |
| `agent:grokbot` | Agents, tagged Grok |
| `agent:…` | Agents, tagged with the name after `agent:` |

Send it as `"source"` in the JSON body, or as the `X-Path-Source` header. The body wins. When omitted, the actor is `app`. On create, that value is stored as the item’s `source`. Later writes keep the original `source` and set `updatedBy` to the actor.

Each goal and step also has `updatedAt` (ISO time) and `updatedBy`. Statuses stay `not-started`, `in-progress`, `blocked`, and `done`. Dependencies stay a list of step ids on the same goal.

## Limits

Writes enforce the same caps as a backup import:

- 200 goals
- 300 steps on a goal
- title 120, why 180, step 160 characters (longer text is trimmed)
- activity log keeps the latest 400 entries
- delete tombstones keep the latest 500

A goal or step that already matches the write is left as it is, so retrying a request does not add another activity line.

## Concurrency

Blob has no transactions. Each successful write bumps a `revision`. The store’s conditional put uses the blob’s strong ETag (`ifMatch`). A download can report that same value as a weak validator (`W/"…"`); Path strips the `W/` prefix before `ifMatch`, because the weak form never matches and would reject every overwrite. Responses send `ETag: "<revision>"` — that is the hub revision, not the blob ETag.

- Granular writes apply to the latest hub. Send `If-Match` or `expectedRevision` when you need to fail if someone else wrote first (`409`, body includes `revision` and `state`).
- `PUT /api/state` always requires `If-Match` or `expectedRevision`. The app uses this after merging.
- A `409` means the hub changed. Read it again and merge before another put. Do not repeat the same `PUT`. The app, the linked file, and the CLI stop on `409` instead of retrying.
- `GET /api/state` accepts `If-None-Match: "<revision>"`. The same revision returns `304` with an empty body and `ETag`.

## Rate limits

Each server instance counts requests per bearer token (or per client address when there is no token) before it touches Blob. Reads (`GET`) allow 15 per 60 seconds. Writes (`PUT`, `POST`, `DELETE`) allow 5 per 60 seconds. The next request in the window gets `429` and `Retry-After` (seconds). `OPTIONS` is not counted. Counters live in the function instance, so they reset on a cold start and are not shared across instances. They are not stored in Blob.

`vercel.json` cannot express a firewall `rate_limit` (only `challenge` and `deny`). The cross-instance cap is a Vercel Firewall rule, which has to be added in the dashboard or with the CLI and then published. A rule that fits this app: path starts with `/api/`, 15 requests per 60 seconds, keyed by IP, action `429`.

The browser and the CLI also stop themselves at 8 requests per 60 seconds. A request past that cap is treated as `429` and is not sent. The CLI shares that cap across invocations through `~/.config/path/sync-requests.json`.

## Blob operations

Reads never call Blob `put`, `copy`, or `list`.

| Request | Blob calls |
| --- | --- |
| `GET /api/state`, including `304` | one private `get` (simple read). The revision is inside the object, so an unchanged poll still reads it, then returns `304` without a body. |
| `GET /api/activity` | one private `get` (simple read). |
| `PUT /api/state` and other writes, when the revision is stale | one private `get`, then `409`. No `put`. |
| `PUT /api/state` and other writes, when the document changed | one private `get`, then one conditional `put` (advanced). A mismatched blob ETag is `409` and does not overwrite. |
| `429` | no Blob call. |

A failed conditional `put` still counts as an advanced operation, which is why a client must not loop on `409`.

## Shapes

Goal:

```json
{
  "id": "goal-id",
  "title": "Ship the clinic flow",
  "why": "so the week has an end",
  "targetDate": "2026-12-20",
  "category": "clinic",
  "priority": "high",
  "nature": "practical",
  "archived": false,
  "createdAt": "2026-12-01T00:00:00.000Z",
  "source": "mark",
  "updatedAt": "2026-12-01T00:00:00.000Z",
  "updatedBy": "mark",
  "steps": []
}
```

Step:

```json
{
  "id": "step-id",
  "title": "Call the clinic",
  "status": "not-started",
  "parentId": null,
  "blocksChildren": false,
  "dependsOn": [],
  "x": null,
  "y": null,
  "hours": null,
  "source": "agent:t3",
  "updatedAt": "2026-12-01T00:00:00.000Z",
  "updatedBy": "agent:t3"
}
```

Errors are `{ "error": "..." }` with `400` validation, `401` auth, `404` missing, `409` conflict, `428` when a full replace has no revision.

CORS allows any origin. The token is a header, not a cookie.

## Endpoints

### Get state

```bash
curl -sS "$PATH_API_URL/api/state" \
  -H "Authorization: Bearer $PATH_API_TOKEN"
```

Returns `{ app, version, revision, updatedAt, goals, now, days, tombstones, activity }`. `version` is `3`. Versions `1` and `2` still load. Goals missing `category` or `priority` become `""` and `"none"`. A missing `nature` stays unset (`null`). A missing `now` board is empty: one primary slot (`null`) and no secondary step ids. `days` is the daily to-do list, one entry per local date (`YYYY-MM-DD`). Each item has `id`, `title`, `done`, `parentId` (`null` for a top-level item), `updatedAt`, and `updatedBy`. A missing `days` is an empty list. Old backups still load.

`now` is the focused board:

```json
{
  "primary": "step-id",
  "secondary": ["another-step-id"],
  "updatedAt": "2026-12-01T00:00:00.000Z",
  "updatedBy": "app"
}
```

`primary` is one step id or `null`. `secondary` holds at most three step ids. A step is in one slot. Done steps, steps on archived goals, and unknown ids are dropped. The newer `updatedAt` wins when two copies merge. The app writes this board with `PUT /api/state`.

### Replace state

The app sync uses this. Send the hub you want stored, and the revision you read.

```bash
curl -sS -X PUT "$PATH_API_URL/api/state" \
  -H "Authorization: Bearer $PATH_API_TOKEN" \
  -H "Content-Type: application/json" \
  -H 'If-Match: "3"' \
  --data @hub.json
```

### Upsert a goal

Creates when `id` is new. Updates title, why, target date, category, priority, nature, or archived when `id` already exists. Omit `id` to let Path choose one. `category` is free text, trimmed to 40 characters. `priority` is `high`, `medium`, `low`, or `none`. `nature` is `practical`, `abstract`, or `null`.

```bash
curl -sS -X POST "$PATH_API_URL/api/goals" \
  -H "Authorization: Bearer $PATH_API_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"title":"Ship the clinic flow","why":"so the week has an end","targetDate":"2026-12-20","category":"clinic","priority":"high","nature":"practical","source":"mark"}'
```

```json
{ "revision": 4, "goal": { "id": "…", "title": "Ship the clinic flow", "source": "mark" } }
```

### Archive or restore

```bash
curl -sS -X POST "$PATH_API_URL/api/goals/archive" \
  -H "Authorization: Bearer $PATH_API_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"id":"GOAL_ID","archived":true,"source":"exec"}'
```

### Delete a goal

```bash
curl -sS -X DELETE "$PATH_API_URL/api/goals?id=GOAL_ID" \
  -H "Authorization: Bearer $PATH_API_TOKEN" \
  -H "X-Path-Source: mark"
```

The goal is removed and a tombstone is kept so an offline copy does not put it back.

### Upsert a step

```bash
curl -sS -X POST "$PATH_API_URL/api/steps" \
  -H "Authorization: Bearer $PATH_API_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"goalId":"GOAL_ID","title":"Call the clinic","source":"agent:t3"}'
```

Optional fields: `id`, `status`, `parentId` (another step on the same goal, or `null`), `blocksChildren` (when true, that step’s unfinished dependencies also block its sub-steps; omitted means false), `dependsOn` (array of step ids on that goal, including sub-steps), `hours`, `x`, `y`. A dependency that loops, points at a missing step, or points inside the same branch, is `400`. A missing `parentId` on older data means a top-level step.

### Set a step status

```bash
curl -sS -X POST "$PATH_API_URL/api/steps/status" \
  -H "Authorization: Bearer $PATH_API_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"goalId":"GOAL_ID","stepId":"STEP_ID","status":"done","source":"agent:grokbot"}'
```

### Delete a step

```bash
curl -sS -X DELETE "$PATH_API_URL/api/steps?goalId=GOAL_ID&id=STEP_ID" \
  -H "Authorization: Bearer $PATH_API_TOKEN" \
  -H "X-Path-Source: agent:t3"
```

### Activity

Append-only, newest entries kept, returned oldest-first within the page. `limit` defaults to 50.

```bash
curl -sS "$PATH_API_URL/api/activity?limit=20" \
  -H "Authorization: Bearer $PATH_API_TOKEN"
```

```json
{
  "revision": 4,
  "activity": [
    {
      "id": "…",
      "at": "2026-12-01T00:00:00.000Z",
      "actor": "mark",
      "action": "upsert-goal",
      "goalId": "GOAL_ID",
      "stepId": null,
      "summary": "Added “Ship the clinic flow”"
    }
  ]
}
```

Actions: `upsert-goal`, `upsert-step`, `set-status`, `archive-goal`, `delete-goal`, `delete-step`, `import`.

## CLI

`scripts/path-cli.mjs` is for T3 Code and other bots. It reads the app’s merge code, so run it from a checkout of this repo on Node 22 or newer.

`PATH_API_URL` defaults to `https://path-sage.vercel.app`. The token is `PATH_API_TOKEN`, or the trimmed contents of `~/.config/path/token` when that variable is unset. `PATH_SOURCE` is optional and defaults to `agent:cli`.

```bash
export PATH_API_URL=https://path-sage.vercel.app
export PATH_API_TOKEN=...
export PATH_SOURCE=agent:t3   # optional, default agent:cli

node scripts/path-cli.mjs list
node scripts/path-cli.mjs list --json
node scripts/path-cli.mjs pull
node scripts/path-cli.mjs push
node scripts/path-cli.mjs pull --file ~/Path/path.json
node scripts/path-cli.mjs add-goal --title "Ship the clinic flow" --why "so the week has an end" --date 2026-12-20 --source agent:t3
node scripts/path-cli.mjs add-step --goal GOAL_ID --title "Call the clinic" --source agent:t3
node scripts/path-cli.mjs set-status --goal GOAL_ID --step STEP_ID --status done --source agent:grokbot
```

`list` prints text. `--json` prints the hub. `pull` and `push` use `~/Path/path.json` unless `--file` is set. The other commands print JSON with the new id. Failures go to stderr and exit 1.

`pull` downloads `GET /api/state` and writes it pretty-printed. If that would replace a different document, or a file that is not valid JSON, the previous bytes are copied to `path.json.bak` first.

`push` reads that file and uploads it once. The same `revision` replaces the hub, so a hand edit is kept. A different revision is merged, then sent with `If-Match`. A `409`, `403`, `429`, `5xx`, or network failure exits non-zero and prints `Sync error — look at later` plus the status, time, and reason. Invalid JSON is not uploaded, and the file is left unchanged. After a successful push, the file is rewritten with the hub’s reply.

## Local file

The file is the hub document from `GET /api/state`:

```json
{
  "app": "path",
  "version": 3,
  "revision": 3,
  "updatedAt": "2026-12-01T00:00:00.000Z",
  "goals": [],
  "now": {
    "primary": null,
    "secondary": [],
    "updatedAt": "1970-01-01T00:00:00.000Z",
    "updatedBy": ""
  },
  "tombstones": [],
  "activity": []
}
```

`version` is `3`, the same backup version the app already writes. Versions `1` and `2` still load. `revision` is the hub revision the file was written from. `updatedAt` is the hub time. Goals, the `now` board, `days`, and steps use the shapes above. A file that omits `now` does not clear a newer board already on this device. A file that omits `days` has no daily to-do list.

In Chrome or Edge, including a Chrome app in the Dock, open Sync and choose **Link local file** (or **Choose existing**). The suggested name is `path.json`. The browser stores the file handle in this profile. Path writes the file about half a second after a change. When the window opens or comes back to the front, Path reads it. A higher `revision`, or the same revision with a later `updatedAt`, replaces this browser’s copy and is pushed to the hub. Invalid JSON is left untouched, and Path shows a short notice. If the browser asks again, use **Reconnect file**. Safari cannot link a file this way.

Point the link at `~/Path/path.json` if the CLI should read the same file.

The Mac menu bar app does not write this file. On launch it reads `~/.config/path/token` (one line, trimmed) and uses `https://path-sage.vercel.app`, so sync starts without pasting the token. If that file is missing, paste the token as before.

## Setup link

Sync can copy a link like `https://path-sage.vercel.app/#/settings?key=...`. Opening it saves the token, starts sync, and removes the key from the address bar. The link contains the token. Anyone who opens it can read and change Path.

## App sync

In Path, open Sync and paste the token once, open a setup link, or use the Mac app with `~/.config/path/token`. A pasted token is stored in this browser under `path.settings.v1`, not in a backup. The Mac token stays in that file and is not copied into the backup. Leave the API URL blank on the deployed site. Set it only when the app is running somewhere else and should talk to production.

Without a token, Path stays local-only, as before. With a token, the browser keeps `localStorage` (`path.v1`) as the offline copy. While the tab is visible it pulls on open, on focus, when the tab becomes visible, and about every 90 seconds. It does not poll in a hidden tab. Local edits are pushed once. A `409`, `403`, `429`, `5xx`, or a network failure stops sync on that device, leaves the local copy in place, and shows **Sync error — look at later** on the sync indicator. Tap it for the status code, time, and reason, then **Try again**. Sync does not resume until then, or until the page is reloaded. Goals and steps are merged by id. Different fields can both survive. The same field uses the newer `updatedAt`. Deletes win unless a later edit brings the item back.
