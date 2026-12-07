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
| `app` | Mine |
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

Blob has no transactions. Each successful write bumps a `revision` and is stored with the blob ETag (`ifMatch`). Responses send `ETag: "<revision>"`.

- Granular writes apply to the latest hub. Send `If-Match` or `expectedRevision` when you need to fail if someone else wrote first (`409`, body includes `revision` and `state`).
- `PUT /api/state` always requires `If-Match` or `expectedRevision`. The app uses this after merging.
- A `409` means: read again, merge, retry. Do not blindly retry the same `PUT`.

## Shapes

Goal:

```json
{
  "id": "goal-id",
  "title": "Ship the clinic flow",
  "why": "so the week has an end",
  "targetDate": "2026-12-20",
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

Returns `{ app, version, revision, updatedAt, goals, tombstones, activity }`. `version` is `2`, the same backup version the app already writes. Older backups with no `source` load as `app`.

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

Creates when `id` is new. Updates title, why, target date, or archived when `id` already exists. Omit `id` to let Path choose one.

```bash
curl -sS -X POST "$PATH_API_URL/api/goals" \
  -H "Authorization: Bearer $PATH_API_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"title":"Ship the clinic flow","why":"so the week has an end","targetDate":"2026-12-20","source":"mark"}'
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

Optional fields: `id`, `status`, `dependsOn` (array of step ids on that goal), `hours`, `x`, `y`. A dependency that loops, or points at a missing step, is `400`.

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

`scripts/path-cli.mjs` is Node with no dependencies, for T3 Code and other bots.

```bash
export PATH_API_URL=https://path-sage.vercel.app
export PATH_API_TOKEN=...
export PATH_SOURCE=agent:t3   # optional, default agent:cli

node scripts/path-cli.mjs list
node scripts/path-cli.mjs list --json
node scripts/path-cli.mjs add-goal --title "Ship the clinic flow" --why "so the week has an end" --date 2026-12-20 --source agent:t3
node scripts/path-cli.mjs add-step --goal GOAL_ID --title "Call the clinic" --source agent:t3
node scripts/path-cli.mjs set-status --goal GOAL_ID --step STEP_ID --status done --source agent:grokbot
```

`list` prints text. `--json` prints the hub. The other commands print JSON with the new id. Failures go to stderr and exit 1.

## App sync

In Path, open Sync and paste the token once. It is stored in this browser under `path.settings.v1`, not in a backup. Leave the API URL blank on the deployed site. Set it only when the app is running somewhere else and should talk to production.

Without a token, Path stays local-only, as before. With a token, the browser keeps `localStorage` (`path.v1`) as the offline copy, pulls on open, focus, and about every 30 seconds, and pushes local edits. Goals and steps are merged by id. Different fields can both survive. The same field uses the newer `updatedAt`. Deletes win unless a later edit brings the item back.
