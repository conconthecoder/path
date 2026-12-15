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
  emptyNow,
  isIsoDate,
  moveItem,
  oneLine,
  parseDocument,
  pruneNow,
  resolveSource,
  sameNowSlots,
  AREAS,
  NATURES,
  PAYOUT_KINDS,
  PAYOUT_STATUSES,
  PRIORITIES,
  settledPositions,
  type Area,
  type Goal,
  type Nature,
  type NowBoard,
  type Payout,
  type PayoutKind,
  type PayoutStatus,
  type Priority,
  type Step,
  type StepStatus,
  type Todo,
} from './model.ts'
import { rememberSnapshot, type SnapshotArchive } from './snapshots.ts'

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
  kind: 'goal' | 'step' | 'todo' | 'payout'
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
  | 'import'
  | 'upsert-todo'
  | 'delete-todo'
  | 'promote-todo'
  | 'upsert-payout'
  | 'delete-payout'
  | 'restore'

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
  todos: Todo[]
  payouts: Payout[]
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
  area?: Area | null
  archived?: boolean
  source?: string
}

export type TodoInput = {
  id?: string
  title?: string
  done?: boolean
  source?: string
}

export type PayoutInput = {
  id?: string
  title?: string
  amountCents?: number
  date?: string
  status?: PayoutStatus
  kind?: PayoutKind
  source?: string
}

export type StepInput = {
  goalId: string
  id?: string
  title?: string
  status?: StepStatus
  dependsOn?: string[]
  hours?: number | null
  x?: number | null
  y?: number | null
  source?: string
}

export type BlobStore = {
  read(): Promise<{ state: HubState; etag: string | null }>
  write(state: HubState, etag: string | null): Promise<{ etag: string }>
  snapshots?: SnapshotArchive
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
  'import',
  'upsert-todo',
  'delete-todo',
  'promote-todo',
  'upsert-payout',
  'delete-payout',
  'restore',
])

