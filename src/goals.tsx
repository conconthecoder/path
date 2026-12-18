import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createContext, useContext } from 'react'
import { isDesktopShell, loadDesktopSync } from './desktop-app.ts'
import {
  FILE_UNREADABLE,
  documentForWrite,
  interpretFile,
  planFileOnFocus,
  planFileWrite,
} from './file-sync.ts'
import {
  HubError,
  arrangeGoalSteps,
  deleteGoal as removeGoal,
  deleteStep as removeStep,
  replaceGoalSteps,
  deleteTodo,
  emptyHub,
  importGoals,
  placeGoalSteps,
  reorderGoalSteps,
  reorderTodos,
  sameHubContent,
  setChannelCount,
  setMoney as writeMoney,
  setNowBoard,
  setUsageMeter,
  type MoneyPatch,
  upsertGoal,
  upsertStep,
  upsertTodo,
  type Activity,
  type HubState,
} from './hub.ts'
import { type ChannelBoard } from './channels.ts'
import { type MoneyLedger, type UsageBoard } from './money.ts'
import {
  CapacityError,
  GRAPH,
  assertGoalCapacity,
  assertStepCapacity,
  createStep,
  dayItems,
  emptyNow,
  orderItems,
  pruneNow,
  todayKey,
  withDependency,
  withoutDependency,
  type Goal,
  type NowBoard,
  type Step,
  type StepStatus,
  type TodoDay,
} from './model.ts'
import { Recovery } from './components/Recovery.tsx'
import {
  forgetLinkedFile,
  loadLinkedFile,
  localFileSupported,
  permissionDenied,
  pickOpenFile,
  pickSaveFile,
  readHandleText,
  reconnectHandle,
  writeHandleText,
  type FilePermission,
  type LinkedHandle,
} from './local-file.ts'
import { cleanSettings, loadSettings, saveSettings, type SyncSettings } from './settings.ts'
import { pullHub, pushHub } from './sync-client.ts'
import { pollDelay, syncOnce, type SyncProblem } from './sync-once.ts'
import { clearStoredGoals, loadState, persistCache, type SyncMeta } from './storage.ts'

export type FileLink = {
  name: string
  permission: FilePermission
}

export type SyncStatus = 'local' | 'syncing' | 'synced' | 'offline' | 'error'

type Local = {
  goals: Goal[]
  now: NowBoard
  days: TodoDay[]
  money: MoneyLedger | null
  usage: UsageBoard | null
  channels: ChannelBoard | null
  revision: number
  tombstones: SyncMeta['tombstones']
  activity: Activity[]
  base: HubState | null
}

type Store = {
  goals: Goal[]
  now: NowBoard
  days: TodoDay[]
  money: MoneyLedger | null
  usage: UsageBoard | null
  channels: ChannelBoard | null
  activity: Activity[]
  saveMessage: string | null
  syncStatus: SyncStatus
  syncMessage: string | null
  syncProblem: SyncProblem | null
  retrySync: () => void
  syncSettings: SyncSettings
  syncFromMac: boolean
  saveSyncSettings: (settings: SyncSettings) => void
  fileLink: FileLink | null
  fileNotice: string | null
  linkNewFile: () => Promise<void>
  linkExistingFile: () => Promise<void>
  reconnectFile: () => Promise<void>
  forgetFile: () => Promise<void>
  addGoal: (input: { title: string; why: string; targetDate: string | null; category?: string }) => Goal
  updateGoal: (
    id: string,
    patch: Partial<Pick<Goal, 'title' | 'why' | 'targetDate' | 'archived' | 'category' | 'priority' | 'nature'>>,
  ) => void
  setNow: (board: NowBoard) => void
  setMoney: (patch: MoneyPatch) => void
  setUsage: (id: string, percent: number) => void
  setChannel: (id: string, count: number) => void
  deleteGoal: (id: string) => void
  addStep: (goalId: string, title: string, parentId?: string | null) => void
  updateStep: (
    goalId: string,
    stepId: string,
    patch: Partial<{ title: string; status: StepStatus; hours: number | null; blocksChildren: boolean }>,
  ) => void
  nestStep: (goalId: string, stepId: string, parentId: string | null) => void
  linkSteps: (goalId: string, dependentId: string, prerequisiteId: string) => void
  unlinkSteps: (goalId: string, dependentId: string, prerequisiteId: string) => void
  placeSteps: (goalId: string, updates: ReadonlyMap<string, { x: number; y: number }>) => void
  arrangeSteps: (goalId: string) => void
  deleteStep: (goalId: string, stepId: string) => void
  restoreSteps: (goalId: string, steps: readonly Step[]) => void
  moveStep: (goalId: string, from: number, to: number) => void
  replaceGoals: (goals: Goal[], board?: NowBoard, days?: TodoDay[]) => void
  addTodo: (title: string, parentId?: string | null) => void
  updateTodo: (id: string, title: string) => void
  toggleTodo: (id: string, done: boolean) => void
  removeTodo: (id: string) => void
  reorderTodos: (orderedIds: readonly string[]) => void
  refreshTodos: () => void
}

