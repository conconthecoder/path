import {
  emptyChannels,
  labelForChannel,
  parseChannels,
  readCount,
  type ChannelBoard,
  type InfoChannel,
} from './channels.ts'
import {
  emptyMoney,
  emptyUsage,
  labelForMeter,
  parseMoney,
  parseUsage,
  readAmount,
  readPercent,
  sameMoney,
  type MoneyLedger,
  type UsageBoard,
  type UsageMeter,
} from './money.ts'
import {
  APP_SOURCE,
  BACKUP_APP,
  BACKUP_VERSION,
  LIMITS,
  STEP_STATUSES,
  assertGoalCapacity,
  assertStepCapacity,
  assertWithinLimits,
  arrangedSteps,
  createId,
  dependencyWouldCycle,
  dayItems,
  emptyNow,
  isAncestor,
  isIsoDate,
  moveItem,
  orderItems,
  oneLine,
  parentWouldCycle,
  parseDocument,
  pruneNow,
  resolveSource,
  sameNowSlots,
  settleSteps,
  settleTodos,
  TODO_DAY_LIMIT,
  TODO_LIMIT,
  todayKey,
  NATURES,
  PRIORITIES,
  settledPositions,
  type Goal,
  type Nature,
  type NowBoard,
  type Priority,
  type Step,
  type StepStatus,
  type TodoDay,
  type TodoItem,
} from './model.ts'

export const ACTIVITY_LIMIT = 400
export const TOMBSTONE_LIMIT = 500
export const ID_LIMIT = 80

export class HubError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.name = 'HubError'
    this.status = status
  }
}

export class PreconditionError extends Error {
  constructor() {
    super('precondition failed')
    this.name = 'PreconditionError'
  }
}

export type Tombstone = {
  id: string
  kind: 'goal' | 'step' | 'todo'
  goalId: string | null
  at: string
  by: string
}

export type ActivityAction =
  | 'upsert-goal'
  | 'upsert-step'
  | 'set-status'
  | 'archive-goal'
  | 'delete-goal'
  | 'delete-step'
  | 'upsert-todo'
  | 'delete-todo'
  | 'import'

export type Activity = {
  id: string
  at: string
  actor: string
  action: ActivityAction
  goalId: string | null
  stepId: string | null
  summary: string
}

export type HubState = {
  app: typeof BACKUP_APP
  version: typeof BACKUP_VERSION
  revision: number
  updatedAt: string
  goals: Goal[]
  now: NowBoard
  days: TodoDay[]
  /** Null when an older payload did not include Money. The app shows the defaults. */
  money: MoneyLedger | null
  /** Null when an older payload did not include Usage. The app shows Grok, Claude, and Chat. */
  usage: UsageBoard | null
  /** Null when an older payload did not include channels. The app shows each count at zero. */
  channels: ChannelBoard | null
  tombstones: Tombstone[]
  activity: Activity[]
}

export type GoalInput = {
  id?: string
  title?: string
  why?: string
  targetDate?: string | null
  category?: string
  priority?: Priority
  nature?: Nature | null
  archived?: boolean
  source?: string
}

export type StepInput = {
  goalId: string
  id?: string
  title?: string
  status?: StepStatus
  parentId?: string | null
  blocksChildren?: boolean
  dependsOn?: string[]
  hours?: number | null
  x?: number | null
  y?: number | null
  source?: string
}

export type BlobStore = {
  read(): Promise<{ state: HubState; etag: string | null }>
  write(state: HubState, etag: string | null): Promise<{ etag: string }>
}

export type CommitResult =
  | { ok: true; state: HubState; etag: string }
  | { ok: false; conflict: true; state: HubState }

const ACTIONS = new Set<ActivityAction>([
  'upsert-goal',
  'upsert-step',
  'set-status',
  'archive-goal',
  'delete-goal',
  'delete-step',
  'upsert-todo',
  'delete-todo',
  'import',
])

export function emptyHub(now = new Date(0)): HubState {
  const at = now.toISOString()
  return {
    app: BACKUP_APP,
    version: BACKUP_VERSION,
    revision: 0,
    updatedAt: at,
    goals: [],
    now: emptyNow(),
    days: [],
    money: emptyMoney(at),
    usage: emptyUsage(at),
    channels: emptyChannels(at),
    tombstones: [],
    activity: [],
  }
}

export function sameHubContent(left: HubState, right: HubState): boolean {
  return stable(pack(left)) === stable(pack(right))
}

export function parseHubState(data: unknown): HubState {
  const record = objectRecord(data, 'State could not be read.')
  let goals: Goal[]
  let nowBoard: NowBoard
  let days: TodoDay[]
  try {
    const document = parseDocument({
      app: record.app ?? BACKUP_APP,
      version: typeof record.version === 'number' ? record.version : BACKUP_VERSION,
      goals: record.goals ?? [],
      now: record.now,
      days: record.days,
    })
    goals = document.goals
    nowBoard = document.now
    days = document.days
  } catch (error) {
    throw new HubError(400, error instanceof Error ? error.message : 'State could not be read.')
  }
  assertWithinLimits(goals)
  let money: MoneyLedger | null
  let usage: UsageBoard | null
  let channels: ChannelBoard | null
  try {
    money = parseMoney(record.money)
    usage = parseUsage(record.usage)
    channels = parseChannels(record.channels)
  } catch (error) {
    throw new HubError(400, error instanceof Error ? error.message : 'State could not be read.')
  }
  return {
    app: BACKUP_APP,
    version: BACKUP_VERSION,
    revision: record.revision === undefined ? 0 : readRevision(record.revision),
    updatedAt: readTimestamp(record.updatedAt, new Date(0).toISOString()),
    goals,
    now: nowBoard,
    days,
    money,
    usage,
    channels,
    tombstones: parseTombstones(record.tombstones),
    activity: parseActivity(record.activity),
  }
}

