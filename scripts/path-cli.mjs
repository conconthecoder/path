#!/usr/bin/env node

const origin = (process.env.PATH_API_URL ?? '').trim().replace(/\/$/, '').replace(/\/api$/, '')
const token = process.env.PATH_API_TOKEN ?? ''
const defaultSource = (process.env.PATH_SOURCE ?? 'agent:cli').trim() || 'agent:cli'
const [command, ...argv] = process.argv.slice(2)
const flags = parseFlags(argv)

function fail(message) {
  process.stderr.write(`${message}\n`)
  process.exit(1)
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

async function api(method, path, body) {
  let response
  try {
    response = await fetch(`${origin}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        'x-path-source': source(),
        ...(body ? { 'content-type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify({ ...body, source: source() }) : undefined,
    })
  } catch {
    fail('Couldn’t reach Path. Check PATH_API_URL.')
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
  if (!response.ok) {
    const message = parsed && typeof parsed.error === 'string' ? parsed.error : `Path returned ${response.status}.`
    fail(message)
  }
  return parsed
}

function printList(state) {
  if (flags.json === 'true') {
    process.stdout.write(`${JSON.stringify(state, null, 2)}\n`)
    return
  }
  const goals = Array.isArray(state?.goals) ? state.goals : []
  process.stdout.write(`revision ${state?.revision ?? 0}\n`)
  if (goals.length === 0) {
    process.stdout.write('No goals.\n')
    return
  }
  for (const goal of goals) {
    process.stdout.write(`\n[${goal.source}] ${goal.title}${goal.archived ? ' (archived)' : ''}\n  ${goal.id}\n`)
    for (const step of goal.steps ?? []) {
      process.stdout.write(`  - ${step.title} [${step.status}] ${step.id}\n`)
    }
  }
}

async function main() {
  if (!origin || !token) fail('Set PATH_API_URL and PATH_API_TOKEN.')
  if (command === 'list') {
    printList(await api('GET', '/api/state'))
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
  fail(`Usage:
  node scripts/path-cli.mjs list [--json]
  node scripts/path-cli.mjs add-goal --title "..." [--why "..."] [--date YYYY-MM-DD] [--source agent:t3]
  node scripts/path-cli.mjs add-step --goal <id> --title "..." [--source agent:t3]
  node scripts/path-cli.mjs set-status --goal <id> --step <id> --status done [--source agent:grokbot]`)
}

await main()
