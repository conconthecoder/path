#!/usr/bin/env node

import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { formatHubFile, parseHubFile, shouldBackup } from '../src/file-sync.ts'
import { createRequestBudget } from '../src/sync-budget.ts'
import { syncHaltMessage, syncOnce } from '../src/sync-once.ts'

const origin =
  (process.env.PATH_API_URL ?? '').trim().replace(/\/$/, '').replace(/\/api$/, '') || 'https://path-sage.vercel.app'
const token = (process.env.PATH_API_TOKEN ?? '').trim() || readConfigToken()
const defaultSource = (process.env.PATH_SOURCE ?? 'agent:cli').trim() || 'agent:cli'
const [command, ...argv] = process.argv.slice(2)
const flags = parseFlags(argv)

function fail(message) {
  process.stderr.write(`${message}\n`)
  process.exit(1)
}

function readConfigToken() {
  try {
    return readFileSync(join(homedir(), '.config', 'path', 'token'), 'utf8').trim()
  } catch {
    return ''
  }
}

function parseFlags(args) {
  const out = {}
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index]
    if (!arg?.startsWith('--')) fail(`Unexpected argument ${arg}`)
    const key = arg.slice(2)
    const value = args[index + 1]
    if (value === undefined || value.startsWith('--')) out[key] = 'true'
    else {
      out[key] = value
      index += 1
    }
  }
  return out
}

function source() {
  return flags.source || defaultSource
}

function filePath() {
  if (!flags.file || flags.file === 'true') return join(homedir(), 'Path', 'path.json')
  return flags.file
}

function stampPath() {
  return join(homedir(), '.config', 'path', 'sync-requests.json')
}

function loadStamps() {
  try {
    const parsed = JSON.parse(readFileSync(stampPath(), 'utf8'))
    if (!Array.isArray(parsed)) return []
    return parsed.filter((item) => typeof item === 'number' && Number.isFinite(item))
  } catch {
    return []
  }
}

function saveStamps(stamps) {
  try {
    mkdirSync(dirname(stampPath()), { recursive: true })
    writeFileSync(stampPath(), JSON.stringify(stamps))
  } catch {
    // The per-process cap still applies when the config directory cannot be written.
  }
}

function takeCliBudget() {
  const budget = createRequestBudget()
  budget.restore(loadStamps())
  const decision = budget.take(Date.now())
  saveStamps(budget.snapshot())
  return decision
}

function halt(status, reason, at = new Date().toISOString()) {
  process.stderr.write(`${syncHaltMessage({ status, at, reason })}\n`)
  process.exit(1)
}

function errorMessage(result, fallback) {
  if (result.network) return 'Couldn’t reach Path.'
  if (result.body && typeof result.body.error === 'string') return result.body.error
  if (result.status === 409) return 'The hub changed.'
  if (result.status === 429) return 'Too many requests.'
  return fallback
}