const GoalsContext = createContext<Store | null>(null)

export function useGoals(): Store {
  const value = useContext(GoalsContext)
  if (!value) throw new Error('useGoals must be used within GoalsProvider')
  return value
}

export function GoalsProvider({ children }: { children: ReactNode }) {
  const [initial] = useState(loadState)
  const [local, setLocal] = useState<Local>(() =>
    initial.kind === 'corrupt'
      ? { goals: [], now: emptyNow(), days: [], money: null, usage: null, channels: null, revision: 0, tombstones: [], activity: [], base: null }
      : {
          goals: initial.goals,
          now: initial.now,
          days: initial.days,
          money: initial.money,
          usage: initial.usage,
          channels: initial.channels,
          revision: initial.meta.revision,
          tombstones: initial.meta.tombstones,
          activity: initial.meta.activity,
          base: initial.meta.base,
        },
  )
  const [corrupt, setCorrupt] = useState(initial.kind === 'corrupt' ? initial : null)
  const [saveMessage, setSaveMessage] = useState<string | null>(initial.kind === 'memory' ? initial.message : null)
  const [settings, setSettings] = useState<SyncSettings>(() => loadSettings())
  const [syncFromMac, setSyncFromMac] = useState(false)
  const [desktopReady, setDesktopReady] = useState(() => !isDesktopShell())
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(() =>
    isDesktopShell() || loadSettings().token ? 'syncing' : 'local',
  )
  const [syncMessage, setSyncMessage] = useState<string | null>(null)
  const [syncProblem, setSyncProblem] = useState<SyncProblem | null>(null)
  const [halted, setHalted] = useState(false)
  const [fileLink, setFileLink] = useState<FileLink | null>(null)
  const [fileNotice, setFileNotice] = useState<string | null>(null)
  const [fileReady, setFileReady] = useState(false)
  const localRef = useRef(local)
  const orderLock = useRef<readonly string[] | null>(null)
  const settingsRef = useRef(settings)
  const fileHandle = useRef<LinkedHandle | null>(null)
  const filePermission = useRef<FilePermission>('prompt')
  const seenFile = useRef<string | null>(null)
  const heldFile = useRef<HubState | null>(null)
  const origin = useRef<'load' | 'user' | 'sync'>('load')
  const skipSave = useRef(!(initial.kind === 'ready' && initial.migrated))
  const syncing = useRef(false)
  const queued = useRef(false)
  const haltedRef = useRef(false)
  const syncTimer = useRef<number | null>(null)
  // Written during render so a sync that resolves later still sees an edit made in between.
  // oxlint-disable-next-line react/refs
  localRef.current = local
  // oxlint-disable-next-line react/refs
  settingsRef.current = settings

  const reset = useCallback(() => {
    try {
      clearStoredGoals()
    } catch {
      // If storage is blocked, continue in memory.
    }
    const cleared: Local = {
      goals: [],
      now: emptyNow(),
      days: [],
      money: null,
      usage: null,
      channels: null,
      revision: 0,
      tombstones: [],
      activity: [],
      base: null,
    }
    origin.current = 'load'
    localRef.current = cleared
    setCorrupt(null)
    setLocal(cleared)
    setSaveMessage(null)
  }, [])

  const commit = useCallback((change: (state: HubState) => HubState, surface: boolean) => {
    const current = localRef.current
    const hub = toHub(current)
    let next: HubState
    try {
      next = change(hub)
    } catch (error) {
      if (surface) throw error
      if (error instanceof HubError || error instanceof CapacityError) return
      throw error
    }
    if (sameHubContent(next, hub)) return
    const stored: Local = {
      goals: next.goals,
      now: next.now,
      days: next.days,
      money: next.money,
      usage: next.usage,
      channels: next.channels,
      revision: current.revision,
      tombstones: next.tombstones,
      activity: next.activity,
      base: current.base,
    }
    origin.current = 'user'
    localRef.current = stored
    setLocal(stored)
  }, [])

  const applyHub = useCallback((state: HubState, base: HubState | null) => {
    const current = localRef.current
    const locked = orderLock.current
    orderLock.current = null
    const incoming = locked ? { ...state, days: lockToday(state.days, locked) } : state
    const unchanged =
      current.revision === incoming.revision &&
      current.base?.revision === incoming.revision &&
      sameHubContent(toHub(current), incoming)
    if (unchanged) return
    const stored: Local = {
      goals: incoming.goals,
      now: incoming.now,
      days: incoming.days,
      money: incoming.money ?? current.money,
      usage: incoming.usage ?? current.usage,
      channels: incoming.channels ?? current.channels,
      revision: incoming.revision,
      tombstones: incoming.tombstones,
      activity: incoming.activity,
      base,
    }
    origin.current = 'sync'
    localRef.current = stored
    setLocal(stored)
  }, [])

  const runSync = useCallback(async function syncNow() {
    const halt = (problem: SyncProblem) => {
      haltedRef.current = true
      queued.current = false
      orderLock.current = null
      setHalted(true)
      setSyncProblem(problem)
      setSyncStatus('error')
      setSyncMessage(null)
    }
    if (haltedRef.current) return
    if (syncing.current) {
      queued.current = true
      return
    }
    syncing.current = true
    try {
      await readLinkedFile()
      if (haltedRef.current) return
      const active = settingsRef.current
      if (!active.token) {
        orderLock.current = null
        setSyncStatus('local')
        setSyncMessage(null)
        setSyncProblem(null)
        return
      }
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        halt({ status: null, at: new Date().toISOString(), reason: 'Couldn’t reach Path.' })
        return
      }
      setSyncStatus('syncing')
      const mark = localRef.current
      const revision = mark.base && mark.base.revision === mark.revision ? mark.revision : null
      const result = await syncOnce({
        local: toHub(mark),
        base: mark.base,
        heldFile: heldFile.current,
        at: new Date().toISOString(),
        pull: async () => {
          const pulled = await pullHub(active, revision)
          if (!pulled.ok) return { ok: false, status: pulled.status, message: pulled.message }
          if (pulled.notModified) return { ok: true, notModified: true }
          return { ok: true, notModified: false, state: pulled.state }
        },
        push: async (state, expected) => {
          const pushed = await pushHub(active, state, expected)
          if (!pushed.ok) return { ok: false, status: pushed.status, message: pushed.message }
          return { ok: true, state: pushed.state }
        },
      })
      if (haltedRef.current) return
      if (!result.ok) {
        halt(result.problem)
        return
      }
      if (localRef.current !== mark) {
        queued.current = true
        return
      }
      heldFile.current = null
      applyHub(result.state, result.state)
      setSyncStatus('synced')
      setSyncMessage(null)
      setSyncProblem(null)
    } finally {
      syncing.current = false
      if (queued.current && !haltedRef.current) {
        queued.current = false
        if (syncTimer.current !== null) window.clearTimeout(syncTimer.current)
        syncTimer.current = window.setTimeout(() => {
          syncTimer.current = null
          void syncNow()
        }, 600)
      }
    }
  }, [applyHub])

  const retrySyncRef = useRef<() => void>(() => {})
  // oxlint-disable-next-line react/refs -- keep one stable retry callback for context while the body can see the latest setters
  retrySyncRef.current = () => {
    haltedRef.current = false
    queued.current = false
    setHalted(false)
    setSyncProblem(null)
    setSyncMessage(null)
    setSyncStatus('syncing')
  }
  const retrySync = useCallback(() => {
    retrySyncRef.current()
  }, [])

  async function readLinkedFile(): Promise<void> {
    const handle = fileHandle.current
    if (!handle || filePermission.current !== 'granted') return
    let text: string
    try {
      text = await readHandleText(handle)
    } catch (error) {
      if (permissionDenied(error)) {
        filePermission.current = 'prompt'
        setFileLink((link) => (link ? { ...link, permission: 'prompt' } : link))
        return
      }
      setFileNotice(FILE_UNREADABLE)
      return
    }
    if (text === seenFile.current) {
      setFileReady(true)
      return
    }
    const decision = planFileOnFocus(interpretFile(text), localStamp(localRef.current))
    if (decision.action === 'notice') {
      seenFile.current = text
      setFileNotice(decision.message)
      return
    }
    setFileReady(true)
    setFileNotice(null)
    if (decision.action === 'none') {
      seenFile.current = text
      return
    }
    seenFile.current = text
    heldFile.current = decision.state
    const current = localRef.current
    const stored: Local = {
      goals: decision.state.goals,
      now: pruneNow(
        decision.state.now.updatedAt > current.now.updatedAt ? decision.state.now : current.now,
        decision.state.goals,
        decision.state.days.flatMap((day) => day.items),
      ),
      days: decision.state.days,
      money: decision.state.money ?? current.money,
      usage: decision.state.usage ?? current.usage,
      channels: decision.state.channels ?? current.channels,
      revision: current.revision,
      tombstones: decision.state.tombstones,
      activity: decision.state.activity,
      base: current.base,
    }
    if (!sameHubContent(toHub(stored), toHub(current))) {
      origin.current = 'sync'
      localRef.current = stored
      setLocal(stored)
    }
  }

  const flushFile = useCallback(async () => {
    const handle = fileHandle.current
    if (!handle || filePermission.current !== 'granted') return
    let text: string
    try {
      text = await readHandleText(handle)
    } catch (error) {
      if (permissionDenied(error)) {
        filePermission.current = 'prompt'
        setFileLink((link) => (link ? { ...link, permission: 'prompt' } : link))
      }
      return
    }
    const parsed = interpretFile(text)
    if (parsed.kind === 'invalid') {
      seenFile.current = text
      setFileNotice(FILE_UNREADABLE)
      return
    }
    const adopted = text === seenFile.current ? heldFile.current : null
    const next = documentForWrite(snapshotFrom(localRef.current), adopted)
    const plan = planFileWrite(parsed, next)
    if (plan.action === 'skip') {
      setFileNotice(plan.notice)
      if (plan.notice) seenFile.current = text
      return
    }
    try {
      await writeHandleText(handle, plan.body)
      seenFile.current = plan.body
      const written = interpretFile(plan.body)
      if (heldFile.current && written.kind === 'state') heldFile.current = written.state
      setFileNotice(null)
    } catch (error) {
      if (permissionDenied(error)) {
        filePermission.current = 'prompt'
        setFileLink((link) => (link ? { ...link, permission: 'prompt' } : link))
      }
    }
  }, [])

  useEffect(() => {
    if (corrupt) return
    if (skipSave.current) {
      skipSave.current = false
      return
    }
    const result = persistCache(
      local.goals,
      local.now,
      {
        revision: local.revision,
        tombstones: local.tombstones,
        activity: local.activity,
        base: local.base,
      },
      local.days,
      local.money,
      local.usage,
      local.channels,
    )
    setSaveMessage(result.ok ? null : result.message)
    if (origin.current === 'user') {
      origin.current = 'load'
      if (haltedRef.current) return
      if (syncTimer.current !== null) window.clearTimeout(syncTimer.current)
      syncTimer.current = window.setTimeout(() => {
        syncTimer.current = null
        void runSync()
      }, 600)
    }
  }, [local, corrupt, runSync])

  useEffect(() => {
    if (!isDesktopShell()) return
    let cancel = false
    void loadDesktopSync().then((config) => {
      if (cancel) return
      if (config) {
        const next = cleanSettings(config)
        settingsRef.current = next
        setSettings(next)
        setSyncFromMac(true)
      }
      setDesktopReady(true)
    })
    return () => {
      cancel = true
    }
  }, [])

  useEffect(() => {
    if (!localFileSupported()) return
    let cancel = false
    void loadLinkedFile().then((loaded) => {
      if (cancel || !loaded) return
      fileHandle.current = loaded.handle
      filePermission.current = loaded.permission
      setFileLink({ name: loaded.handle.name, permission: loaded.permission })
    })
    return () => {
      cancel = true
    }
  }, [])

  useEffect(() => {
    if (!fileReady || fileLink?.permission !== 'granted') return
    const timer = window.setTimeout(() => {
      void flushFile()
    }, 500)
    return () => window.clearTimeout(timer)
  }, [local, fileReady, fileLink, flushFile])

  useEffect(() => {
    if (corrupt || !desktopReady) return
    const hasToken = settings.token !== ''
    const hasFile = fileLink?.permission === 'granted'
    if (!hasToken && !hasFile) return
    if (halted) return
    let interval: number | null = null
    const stopInterval = () => {
      if (interval !== null) window.clearInterval(interval)
      interval = null
    }
    const startInterval = () => {
      const delay = pollDelay({
        visible: document.visibilityState !== 'hidden',
        halted: haltedRef.current,
        hasToken,
      })
      if (delay === null || interval !== null) return
      interval = window.setInterval(() => {
        if (document.visibilityState === 'hidden' || haltedRef.current) return
        void runSync()
      }, delay)
    }
    const kick = () => {
      if (document.visibilityState === 'hidden' || haltedRef.current) return
      void runSync()
    }
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        stopInterval()
        return
      }
      kick()
      startInterval()
    }
    window.addEventListener('focus', kick)
    document.addEventListener('visibilitychange', onVisibility)
    if (document.visibilityState !== 'hidden') {
      // oxlint-disable-next-line react/set-state-in-effect -- sync talks to the hub, then records the result
      kick()
      startInterval()
    }
    return () => {
      window.removeEventListener('focus', kick)
      document.removeEventListener('visibilitychange', onVisibility)
      stopInterval()
      if (syncTimer.current !== null) window.clearTimeout(syncTimer.current)
    }
  }, [corrupt, desktopReady, halted, settings.token, settings.apiUrl, fileLink?.permission, runSync])

  useEffect(() => {
    if (!haltedRef.current) return
    haltedRef.current = false
    setHalted(false)
    setSyncProblem(null)
  }, [settings.token])

  const saveSyncSettings = useCallback((next: SyncSettings) => {
    let cleaned = cleanSettings(next)
    try {
      cleaned = saveSettings(next)
    } catch {
      setSaveMessage('Could not save on this device. Export a backup before you leave.')
    }
    settingsRef.current = cleaned
    setSettings(cleaned)
  }, [])

  const rememberFile = useCallback((handle: LinkedHandle, permission: FilePermission) => {
    fileHandle.current = handle
    filePermission.current = permission
    seenFile.current = null
    heldFile.current = null
    setFileReady(false)
    setFileNotice(null)
    setFileLink({ name: handle.name, permission })
  }, [])

  const linkNewFile = useCallback(async () => {
    try {
      const picked = await pickSaveFile()
      if (!picked) return
      rememberFile(picked.handle, picked.permission === 'denied' ? 'prompt' : picked.permission)
    } catch (error) {
      setFileNotice(error instanceof Error ? error.message : 'Could not link that file.')
    }
  }, [rememberFile])

  const linkExistingFile = useCallback(async () => {
    try {
      const picked = await pickOpenFile()
      if (!picked) return
      rememberFile(picked.handle, picked.permission === 'denied' ? 'prompt' : picked.permission)
    } catch (error) {
      setFileNotice(error instanceof Error ? error.message : 'Could not link that file.')
    }
  }, [rememberFile])

  const reconnectFile = useCallback(async () => {
    const handle = fileHandle.current
    if (!handle) return
    try {
      const permission = await reconnectHandle(handle)
      rememberFile(handle, permission)
    } catch {
      setFileNotice('Path could not reopen that file.')
    }
  }, [rememberFile])

  const forgetFile = useCallback(async () => {
    try {
      await forgetLinkedFile()
    } catch {
      // Drop it from this session even if the browser keeps the handle.
    }
    fileHandle.current = null
    filePermission.current = 'prompt'
    seenFile.current = null
    heldFile.current = null
    setFileLink(null)
    setFileNotice(null)
    setFileReady(false)
  }, [])

  const addGoal = useCallback(
    (input: { title: string; why: string; targetDate: string | null; category?: string }) => {
      assertGoalCapacity(localRef.current.goals.length)
      const draft = { id: crypto.randomUUID(), ...input, source: 'app' }
      commit((state) => upsertGoal(state, draft, 'app'), true)
      const goal = localRef.current.goals.find((item) => item.id === draft.id)
      if (!goal) throw new Error('A goal needs a name.')
      return goal
    },
    [commit],
  )

  const updateGoal = useCallback(
    (id: string, patch: Partial<Pick<Goal, 'title' | 'why' | 'targetDate' | 'archived' | 'category' | 'priority' | 'nature'>>) => {
      commit((state) => upsertGoal(state, { id, ...patch }, 'app'), false)
    },
    [commit],
  )

  const setNow = useCallback(
    (board: NowBoard) => {
      commit((state) => setNowBoard(state, board, 'app'), false)
    },
    [commit],
  )

  const setMoney = useCallback(
    (patch: MoneyPatch) => {
      commit((state) => writeMoney(state, patch, 'app'), false)
    },
    [commit],
  )

  const setUsage = useCallback(
    (id: string, percent: number) => {
      commit((state) => setUsageMeter(state, { id, percent }, 'app'), false)
    },
    [commit],
  )

  const setChannel = useCallback(
    (id: string, count: number) => {
      commit((state) => setChannelCount(state, { id, count }, 'app'), false)
    },
    [commit],
  )

  const deleteGoal = useCallback(
    (id: string) => {
      commit((state) => removeGoal(state, id, 'app'), false)
    },
    [commit],
  )

  const addStep = useCallback(
    (goalId: string, title: string, parentId?: string | null) => {
      const goal = localRef.current.goals.find((item) => item.id === goalId)
      if (!goal) return
      assertStepCapacity(goal.steps.length)
      const step = placeNewStep(goal.steps, { ...createStep(title, 'app'), parentId: parentId ?? null })
      commit(
        (state) =>
          upsertStep(
            state,
            {
              goalId,
              id: step.id,
              title: step.title,
              parentId: step.parentId,
              x: step.x,
              y: step.y,
              source: 'app',
            },
            'app',
            new Date(step.updatedAt),
          ),
        true,
      )
    },
    [commit],
  )

  const nestStep = useCallback(
    (goalId: string, stepId: string, parentId: string | null) => {
      commit((state) => upsertStep(state, { goalId, id: stepId, parentId }, 'app'), false)
    },
    [commit],
  )

  const updateStep = useCallback(
    (
      goalId: string,
      stepId: string,
      patch: Partial<{ title: string; status: StepStatus; hours: number | null; blocksChildren: boolean }>,
    ) => {
      const input: {
        goalId: string
        id: string
        title?: string
        status?: StepStatus
        hours?: number | null
        blocksChildren?: boolean
      } = {
        goalId,
        id: stepId,
      }
      if (patch.title !== undefined) input.title = patch.title
      if (patch.status !== undefined) input.status = patch.status
      if (patch.hours !== undefined) input.hours = cleanHours(patch.hours)
      if (patch.blocksChildren !== undefined) input.blocksChildren = patch.blocksChildren
      commit((state) => upsertStep(state, input, 'app'), false)
    },
    [commit],
  )

  const linkSteps = useCallback(
    (goalId: string, dependentId: string, prerequisiteId: string) => {
      commit((state) => {
        const goal = state.goals.find((item) => item.id === goalId)
        if (!goal) return state
        const steps = withDependency(goal.steps, dependentId, prerequisiteId)
        if (steps === goal.steps) return state
        const step = steps.find((item) => item.id === dependentId)
        const prerequisite = goal.steps.find((item) => item.id === prerequisiteId)
        if (!step) return state
        return upsertStep(
          state,
          { goalId, id: dependentId, dependsOn: [...step.dependsOn] },
          'app',
          new Date(),
          `Linked “${step.title}” after “${prerequisite?.title ?? 'a step'}”`,
        )
      }, false)
    },
    [commit],
  )

  const unlinkSteps = useCallback(
    (goalId: string, dependentId: string, prerequisiteId: string) => {
      commit((state) => {
        const goal = state.goals.find((item) => item.id === goalId)
        if (!goal) return state
        const steps = withoutDependency(goal.steps, dependentId, prerequisiteId)
        if (steps === goal.steps) return state
        const step = steps.find((item) => item.id === dependentId)
        const prerequisite = goal.steps.find((item) => item.id === prerequisiteId)
        if (!step) return state
        return upsertStep(
          state,
          { goalId, id: dependentId, dependsOn: [...step.dependsOn] },
          'app',
          new Date(),
          `Unlinked “${step.title}” from “${prerequisite?.title ?? 'a step'}”`,
        )
      }, false)
    },
    [commit],
  )

  const placeSteps = useCallback(
    (goalId: string, updates: ReadonlyMap<string, { x: number; y: number }>) => {
      commit((state) => placeGoalSteps(state, goalId, updates, 'app'), false)
    },
    [commit],
  )

  const arrangeSteps = useCallback(
    (goalId: string) => {
      commit((state) => arrangeGoalSteps(state, goalId, 'app'), false)
    },
    [commit],
  )

  const deleteStep = useCallback(
    (goalId: string, stepId: string) => {
      commit((state) => removeStep(state, goalId, stepId, 'app'), false)
    },
    [commit],
  )

  const restoreSteps = useCallback(
    (goalId: string, steps: readonly Step[]) => {
      commit((state) => replaceGoalSteps(state, goalId, steps, 'app'), false)
    },
    [commit],
  )

  const moveStep = useCallback(
    (goalId: string, from: number, to: number) => {
      commit((state) => reorderGoalSteps(state, goalId, from, to, 'app'), false)
    },
    [commit],
  )

  const replaceGoals = useCallback(
    (next: Goal[], board?: NowBoard, days?: TodoDay[]) => {
      commit((state) => importGoals(state, next, 'app', new Date(), board, days), false)
    },
    [commit],
  )

  const addTodo = useCallback(
    (title: string, parentId?: string | null) => {
      commit((state) => upsertTodo(state, { title, parentId: parentId ?? null }, 'app'), true)
    },
    [commit],
  )

  const updateTodo = useCallback(
    (id: string, title: string) => {
      commit((state) => upsertTodo(state, { id, title }, 'app'), false)
    },
    [commit],
  )

  const toggleTodo = useCallback(
    (id: string, done: boolean) => {
      commit((state) => upsertTodo(state, { id, done }, 'app'), false)
    },
    [commit],
  )

  const removeTodo = useCallback(
    (id: string) => {
      commit((state) => deleteTodo(state, id, 'app'), false)
    },
    [commit],
  )

  const reorderDay = useCallback(
    (orderedIds: readonly string[]) => {
      commit((state) => reorderTodos(state, todayKey(), orderedIds, 'app'), false)
    },
    [commit],
  )

  const refreshTodos = useCallback(() => {
    orderLock.current = dayItems(localRef.current.days, todayKey()).map((item) => item.id)
    if (haltedRef.current) {
      retrySyncRef.current()
      return
    }
    void runSync()
  }, [runSync])

  const value = useMemo<Store>(
    () => ({
      goals: local.goals,
      now: local.now,
      days: local.days,
      money: local.money,
      usage: local.usage,
      channels: local.channels,
      activity: local.activity,
      saveMessage,
      syncStatus: !desktopReady ? 'syncing' : settings.token ? syncStatus : 'local',
      syncMessage: settings.token ? syncMessage : null,
      syncProblem: settings.token ? syncProblem : null,
      retrySync,
      syncSettings: settings,
      syncFromMac,
      saveSyncSettings,
      fileLink,
      fileNotice,
      linkNewFile,
      linkExistingFile,
      reconnectFile,
      forgetFile,
      addGoal,
      updateGoal,
      setNow,
      setMoney,
      setUsage,
      setChannel,
      deleteGoal,
      addStep,
      updateStep,
      nestStep,
      linkSteps,
      unlinkSteps,
      placeSteps,
      arrangeSteps,
      deleteStep,
      restoreSteps,
      moveStep,
      replaceGoals,
      addTodo,
      updateTodo,
      toggleTodo,
      removeTodo,
      reorderTodos: reorderDay,
      refreshTodos,
    }),
    [
      local.goals,
      local.now,
      local.days,
      local.money,
      local.usage,
      local.channels,
      local.activity,
      saveMessage,
      desktopReady,
      syncStatus,
      syncMessage,
      syncProblem,
      retrySync,
      settings,
      syncFromMac,
      saveSyncSettings,
      fileLink,
      fileNotice,
      linkNewFile,
      linkExistingFile,
      reconnectFile,
      forgetFile,
      addGoal,
      updateGoal,
      setNow,
      setMoney,
      setUsage,
      setChannel,
      deleteGoal,
      addStep,
      updateStep,
      nestStep,
      linkSteps,
      unlinkSteps,
      placeSteps,
      arrangeSteps,
      deleteStep,
      restoreSteps,
      moveStep,
      replaceGoals,
      addTodo,
      updateTodo,
      toggleTodo,
      removeTodo,
      reorderDay,
      refreshTodos,
    ],
  )

  if (corrupt) return <Recovery raw={corrupt.raw} message={corrupt.message} onReset={reset} />

  return <GoalsContext.Provider value={value}>{children}</GoalsContext.Provider>
}

