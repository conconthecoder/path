import { describe, expect, it } from 'vitest'
import {
  FILE_UNREADABLE,
  fileIsNewer,
  documentForWrite,
  formatHubFile,
  interpretFile,
  parseHubFile,
  planFileOnFocus,
  planFilePush,
  planFileWrite,
  shouldBackup,
} from './file-sync.ts'
import { emptyHub, mergeHub, type HubState } from './hub.ts'
import { type Goal, type Step } from './model.ts'

const at = (day: string) => `2026-12-${day}T00:00:00.000Z`

function step(partial: Partial<Step> & Pick<Step, 'id' | 'title'>): Step {
  return {
    status: 'not-started',
    parentId: null,
    blocksChildren: false,
    dependsOn: [],
    x: null,
    y: null,
    hours: null,
    source: 'app',
    updatedAt: at('01'),
    updatedBy: 'app',
    ...partial,
  }
}

function goal(partial: Partial<Goal> & Pick<Goal, 'id' | 'title'>): Goal {
  return {
    why: '',
    targetDate: null,
    category: '',
    priority: 'none',
    nature: null,
    steps: [],
    archived: false,
    createdAt: at('01'),
    source: 'app',
    updatedAt: at('01'),
    updatedBy: 'app',
    ...partial,
  }
}

function hub(partial: Partial<HubState> & Pick<HubState, 'goals'>): HubState {
  return { ...emptyHub(new Date(at('01'))), revision: 1, updatedAt: at('01'), ...partial }
}

describe('formatHubFile', () => {
  it('round-trips the hub document', () => {
    const state = hub({
      goals: [goal({ id: 'g', title: 'Run', steps: [step({ id: 's', title: 'Shoes' })] })],
      revision: 3,
      updatedAt: at('04'),
    })
    const text = formatHubFile(state)
    expect(text.endsWith('\n')).toBe(true)
    expect(text).toBe(`${JSON.stringify(JSON.parse(text), null, 2)}\n`)
    const parsed = parseHubFile(text)
    expect(parsed.ok).toBe(true)
    if (parsed.ok) {
      expect(parsed.state.revision).toBe(3)
      expect(parsed.state.goals[0]?.title).toBe('Run')
      expect(parsed.state.goals[0]?.steps[0]?.title).toBe('Shoes')
    }
  })

  it('rejects invalid JSON and invalid hubs', () => {
    expect(parseHubFile('{').ok).toBe(false)
    expect(interpretFile('').kind).toBe('empty')
    expect(interpretFile('   \n').kind).toBe('empty')
    const bad = interpretFile('{')
    expect(bad.kind).toBe('invalid')
    const worse = interpretFile('{"goals":"nope"}')
    expect(worse.kind).toBe('invalid')
  })
})

