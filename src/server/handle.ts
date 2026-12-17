import { CapacityError, NATURES, PRIORITIES, STEP_STATUSES, resolveSource, type Nature, type Priority, type StepStatus } from '../model.ts'
import { hashKey, type RateLimiter } from './rate-limit.ts'
import {
  ACTIVITY_LIMIT,
  HubError,
  commit,
  deleteGoal,
  deleteStep,
  parseHubState,
  replaceHub,
  setGoalArchived,
  setStepStatus,
  upsertGoal,
  upsertStep,
  type BlobStore,
  type GoalInput,
  type HubState,
  type StepInput,
} from '../hub.ts'

export type ApiRequest = {
  method: string
  path: string
  search: URLSearchParams
  headers: Headers
  body: unknown
}

export type ApiResponse = {
  status: number
  body: unknown
  etag?: string
  headers: Record<string, string>
}

export type HandlerDeps = {
  store: BlobStore
  token: string | undefined
  rateLimit?: RateLimiter
  now?: () => number
}

const CORS: Record<string, string> = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'access-control-allow-headers': 'Authorization, Content-Type, If-Match, If-None-Match, X-Path-Source',
  'access-control-expose-headers': 'ETag, Retry-After',
  'cache-control': 'no-store',
}

export async function handleApi(req: ApiRequest, deps: HandlerDeps): Promise<ApiResponse> {
  const method = req.method.toUpperCase()
  if (method === 'OPTIONS') return json(204, null)
  const limited = deps.rateLimit?.(clientKey(req), method === 'GET' || method === 'HEAD' ? 'read' : 'write', deps.now?.() ?? Date.now())
  if (limited && !limited.ok) {
    return json(429, { error: 'Too many requests.' }, undefined, { 'retry-after': String(limited.retryAfter) })
  }
  try {
    const denied = authorize(req, deps.token)
    if (denied) return denied
    return await route(req, deps.store)
  } catch (error) {
    if (error instanceof HubError) return json(error.status, { error: error.message })
    if (error instanceof CapacityError) return json(400, { error: error.message })
    if (error instanceof Error && error.message === 'BLOB_READ_WRITE_TOKEN is not configured.') {
      return json(500, { error: error.message })
    }
    console.error(error)
    return json(500, { error: 'Path couldn’t save that.' })
  }
}

async function route(req: ApiRequest, store: BlobStore): Promise<ApiResponse> {
  const method = req.method.toUpperCase()
  const path = req.path.replace(/\/$/, '') || '/'
  if (method === 'GET' && path === '/api/state') return readState(req, store)
  if (method === 'PUT' && path === '/api/state') return writeState(req, store)
  if (method === 'POST' && path === '/api/goals') return writeGoal(req, store)
  if (method === 'DELETE' && path === '/api/goals') return removeGoal(req, store)
  if (method === 'POST' && path === '/api/goals/archive') return archiveGoal(req, store)
  if (method === 'POST' && path === '/api/steps') return writeStep(req, store)
  if (method === 'DELETE' && path === '/api/steps') return removeStep(req, store)
  if (method === 'POST' && path === '/api/steps/status') return writeStatus(req, store)
  if (method === 'GET' && path === '/api/activity') return readActivity(req, store)
  return json(404, { error: 'No Path route here.' })
}

async function readState(req: ApiRequest, store: BlobStore): Promise<ApiResponse> {
  const loaded = await store.read()
  const tag = etag(loaded.state.revision)
  if (noneMatch(req, loaded.state.revision)) return empty(304, tag)
  return json(200, loaded.state, tag)
}

async function writeState(req: ApiRequest, store: BlobStore): Promise<ApiResponse> {
  const body = bodyRecord(req.body)
  const expected = expectedRevision(req, body, true)
  const incoming = parseHubState(body)
  const result = await commit(store, expected, (current) => replaceHub(current, incoming))
  if (!result.ok) return conflict(result.state)
  return json(200, result.state, etag(result.state.revision))
}