export function upsertGoal(
  state: HubState,
  input: GoalInput,
  actor: string,
  now = new Date(),
  summary?: string,
): HubState {
  const by = resolveSource(actor)
  const at = now.toISOString()
  const id = input.id === undefined ? createId() : readId(input.id, 'A goal id')
  const existing = state.goals.find((goal) => goal.id === id)
  if (!existing && ownsStep(state, id)) throw new HubError(400, 'That id already belongs to a step.')

  if (!existing) {
    assertGoalCapacity(state.goals.length)
    const title = oneLine(input.title ?? '', LIMITS.title)
    if (!title) throw new HubError(400, 'A goal needs a name.')
    const source = input.source === undefined ? by : resolveSource(input.source)
    const goal: Goal = {
      id,
      title,
      why: oneLine(input.why ?? '', LIMITS.why),
      targetDate: readDate(input.targetDate),
      category: oneLine(input.category ?? '', LIMITS.category),
      priority: input.priority === undefined ? 'none' : readPriority(input.priority),
      nature: input.nature === undefined ? null : readNature(input.nature),
      steps: [],
      archived: input.archived === true,
      createdAt: at,
      source,
      updatedAt: at,
      updatedBy: by,
    }
    return commitChange(state, {
      at,
      actor: by,
      action: 'upsert-goal',
      goalId: id,
      stepId: null,
      summary: summary ?? `Added “${title}”`,
      goals: [...state.goals, goal],
      tombstones: dropTombstone(state.tombstones, 'goal', id),
    })
  }

  const title = input.title === undefined ? existing.title : oneLine(input.title, LIMITS.title)
  if (!title) throw new HubError(400, 'A goal needs a name.')
  const next: Goal = {
    ...existing,
    title,
    why: input.why === undefined ? existing.why : oneLine(input.why, LIMITS.why),
    targetDate: input.targetDate === undefined ? existing.targetDate : readDate(input.targetDate),
    category: input.category === undefined ? existing.category : oneLine(input.category, LIMITS.category),
    priority: input.priority === undefined ? existing.priority : readPriority(input.priority),
    nature: input.nature === undefined ? existing.nature : readNature(input.nature),
    archived: input.archived === undefined ? existing.archived : input.archived,
    updatedAt: at,
    updatedBy: by,
  }
  if (sameGoalContent(existing, next)) return state
  const archivedChanged = existing.archived !== next.archived
  const onlyArchive =
    archivedChanged &&
    input.title === undefined &&
    input.why === undefined &&
    input.targetDate === undefined &&
    input.category === undefined &&
    input.priority === undefined &&
    input.nature === undefined
  const action: ActivityAction = onlyArchive ? 'archive-goal' : 'upsert-goal'
  const defaultSummary = onlyArchive
    ? `${next.archived ? 'Archived' : 'Restored'} “${next.title}”`
    : `Updated “${next.title}”`
  return commitChange(state, {
    at,
    actor: by,
    action,
    goalId: id,
    stepId: null,
    summary: summary ?? defaultSummary,
    goals: state.goals.map((goal) => (goal.id === id ? next : goal)),
  })
}

export function setGoalArchived(
  state: HubState,
  goalId: string,
  archived: boolean,
  actor: string,
  now = new Date(),
): HubState {
  requireGoal(state, goalId)
  return upsertGoal(state, { id: goalId, archived }, actor, now)
}

export function deleteGoal(state: HubState, goalId: string, actor: string, now = new Date()): HubState {
  const goal = requireGoal(state, goalId)
  const by = resolveSource(actor)
  const at = now.toISOString()
  let tombstones = putTombstone(state.tombstones, { id: goal.id, kind: 'goal', goalId: null, at, by })
  for (const step of goal.steps) {
    tombstones = putTombstone(tombstones, { id: step.id, kind: 'step', goalId: goal.id, at, by })
  }
  return commitChange(state, {
    at,
    actor: by,
    action: 'delete-goal',
    goalId: goal.id,
    stepId: null,
    summary: `Deleted “${goal.title}”`,
    goals: state.goals.filter((item) => item.id !== goal.id),
    tombstones,
  })
}

export function upsertStep(
  state: HubState,
  input: StepInput,
  actor: string,
  now = new Date(),
  summary?: string,
): HubState {
  const by = resolveSource(actor)
  const at = now.toISOString()
  const goal = requireGoal(state, input.goalId)
  const id = input.id === undefined ? createId() : readId(input.id, 'A step id')
  const existing = goal.steps.find((step) => step.id === id)

  if (!existing) {
    if (state.goals.some((item) => item.id === id) || ownsStep(state, id)) {
      throw new HubError(400, 'That id is already in use.')
    }
    assertStepCapacity(goal.steps.length)
    const title = oneLine(input.title ?? '', LIMITS.step)
    if (!title) throw new HubError(400, 'A step needs a name.')
    const status = input.status ?? 'not-started'
    assertStatus(status)
    const parentId = input.parentId === undefined ? null : normalizeParent(goal.steps, id, input.parentId)
    const step: Step = {
      id,
      title,
      status,
      parentId,
      blocksChildren: input.blocksChildren === true,
      dependsOn: normalizeDepends(goal.steps, id, input.dependsOn ?? [], parentId),
      x: readCoord(input.x, 'x') ?? null,
      y: readCoord(input.y, 'y') ?? null,
      hours: readHours(input.hours),
      source: input.source === undefined ? by : resolveSource(input.source),
      updatedAt: at,
      updatedBy: by,
    }
    return commitChange(state, {
      at,
      actor: by,
      action: input.status && summary ? 'set-status' : 'upsert-step',
      goalId: goal.id,
      stepId: id,
      summary: summary ?? `Added “${title}” on “${goal.title}”`,
      goals: replaceGoal(state.goals, touchGoal(goal, by, at, [...goal.steps, step])),
      tombstones: dropTombstone(state.tombstones, 'step', id),
    })
  }

  const title = input.title === undefined ? existing.title : oneLine(input.title, LIMITS.step)
  if (!title) throw new HubError(400, 'A step needs a name.')
  const status = input.status === undefined ? existing.status : input.status
  assertStatus(status)
  const parentId = input.parentId === undefined ? existing.parentId : normalizeParent(goal.steps, id, input.parentId)
  const next: Step = {
    ...existing,
    title,
    status,
    parentId,
    blocksChildren: input.blocksChildren === undefined ? existing.blocksChildren : input.blocksChildren === true,
    dependsOn:
      input.dependsOn !== undefined
        ? normalizeDepends(goal.steps, id, input.dependsOn, parentId)
        : input.parentId !== undefined
          ? normalizeDepends(goal.steps, id, existing.dependsOn, parentId)
          : existing.dependsOn,
    x: input.x === undefined ? existing.x : readCoord(input.x, 'x'),
    y: input.y === undefined ? existing.y : readCoord(input.y, 'y'),
    hours: input.hours === undefined ? existing.hours : readHours(input.hours),
    updatedAt: at,
    updatedBy: by,
  }
  if (sameStepContent(existing, next)) return state
  const steps = goal.steps.map((step) => (step.id === id ? next : step))
  const action: ActivityAction = input.status !== undefined && summary ? 'set-status' : 'upsert-step'
  return commitChange(state, {
    at,
    actor: by,
    action,
    goalId: goal.id,
    stepId: id,
    summary: summary ?? `Updated “${title}” on “${goal.title}”`,
    goals: replaceGoal(state.goals, touchGoal(goal, by, at, steps)),
  })
}

export function setStepStatus(
  state: HubState,
  goalId: string,
  stepId: string,
  status: StepStatus,
  actor: string,
  now = new Date(),
): HubState {
  assertStatus(status)
  const goal = requireGoal(state, goalId)
  const step = goal.steps.find((item) => item.id === stepId)
  if (!step) throw new HubError(404, 'That step is not on this goal.')
  return upsertStep(
    state,
    { goalId, id: stepId, status },
    actor,
    now,
    `Set “${step.title}” to ${statusLabel(status)}`,
  )
}

export function deleteStep(
  state: HubState,
  goalId: string,
  stepId: string,
  actor: string,
  now = new Date(),
): HubState {
  const goal = requireGoal(state, goalId)
  const step = goal.steps.find((item) => item.id === stepId)
  if (!step) throw new HubError(404, 'That step is not on this goal.')
  const by = resolveSource(actor)
  const at = now.toISOString()
  const adopted = step.parentId
  const steps = goal.steps
    .filter((item) => item.id !== stepId)
    .map((item) => {
      const dependsOn = item.dependsOn.filter((id) => id !== stepId)
      const parentId = item.parentId === stepId ? adopted : item.parentId
      if (dependsOn.length === item.dependsOn.length && parentId === item.parentId) return item
      return { ...item, dependsOn, parentId }
    })
  return commitChange(state, {
    at,
    actor: by,
    action: 'delete-step',
    goalId: goal.id,
    stepId,
    summary: `Deleted “${step.title}” on “${goal.title}”`,
    goals: replaceGoal(state.goals, touchGoal(goal, by, at, steps)),
    tombstones: putTombstone(state.tombstones, { id: stepId, kind: 'step', goalId: goal.id, at, by }),
  })
}