export function emptyHub(now = new Date(0)): HubState {
  return {
    app: BACKUP_APP,
    version: BACKUP_VERSION,
    revision: 0,
    updatedAt: now.toISOString(),
    goals: [],
    now: emptyNow(),
    todos: [],
    payouts: [],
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
  let todos: Todo[]
  let payouts: Payout[]
  try {
    const document = parseDocument({
      app: record.app ?? BACKUP_APP,
      version: typeof record.version === 'number' ? record.version : BACKUP_VERSION,
      goals: record.goals ?? [],
      now: record.now,
      todos: record.todos,
      payouts: record.payouts,
    })
    goals = document.goals
    nowBoard = document.now
    todos = document.todos
    payouts = document.payouts
  } catch (error) {
    throw new HubError(400, error instanceof Error ? error.message : 'State could not be read.')
  }
  assertWithinLimits(goals)
  return {
    app: BACKUP_APP,
    version: BACKUP_VERSION,
    revision: record.revision === undefined ? 0 : readRevision(record.revision),
    updatedAt: readTimestamp(record.updatedAt, new Date(0).toISOString()),
    goals,
    now: nowBoard,
    todos,
    payouts,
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
  if (!existing && idTaken(state, id)) throw new HubError(400, 'That id is already in use.')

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
      area: input.area === undefined ? null : readArea(input.area),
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
    area: input.area === undefined ? existing.area : readArea(input.area),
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
    input.nature === undefined &&
    input.area === undefined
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
    if (idTaken(state, id)) throw new HubError(400, 'That id is already in use.')
    assertStepCapacity(goal.steps.length)
    const title = oneLine(input.title ?? '', LIMITS.step)
    if (!title) throw new HubError(400, 'A step needs a name.')
    const status = input.status ?? 'not-started'
    assertStatus(status)
    const step: Step = {
      id,
      title,
      status,
      dependsOn: normalizeDepends(goal.steps, id, input.dependsOn ?? []),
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
  const next: Step = {
    ...existing,
    title,
    status,
    dependsOn:
      input.dependsOn === undefined ? existing.dependsOn : normalizeDepends(goal.steps, id, input.dependsOn),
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
  const steps = goal.steps
    .filter((item) => item.id !== stepId)
    .map((item) =>
      item.dependsOn.includes(stepId)
        ? { ...item, dependsOn: item.dependsOn.filter((id) => id !== stepId) }
        : item,
    )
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
  lists?: { todos?: readonly Todo[]; payouts?: readonly Payout[] },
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
  const todos = lists?.todos ? adoptTodos(state.todos, lists.todos, by, at) : state.todos
  const payouts = lists?.payouts ? adoptPayouts(state.payouts, lists.payouts, by, at) : state.payouts
  if (lists?.todos) {
    const keep = new Set(lists.todos.map((todo) => todo.id))
    for (const todo of state.todos) {
      if (!keep.has(todo.id)) tombstones = putTombstone(tombstones, { id: todo.id, kind: 'todo', goalId: null, at, by })
    }
    for (const todo of lists.todos) tombstones = dropTombstone(tombstones, 'todo', todo.id)
  }
  if (lists?.payouts) {
    const keep = new Set(lists.payouts.map((payout) => payout.id))
    for (const payout of state.payouts) {
      if (!keep.has(payout.id)) {
        tombstones = putTombstone(tombstones, { id: payout.id, kind: 'payout', goalId: null, at, by })
      }
    }
    for (const payout of lists.payouts) tombstones = dropTombstone(tombstones, 'payout', payout.id)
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
  const nowBoard = pruneNow(board ? { ...board, updatedAt: at, updatedBy: by } : state.now, goals)
  if (sameHubContent({ ...state, goals, tombstones, now: nowBoard, todos, payouts }, state)) return state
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
    todos,
    payouts,
  })
}

export function upsertTodo(state: HubState, input: TodoInput, actor: string, now = new Date()): HubState {
  const by = resolveSource(actor)
  const at = now.toISOString()
  const id = input.id === undefined ? createId() : readId(input.id, 'A to-do id')
  const existing = state.todos.find((todo) => todo.id === id)
  if (!existing) {
    if (idTaken(state, id)) throw new HubError(400, 'That id is already in use.')
    if (state.todos.length >= LIMITS.todos) throw new HubError(400, 'Path can’t hold more to-dos.')
    const title = oneLine(input.title ?? '', LIMITS.todo)
    if (!title) throw new HubError(400, 'A to-do needs a name.')
    const done = input.done === true
    const source = input.source === undefined ? by : resolveSource(input.source)
    const todo: Todo = {
      id,
      title,
      done,
      doneAt: done ? at : null,
      createdAt: at,
      source,
      updatedAt: at,
      updatedBy: by,
    }
    return commitChange(state, {
      at,
      actor: by,
      action: 'upsert-todo',
      goalId: null,
      stepId: null,
      summary: `Added “${title}”`,
      goals: state.goals,
      todos: [...state.todos, todo],
      tombstones: dropTombstone(state.tombstones, 'todo', id),
    })
  }
  const title = input.title === undefined ? existing.title : oneLine(input.title, LIMITS.todo)
  if (!title) throw new HubError(400, 'A to-do needs a name.')
  const done = input.done === undefined ? existing.done : input.done
  const doneAt = done ? (existing.done && existing.doneAt ? existing.doneAt : at) : null
  const next: Todo = { ...existing, title, done, doneAt, updatedAt: at, updatedBy: by }
  if (sameTodo(existing, next)) return state
  const summary = existing.done !== done ? `${done ? 'Checked' : 'Reopened'} “${title}”` : `Updated “${title}”`
  return commitChange(state, {
    at,
    actor: by,
    action: 'upsert-todo',
    goalId: null,
    stepId: null,
    summary,
    goals: state.goals,
    todos: state.todos.map((todo) => (todo.id === id ? next : todo)),
  })
}

export function deleteTodo(state: HubState, todoId: string, actor: string, now = new Date()): HubState {
  const todo = requireTodo(state, todoId)
  const by = resolveSource(actor)
  const at = now.toISOString()
  return commitChange(state, {
    at,
    actor: by,
    action: 'delete-todo',
    goalId: null,
    stepId: null,
    summary: `Deleted “${todo.title}”`,
    goals: state.goals,
    todos: state.todos.filter((item) => item.id !== todo.id),
    tombstones: putTombstone(state.tombstones, { id: todo.id, kind: 'todo', goalId: null, at, by }),
  })
}

export function promoteTodo(
  state: HubState,
  todoId: string,
  goalId: string,
  actor: string,
  now = new Date(),
): HubState {
  const todo = requireTodo(state, todoId)
  const goal = requireGoal(state, goalId)
  assertStepCapacity(goal.steps.length)
  const by = resolveSource(actor)
  const at = now.toISOString()
  const step: Step = {
    id: createId(),
    title: todo.title,
    status: 'not-started',
    dependsOn: [],
    x: null,
    y: null,
    hours: null,
    source: by,
    updatedAt: at,
    updatedBy: by,
  }
  const done: Todo = {
    ...todo,
    done: true,
    doneAt: todo.doneAt ?? at,
    updatedAt: at,
    updatedBy: by,
  }
  return commitChange(state, {
    at,
    actor: by,
    action: 'promote-todo',
    goalId: goal.id,
    stepId: step.id,
    summary: `Promoted “${todo.title}” onto “${goal.title}”`,
    goals: replaceGoal(state.goals, touchGoal(goal, by, at, [...goal.steps, step])),
    todos: state.todos.map((item) => (item.id === todo.id ? done : item)),
  })
}

export function upsertPayout(state: HubState, input: PayoutInput, actor: string, now = new Date()): HubState {
  const by = resolveSource(actor)
  const at = now.toISOString()
  const id = input.id === undefined ? createId() : readId(input.id, 'A payout id')
  const existing = state.payouts.find((payout) => payout.id === id)
  if (!existing) {
    if (idTaken(state, id)) throw new HubError(400, 'That id is already in use.')
    if (state.payouts.length >= LIMITS.payouts) throw new HubError(400, 'Path can’t hold more payouts.')
    const title = oneLine(input.title ?? '', LIMITS.payout)
    if (!title) throw new HubError(400, 'A payout needs a name.')
    const payout: Payout = {
      id,
      title,
      amountCents: readAmountCents(input.amountCents),
      date: readPayoutDate(input.date),
      status: input.status === undefined ? 'expected' : readPayoutStatus(input.status),
      kind: input.kind === undefined ? 'other' : readPayoutKind(input.kind),
      createdAt: at,
      source: input.source === undefined ? by : resolveSource(input.source),
      updatedAt: at,
      updatedBy: by,
    }
    return commitChange(state, {
      at,
      actor: by,
      action: 'upsert-payout',
      goalId: null,
      stepId: null,
      summary: `Added payout “${title}”`,
      goals: state.goals,
      payouts: [...state.payouts, payout],
      tombstones: dropTombstone(state.tombstones, 'payout', id),
    })
  }
  const title = input.title === undefined ? existing.title : oneLine(input.title, LIMITS.payout)
  if (!title) throw new HubError(400, 'A payout needs a name.')
  const next: Payout = {
    ...existing,
    title,
    amountCents: input.amountCents === undefined ? existing.amountCents : readAmountCents(input.amountCents),
    date: input.date === undefined ? existing.date : readPayoutDate(input.date),
    status: input.status === undefined ? existing.status : readPayoutStatus(input.status),
    kind: input.kind === undefined ? existing.kind : readPayoutKind(input.kind),
    updatedAt: at,
    updatedBy: by,
  }
  if (samePayout(existing, next)) return state
  return commitChange(state, {
    at,
    actor: by,
    action: 'upsert-payout',
    goalId: null,
    stepId: null,
    summary: `Updated payout “${title}”`,
    goals: state.goals,
    payouts: state.payouts.map((payout) => (payout.id === id ? next : payout)),
  })
}

export function deletePayout(state: HubState, payoutId: string, actor: string, now = new Date()): HubState {
  const payout = requirePayout(state, payoutId)
  const by = resolveSource(actor)
  const at = now.toISOString()
  return commitChange(state, {
    at,
    actor: by,
    action: 'delete-payout',
    goalId: null,
    stepId: null,
    summary: `Deleted payout “${payout.title}”`,
    goals: state.goals,
    payouts: state.payouts.filter((item) => item.id !== payout.id),
    tombstones: putTombstone(state.tombstones, { id: payout.id, kind: 'payout', goalId: null, at, by }),
  })
}

/** Replace goals, the Now board, to-dos, payouts, and tombstones. Keep the current activity log and append one line. */
export function restoreHub(current: HubState, snapshot: HubState, actor: string, day: string, now = new Date()): HubState {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new HubError(400, 'A snapshot day must be YYYY-MM-DD.')
  assertWithinLimits(snapshot.goals)
  const by = resolveSource(actor)
  const at = now.toISOString()
  const goals = snapshot.goals
  const nextNow = pruneNow(snapshot.now ?? emptyNow(), goals)
  const todos = snapshot.todos ?? []
  const payouts = snapshot.payouts ?? []
  const tombstones = (snapshot.tombstones ?? []).slice(-TOMBSTONE_LIMIT)
  const restored: HubState = { ...current, goals, now: nextNow, todos, payouts, tombstones }
  if (sameHubContent(current, restored)) return current
  return commitChange(current, {
    at,
    actor: by,
    action: 'restore',
    goalId: null,
    stepId: null,
    summary: `Restored the hub from ${day}`,
    goals,
    now: nextNow,
    todos,
    payouts,
    tombstones,
  })
}

export function setNowBoard(state: HubState, board: NowBoard, actor: string, now = new Date()): HubState {
  const by = resolveSource(actor)
  const at = now.toISOString()
  const next = pruneNow({ ...board, updatedAt: at, updatedBy: by }, state.goals)
  if (sameNowSlots(state.now, next)) return state
  return {
    ...state,
    revision: state.revision + 1,
    updatedAt: at,
    now: { ...next, updatedAt: at, updatedBy: by },
  }
}

export function replaceHub(current: HubState, incoming: HubState, now = new Date()): HubState {
  assertWithinLimits(incoming.goals)
  const next: HubState = {
    ...incoming,
    app: BACKUP_APP,
    version: BACKUP_VERSION,
    revision: current.revision,
    now: pruneNow(incoming.now ?? emptyNow(), incoming.goals),
    todos: incoming.todos ?? [],
    payouts: incoming.payouts ?? [],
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
  const todos = mergeTodos(local.todos ?? [], remote.todos ?? [], base?.todos, tombstones)
  const payouts = mergePayouts(local.payouts ?? [], remote.payouts ?? [], base?.payouts, tombstones)
  const kept = liveTombstones(tombstones, goals, todos, payouts).slice(-TOMBSTONE_LIMIT)
  return {
    app: BACKUP_APP,
    version: BACKUP_VERSION,
    revision: remote.revision,
    updatedAt: local.updatedAt > remote.updatedAt ? local.updatedAt : remote.updatedAt,
    goals,
    now: mergeNow(local.now ?? emptyNow(), remote.now ?? emptyNow(), goals),
    todos,
    payouts,
    tombstones: kept,
    activity: mergeActivity(local.activity, remote.activity),
  }
}

export async function commit(
  store: BlobStore,
  expectedRevision: number | null,
  change: (state: HubState) => HubState,
  now = new Date(),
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
      if (store.snapshots) {
        try {
          await rememberSnapshot(store.snapshots, next, now)
        } catch (error) {
          console.error(error)
        }
      }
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
    todos?: Todo[]
    payouts?: Payout[]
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
  const pruned = pruneNow(change.now ?? state.now, change.goals)
  const nowChanged = !sameNowSlots(state.now, pruned)
  return {
    ...state,
    revision: state.revision + 1,
    updatedAt: change.at,
    goals: change.goals,
    now: nowChanged ? { ...pruned, updatedAt: change.at, updatedBy: change.actor } : state.now,
    todos: change.todos ?? state.todos,
    payouts: change.payouts ?? state.payouts,
    tombstones: (change.tombstones ?? state.tombstones).slice(-TOMBSTONE_LIMIT),
    activity: [...state.activity, entry].slice(-ACTIVITY_LIMIT),
  }
}

function mergeNow(local: NowBoard, remote: NowBoard, goals: readonly Goal[]): NowBoard {
  const winner =
    local.updatedAt > remote.updatedAt
      ? local
      : remote.updatedAt > local.updatedAt
        ? remote
        : local.updatedBy > remote.updatedBy
          ? local
          : remote
  return pruneNow(winner, goals)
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
    area: mergeField(left.area, right.area, base?.area, winner),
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
  return order.map((id) => {
    const step = merged.get(id)
    if (!step) return null
    return { ...step, dependsOn: step.dependsOn.filter((dep) => dep !== step.id && surviving.has(dep)) }
  }).filter((step): step is Step => step !== null)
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

function liveTombstones(
  tombstones: readonly Tombstone[],
  goals: readonly Goal[],
  todos: readonly Todo[] = [],
  payouts: readonly Payout[] = [],
): Tombstone[] {
  const goalAt = new Map(goals.map((goal) => [goal.id, goal.updatedAt]))
  const stepAt = new Map<string, string>()
  for (const goal of goals) {
    for (const step of goal.steps) stepAt.set(step.id, step.updatedAt)
  }
  const todoAt = new Map(todos.map((todo) => [todo.id, todo.updatedAt]))
  const payoutAt = new Map(payouts.map((payout) => [payout.id, payout.updatedAt]))
  return tombstones.filter((tomb) => {
    const at =
      tomb.kind === 'goal'
        ? goalAt.get(tomb.id)
        : tomb.kind === 'step'
          ? stepAt.get(tomb.id)
          : tomb.kind === 'todo'
            ? todoAt.get(tomb.id)
            : payoutAt.get(tomb.id)
    return at === undefined || at <= tomb.at
  })
}

function mergeTodos(
  local: readonly Todo[],
  remote: readonly Todo[],
  base: readonly Todo[] | undefined,
  tombstones: readonly Tombstone[],
): Todo[] {
  return mergeStamped(local, remote, base, tombstones, 'todo', (left, right, prior, winner) => ({
    id: left.id,
    title: mergeField(left.title, right.title, prior?.title, winner),
    done: mergeField(left.done, right.done, prior?.done, winner),
    doneAt: mergeField(left.doneAt, right.doneAt, prior?.doneAt, winner),
    createdAt: left.createdAt < right.createdAt ? left.createdAt : right.createdAt,
    source: mergeField(left.source, right.source, prior?.source, winner),
    updatedAt: left.updatedAt > right.updatedAt ? left.updatedAt : right.updatedAt,
    updatedBy: laterOf(left, right) === 'local' ? left.updatedBy : right.updatedBy,
  }))
}

function mergePayouts(
  local: readonly Payout[],
  remote: readonly Payout[],
  base: readonly Payout[] | undefined,
  tombstones: readonly Tombstone[],
): Payout[] {
  return mergeStamped(local, remote, base, tombstones, 'payout', (left, right, prior, winner) => ({
    id: left.id,
    title: mergeField(left.title, right.title, prior?.title, winner),
    amountCents: mergeField(left.amountCents, right.amountCents, prior?.amountCents, winner),
    date: mergeField(left.date, right.date, prior?.date, winner),
    status: mergeField(left.status, right.status, prior?.status, winner),
    kind: mergeField(left.kind, right.kind, prior?.kind, winner),
    createdAt: left.createdAt < right.createdAt ? left.createdAt : right.createdAt,
    source: mergeField(left.source, right.source, prior?.source, winner),
    updatedAt: left.updatedAt > right.updatedAt ? left.updatedAt : right.updatedAt,
    updatedBy: laterOf(left, right) === 'local' ? left.updatedBy : right.updatedBy,
  }))
}

function mergeStamped<T extends { id: string; updatedAt: string; updatedBy: string }>(
  local: readonly T[],
  remote: readonly T[],
  base: readonly T[] | undefined,
  tombstones: readonly Tombstone[],
  kind: Tombstone['kind'],
  combine: (left: T, right: T, prior: T | undefined, winner: 'local' | 'remote') => T,
): T[] {
  const ids: string[] = []
  const seen = new Set<string>()
  for (const item of [...(base ?? []), ...remote, ...local]) {
    if (seen.has(item.id)) continue
    seen.add(item.id)
    ids.push(item.id)
  }
  const merged = new Map<string, T>()
  for (const id of ids) {
    const tomb = tombstones.find((item) => item.kind === kind && item.id === id)
    const left = newerThan(local.find((item) => item.id === id), tomb)
    const right = newerThan(remote.find((item) => item.id === id), tomb)
    const prior = base?.find((item) => item.id === id)
    if (!left && !right) continue
    if (!left || !right) {
      const only = left ?? right
      if (only) merged.set(id, only)
      continue
    }
    merged.set(id, combine(left, right, prior, laterOf(left, right)))
  }
  const preferred = orderOf(local, remote, base)
  const fallback = preferred === local ? remote : local
  const order: T[] = []
  const placed = new Set<string>()
  for (const item of [...preferred, ...fallback]) {
    const next = merged.get(item.id)
    if (!next || placed.has(item.id)) continue
    placed.add(item.id)
    order.push(next)
  }
  return order
}

function orderOf<T extends { id: string; updatedAt: string }>(
  local: readonly T[],
  remote: readonly T[],
  base: readonly T[] | undefined,
): readonly T[] {
  if (!base) return remote
  const localChanged = listOrderChanged(local, base)
  const remoteChanged = listOrderChanged(remote, base)
  if (localChanged && !remoteChanged) return local
  if (remoteChanged && !localChanged) return remote
  const localAt = local.reduce((max, item) => (item.updatedAt > max ? item.updatedAt : max), '')
  const remoteAt = remote.reduce((max, item) => (item.updatedAt > max ? item.updatedAt : max), '')
  return localAt > remoteAt ? local : remote
}

function listOrderChanged<T extends { id: string }>(current: readonly T[], base: readonly T[]): boolean {
  const baseIds = base.map((item) => item.id)
  const baseShared = baseIds.filter((id) => current.some((item) => item.id === id))
  const currentShared = current.map((item) => item.id).filter((id) => baseIds.includes(id))
  return currentShared.join('\0') !== baseShared.join('\0')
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

function normalizeDepends(steps: readonly Step[], stepId: string, dependsOn: readonly string[]): string[] {
  const unique = [...new Set(dependsOn.map((id) => id.trim()).filter((id) => id !== ''))]
  if (unique.includes(stepId)) throw new HubError(400, 'A step can’t depend on itself.')
  const known = new Set(steps.map((step) => step.id))
  for (const id of unique) {
    if (!known.has(id)) throw new HubError(400, 'A step can’t wait on a step that isn’t on this goal.')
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
    left.area === right.area &&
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

function readArea(value: Area | null): Area | null {
  if (value === null) return null
  if (!(AREAS as readonly string[]).includes(value)) throw new HubError(400, 'Area must be modeling, cs, or null.')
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
    if (kind !== 'goal' && kind !== 'step' && kind !== 'todo' && kind !== 'payout') {
      throw new HubError(400, `Tombstone ${index + 1} has a bad kind.`)
    }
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
    todos: state.todos,
    payouts: state.payouts,
    tombstones: state.tombstones,
    activity: state.activity,
  }
}

function adoptTodos(previous: readonly Todo[], incoming: readonly Todo[], actor: string, at: string): Todo[] {
  return incoming.map((todo) => {
    const prior = previous.find((item) => item.id === todo.id)
    if (prior && sameTodo(prior, todo)) return prior
    return { ...todo, updatedAt: at, updatedBy: actor }
  })
}

function adoptPayouts(previous: readonly Payout[], incoming: readonly Payout[], actor: string, at: string): Payout[] {
  return incoming.map((payout) => {
    const prior = previous.find((item) => item.id === payout.id)
    if (prior && samePayout(prior, payout)) return prior
    return { ...payout, updatedAt: at, updatedBy: actor }
  })
}

function sameTodo(left: Todo, right: Todo): boolean {
  return left.title === right.title && left.done === right.done && left.doneAt === right.doneAt && left.source === right.source
}

function samePayout(left: Payout, right: Payout): boolean {
  return (
    left.title === right.title &&
    left.amountCents === right.amountCents &&
    left.date === right.date &&
    left.status === right.status &&
    left.kind === right.kind &&
    left.source === right.source
  )
}

function requireTodo(state: HubState, todoId: string): Todo {
  const id = readId(todoId, 'A to-do id')
  const todo = state.todos.find((item) => item.id === id)
  if (!todo) throw new HubError(404, 'That to-do is not in the hub.')
  return todo
}

function requirePayout(state: HubState, payoutId: string): Payout {
  const id = readId(payoutId, 'A payout id')
  const payout = state.payouts.find((item) => item.id === id)
  if (!payout) throw new HubError(404, 'That payout is not in the hub.')
  return payout
}

function idTaken(state: HubState, id: string): boolean {
  return (
    state.goals.some((goal) => goal.id === id) ||
    ownsStep(state, id) ||
    state.todos.some((todo) => todo.id === id) ||
    state.payouts.some((payout) => payout.id === id)
  )
}

function readAmountCents(value: number | undefined): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 10_000_000_000) {
    throw new HubError(400, 'Amount must be a whole number of cents.')
  }
  return value
}

function readPayoutDate(value: string | undefined): string {
  if (!value || !isIsoDate(value)) throw new HubError(400, 'Payout date must be a real YYYY-MM-DD date.')
  return value
}

function readPayoutStatus(value: PayoutStatus): PayoutStatus {
  if (!(PAYOUT_STATUSES as readonly string[]).includes(value)) {
    throw new HubError(400, 'Payout status must be expected or received.')
  }
  return value
}

function readPayoutKind(value: PayoutKind): PayoutKind {
  if (!(PAYOUT_KINDS as readonly string[]).includes(value)) {
    throw new HubError(400, 'Payout kind must be payday, brand, or other.')
  }
  return value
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