function toHub(local: Local): HubState {
  return {
    ...emptyHub(),
    revision: local.revision,
    updatedAt: local.activity.at(-1)?.at ?? new Date(0).toISOString(),
    goals: local.goals,
    now: local.now,
    days: local.days,
    money: local.money,
    usage: local.usage,
    channels: local.channels,
    tombstones: local.tombstones,
    activity: local.activity,
  }
}

function localStamp(local: Local): { revision: number; updatedAt: string } {
  if (local.base && local.base.revision === local.revision) {
    return { revision: local.revision, updatedAt: local.base.updatedAt }
  }
  return {
    revision: local.revision,
    updatedAt: local.activity.at(-1)?.at ?? local.base?.updatedAt ?? new Date(0).toISOString(),
  }
}

function snapshotFrom(local: Local): HubState {
  const stamp = localStamp(local)
  return {
    ...emptyHub(),
    revision: stamp.revision,
    updatedAt: stamp.updatedAt,
    goals: local.goals,
    now: local.now,
    days: local.days,
    money: local.money,
    usage: local.usage,
    channels: local.channels,
    tombstones: local.tombstones,
    activity: local.activity,
  }
}

function lockToday(days: readonly TodoDay[], order: readonly string[]): TodoDay[] {
  const date = todayKey()
  const items = dayItems(days, date)
  if (items.length === 0 || order.length === 0) return days.slice()
  const next = orderItems(items, order)
  if (next.every((item, index) => item === items[index])) return days.slice()
  return days.map((day) => (day.date === date ? { ...day, items: next } : day))
}

function placeNewStep(steps: Goal['steps'], step: Goal['steps'][number]): Goal['steps'][number] {
  const placed = steps.filter((item) => item.x !== null && item.y !== null)
  if (placed.length === 0) return step
  return {
    ...step,
    x: Math.min(...placed.map((item) => item.x ?? 0)),
    y: Math.max(...placed.map((item) => item.y ?? 0)) + GRAPH.row,
  }
}

function cleanHours(hours: number | null): number | null {
  if (hours === null || !Number.isFinite(hours) || hours < 0 || hours > 10000) return null
  return Math.round(hours * 10) / 10
}