/** Put a goal’s steps back, including after Cancel on the goal page. */
export function replaceGoalSteps(
  state: HubState,
  goalId: string,
  steps: readonly Step[],
  actor: string,
  now = new Date(),
): HubState {
  const goal = requireGoal(state, goalId)
  const by = resolveSource(actor)
  const at = now.toISOString()
  const settled = settleSteps(steps.map((step) => ({ ...step, dependsOn: [...step.dependsOn] })))
  const nextIds = new Set(settled.map((step) => step.id))
  let tombstones = state.tombstones
  for (const step of goal.steps) {
    if (!nextIds.has(step.id)) tombstones = putTombstone(tombstones, { id: step.id, kind: 'step', goalId: goal.id, at, by })
  }
  for (const id of nextIds) tombstones = dropTombstone(tombstones, 'step', id)
  const unchanged =
    goal.steps.length === settled.length &&
    goal.steps.every((step, index) => {
      const next = settled[index]
      return next !== undefined && step.id === next.id && sameStepContent(step, next)
    })
  if (unchanged) return state
  return commitChange(state, {
    at,
    actor: by,
    action: 'upsert-step',
    goalId: goal.id,
    stepId: null,
    summary: `Reverted steps on “${goal.title}”`,
    goals: replaceGoal(state.goals, touchGoal(goal, by, at, settled)),
    tombstones,
  })
}

export function reorderGoalSteps(
  state: HubState,
  goalId: string,
  from: number,
  to: number,
  actor: string,
  now = new Date(),
): HubState {
  const goal = requireGoal(state, goalId)
  const steps = moveItem(goal.steps, from, to)
  if (steps === goal.steps) return state
  return writeSteps(state, goal, [...steps], actor, now, `Reordered steps on “${goal.title}”`)
}

export function placeGoalSteps(
  state: HubState,
  goalId: string,
  updates: ReadonlyMap<string, { x: number; y: number }>,
  actor: string,
  now = new Date(),
): HubState {
  const goal = requireGoal(state, goalId)
  const steps = settledPositions(goal.steps, updates)
  if (steps.every((step, index) => sameStepContent(step, goal.steps[index]!))) return state
  const moved = goal.steps.find((step, index) => !sameStepContent(step, steps[index]!))
  const summary = moved ? `Moved “${moved.title}” on “${goal.title}”` : `Moved steps on “${goal.title}”`
  return writeSteps(state, goal, steps, actor, now, summary)
}

export function arrangeGoalSteps(state: HubState, goalId: string, actor: string, now = new Date()): HubState {
  const goal = requireGoal(state, goalId)
  const steps = arrangedSteps(goal.steps)
  if (steps.every((step, index) => sameStepContent(step, goal.steps[index]!))) return state
  return writeSteps(state, goal, steps, actor, now, `Arranged steps on “${goal.title}”`)
}

export function importGoals(
  state: HubState,
  incoming: readonly Goal[],
  actor: string,
  now = new Date(),
  board?: NowBoard,
  days?: readonly TodoDay[],
): HubState {
  assertWithinLimits(incoming)
  const by = resolveSource(actor)
  const at = now.toISOString()
  let tombstones = state.tombstones.slice()
  const incomingIds = new Set(incoming.map((goal) => goal.id))
  for (const goal of state.goals) {
    if (!incomingIds.has(goal.id)) {
      tombstones = putTombstone(tombstones, { id: goal.id, kind: 'goal', goalId: null, at, by })
      for (const step of goal.steps) {
        tombstones = putTombstone(tombstones, { id: step.id, kind: 'step', goalId: goal.id, at, by })
      }
      continue
    }
    const next = incoming.find((item) => item.id === goal.id)
    const keep = new Set(next?.steps.map((step) => step.id))
    for (const step of goal.steps) {
      if (!keep.has(step.id)) {
        tombstones = putTombstone(tombstones, { id: step.id, kind: 'step', goalId: goal.id, at, by })
      }
    }
  }
  for (const goal of incoming) {
    tombstones = dropTombstone(tombstones, 'goal', goal.id)
    for (const step of goal.steps) tombstones = dropTombstone(tombstones, 'step', step.id)
  }
  const nextDays = days === undefined ? state.days : settleImportedDays(days)
  if (days !== undefined) {
    const kept = new Set(nextDays.flatMap((day) => day.items.map((item) => item.id)))
    for (const day of state.days) {
      for (const item of day.items) {
        if (!kept.has(item.id)) tombstones = putTombstone(tombstones, { id: item.id, kind: 'todo', goalId: null, at, by })
      }
    }
    for (const id of kept) tombstones = dropTombstone(tombstones, 'todo', id)
  }
  const goals = incoming.map((goal) => {
    const previous = state.goals.find((item) => item.id === goal.id)
    const steps = goal.steps.map((step) => {
      const prior = previous?.steps.find((item) => item.id === step.id)
      if (prior && sameStepContent(prior, step)) return prior
      return { ...step, updatedAt: at, updatedBy: by }
    })
    const stamped: Goal = { ...goal, steps, updatedAt: at, updatedBy: by }
    if (previous && sameGoalContent(previous, stamped) && steps.every((step, index) => step === previous.steps[index])) {
      return previous
    }
    if (previous && sameGoalContent({ ...previous, steps: stamped.steps }, stamped)) {
      return { ...previous, steps }
    }
    return { ...stamped, updatedAt: at }
  })
  const nowBoard = pruneNow(
    board ? { ...board, updatedAt: at, updatedBy: by } : state.now,
    goals,
    nextDays.flatMap((day) => day.items),
  )
  if (sameHubContent({ ...state, goals, tombstones, now: nowBoard, days: nextDays }, state)) return state
  return commitChange(state, {
    at,
    actor: by,
    action: 'import',
    goalId: null,
    stepId: null,
    summary: 'Imported a backup',
    goals,
    tombstones,
    now: nowBoard,
    days: nextDays,
  })
}

export type MoneyPatch = {
  cash?: number
  online?: number
  tentative?: number
  used?: number
}

export function setMoney(state: HubState, patch: MoneyPatch, actor: string, now = new Date()): HubState {
  const by = resolveSource(actor)
  const at = now.toISOString()
  const current = state.money ?? emptyMoney(state.updatedAt, APP_SOURCE)
  let next: MoneyLedger
  try {
    next = {
      cash: patch.cash === undefined ? current.cash : readAmount(patch.cash, current.cash, 'Cash'),
      online: patch.online === undefined ? current.online : readAmount(patch.online, current.online, 'Online'),
      tentative: patch.tentative === undefined ? current.tentative : readAmount(patch.tentative, current.tentative, 'Tentative'),
      used: patch.used === undefined ? current.used : readAmount(patch.used, current.used, 'Used'),
      updatedAt: at,
      updatedBy: by,
    }
  } catch (error) {
    throw new HubError(400, error instanceof Error ? error.message : 'Money could not be read.')
  }
  if (sameMoney(current, next)) return state
  return { ...state, revision: state.revision + 1, updatedAt: at, money: next }
}

