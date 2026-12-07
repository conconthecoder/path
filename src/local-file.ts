export type FilePermission = 'granted' | 'prompt' | 'denied'

export type LinkedHandle = {
  name: string
  getFile: () => Promise<File>
  createWritable: () => Promise<{
    write: (data: string) => Promise<void>
    close: () => Promise<void>
  }>
  queryPermission?: (descriptor: { mode: 'readwrite' }) => Promise<FilePermission>
  requestPermission?: (descriptor: { mode: 'readwrite' }) => Promise<FilePermission>
}

type SavePicker = (options: {
  suggestedName?: string
  id?: string
  types?: { description?: string; accept: Record<string, string[]> }[]
}) => Promise<LinkedHandle>

type OpenPicker = (options: {
  multiple?: boolean
  id?: string
  types?: { description?: string; accept: Record<string, string[]> }[]
}) => Promise<LinkedHandle[]>

const DB_NAME = 'path.files'
const STORE = 'handles'
const KEY = 'linked'
const MODE = { mode: 'readwrite' } as const

const FILE_TYPE = {
  description: 'Path',
  accept: { 'application/json': ['.json'] },
}

export function localFileSupported(): boolean {
  if (typeof window === 'undefined') return false
  const picker = window as Window & { showSaveFilePicker?: unknown; showOpenFilePicker?: unknown }
  return typeof picker.showSaveFilePicker === 'function' && typeof picker.showOpenFilePicker === 'function'
}

export async function loadLinkedFile(): Promise<{ handle: LinkedHandle; permission: FilePermission } | null> {
  try {
    const handle = await idbGet()
    if (!handle || typeof handle.getFile !== 'function' || typeof handle.createWritable !== 'function') return null
    return { handle, permission: await permissionOf(handle) }
  } catch {
    return null
  }
}

export async function pickSaveFile(): Promise<{ handle: LinkedHandle; permission: FilePermission } | null> {
  const show = savePicker()
  if (!show) return null
  try {
    const handle = await show({ suggestedName: 'path.json', id: 'path', types: [FILE_TYPE] })
    await idbSet(handle)
    return { handle, permission: await permissionOf(handle) }
  } catch (error) {
    if (isAbort(error)) return null
    throw error
  }
}

export async function pickOpenFile(): Promise<{ handle: LinkedHandle; permission: FilePermission } | null> {
  const show = openPicker()
  if (!show) return null
  try {
    const [handle] = await show({ multiple: false, id: 'path', types: [FILE_TYPE] })
    if (!handle) return null
    await idbSet(handle)
    return { handle, permission: await permissionOf(handle) }
  } catch (error) {
    if (isAbort(error)) return null
    throw error
  }
}

export async function reconnectHandle(handle: LinkedHandle): Promise<FilePermission> {
  if (!handle.requestPermission) return 'prompt'
  const state = await handle.requestPermission(MODE)
  return normalizePermission(state)
}

export async function forgetLinkedFile(): Promise<void> {
  const db = await openDb()
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite')
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error ?? new Error('Could not forget the file.'))
      tx.objectStore(STORE).delete(KEY)
    })
  } finally {
    db.close()
  }
}

export async function readHandleText(handle: LinkedHandle): Promise<string> {
  const file = await handle.getFile()
  return file.text()
}

export async function writeHandleText(handle: LinkedHandle, body: string): Promise<void> {
  const writable = await handle.createWritable()
  await writable.write(body)
  await writable.close()
}

export function permissionDenied(error: unknown): boolean {
  return error instanceof DOMException && (error.name === 'NotAllowedError' || error.name === 'SecurityError')
}

async function permissionOf(handle: LinkedHandle): Promise<FilePermission> {
  if (!handle.queryPermission) return 'prompt'
  try {
    return normalizePermission(await handle.queryPermission(MODE))
  } catch {
    return 'prompt'
  }
}

function normalizePermission(state: string): FilePermission {
  if (state === 'granted' || state === 'denied') return state
  return 'prompt'
}

function savePicker(): SavePicker | null {
  const show = (window as Window & { showSaveFilePicker?: SavePicker }).showSaveFilePicker
  return typeof show === 'function' ? show : null
}

function openPicker(): OpenPicker | null {
  const show = (window as Window & { showOpenFilePicker?: OpenPicker }).showOpenFilePicker
  return typeof show === 'function' ? show : null
}

function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError'
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE)
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('Could not open file storage.'))
  })
}

async function idbGet(): Promise<LinkedHandle | null> {
  const db = await openDb()
  try {
    const result = await new Promise<LinkedHandle | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly')
      const request = tx.objectStore(STORE).get(KEY)
      request.onsuccess = () => resolve(request.result as LinkedHandle | undefined)
      request.onerror = () => reject(request.error ?? new Error('Could not read the linked file.'))
    })
    return result ?? null
  } finally {
    db.close()
  }
}

async function idbSet(handle: LinkedHandle): Promise<void> {
  const db = await openDb()
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite')
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error ?? new Error('Could not remember that file in this browser.'))
      tx.objectStore(STORE).put(handle, KEY)
    })
  } finally {
    db.close()
  }
}