async function request(method, path, { body, match, raw } = {}) {
  const decision = takeCliBudget()
  if (!decision.ok) return { status: 429, body: { error: 'Too many sync requests.' }, network: false }
  let response
  try {
    response = await fetch(`${origin}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        ...(raw ? {} : { 'x-path-source': source() }),
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(match != null ? { 'if-match': `"${match}"` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(raw ? body : { ...body, source: source() }),
    })
  } catch {
    return { status: null, body: null, network: true }
  }
  const text = await response.text()
  let parsed = null
  if (text) {
    try {
      parsed = JSON.parse(text)
    } catch {
      fail('Path did not return JSON. Check PATH_API_URL.')
    }
  }
  return { status: response.status, body: parsed, network: false }
}

async function api(method, path, body) {
  const result = await request(method, path, { body })
  if (result.network || (result.status !== null && result.status >= 400)) {
    halt(result.status, errorMessage(result, `Path returned ${result.status}.`))
  }
  return result.body
}

function hubFrom(value) {
  const parsed = parseHubFile(JSON.stringify(value ?? null))
  if (!parsed.ok) fail(parsed.message)
  return parsed.state
}

function writeHubFile(file, state) {
  const text = formatHubFile(state)
  let existing = null
  if (existsSync(file)) existing = readFileSync(file, 'utf8')
  if (shouldBackup(existing, state)) {
    copyFileSync(file, `${file}.bak`)
    process.stdout.write(`Backed up the previous file to ${file}.bak\n`)
  }
  mkdirSync(dirname(file), { recursive: true })
  const tmp = `${file}.tmp`
  writeFileSync(tmp, text)
  renameSync(tmp, file)
}

function printList(state) {
  if (flags.json === 'true') {
    process.stdout.write(`${JSON.stringify(state, null, 2)}\n`)
    return
  }
  const goals = Array.isArray(state?.goals) ? state.goals : []
  const todos = Array.isArray(state?.todos) ? state.todos : []
  const payouts = Array.isArray(state?.payouts) ? state.payouts : []
  process.stdout.write(`revision ${state?.revision ?? 0}\n`)
  if (goals.length === 0) process.stdout.write('No goals.\n')
  for (const goal of goals) {
    process.stdout.write(`\n[${goal.source}] ${goal.title}${goal.archived ? ' (archived)' : ''}\n  ${goal.id}\n`)
    for (const step of goal.steps ?? []) {
      process.stdout.write(`  - ${step.title} [${step.status}] ${step.id}\n`)
    }
  }
  const open = todos.filter((todo) => !todo.done)
  if (open.length > 0) {
    process.stdout.write('\nTo-dos\n')
    for (const todo of open) process.stdout.write(`  - ${todo.title} ${todo.id}\n`)
  }
  if (payouts.length > 0) {
    process.stdout.write('\nPayouts\n')
    for (const payout of payouts) {
      const dollars = (payout.amountCents / 100).toFixed(2)
      process.stdout.write(`  - ${payout.date} ${payout.title} $${dollars} [${payout.status}] ${payout.id}\n`)
    }
  }
}

async function pull() {
  const state = hubFrom(await api('GET', '/api/state'))
  const file = filePath()
  writeHubFile(file, state)
  process.stdout.write(`${file}\nrevision ${state.revision}\n`)
}

async function push() {
  const file = filePath()
  if (!existsSync(file)) fail(`No file at ${file}.`)
  const text = readFileSync(file, 'utf8')
  const parsed = parseHubFile(text)
  if (!parsed.ok) fail(`${file} is not valid JSON. Left it unchanged. ${parsed.message}`)
  const result = await syncOnce({
    local: parsed.state,
    base: null,
    heldFile: parsed.state,
    at: new Date().toISOString(),
    pull: async () => {
      const loaded = await request('GET', '/api/state')
      if (loaded.network || (loaded.status !== null && loaded.status >= 400)) {
        return { ok: false, status: loaded.status, message: errorMessage(loaded, 'Couldn’t read Path.') }
      }
      return { ok: true, notModified: false, state: hubFrom(loaded.body) }
    },
    push: async (state, revision) => {
      const saved = await request('PUT', '/api/state', { body: state, match: revision, raw: true })
      if (saved.network || (saved.status !== null && saved.status >= 400)) {
        return { ok: false, status: saved.status, message: errorMessage(saved, 'Couldn’t save to Path.') }
      }
      return { ok: true, state: hubFrom(saved.body) }
    },
  })
  if (!result.ok) {
    process.stderr.write(`${syncHaltMessage(result.problem)}\n`)
    process.exit(1)
  }
  writeHubFile(file, result.state)
  if (!result.pushed) {
    process.stdout.write(`Already up to date.\nrevision ${result.state.revision}\n`)
    return
  }
  process.stdout.write(`${file}\nrevision ${result.state.revision}\n`)
}

async function main() {
  if (!token) fail('Set PATH_API_TOKEN or write ~/.config/path/token.')
  if (command === 'list') {
    printList(await api('GET', '/api/state'))
    return
  }
  if (command === 'pull') {
    await pull()
    return
  }
  if (command === 'push') {
    await push()
    return
  }
  if (command === 'add-goal') {
    if (!flags.title) fail('add-goal needs --title.')
    const result = await api('POST', '/api/goals', {
      title: flags.title,
      why: flags.why ?? '',
      targetDate: flags.date ?? null,
      ...(flags.id ? { id: flags.id } : {}),
    })
    process.stdout.write(
      `${JSON.stringify({ revision: result?.revision, id: result?.goal?.id, title: result?.goal?.title }, null, 2)}\n`,
    )
    return
  }
  if (command === 'add-step') {
    if (!flags.goal || !flags.title) fail('add-step needs --goal and --title.')
    const result = await api('POST', '/api/steps', {
      goalId: flags.goal,
      title: flags.title,
      ...(flags.id ? { id: flags.id } : {}),
      ...(flags.status ? { status: flags.status } : {}),
    })
    process.stdout.write(
      `${JSON.stringify({ revision: result?.revision, goalId: flags.goal, id: result?.step?.id, title: result?.step?.title }, null, 2)}\n`,
    )
    return
  }
  if (command === 'set-status') {
    if (!flags.goal || !flags.step || !flags.status) fail('set-status needs --goal, --step, and --status.')
    const result = await api('POST', '/api/steps/status', {
      goalId: flags.goal,
      stepId: flags.step,
      status: flags.status,
    })
    process.stdout.write(
      `${JSON.stringify({ revision: result?.revision, id: result?.step?.id, status: result?.step?.status }, null, 2)}\n`,
    )
    return
  }
  if (command === 'add-todo') {
    if (!flags.title) fail('add-todo needs --title.')
    const result = await api('POST', '/api/todos', { title: flags.title, ...(flags.id ? { id: flags.id } : {}) })
    process.stdout.write(`${JSON.stringify({ revision: result?.revision, id: result?.todo?.id, title: result?.todo?.title }, null, 2)}\n`)
    return
  }
  if (command === 'done-todo') {
    if (!flags.id) fail('done-todo needs --id.')
    const result = await api('PATCH', '/api/todos', { id: flags.id, done: flags.done === 'false' ? false : true })
    process.stdout.write(`${JSON.stringify({ revision: result?.revision, id: result?.todo?.id, done: result?.todo?.done }, null, 2)}\n`)
    return
  }
  if (command === 'delete-todo') {
    if (!flags.id) fail('delete-todo needs --id.')
    const result = await api('DELETE', `/api/todos?id=${encodeURIComponent(flags.id)}`)
    process.stdout.write(`${JSON.stringify({ revision: result?.revision, deleted: result?.deleted }, null, 2)}\n`)
    return
  }
  if (command === 'promote-todo') {
    if (!flags.id || !flags.goal) fail('promote-todo needs --id and --goal.')
    const result = await api('POST', '/api/todos/promote', { id: flags.id, goalId: flags.goal })
    process.stdout.write(
      `${JSON.stringify({ revision: result?.revision, stepId: result?.step?.id, goalId: flags.goal }, null, 2)}\n`,
    )
    return
  }
  if (command === 'add-payout') {
    if (!flags.title || !flags.amount || !flags.date) fail('add-payout needs --title, --amount, and --date.')
    const result = await api('POST', '/api/payouts', {
      title: flags.title,
      amount: flags.amount,
      date: flags.date,
      ...(flags.kind ? { kind: flags.kind } : {}),
      ...(flags.status ? { status: flags.status } : {}),
      ...(flags.id ? { id: flags.id } : {}),
    })
    process.stdout.write(
      `${JSON.stringify({ revision: result?.revision, id: result?.payout?.id, title: result?.payout?.title }, null, 2)}\n`,
    )
    return
  }
  fail(`Usage:
  node scripts/path-cli.mjs list [--json]
  node scripts/path-cli.mjs pull [--file ~/Path/path.json]
  node scripts/path-cli.mjs push [--file ~/Path/path.json]
  node scripts/path-cli.mjs add-goal --title "..." [--why "..."] [--date YYYY-MM-DD] [--source agent:t3]
  node scripts/path-cli.mjs add-step --goal <id> --title "..." [--source agent:t3]
  node scripts/path-cli.mjs set-status --goal <id> --step <id> --status done [--source agent:grokbot]
  node scripts/path-cli.mjs add-todo --title "..." [--source agent:t3]
  node scripts/path-cli.mjs done-todo --id <id> [--done false]
  node scripts/path-cli.mjs delete-todo --id <id>
  node scripts/path-cli.mjs promote-todo --id <id> --goal <id>
  node scripts/path-cli.mjs add-payout --title "..." --amount 1500.00 --date YYYY-MM-DD [--kind brand] [--status expected]`)
}

await main()