export function setUsageMeter(
  state: HubState,
  input: { id: string; label?: string; percent: number },
  actor: string,
  now = new Date(),
): HubState {
  const by = resolveSource(actor)
  const at = now.toISOString()
  const current = state.usage ?? emptyUsage(state.updatedAt, APP_SOURCE)
  const id = input.id.trim().toLowerCase().replace(/\s+/g, '')
  if (!/^[a-z0-9][a-z0-9:_-]{0,39}$/.test(id)) throw new HubError(400, 'Usage needs a short name.')
  let percent: number
  try {
    percent = readPercent(input.percent)
  } catch (error) {
    throw new HubError(400, error instanceof Error ? error.message : 'Usage must be a percent.')
  }
  const existing = current.meters.find((meter) => meter.id === id)
  const label = oneLine(input.label ?? existing?.label ?? labelForMeter(id), 40)
  if (!label) throw new HubError(400, 'Usage needs a name.')
  let meters: UsageMeter[]
  if (existing) {
    if (existing.percent === percent && existing.label === label) return state
    meters = current.meters.map((meter) => (meter.id === id ? { id, label, percent } : meter))
  } else {
    if (current.meters.length >= 8) throw new HubError(400, 'Usage can’t hold more.')
    meters = [...current.meters, { id, label, percent }]
  }
  const usage: UsageBoard = { meters, updatedAt: at, updatedBy: by }
  return { ...state, revision: state.revision + 1, updatedAt: at, usage }
}

export function setChannelCount(
  state: HubState,
  input: { id: string; count: number; label?: string },
  actor: string,
  now = new Date(),
): HubState {
  const by = resolveSource(actor)
  const at = now.toISOString()
  const current = state.channels ?? emptyChannels(state.updatedAt, APP_SOURCE)
  const id = input.id.trim().toLowerCase().replace(/\s+/g, '')
  if (!/^[a-z0-9][a-z0-9:_-]{0,39}$/.test(id)) throw new HubError(400, 'A channel needs a short name.')
  let count: number
  try {
    count = readCount(input.count)
  } catch (error) {
    throw new HubError(400, error instanceof Error ? error.message : 'A count must be a whole number.')
  }
  const existing = current.channels.find((channel) => channel.id === id)
  const label = oneLine(input.label ?? existing?.label ?? labelForChannel(id), 40)
  if (!label) throw new HubError(400, 'A channel needs a name.')
  let channels: InfoChannel[]
    if (existing) {
    if (existing.count === count && existing.label === label) return state
    channels = current.channels.map((channel) => (channel.id === id ? { ...channel, id, label, count } : channel))
  } else {
    if (current.channels.length >= 8) throw new HubError(400, 'Channels can’t hold more.')
    channels = [...current.channels, { id, label, count }]
  }
  return { ...state, revision: state.revision + 1, updatedAt: at, channels: { channels, updatedAt: at, updatedBy: by } }
}

export function setNowBoard(state: HubState, board: NowBoard, actor: string, now = new Date()): HubState {
  const by = resolveSource(actor)
  const at = now.toISOString()
  const next = pruneNow(
    { ...board, updatedAt: at, updatedBy: by },
    state.goals,
    state.days.flatMap((day) => day.items),
  )
  if (sameNowSlots(state.now, next)) return state
  return {
    ...state,
    revision: state.revision + 1,
    updatedAt: at,
    now: { ...next, updatedAt: at, updatedBy: by },
  }
}

export type TodoInput = {
  date?: string
  id?: string
  title?: string
  done?: boolean
  parentId?: string | null
}

export function upsertTodo(state: HubState, input: TodoInput, actor: string, now = new Date()): HubState {
  const by = resolveSource(actor)
  const at = now.toISOString()
  const wanted = input.id?.trim()
  if (wanted && wanted.length > ID_LIMIT) throw new HubError(400, 'That id is too long.')
  const home = wanted ? state.days.find((day) => day.items.some((item) => item.id === wanted)) : undefined
  const date = input.date !== undefined ? input.date : (home?.date ?? todayKey(now))
  if (!isIsoDate(date)) throw new HubError(400, 'A to-do needs a real date.')
  const items = dayItems(state.days, date).slice()
  const existing = wanted ? items.find((item) => item.id === wanted) : undefined
  if (!existing) {
    if (items.length >= TODO_LIMIT) throw new HubError(400, 'This day can’t hold more to-dos.')
    const title = oneLine(input.title ?? '', LIMITS.step)
    if (!title) throw new HubError(400, 'A to-do needs a name.')
    const id = wanted && wanted.length > 0 ? wanted : createId()
    if (ownsAnything(state, id)) throw new HubError(400, 'That id is already in use.')
    const parentId = normalizeTodoParent(items, id, input.parentId ?? null)
    const item: TodoItem = {
      id,
      title,
      done: input.done === true,
      parentId,
      updatedAt: at,
      updatedBy: by,
    }
    return writeDay(state, date, [...items, item], by, at, `Added “${title}”`, 'upsert-todo')
  }
  const title = input.title === undefined ? existing.title : oneLine(input.title, LIMITS.step)
  if (!title) throw new HubError(400, 'A to-do needs a name.')
  const parentId = input.parentId === undefined ? existing.parentId : normalizeTodoParent(items, existing.id, input.parentId)
  const next: TodoItem = {
    ...existing,
    title,
    done: input.done === undefined ? existing.done : input.done === true,
    parentId,
    updatedAt: at,
    updatedBy: by,
  }
  if (sameTodo(existing, next)) return state
  const summary = next.done !== existing.done ? (next.done ? `Checked “${title}”` : `Cleared “${title}”`) : `Updated “${title}”`
  return writeDay(
    state,
    date,
    items.map((item) => (item.id === existing.id ? next : item)),
    by,
    at,
    summary,
    'upsert-todo',
  )
}

/** Reorder a day's items without rewriting the ones that stayed still. */
export function reorderTodos(
  state: HubState,
  date: string,
  orderedIds: readonly string[],
  actor: string,
  now = new Date(),
): HubState {
  if (!isIsoDate(date)) throw new HubError(400, 'A to-do needs a real date.')
  const by = resolveSource(actor)
  const at = now.toISOString()
  const items = dayItems(state.days, date)
  const next = orderItems(items, orderedIds)
  if (next.length === items.length && next.every((item, index) => item === items[index])) return state
  return writeDay(state, date, next, by, at, 'Reordered the list', 'upsert-todo')
}

export function deleteTodo(state: HubState, id: string, actor: string, now = new Date()): HubState {
  const by = resolveSource(actor)
  const at = now.toISOString()
  const day = state.days.find((entry) => entry.items.some((item) => item.id === id))
  const item = day?.items.find((entry) => entry.id === id)
  if (!day || !item) throw new HubError(404, 'That to-do is not on the list.')
  const adopted = item.parentId
  const items = day.items.flatMap((entry) => {
    if (entry.id === id) return []
    if (entry.parentId !== id) return [entry]
    return [{ ...entry, parentId: adopted, updatedAt: at, updatedBy: by }]
  })
  return writeDay(
    state,
    day.date,
    items,
    by,
    at,
    `Removed “${item.title}”`,
    'delete-todo',
    putTombstone(state.tombstones, { id, kind: 'todo', goalId: null, at, by }),
  )
}

