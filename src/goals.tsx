import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createContext, useContext } from 'react'
import {
  HubError,
  arrangeGoalSteps,
  deleteGoal as removeGoal,
  deleteStep as removeStep,
  emptyHub,
  importGoals,
  mergeHub,
  placeGoalSteps,
  reorderGoalSteps,
  sameHubContent,
  upsertGoal,
  upsertStep,
  type Activity,
  type HubState,
} from './hub.ts'
import {
  CapacityError,
  GRAPH,
  assertGoalCapacity,
  assertStepCapacity,
  createStep,
  withDependency,
  withoutDependency,
  type Goal,
  type StepStatus,
} from './model.ts'
import { Recovery } from './components/Recovery.tsx'
import { cleanSettings, loadSettings, saveSettings, type SyncSettings } from './settings.ts'
import { pullHub, pushHub } from './sync-client.ts'
import { clearStoredGoals, loadState, persistCache, type SyncMeta } from './storage.ts'

export type SyncStatus = 'local' | 'syncing' | 'synced' | 'offline' | 'error'

type Local = {
  goals: Goal[]
  revision: number
  tombstones: SyncMeta['tombstones']
  activity: Activity[]
  base: HubState | null
}

type Store = {
  goals: Goal[]
  activity: Activity[]
  saveMessage: string | null
  syncStatus: SyncStatus
  syncMessage: string | null
  syncSettings: SyncSettings
  saveSyncSettings: (settings: SyncSettings) => void
  addGoal: (input: { title: string; why: string; targetDate: string | null }) => Goal
  updateGoal: (id: string, patch: Partial<Pick<Goal, 'title' | 'why' | 'targetDate' | 'archived'>>) => void
  deleteGoal: (id: string) => void
  addStep: (goalId: string, title: string) => void
  updateStep: (goalId: string, stepId: string, patch: Partial<{ title: string; status: StepStatus; hours: number | null }>) => void
  linkSteps: (goalId: string, dependentId: string, prerequisiteId: string) => void
  unlinkSteps: (goalId: string, dependentId: string, prerequisiteId: string) => void
  placeSteps: (goalId: string, updates: ReadonlyMap<string, { x: number; y: number }>) => void
  arrangeSteps: (goalId: string) => void
  deleteStep: (goalId: string, stepId: string) => void
  moveStep: (goalId: string, from: number, to: number) => void
  replaceGoals: (goals: Goal[]) => void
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
      ? { goals: [], revision: 0, tombstones: [], activity: [], base: null }
      : {
          goals: initial.goals,
          revision: initial.meta.revision,
          tombstones: initial.meta.tombstones,
          activity: initial.meta.activity,
          base: initial.meta.base,
        },
  )
  const [corrupt, setCorrupt] = useState(initial.kind === 'corrupt' ? initial : null)
  const [saveMessage, setSaveMessage] = useState<string | null>(initial.kind === 'memory' ? initial.message : null)
  const [settings, setSettings] = useState<SyncSettings>(() => loadSettings())
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(() => (loadSettings().token ? 'syncing' : 'local'))
  const [syncMessage, setSyncMessage] = useState<string | null>(null)
  const localRef = useRef(local)
  const settingsRef = useRef(settings)
  const origin = useRef<'load' | 'user' | 'sync'>('load')
  const skipSave = useRef(!(initial.kind === 'ready' && initial.migrated))
  const syncing = useRef(false)
  const queued = useRef(false)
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
    const cleared: Local = { goals: [], revision: 0, tombstones: [], activity: [], base: null }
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
      revision: current.revision,
      tombstones: next.tombstones,
      activity: next.activity,
      base: current.base,
    }
    origin.current = 'user'
    localRef.current = stored
    setLocal(stored)
  }, [])

  const runSync = useCallback(async function syncNow() {
    const active = settingsRef.current
    if (!active.token) {
      setSyncStatus('local')
      setSyncMessage(null)
      return
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setSyncStatus('offline')
      setSyncMessage(null)
      return
    }
    if (syncing.current) {
      queued.current = true
      return
    }
    syncing.current = true
    setSyncStatus('syncing')
    try {
      for (let attempt = 0; attempt < 4; attempt += 1) {
        const mark = localRef.current
        const pulled = await pullHub(active)
        if (!pulled.ok) {
          setSyncStatus(pulled.offline ? 'offline' : 'error')
          setSyncMessage(pulled.offline ? null : pulled.message)
          return
        }
        if (localRef.current !== mark) {
          queued.current = true
          break
        }
        let merged: HubState
        try {
          merged = mergeHub(toHub(localRef.current), pulled.state, localRef.current.base)
        } catch (error) {
          setSyncStatus('error')
          setSyncMessage(error instanceof Error ? error.message : 'Couldn’t merge with Path.')
          return
        }
        let finalState = pulled.state
        if (!sameHubContent(merged, pulled.state)) {
          const pushed = await pushHub(active, merged, pulled.state.revision)
          if (!pushed.ok && pushed.conflict) continue
          if (!pushed.ok) {
            setSyncStatus('error')
            setSyncMessage(pushed.message)
            return
          }
          finalState = pushed.state
        }
        if (localRef.current !== mark) {
          queued.current = true
          break
        }
        const current = localRef.current
        const unchanged =
          current.revision === finalState.revision &&
          current.base?.revision === finalState.revision &&
          sameHubContent(toHub(current), finalState)
        if (!unchanged) {
          const stored: Local = {
            goals: finalState.goals,
            revision: finalState.revision,
            tombstones: finalState.tombstones,
            activity: finalState.activity,
            base: finalState,
          }
          origin.current = 'sync'
          localRef.current = stored
          setLocal(stored)
        }
        setSyncStatus('synced')
        setSyncMessage(null)
        return
      }
      if (!queued.current) {
        setSyncStatus('error')
        setSyncMessage('The hub kept changing. Path will try again.')
      }
    } finally {
      syncing.current = false
      if (queued.current) {
        queued.current = false
        void syncNow()
      }
    }
  }, [])

  useEffect(() => {
    if (corrupt) return
    if (skipSave.current) {
      skipSave.current = false
      return
    }
    const result = persistCache(local.goals, {
      revision: local.revision,
      tombstones: local.tombstones,
      activity: local.activity,
      base: local.base,
    })
    setSaveMessage(result.ok ? null : result.message)
    if (origin.current === 'user') {
      origin.current = 'load'
      if (syncTimer.current !== null) window.clearTimeout(syncTimer.current)
      syncTimer.current = window.setTimeout(() => {
        syncTimer.current = null
        void runSync()
      }, 600)
    }
  }, [local, corrupt, runSync])

  useEffect(() => {
    if (corrupt || !settings.token) return
    // oxlint-disable-next-line react/set-state-in-effect -- sync talks to the hub, then records the result
    void runSync()
    const kick = () => {
      if (document.visibilityState === 'hidden') return
      void runSync()
    }
    window.addEventListener('focus', kick)
    document.addEventListener('visibilitychange', kick)
    window.addEventListener('online', kick)
    const interval = window.setInterval(() => void runSync(), 30_000)
    return () => {
      window.removeEventListener('focus', kick)
      document.removeEventListener('visibilitychange', kick)
      window.removeEventListener('online', kick)
      window.clearInterval(interval)
      if (syncTimer.current !== null) window.clearTimeout(syncTimer.current)
    }
  }, [corrupt, settings.token, settings.apiUrl, runSync])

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

  const addGoal = useCallback(
    (input: { title: string; why: string; targetDate: string | null }) => {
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
    (id: string, patch: Partial<Pick<Goal, 'title' | 'why' | 'targetDate' | 'archived'>>) => {
      commit((state) => upsertGoal(state, { id, ...patch }, 'app'), false)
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
    (goalId: string, title: string) => {
      const goal = localRef.current.goals.find((item) => item.id === goalId)
      if (!goal) return
      assertStepCapacity(goal.steps.length)
      const step = placeNewStep(goal.steps, createStep(title, 'app'))
      commit(
        (state) =>
          upsertStep(
            state,
            { goalId, id: step.id, title: step.title, x: step.x, y: step.y, source: 'app' },
            'app',
            new Date(step.updatedAt),
          ),
        true,
      )
    },
    [commit],
  )

  const updateStep = useCallback(
    (goalId: string, stepId: string, patch: Partial<{ title: string; status: StepStatus; hours: number | null }>) => {
      const input: { goalId: string; id: string; title?: string; status?: StepStatus; hours?: number | null } = {
        goalId,
        id: stepId,
      }
      if (patch.title !== undefined) input.title = patch.title
      if (patch.status !== undefined) input.status = patch.status
      if (patch.hours !== undefined) input.hours = cleanHours(patch.hours)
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

  const moveStep = useCallback(
    (goalId: string, from: number, to: number) => {
      commit((state) => reorderGoalSteps(state, goalId, from, to, 'app'), false)
    },
    [commit],
  )

  const replaceGoals = useCallback(
    (next: Goal[]) => {
      commit((state) => importGoals(state, next, 'app'), false)
    },
    [commit],
  )

  const value = useMemo<Store>(
    () => ({
      goals: local.goals,
      activity: local.activity,
      saveMessage,
      syncStatus: settings.token ? syncStatus : 'local',
      syncMessage: settings.token ? syncMessage : null,
      syncSettings: settings,
      saveSyncSettings,
      addGoal,
      updateGoal,
      deleteGoal,
      addStep,
      updateStep,
      linkSteps,
      unlinkSteps,
      placeSteps,
      arrangeSteps,
      deleteStep,
      moveStep,
      replaceGoals,
    }),
    [
      local.goals,
      local.activity,
      saveMessage,
      syncStatus,
      syncMessage,
      settings,
      saveSyncSettings,
      addGoal,
      updateGoal,
      deleteGoal,
      addStep,
      updateStep,
      linkSteps,
      unlinkSteps,
      placeSteps,
      arrangeSteps,
      deleteStep,
      moveStep,
      replaceGoals,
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
    tombstones: local.tombstones,
    activity: local.activity,
  }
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