async function writeGoal(req: ApiRequest, store: BlobStore): Promise<ApiResponse> {
  const body = bodyRecord(req.body)
  const actor = actorFrom(req, body)
  const input = goalInput(body)
  const result = await commit(store, expectedRevision(req, body, false), (current) =>
    upsertGoal(current, input, actor),
  )
  if (!result.ok) return conflict(result.state)
  const wanted = input.id?.trim()
  const goal = (wanted ? result.state.goals.find((item) => item.id === wanted) : undefined) ?? result.state.goals.at(-1) ?? null
  return json(200, { revision: result.state.revision, goal }, etag(result.state.revision))
}

async function removeGoal(req: ApiRequest, store: BlobStore): Promise<ApiResponse> {
  const id = req.search.get('id') ?? ''
  if (!id) throw new HubError(400, 'Delete needs an id.')
  const result = await commit(store, expectedRevision(req, null, false), (current) =>
    deleteGoal(current, id, actorFrom(req, null)),
  )
  if (!result.ok) return conflict(result.state)
  return json(200, { revision: result.state.revision, deleted: id }, etag(result.state.revision))
}

async function archiveGoal(req: ApiRequest, store: BlobStore): Promise<ApiResponse> {
  const body = bodyRecord(req.body)
  if (typeof body.id !== 'string' || !body.id.trim()) throw new HubError(400, 'Archive needs an id.')
  if (typeof body.archived !== 'boolean') throw new HubError(400, 'Archive needs archived true or false.')
  const actor = actorFrom(req, body)
  const result = await commit(store, expectedRevision(req, body, false), (current) =>
    setGoalArchived(current, body.id as string, body.archived as boolean, actor),
  )
  if (!result.ok) return conflict(result.state)
  const goal = result.state.goals.find((item) => item.id === body.id) ?? null
  return json(200, { revision: result.state.revision, goal }, etag(result.state.revision))
}

async function writeStep(req: ApiRequest, store: BlobStore): Promise<ApiResponse> {
  const body = bodyRecord(req.body)
  const actor = actorFrom(req, body)
  const input = stepInput(body)
  const result = await commit(store, expectedRevision(req, body, false), (current) =>
    upsertStep(current, input, actor),
  )
  if (!result.ok) return conflict(result.state)
  const goal = result.state.goals.find((item) => item.id === input.goalId.trim()) ?? null
  const wanted = input.id?.trim()
  const step = (wanted ? goal?.steps.find((item) => item.id === wanted) : undefined) ?? goal?.steps.at(-1) ?? null
  return json(200, { revision: result.state.revision, goal, step }, etag(result.state.revision))
}

async function removeStep(req: ApiRequest, store: BlobStore): Promise<ApiResponse> {
  const goalId = req.search.get('goalId') ?? ''
  const id = req.search.get('id') ?? ''
  if (!goalId || !id) throw new HubError(400, 'Delete needs a goalId and an id.')
  const result = await commit(store, expectedRevision(req, null, false), (current) =>
    deleteStep(current, goalId, id, actorFrom(req, null)),
  )
  if (!result.ok) return conflict(result.state)
  return json(200, { revision: result.state.revision, deleted: id }, etag(result.state.revision))
}

async function writeStatus(req: ApiRequest, store: BlobStore): Promise<ApiResponse> {
  const body = bodyRecord(req.body)
  if (typeof body.goalId !== 'string' || typeof body.stepId !== 'string') {
    throw new HubError(400, 'Status needs a goalId and a stepId.')
  }
  if (typeof body.status !== 'string' || !(STEP_STATUSES as readonly string[]).includes(body.status)) {
    throw new HubError(400, 'Status must be not-started, in-progress, blocked, or done.')
  }
  const actor = actorFrom(req, body)
  const status = body.status as StepStatus
  const result = await commit(store, expectedRevision(req, body, false), (current) =>
    setStepStatus(current, body.goalId as string, body.stepId as string, status, actor),
  )
  if (!result.ok) return conflict(result.state)
  const goal = result.state.goals.find((item) => item.id === body.goalId) ?? null
  const step = goal?.steps.find((item) => item.id === body.stepId) ?? null
  return json(200, { revision: result.state.revision, goal, step }, etag(result.state.revision))
}