export function replaceHub(current: HubState, incoming: HubState, now = new Date()): HubState {
  assertWithinLimits(incoming.goals)
  const next: HubState = {
    ...incoming,
    app: BACKUP_APP,
    version: BACKUP_VERSION,
    revision: current.revision,
    now: pruneNow(incoming.now ?? emptyNow(), incoming.goals, (incoming.days ?? []).flatMap((day) => day.items)),
    days: incoming.days ?? [],
    money: incoming.money ?? current.money,
    usage: incoming.usage ?? current.usage,
    channels: incoming.channels ?? current.channels,
    tombstones: incoming.tombstones.slice(-TOMBSTONE_LIMIT),
    activity: incoming.activity.slice(-ACTIVITY_LIMIT),
  }
  if (sameHubContent(current, next)) return current
  return { ...next, revision: current.revision + 1, updatedAt: now.toISOString() }
}

export function mergeHub(local: HubState, remote: HubState, base: HubState | null): HubState {
  const tombstones = mergeTombstones(local.tombstones, remote.tombstones)
  const goals = mergeGoals(local.goals, remote.goals, base?.goals, tombstones)
  assertWithinLimits(goals)
  const days = mergeDays(local.days ?? [], remote.days ?? [], tombstones, base?.days)
  const kept = liveTombstones(tombstones, goals, days).slice(-TOMBSTONE_LIMIT)
  return {
    app: BACKUP_APP,
    version: BACKUP_VERSION,
    revision: remote.revision,
    updatedAt: local.updatedAt > remote.updatedAt ? local.updatedAt : remote.updatedAt,
    goals,
    now: mergeNow(local.now ?? emptyNow(), remote.now ?? emptyNow(), goals, days),
    days,
    money: mergeStamp(local.money ?? null, remote.money ?? null),
    usage: mergeStamp(local.usage ?? null, remote.usage ?? null),
    channels: mergeStamp(local.channels ?? null, remote.channels ?? null),
    tombstones: kept,
    activity: mergeActivity(local.activity, remote.activity),
  }
}

export async function commit(
  store: BlobStore,
  expectedRevision: number | null,
  change: (state: HubState) => HubState,
): Promise<CommitResult> {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const loaded = await store.read()
    if (expectedRevision !== null && loaded.state.revision !== expectedRevision) {
      return { ok: false, conflict: true, state: loaded.state }
    }
    const next = change(loaded.state)
    if (sameHubContent(next, loaded.state) && next.revision === loaded.state.revision) {
      return { ok: true, state: loaded.state, etag: loaded.etag ?? '' }
    }
    try {
      const written = await store.write(next, loaded.etag)
      return { ok: true, state: next, etag: written.etag }
    } catch (error) {
      if (!(error instanceof PreconditionError)) throw error
      if (expectedRevision !== null) {
        const fresh = await store.read()
        return { ok: false, conflict: true, state: fresh.state }
      }
    }
  }
  const fresh = await store.read()
  return { ok: false, conflict: true, state: fresh.state }
}

function writeSteps(state: HubState, goal: Goal, steps: Step[], actor: string, now: Date, summary: string): HubState {
  const by = resolveSource(actor)
  const at = now.toISOString()
  const stamped = steps.map((step, index) => {
    const previous = goal.steps[index]
    if (previous && previous.id === step.id && sameStepContent(previous, step)) return step
    return { ...step, updatedAt: at, updatedBy: by }
  })
  return commitChange(state, {
    at,
    actor: by,
    action: 'upsert-step',
    goalId: goal.id,
    stepId: null,
    summary,
    goals: replaceGoal(state.goals, touchGoal(goal, by, at, stamped)),
  })
}

function commitChange(
  state: HubState,
  change: {
    at: string
    actor: string
    action: ActivityAction
    goalId: string | null
    stepId: string | null
    summary: string
    goals: Goal[]
    tombstones?: Tombstone[]
    now?: NowBoard
    days?: TodoDay[]
  },
): HubState {
  const entry: Activity = {
    id: createId(),
    at: change.at,
    actor: change.actor,
    action: change.action,
    goalId: change.goalId,
    stepId: change.stepId,
    summary: oneLine(change.summary, 180),
  }
  const pruned = pruneNow(change.now ?? state.now, change.goals, (change.days ?? state.days).flatMap((day) => day.items))
  const nowChanged = !sameNowSlots(state.now, pruned)
  return {
    ...state,
    revision: state.revision + 1,
    updatedAt: change.at,
    goals: change.goals,
    now: nowChanged ? { ...pruned, updatedAt: change.at, updatedBy: change.actor } : state.now,
    days: change.days ?? state.days,
    tombstones: (change.tombstones ?? state.tombstones).slice(-TOMBSTONE_LIMIT),
    activity: [...state.activity, entry].slice(-ACTIVITY_LIMIT),
  }
}

function mergeStamp<T extends { updatedAt: string; updatedBy: string }>(local: T | null, remote: T | null): T | null {
  if (!local) return remote
  if (!remote) return local
  if (local.updatedAt > remote.updatedAt) return local
  if (remote.updatedAt > local.updatedAt) return remote
  return local.updatedBy > remote.updatedBy ? local : remote
}

function mergeNow(local: NowBoard, remote: NowBoard, goals: readonly Goal[], days: readonly TodoDay[]): NowBoard {
  const winner =
    local.updatedAt > remote.updatedAt
      ? local
      : remote.updatedAt > local.updatedAt
        ? remote
        : local.updatedBy > remote.updatedBy
          ? local
          : remote
  return pruneNow(winner, goals, days.flatMap((day) => day.items))
}

function mergeGoals(
  local: readonly Goal[],
  remote: readonly Goal[],
  base: readonly Goal[] | undefined,
  tombstones: readonly Tombstone[],
): Goal[] {
  const ids: string[] = []
  const seen = new Set<string>()
  for (const goal of [...(base ?? []), ...remote, ...local]) {
    if (seen.has(goal.id)) continue
    seen.add(goal.id)
    ids.push(goal.id)
  }
  const goals: Goal[] = []
  for (const id of ids) {
    const merged = mergeGoal(
      local.find((goal) => goal.id === id),
      remote.find((goal) => goal.id === id),
      base?.find((goal) => goal.id === id),
      tombstones,
    )
    if (merged) goals.push(merged)
  }
  return goals
}

function mergeGoal(
  local: Goal | undefined,
  remote: Goal | undefined,
  base: Goal | undefined,
  tombstones: readonly Tombstone[],
): Goal | null {
  const id = local?.id ?? remote?.id
  if (!id) return null
  const tomb = tombstones.find((item) => item.kind === 'goal' && item.id === id)
  const left = newerThan(local, tomb)
  const right = newerThan(remote, tomb)
  if (!left && !right) return null
  if (!left || !right) return left ?? right ?? null
  const winner = laterOf(left, right)
  const steps = mergeSteps(left.steps, right.steps, base?.steps, tombstones)
  return {
    id,
    title: mergeField(left.title, right.title, base?.title, winner),
    why: mergeField(left.why, right.why, base?.why, winner),
    targetDate: mergeField(left.targetDate, right.targetDate, base?.targetDate, winner),
    category: mergeField(left.category, right.category, base?.category, winner),
    priority: mergeField(left.priority, right.priority, base?.priority, winner),
    nature: mergeField(left.nature, right.nature, base?.nature, winner),
    archived: mergeField(left.archived, right.archived, base?.archived, winner),
    source: mergeField(left.source, right.source, base?.source, winner),
    createdAt: left.createdAt < right.createdAt ? left.createdAt : right.createdAt,
    updatedAt: left.updatedAt > right.updatedAt ? left.updatedAt : right.updatedAt,
    updatedBy: laterOf(left, right) === 'local' ? left.updatedBy : right.updatedBy,
    steps,
  }
}