describe('file freshness', () => {
  const local = { revision: 4, updatedAt: at('02') }

  it('compares revision first, then updatedAt', () => {
    expect(fileIsNewer({ revision: 5, updatedAt: at('01') }, local)).toBe(true)
    expect(fileIsNewer({ revision: 3, updatedAt: at('09') }, local)).toBe(false)
    expect(fileIsNewer({ revision: 4, updatedAt: at('03') }, local)).toBe(true)
    expect(fileIsNewer({ revision: 4, updatedAt: at('02') }, local)).toBe(false)
    expect(fileIsNewer({ revision: 4, updatedAt: at('01') }, local)).toBe(false)
  })

  it('applies a newer file and leaves an older one', () => {
    const newer = hub({ goals: [goal({ id: 'g', title: 'Walk' })], revision: 4, updatedAt: at('03') })
    const older = hub({ goals: [goal({ id: 'g', title: 'Walk' })], revision: 3, updatedAt: at('09') })
    expect(planFileOnFocus(interpretFile(formatHubFile(newer)), local)).toEqual({ action: 'apply', state: newer })
    expect(planFileOnFocus({ kind: 'state', state: older }, local)).toEqual({ action: 'none' })
  })

  it('does not apply or overwrite invalid JSON', () => {
    expect(planFileOnFocus(interpretFile('{'), local)).toEqual({ action: 'notice', message: FILE_UNREADABLE })
    const next = hub({ goals: [goal({ id: 'g', title: 'Run' })], revision: 4, updatedAt: at('02') })
    expect(planFileWrite({ kind: 'invalid', message: 'Not valid JSON.' }, next)).toEqual({
      action: 'skip',
      notice: FILE_UNREADABLE,
    })
    expect(planFileWrite({ kind: 'empty' }, next).action).toBe('write')
  })

  it('does not write over a newer file', () => {
    const disk = hub({ goals: [goal({ id: 'g', title: 'Edited' })], revision: 5, updatedAt: at('04') })
    const next = hub({ goals: [goal({ id: 'g', title: 'Local' })], revision: 4, updatedAt: at('02') })
    expect(planFileWrite({ kind: 'state', state: disk }, next)).toEqual({ action: 'skip', notice: null })
  })

  it('keeps an adopted file stamp so a later edit can be written', () => {
    const adopted = hub({
      goals: [goal({ id: 'g', title: 'Walk' })],
      revision: 5,
      updatedAt: at('04'),
    })
    const local = hub({
      goals: [goal({ id: 'g', title: 'Walk' })],
      revision: 4,
      updatedAt: at('02'),
    })
    const lifted = documentForWrite(local, adopted)
    expect(lifted.revision).toBe(5)
    expect(lifted.updatedAt).toBe(at('04'))
    expect(planFileWrite({ kind: 'state', state: adopted }, lifted).action).toBe('skip')

    const edited = hub({
      goals: [goal({ id: 'g', title: 'Run' })],
      revision: 4,
      updatedAt: at('02'),
      activity: [{ id: 'b', at: at('06'), actor: 'app', action: 'upsert-goal', goalId: 'g', stepId: null, summary: 'Run' }],
    })
    const next = documentForWrite(edited, adopted)
    expect(next.revision).toBe(5)
    expect(next.updatedAt).toBe(at('06'))
    expect(next.goals[0]?.title).toBe('Run')
    const plan = planFileWrite({ kind: 'state', state: adopted }, next)
    expect(plan.action).toBe('write')
  })

  it('writes when the file is older or the same age with different content', () => {
    const disk = hub({ goals: [goal({ id: 'g', title: 'Old' })], revision: 4, updatedAt: at('02') })
    const next = hub({ goals: [goal({ id: 'g', title: 'New' })], revision: 4, updatedAt: at('02') })
    const plan = planFileWrite({ kind: 'state', state: disk }, next)
    expect(plan.action).toBe('write')
    if (plan.action === 'write') expect(parseHubFile(plan.body).ok && plan.body.includes('New')).toBe(true)
  })
})

describe('planFilePush', () => {
  const baseGoal = goal({
    id: 'g',
    title: 'Run',
    why: 'steady',
    steps: [step({ id: 'a', title: 'Shoes' })],
  })
  const base = hub({ goals: [baseGoal], revision: 4, updatedAt: at('02') })

  it('replaces the same revision so a hand edit is kept', () => {
    const remote = hub({ goals: [baseGoal], revision: 4, updatedAt: at('02') })
    const edited = hub({
      goals: [goal({ ...baseGoal, title: 'Walk' })],
      revision: 4,
      updatedAt: at('02'),
    })
    const plan = planFilePush(edited, remote, remote)
    expect(plan.push).toBe(true)
    expect(plan.state.goals[0]?.title).toBe('Walk')
  })

  it('does nothing when the file already matches the hub', () => {
    const remote = hub({ goals: [baseGoal], revision: 6, updatedAt: at('05') })
    const plan = planFilePush({ ...remote, updatedAt: at('01') }, remote, null)
    expect(plan).toEqual({ state: remote, push: false })
  })

  it('merges when the hub moved on', () => {
    const file = hub({
      goals: [goal({ ...baseGoal, title: 'Walk', updatedAt: at('03'), updatedBy: 'app' })],
      revision: 4,
      updatedAt: at('03'),
    })
    const remote = hub({
      goals: [goal({ ...baseGoal, why: 'calm', updatedAt: at('04'), updatedBy: 'mark' })],
      revision: 6,
      updatedAt: at('04'),
    })
    const plan = planFilePush(file, remote, base)
    expect(plan.push).toBe(true)
    expect(plan.state.goals[0]).toMatchObject({ title: 'Walk', why: 'calm' })
    expect(mergeHub(file, remote, base).goals[0]).toMatchObject({ title: 'Walk', why: 'calm' })
  })
})

describe('shouldBackup', () => {
  const next = hub({ goals: [goal({ id: 'g', title: 'Run' })], revision: 2 })

  it('backs up invalid or different files and leaves a matching file', () => {
    expect(shouldBackup(null, next)).toBe(false)
    expect(shouldBackup('', next)).toBe(false)
    expect(shouldBackup('{', next)).toBe(true)
    expect(shouldBackup(formatHubFile(hub({ goals: [goal({ id: 'g', title: 'Other' })] })), next)).toBe(true)
    expect(shouldBackup(formatHubFile(next), next)).toBe(false)
  })
})