async function readActivity(req: ApiRequest, store: BlobStore): Promise<ApiResponse> {
  const limit = limitOf(req.search)
  const loaded = await store.read()
  const activity = loaded.state.activity.slice(-limit)
  return json(200, { revision: loaded.state.revision, activity }, etag(loaded.state.revision))
}

function authorize(req: ApiRequest, token: string | undefined): ApiResponse | null {
  if (!token) return json(500, { error: 'PATH_API_TOKEN is not configured.' })
  const header = req.headers.get('authorization') ?? ''
  const provided = /^Bearer\s+(\S+)\s*$/.exec(header)?.[1] ?? ''
  if (!safeEqual(provided, token)) return json(401, { error: 'Unauthorized.' })
  return null
}

function actorFrom(req: ApiRequest, body: Record<string, unknown> | null): string {
  const raw = typeof body?.source === 'string' ? body.source : (req.headers.get('x-path-source') ?? undefined)
  try {
    return resolveSource(raw)
  } catch (error) {
    throw new HubError(400, error instanceof Error ? error.message : 'Bad source.')
  }
}

function expectedRevision(req: ApiRequest, body: Record<string, unknown> | null, required: boolean): number | null {
  const header = req.headers.get('if-match')
  if (header && header.trim() && header.trim() !== '*') return parseMatch(header)
  if (body && body.expectedRevision !== undefined && body.expectedRevision !== null) {
    if (typeof body.expectedRevision !== 'number' || !Number.isInteger(body.expectedRevision) || body.expectedRevision < 0) {
      throw new HubError(400, 'expectedRevision must be a whole number.')
    }
    return body.expectedRevision
  }
  if (required) throw new HubError(428, 'Send If-Match with the revision you read.')
  return null
}

function clientKey(req: ApiRequest): string {
  const authorization = req.headers.get('authorization') ?? ''
  if (authorization) return hashKey(authorization)
  return hashKey(req.headers.get('x-forwarded-for') ?? 'anonymous')
}

function noneMatch(req: ApiRequest, revision: number): boolean {
  const header = req.headers.get('if-none-match')
  if (!header) return false
  return header.split(',').some((part) => {
    const value = part.trim()
    if (value === '*') return true
    try {
      return parseMatch(value) === revision
    } catch {
      return false
    }
  })
}