function mergeSteps(
  local: readonly Step[],
  remote: readonly Step[],
  base: readonly Step[] | undefined,
  tombstones: readonly Tombstone[],
): Step[] {
  const ids = new Set<string>([
    ...(base ?? []).map((step) => step.id),
    ...remote.map((step) => step.id),
    ...local.map((step) => step.id),
  ])
  const merged = new Map<string, Step>()
  for (const id of ids) {
    const tomb = tombstones.find((item) => item.kind === 'step' && item.id === id)
    const left = newerThan(local.find((step) => step.id === id), tomb)
    const right = newerThan(remote.find((step) => step.id === id), tomb)
    const prior = base?.find((step) => step.id === id)
    if (!left && !right) continue
    if (!left || !right) {
      const only = left ?? right
      if (only) merged.set(id, only)
      continue
    }
    const winner = laterOf(left, right)
    merged.set(id, {
      id,
      title: mergeField(left.title, right.title, prior?.title, winner),
      status: mergeField(left.status, right.status, prior?.status, winner),
      parentId: mergeField(left.parentId, right.parentId, prior?.parentId, winner),
      blocksChildren: mergeField(left.blocksChildren, right.blocksChildren, prior?.blocksChildren, winner),
      dependsOn: mergeField(left.dependsOn, right.dependsOn, prior?.dependsOn, winner),
      x: mergeField(left.x, right.x, prior?.x, winner),
      y: mergeField(left.y, right.y, prior?.y, winner),
      hours: mergeField(left.hours, right.hours, prior?.hours, winner),
      source: mergeField(left.source, right.source, prior?.source, winner),
      updatedAt: left.updatedAt > right.updatedAt ? left.updatedAt : right.updatedAt,
      updatedBy: laterOf(left, right) === 'local' ? left.updatedBy : right.updatedBy,
    })
  }
  const winner = orderWinner(local, remote, base)
  const order = mergeOrder(local, remote, base, merged, winner)
  const surviving = new Set(order)
  const settled = order.flatMap((id) => {
    const step = merged.get(id)
    if (!step) return []
    return [
      {
        ...step,
        parentId: step.parentId && step.parentId !== step.id && surviving.has(step.parentId) ? step.parentId : null,
        dependsOn: step.dependsOn.filter((dep) => dep !== step.id && surviving.has(dep)),
      },
    ]
  })
  return settleSteps(settled)
}

function orderWinner(local: readonly Step[], remote: readonly Step[], base: readonly Step[] | undefined): 'local' | 'remote' {
  if (!base) return 'remote'
  const localChanged = orderChanged(local, base)
  const remoteChanged = orderChanged(remote, base)
  if (localChanged && !remoteChanged) return 'local'
  if (remoteChanged && !localChanged) return 'remote'
  const localAt = local.reduce((max, step) => (step.updatedAt > max ? step.updatedAt : max), '')
  const remoteAt = remote.reduce((max, step) => (step.updatedAt > max ? step.updatedAt : max), '')
  if (localAt > remoteAt) return 'local'
  if (remoteAt > localAt) return 'remote'
  return 'remote'
}

function orderChanged(current: readonly Step[], base: readonly Step[]): boolean {
  const baseIds = base.map((step) => step.id)
  const baseShared = baseIds.filter((id) => current.some((step) => step.id === id))
  const currentShared = current.map((step) => step.id).filter((id) => baseIds.includes(id))
  return currentShared.join('\0') !== baseShared.join('\0')
}

function mergeOrder(
  local: readonly Step[],
  remote: readonly Step[],
  base: readonly Step[] | undefined,
  merged: ReadonlyMap<string, Step>,
  winner: 'local' | 'remote',
): string[] {
  const localChanged = base ? orderChanged(local, base) : false
  const remoteChanged = base ? orderChanged(remote, base) : false
  const preferred = localChanged && !remoteChanged ? local : remoteChanged && !localChanged ? remote : winner === 'local' ? local : remote
  const fallback = preferred === local ? remote : local
  const seen = new Set<string>()
  const order: string[] = []
  for (const id of [...preferred.map((step) => step.id), ...fallback.map((step) => step.id)]) {
    if (!merged.has(id) || seen.has(id)) continue
    seen.add(id)
    order.push(id)
  }
  return order
}

function mergeField<T>(local: T, remote: T, base: T | undefined, winner: 'local' | 'remote'): T {
  if (base === undefined) return winner === 'local' ? local : remote
  const localChanged = stable(local) !== stable(base)
  const remoteChanged = stable(remote) !== stable(base)
  if (localChanged && !remoteChanged) return local
  if (remoteChanged && !localChanged) return remote
  if (!localChanged && !remoteChanged) return remote
  return winner === 'local' ? local : remote
}

function laterOf(local: { updatedAt: string; updatedBy: string }, remote: { updatedAt: string; updatedBy: string }): 'local' | 'remote' {
  if (local.updatedAt > remote.updatedAt) return 'local'
  if (remote.updatedAt > local.updatedAt) return 'remote'
  if (local.updatedBy > remote.updatedBy) return 'local'
  return 'remote'
}

function newerThan<T extends { updatedAt: string }>(item: T | undefined, tomb: Tombstone | undefined): T | undefined {
  if (!item) return undefined
  if (!tomb) return item
  return item.updatedAt > tomb.at ? item : undefined
}

function mergeTombstones(local: readonly Tombstone[], remote: readonly Tombstone[]): Tombstone[] {
  const map = new Map<string, Tombstone>()
  for (const tomb of [...remote, ...local]) {
    const key = `${tomb.kind}:${tomb.id}`
    const prev = map.get(key)
    if (!prev || tomb.at > prev.at || (tomb.at === prev.at && tomb.by > prev.by)) map.set(key, tomb)
  }
  return [...map.values()].sort(byStamp).slice(-TOMBSTONE_LIMIT)
}

function liveTombstones(tombstones: readonly Tombstone[], goals: readonly Goal[], days: readonly TodoDay[]): Tombstone[] {
  const goalAt = new Map(goals.map((goal) => [goal.id, goal.updatedAt]))
  const stepAt = new Map<string, string>()
  const todoAt = new Map<string, string>()
  for (const goal of goals) {
    for (const step of goal.steps) stepAt.set(step.id, step.updatedAt)
  }
  for (const day of days) {
    for (const item of day.items) todoAt.set(item.id, item.updatedAt)
  }
  return tombstones.filter((tomb) => {
    const at = tomb.kind === 'goal' ? goalAt.get(tomb.id) : tomb.kind === 'todo' ? todoAt.get(tomb.id) : stepAt.get(tomb.id)
    return at === undefined || at <= tomb.at
  })
}

function mergeActivity(local: readonly Activity[], remote: readonly Activity[]): Activity[] {
  const map = new Map<string, Activity>()
  for (const entry of [...remote, ...local]) {
    if (!map.has(entry.id)) map.set(entry.id, entry)
  }
  return [...map.values()].sort(byStamp).slice(-ACTIVITY_LIMIT)
}

