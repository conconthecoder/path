import { handleApi, type HandlerDeps } from './handle.ts'

export type NodeRequest = {
  method?: string
  url?: string
  headers: Record<string, string | string[] | undefined>
  body?: unknown
  query?: Record<string, string | string[] | undefined>
  [Symbol.asyncIterator]?: () => AsyncIterator<Uint8Array | string>
}

export type NodeResponse = {
  status(code: number): NodeResponse
  setHeader(name: string, value: string | number): void
  end(body?: string): void
}

export function nodeHandler(fallbackPath: string, load: () => HandlerDeps) {
  return async function handler(req: NodeRequest, res: NodeResponse) {
    const raw = req.url ?? '/'
    const url = raw.startsWith('http') ? new URL(raw) : new URL(raw, 'https://path.local')
    const path = resolvePath(url, fallbackPath, req.query)
    console.info(`path ${path}`)
    const headers = new Headers()
    for (const [key, value] of Object.entries(req.headers)) {
      if (typeof value === 'string') headers.set(key, value)
      else if (Array.isArray(value)) headers.set(key, value.join(', '))
    }
    let response
    try {
      response = await handleApi(
        { method: req.method ?? 'GET', path, search: url.searchParams, headers, body: await readRequestBody(req) },
        load(),
      )
    } catch (error) {
      if (error instanceof BadJson) {
        res.status(400)
        res.setHeader('content-type', 'application/json; charset=utf-8')
        res.setHeader('cache-control', 'no-store')
        res.end(JSON.stringify({ error: error.message }))
        return
      }
      console.error(error)
      res.status(500)
      res.setHeader('content-type', 'application/json; charset=utf-8')
      res.setHeader('cache-control', 'no-store')
      res.end(JSON.stringify({ error: 'Path couldn’t save that.' }))
      return
    }
    res.status(response.status)
    for (const [key, value] of Object.entries(response.headers)) res.setHeader(key, value)
    if (response.etag) res.setHeader('etag', response.etag)
    if (response.status === 204 || response.status === 304) {
      res.end()
      return
    }
    res.setHeader('content-type', 'application/json; charset=utf-8')
    res.end(JSON.stringify(response.body))
  }
}

function resolvePath(url: URL, fallbackPath: string, query: NodeRequest['query']): string {
  const rewritten = takeRewrittenPath(url, query)
  if (rewritten) return rewritten
  const { pathname } = url
  if (pathname.startsWith('/api/') && pathname !== '/api/hub' && !pathname.includes('[')) return pathname
  const fromQuery = pathFromCatchAll(query)
  if (fromQuery) return fromQuery
  if (pathname === '/' || pathname === '' || pathname === '/api' || pathname === '/api/hub') return fallbackPath
  return pathname
}

function takeRewrittenPath(url: URL, query: NodeRequest['query']): string | null {
  const fromQuery = query?.__path
  const raw =
    url.searchParams.get('__path') ??
    (typeof fromQuery === 'string' ? fromQuery : Array.isArray(fromQuery) ? fromQuery.join('/') : null)
  url.searchParams.delete('__path')
  if (!raw || raw === 'hub') return null
  const parts = raw
    .split('/')
    .filter((part) => part.length > 0)
    .map((part) => {
      try {
        return decodeURIComponent(part)
      } catch {
        return part
      }
    })
  if (parts.length === 0) return null
  return `/api/${parts.join('/')}`
}

function pathFromCatchAll(query: NodeRequest['query']): string | null {
  const segment = query?.path
  if (segment == null || segment === '') return null
  const parts = (Array.isArray(segment) ? segment : [segment]).filter((part) => part.length > 0)
  if (parts.length === 0) return null
  return `/api/${parts.map((part) => decodeURIComponent(part)).join('/')}`
}

class BadJson extends Error {
  constructor() {
    super('Body must be JSON.')
    this.name = 'BadJson'
  }
}

async function readRequestBody(req: NodeRequest): Promise<unknown> {
  const method = (req.method ?? 'GET').toUpperCase()
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS' || method === 'DELETE') return null
  const { body } = req
  if (typeof body === 'string') return parseJson(body)
  if (body instanceof Uint8Array) return parseJson(new TextDecoder().decode(body))
  if (body == null) {
    const text = isAsyncIterable(req) ? await collectText(req) : ''
    return text ? parseJson(text) : null
  }
  if (isAsyncIterable(body)) {
    const text = await collectText(body)
    return text ? parseJson(text) : null
  }
  return body
}

function isAsyncIterable(value: object): value is AsyncIterable<Uint8Array | string> {
  return typeof (value as AsyncIterable<Uint8Array | string>)[Symbol.asyncIterator] === 'function'
}

async function collectText(source: AsyncIterable<Uint8Array | string>): Promise<string> {
  const chunks: Uint8Array[] = []
  for await (const chunk of source) {
    chunks.push(typeof chunk === 'string' ? new TextEncoder().encode(chunk) : chunk)
  }
  const length = chunks.reduce((sum, chunk) => sum + chunk.length, 0)
  const merged = new Uint8Array(length)
  let offset = 0
  for (const chunk of chunks) {
    merged.set(chunk, offset)
    offset += chunk.length
  }
  return new TextDecoder().decode(merged)
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown
  } catch {
    throw new BadJson()
  }
}