function parseMatch(value: string): number {
  const stripped = value.trim().replace(/^W\//i, '').replace(/^"/, '').replace(/"$/, '')
  if (!/^\d+$/.test(stripped)) throw new HubError(400, 'If-Match must be the hub revision.')
  return Number(stripped)
}

function goalInput(body: Record<string, unknown>): GoalInput {
  const input: GoalInput = {}
  if (body.id !== undefined) {
    if (typeof body.id !== 'string') throw new HubError(400, 'Goal id must be a string.')
    input.id = body.id
  }
  if (body.title !== undefined) {
    if (typeof body.title !== 'string') throw new HubError(400, 'Goal title must be a string.')
    input.title = body.title
  }
  if (body.why !== undefined) {
    if (typeof body.why !== 'string') throw new HubError(400, 'Why must be a string.')
    input.why = body.why
  }
  if (body.targetDate !== undefined) {
    if (body.targetDate !== null && typeof body.targetDate !== 'string') {
      throw new HubError(400, 'Target date must be a YYYY-MM-DD date or null.')
    }
    input.targetDate = body.targetDate
  }
  if (body.archived !== undefined) {
    if (typeof body.archived !== 'boolean') throw new HubError(400, 'Archived must be true or false.')
    input.archived = body.archived
  }
  if (body.category !== undefined) {
    if (typeof body.category !== 'string') throw new HubError(400, 'Category must be a string.')
    input.category = body.category
  }
  if (body.priority !== undefined) {
    if (typeof body.priority !== 'string' || !(PRIORITIES as readonly string[]).includes(body.priority)) {
      throw new HubError(400, 'Priority must be high, medium, low, or none.')
    }
    input.priority = body.priority as Priority
  }
  if (body.nature !== undefined) {
    if (body.nature !== null && (typeof body.nature !== 'string' || !(NATURES as readonly string[]).includes(body.nature))) {
      throw new HubError(400, 'Nature must be practical, abstract, or null.')
    }
    input.nature = body.nature as Nature | null
  }
  if (typeof body.source === 'string') input.source = body.source
  return input
}

function stepInput(body: Record<string, unknown>): StepInput {
  if (typeof body.goalId !== 'string') throw new HubError(400, 'A step needs a goalId.')
  const input: StepInput = { goalId: body.goalId }
  if (body.id !== undefined) {
    if (typeof body.id !== 'string') throw new HubError(400, 'Step id must be a string.')
    input.id = body.id
  }
  if (body.title !== undefined) {
    if (typeof body.title !== 'string') throw new HubError(400, 'Step title must be a string.')
    input.title = body.title
  }
  if (body.status !== undefined) {
    if (typeof body.status !== 'string' || !(STEP_STATUSES as readonly string[]).includes(body.status)) {
      throw new HubError(400, 'Status must be not-started, in-progress, blocked, or done.')
    }
    input.status = body.status as StepStatus
  }
  if (body.parentId !== undefined) {
    if (body.parentId !== null && typeof body.parentId !== 'string') {
      throw new HubError(400, 'parentId must be a step id or null.')
    }
    input.parentId = body.parentId
  }
  if (body.blocksChildren !== undefined) {
    if (typeof body.blocksChildren !== 'boolean') throw new HubError(400, 'blocksChildren must be true or false.')
    input.blocksChildren = body.blocksChildren
  }
  if (body.dependsOn !== undefined) {
    if (!Array.isArray(body.dependsOn) || body.dependsOn.some((item) => typeof item !== 'string')) {
      throw new HubError(400, 'dependsOn must be a list of step ids.')
    }
    input.dependsOn = body.dependsOn
  }
  if (body.hours !== undefined) input.hours = readNullableNumber(body.hours, 'Hours')
  if (body.x !== undefined) input.x = readNullableNumber(body.x, 'x')
  if (body.y !== undefined) input.y = readNullableNumber(body.y, 'y')
  if (typeof body.source === 'string') input.source = body.source
  return input
}

function readNullableNumber(value: unknown, label: string): number | null {
  if (value === null) return null
  if (typeof value !== 'number') throw new HubError(400, `${label} must be a number or null.`)
  return value
}

function limitOf(search: URLSearchParams): number {
  const raw = search.get('limit')
  if (raw === null || raw === '') return 50
  if (!/^\d+$/.test(raw)) throw new HubError(400, 'Limit must be a positive number.')
  return Math.min(Math.max(Number(raw), 1), ACTIVITY_LIMIT)
}

function bodyRecord(body: unknown): Record<string, unknown> {
  if (body === undefined || body === null || body === '') return {}
  if (typeof body === 'string') {
    if (!body.trim()) return {}
    try {
      return bodyRecord(JSON.parse(body) as unknown)
    } catch (error) {
      if (error instanceof HubError) throw error
      throw new HubError(400, 'Body must be JSON.')
    }
  }
  if (typeof body !== 'object' || Array.isArray(body)) throw new HubError(400, 'Body must be a JSON object.')
  return body as Record<string, unknown>
}

function conflict(state: HubState): ApiResponse {
  return json(409, { error: 'The hub changed. Read it again and retry.', revision: state.revision, state }, etag(state.revision))
}

function etag(revision: number): string {
  return `"${revision}"`
}

function empty(status: number, tag?: string): ApiResponse {
  return { status, body: null, etag: tag, headers: { ...CORS } }
}

function json(status: number, body: unknown, tag?: string, extra?: Record<string, string>): ApiResponse {
  return { status, body, etag: tag, headers: { ...CORS, ...extra } }
}

function safeEqual(provided: string, expected: string): boolean {
  const encoder = new TextEncoder()
  const left = encoder.encode(provided)
  const right = encoder.encode(expected)
  const length = Math.max(left.length, right.length, 1)
  let diff = left.length === right.length ? 0 : 1
  for (let index = 0; index < length; index += 1) diff |= (left[index] ?? 0) ^ (right[index] ?? 0)
  return diff === 0 && expected.length > 0
}