function byStamp(left: { at: string; id: string }, right: { at: string; id: string }): number {
  if (left.at < right.at) return -1
  if (left.at > right.at) return 1
  if (left.id < right.id) return -1
  if (left.id > right.id) return 1
  return 0
}

function touchGoal(goal: Goal, actor: string, at: string, steps: Step[]): Goal {
  return { ...goal, steps, updatedAt: at, updatedBy: actor }
}

function replaceGoal(goals: readonly Goal[], goal: Goal): Goal[] {
  return goals.map((item) => (item.id === goal.id ? goal : item))
}

function requireGoal(state: HubState, goalId: string): Goal {
  const id = readId(goalId, 'A goal id')
  const goal = state.goals.find((item) => item.id === id)
  if (!goal) throw new HubError(404, 'That goal is not in the hub.')
  return goal
}

function ownsStep(state: HubState, id: string): boolean {
  return state.goals.some((goal) => goal.steps.some((step) => step.id === id))
}

function ownsAnything(state: HubState, id: string): boolean {
  if (state.goals.some((goal) => goal.id === id || goal.steps.some((step) => step.id === id))) return true
  return state.days.some((day) => day.items.some((item) => item.id === id))
}

function normalizeTodoParent(items: readonly TodoItem[], todoId: string, parentId: string | null): string | null {
  if (parentId === null || parentId.trim() === '') return null
  const id = parentId.trim()
  if (id === todoId) throw new HubError(400, 'A to-do can’t contain itself.')
  if (!items.some((item) => item.id === id)) throw new HubError(400, 'A sub-item needs an item on this day.')
  const byId = new Map(items.map((item) => [item.id, item]))
  const seen = new Set<string>([todoId])
  let cursor: string | null = id
  while (cursor) {
    if (seen.has(cursor)) throw new HubError(400, 'Those to-dos would contain each other.')
    seen.add(cursor)
    cursor = byId.get(cursor)?.parentId ?? null
  }
  return id
}

function sameTodo(left: TodoItem, right: TodoItem): boolean {
  return left.title === right.title && left.done === right.done && left.parentId === right.parentId
}

function writeDay(
  state: HubState,
  date: string,
  items: readonly TodoItem[],
  actor: string,
  at: string,
  summary: string,
  action: ActivityAction,
  tombstones?: Tombstone[],
): HubState {
  const settled = settleTodos(items).slice(0, TODO_LIMIT)
  const days = state.days.filter((day) => day.date !== date)
  if (settled.length > 0) days.push({ date, items: settled })
  days.sort((left, right) => (left.date < right.date ? -1 : 1))
  return commitChange(state, {
    at,
    actor,
    action,
    goalId: null,
    stepId: null,
    summary,
    goals: state.goals,
    days: days.slice(-TODO_DAY_LIMIT),
    tombstones,
  })
}

function settleImportedDays(days: readonly TodoDay[]): TodoDay[] {
  const next = days
    .filter((day) => isIsoDate(day.date))
    .map((day) => ({ date: day.date, items: settleTodos(day.items).slice(0, TODO_LIMIT) }))
    .filter((day) => day.items.length > 0)
    .sort((left, right) => (left.date < right.date ? -1 : 1))
  return next.slice(-TODO_DAY_LIMIT)
}

function mergeDays(
  local: readonly TodoDay[],
  remote: readonly TodoDay[],
  tombstones: readonly Tombstone[],
  base: readonly TodoDay[] | undefined,
): TodoDay[] {
  const dates = new Set([...local, ...remote].map((day) => day.date))
  const days: TodoDay[] = []
  for (const date of [...dates].sort()) {
    const left = local.find((day) => day.date === date)?.items ?? []
    const right = remote.find((day) => day.date === date)?.items ?? []
    const prior = base?.find((day) => day.date === date)?.items
    const ids = mergeItemOrder(left, right, prior)
    const items: TodoItem[] = []
    for (const id of ids) {
      const tomb = tombstones.find((entry) => entry.kind === 'todo' && entry.id === id)
      const nearerLeft = newerThan(left.find((item) => item.id === id), tomb)
      const nearerRight = newerThan(right.find((item) => item.id === id), tomb)
      if (!nearerLeft && !nearerRight) continue
      if (!nearerLeft || !nearerRight) {
        const only = nearerLeft ?? nearerRight
        if (only) items.push(only)
        continue
      }
      items.push(laterOf(nearerLeft, nearerRight) === 'local' ? nearerLeft : nearerRight)
    }
    const settled = settleTodos(items).slice(0, TODO_LIMIT)
    if (settled.length > 0) days.push({ date, items: settled })
  }
  return days.slice(-TODO_DAY_LIMIT)
}

/** Keep the order from the side that actually moved items. An edit alone does not reshuffle. */
function mergeItemOrder(local: readonly TodoItem[], remote: readonly TodoItem[], base: readonly TodoItem[] | undefined): string[] {
  const localIds = local.map((item) => item.id)
  const remoteIds = remote.map((item) => item.id)
  const localChanged = base ? idOrderChanged(localIds, base.map((item) => item.id)) : false
  const remoteChanged = base ? idOrderChanged(remoteIds, base.map((item) => item.id)) : false
  const preferred = localChanged && !remoteChanged ? localIds : remoteIds
  const fallback = preferred === localIds ? remoteIds : localIds
  const seen = new Set<string>()
  const order: string[] = []
  for (const id of [...preferred, ...fallback]) {
    if (seen.has(id)) continue
    seen.add(id)
    order.push(id)
  }
  return order
}

function idOrderChanged(current: readonly string[], base: readonly string[]): boolean {
  const baseShared = base.filter((id) => current.includes(id))
  const currentShared = current.filter((id) => base.includes(id))
  return currentShared.join('\0') !== baseShared.join('\0')
}

function normalizeParent(steps: readonly Step[], stepId: string, parentId: string | null): string | null {
  if (parentId === null || parentId.trim() === '') return null
  const id = parentId.trim()
  if (id === stepId) throw new HubError(400, 'A step can’t contain itself.')
  if (!steps.some((step) => step.id === id)) throw new HubError(400, 'A sub-step needs a step on this goal.')
  if (parentWouldCycle(steps, stepId, id)) throw new HubError(400, 'Those steps would contain each other.')
  const branch = new Set<string>([stepId])
  const walk = (current: string) => {
    for (const child of steps) {
      if (child.parentId !== current || branch.has(child.id)) continue
      branch.add(child.id)
      walk(child.id)
    }
  }
  walk(stepId)
  let cursor: string | null = id
  const seen = new Set<string>()
  while (cursor && !seen.has(cursor)) {
    seen.add(cursor)
    const ancestor = steps.find((step) => step.id === cursor)
    if (ancestor?.dependsOn.some((dep) => branch.has(dep))) {
      throw new HubError(400, 'A step can’t wait on a step inside its own tree.')
    }
    cursor = ancestor?.parentId ?? null
  }
  return id
}

