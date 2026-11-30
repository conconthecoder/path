import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createContext, useContext } from 'react'
import {
  createGoal,
  createStep,
  isIsoDate,
  moveItem,
  oneLine,
  LIMITS,
  type Goal,
} from './model.ts'
import { Recovery } from './components/Recovery.tsx'
import { clearStoredGoals, loadState, persistGoals } from './storage.ts'

type Store = {
  goals: Goal[]
  saveMessage: string | null
  addGoal: (input: { title: string; why: string; targetDate: string | null }) => Goal
  updateGoal: (
    id: string,
    patch: Partial<Pick<Goal, 'title' | 'why' | 'targetDate' | 'archived'>>,
  ) => void
  deleteGoal: (id: string) => void
  addStep: (goalId: string, title: string) => void
  updateStep: (goalId: string, stepId: string, patch: Partial<{ title: string; done: boolean }>) => void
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
  const [goals, setGoals] = useState<Goal[]>(initial.kind === 'corrupt' ? [] : initial.goals)
  const [corrupt, setCorrupt] = useState(initial.kind === 'corrupt' ? initial : null)
  const [saveMessage, setSaveMessage] = useState<string | null>(
    initial.kind === 'memory' ? initial.message : null,
  )
  const skipSave = useRef(true)

  const reset = useCallback(() => {
    try {
      clearStoredGoals()
    } catch {
      // If storage is blocked, continue in memory.
    }
    setCorrupt(null)
    setGoals([])
    setSaveMessage(null)
  }, [])

  useEffect(() => {
    if (corrupt) return
    if (skipSave.current) {
      skipSave.current = false
      return
    }
    const result = persistGoals(goals)
    setSaveMessage(result.ok ? null : result.message)
  }, [goals, corrupt])

  const addGoal = useCallback((input: { title: string; why: string; targetDate: string | null }) => {
    const goal = createGoal(input)
    setGoals((current) => [...current, goal])
    return goal
  }, [])

  const updateGoal = useCallback(
    (id: string, patch: Partial<Pick<Goal, 'title' | 'why' | 'targetDate' | 'archived'>>) => {
      setGoals((current) =>
        current.map((goal) => {
          if (goal.id !== id) return goal
          const next = { ...goal }
          if (patch.title !== undefined) {
            const title = oneLine(patch.title, LIMITS.title)
            if (!title) return goal
            next.title = title
          }
          if (patch.why !== undefined) next.why = oneLine(patch.why, LIMITS.why)
          if (patch.targetDate !== undefined) {
            next.targetDate = patch.targetDate && isIsoDate(patch.targetDate) ? patch.targetDate : null
          }
          if (patch.archived !== undefined) next.archived = patch.archived
          return next
        }),
      )
    },
    [],
  )

  const deleteGoal = useCallback((id: string) => {
    setGoals((current) => current.filter((goal) => goal.id !== id))
  }, [])

  const addStep = useCallback((goalId: string, title: string) => {
    const step = createStep(title)
    setGoals((current) =>
      current.map((goal) => (goal.id === goalId ? { ...goal, steps: [...goal.steps, step] } : goal)),
    )
  }, [])

  const updateStep = useCallback(
    (goalId: string, stepId: string, patch: Partial<{ title: string; done: boolean }>) => {
      setGoals((current) =>
        current.map((goal) => {
          if (goal.id !== goalId) return goal
          return {
            ...goal,
            steps: goal.steps.map((step) => {
              if (step.id !== stepId) return step
              const next = { ...step }
              if (patch.title !== undefined) {
                const title = oneLine(patch.title, LIMITS.step)
                if (!title) return step
                next.title = title
              }
              if (patch.done !== undefined) next.done = patch.done
              return next
            }),
          }
        }),
      )
    },
    [],
  )

  const deleteStep = useCallback((goalId: string, stepId: string) => {
    setGoals((current) =>
      current.map((goal) =>
        goal.id === goalId ? { ...goal, steps: goal.steps.filter((step) => step.id !== stepId) } : goal,
      ),
    )
  }, [])

  const moveStep = useCallback((goalId: string, from: number, to: number) => {
    setGoals((current) =>
      current.map((goal) => {
        if (goal.id !== goalId) return goal
        const steps = moveItem(goal.steps, from, to)
        if (steps === goal.steps) return goal
        return { ...goal, steps: [...steps] }
      }),
    )
  }, [])

  const replaceGoals = useCallback((next: Goal[]) => {
    setGoals(next)
  }, [])

  const value = useMemo<Store>(
    () => ({
      goals,
      saveMessage,
      addGoal,
      updateGoal,
      deleteGoal,
      addStep,
      updateStep,
      deleteStep,
      moveStep,
      replaceGoals,
    }),
    [
      goals,
      saveMessage,
      addGoal,
      updateGoal,
      deleteGoal,
      addStep,
      updateStep,
      deleteStep,
      moveStep,
      replaceGoals,
    ],
  )

  if (corrupt) return <Recovery raw={corrupt.raw} message={corrupt.message} onReset={reset} />

  return <GoalsContext.Provider value={value}>{children}</GoalsContext.Provider>
}