function normalizeDepends(
  steps: readonly Step[],
  stepId: string,
  dependsOn: readonly string[],
  parentId: string | null = null,
): string[] {
  const unique = [...new Set(dependsOn.map((id) => id.trim()).filter((id) => id !== ''))]
  if (unique.includes(stepId)) throw new HubError(400, 'A step can’t depend on itself.')
  const known = new Set(steps.map((step) => step.id))
  for (const id of unique) {
    if (!known.has(id)) throw new HubError(400, 'A step can’t wait on a step that isn’t on this goal.')
    if (
      id === parentId ||
      (parentId !== null && isAncestor(steps, id, parentId)) ||
      isAncestor(steps, stepId, id) ||
      isAncestor(steps, id, stepId)
    ) {
      throw new HubError(400, 'A step can’t wait on a step inside its own tree.')
    }
  }
  const cleared = steps.map((step) => (step.id === stepId ? { ...step, dependsOn: [] } : step))
  for (const id of unique) {
    if (dependencyWouldCycle(cleared, stepId, id)) {
      throw new HubError(400, 'Those steps would depend on each other.')
    }
  }
  return unique
}

function putTombstone(list: readonly Tombstone[], tomb: Tombstone): Tombstone[] {
  return [...list.filter((item) => !(item.kind === tomb.kind && item.id === tomb.id)), tomb].slice(-TOMBSTONE_LIMIT)
}

function dropTombstone(list: readonly Tombstone[], kind: Tombstone['kind'], id: string): Tombstone[] {
  return list.filter((item) => !(item.kind === kind && item.id === id))
}

function sameGoalContent(left: Goal, right: Goal): boolean {
  return (
    left.title === right.title &&
    left.why === right.why &&
    left.targetDate === right.targetDate &&
    left.category === right.category &&
    left.priority === right.priority &&
    left.nature === right.nature &&
    left.archived === right.archived &&
    left.source === right.source &&
    left.steps.length === right.steps.length &&
    left.steps.every((step, index) => sameStepContent(step, right.steps[index]!))
  )
}

function sameStepContent(left: Step, right: Step): boolean {
  return (
    left.id === right.id &&
    left.title === right.title &&
    left.status === right.status &&
    left.x === right.x &&
    left.y === right.y &&
    left.hours === right.hours &&
    left.source === right.source &&
    left.parentId === right.parentId &&
    left.blocksChildren === right.blocksChildren &&
    JSON.stringify(left.dependsOn) === JSON.stringify(right.dependsOn)
  )
}

function hasControlChar(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    if (value.charCodeAt(index) <= 0x1f) return true
  }
  return false
}

function readId(value: string, label: string): string {
  const trimmed = value.trim()
  if (!trimmed || trimmed.length > ID_LIMIT || hasControlChar(trimmed)) {
    throw new HubError(400, `${label} is missing or too long.`)
  }
  return trimmed
}

function readPriority(value: Priority): Priority {
  if (!(PRIORITIES as readonly string[]).includes(value)) {
    throw new HubError(400, 'Priority must be high, medium, low, or none.')
  }
  return value
}

function readNature(value: Nature | null): Nature | null {
  if (value === null) return null
  if (!(NATURES as readonly string[]).includes(value)) {
    throw new HubError(400, 'Nature must be practical, abstract, or null.')
  }
  return value
}

function readDate(value: string | null | undefined): string | null {
  if (value === undefined || value === null || value === '') return null
  if (!isIsoDate(value)) throw new HubError(400, 'Target date must be a real YYYY-MM-DD date.')
  return value
}

function readCoord(value: number | null | undefined, label: string): number | null {
  if (value === undefined || value === null) return null
  if (typeof value !== 'number' || !Number.isFinite(value) || Math.abs(value) > 100_000) {
    throw new HubError(400, `${label} must be a finite number.`)
  }
  return value
}

function readHours(value: number | null | undefined): number | null {
  if (value === undefined || value === null) return null
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 10_000) {
    throw new HubError(400, 'Hours must be a number from 0 to 10000.')
  }
  return Math.round(value * 10) / 10
}

function assertStatus(status: string): asserts status is StepStatus {
  if (!(STEP_STATUSES as readonly string[]).includes(status)) {
    throw new HubError(400, 'Status must be not-started, in-progress, blocked, or done.')
  }
}

function statusLabel(status: StepStatus): string {
  if (status === 'not-started') return 'not started'
  if (status === 'in-progress') return 'in progress'
  return status
}

function readRevision(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > 1_000_000_000) {
    throw new HubError(400, 'Revision must be a whole number.')
  }
  return value
}

function readTimestamp(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback
  const time = Date.parse(value)
  if (!Number.isFinite(time)) return fallback
  return new Date(time).toISOString()
}

function parseTombstones(value: unknown): Tombstone[] {
  if (value === undefined) return []
  if (!Array.isArray(value)) throw new HubError(400, 'Tombstones could not be read.')
  return value.slice(-TOMBSTONE_LIMIT).map((item, index) => {
    const record = objectRecord(item, `Tombstone ${index + 1} could not be read.`)
    const kind = record.kind
    if (kind !== 'goal' && kind !== 'step' && kind !== 'todo') throw new HubError(400, `Tombstone ${index + 1} has a bad kind.`)
    const id = typeof record.id === 'string' ? record.id.trim() : ''
    if (!id || id.length > ID_LIMIT) throw new HubError(400, `Tombstone ${index + 1} is missing an id.`)
    const at = readTimestamp(record.at, '')
    if (!at) throw new HubError(400, `Tombstone ${index + 1} is missing a time.`)
    return {
      id,
      kind,
      goalId: typeof record.goalId === 'string' && record.goalId.trim() ? record.goalId.trim() : null,
      at,
      by: typeof record.by === 'string' ? resolveSource(record.by) : APP_SOURCE,
    }
  })
}

function parseActivity(value: unknown): Activity[] {
  if (value === undefined) return []
  if (!Array.isArray(value)) throw new HubError(400, 'Activity could not be read.')
  return value.slice(-ACTIVITY_LIMIT).map((item, index) => {
    const record = objectRecord(item, `Activity ${index + 1} could not be read.`)
    const action = record.action
    if (typeof action !== 'string' || !ACTIONS.has(action as ActivityAction)) {
      throw new HubError(400, `Activity ${index + 1} has a bad action.`)
    }
    const id = typeof record.id === 'string' ? record.id.trim() : ''
    if (!id) throw new HubError(400, `Activity ${index + 1} is missing an id.`)
    const at = readTimestamp(record.at, '')
    if (!at) throw new HubError(400, `Activity ${index + 1} is missing a time.`)
    return {
      id,
      at,
      actor: typeof record.actor === 'string' ? resolveSource(record.actor) : APP_SOURCE,
      action: action as ActivityAction,
      goalId: typeof record.goalId === 'string' && record.goalId.trim() ? record.goalId.trim() : null,
      stepId: typeof record.stepId === 'string' && record.stepId.trim() ? record.stepId.trim() : null,
      summary: oneLine(typeof record.summary === 'string' ? record.summary : '', 180),
    }
  })
}

function objectRecord(value: unknown, message: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new HubError(400, message)
  return value as Record<string, unknown>
}

function pack(state: HubState): unknown {
  return {
    goals: state.goals,
    now: state.now,
    days: state.days,
    money: state.money,
    usage: state.usage,
    channels: state.channels,
    tombstones: state.tombstones,
    activity: state.activity,
  }
}

function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map((item) => stable(item)).join(',')}]`
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>
    return `{${Object.keys(record)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stable(record[key])}`)
      .join(',')}}`
  }
  return JSON.stringify(value) ?? 'null'
}
