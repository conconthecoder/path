import https from 'node:https'
import { HubError } from '../hub.ts'

export type TellerEnv = 'sandbox' | 'development' | 'production'

export type TellerConfig = {
  applicationId: string
  environment: TellerEnv
  cert?: string
  key?: string
}

export type TellerAccount = {
  id: string
  name: string
  type: string
  subtype: string
  institution: string
  lastFour: string
  enrollmentId: string
}

export type TellerBalance = {
  ledger: string | null
  available: string | null
}

export type TellerTransaction = {
  amount: string
  date: string
  description: string
  status: string
  type: string
}

export type TellerClient = {
  listAccounts(accessToken: string): Promise<TellerAccount[]>
  balances(accessToken: string, accountId: string): Promise<TellerBalance>
  transactions(accessToken: string, accountId: string, startDate: string): Promise<TellerTransaction[]>
}

const ENVS = new Set<TellerEnv>(['sandbox', 'development', 'production'])

export function decodePem(value: string | undefined): string | undefined {
  if (!value) return undefined
  const trimmed = value.trim()
  if (!trimmed) return undefined
  const normalized = trimmed.includes('\\n') ? trimmed.replace(/\\n/g, '\n') : trimmed
  if (normalized.includes('-----BEGIN')) return normalized.endsWith('\n') ? normalized : `${normalized}\n`
  try {
    const decoded = Buffer.from(normalized, 'base64').toString('utf8')
    if (decoded.includes('-----BEGIN')) return decoded.endsWith('\n') ? decoded : `${decoded}\n`
  } catch {
    return undefined
  }
  return undefined
}

export function readTellerConfig(env: Record<string, string | undefined>): TellerConfig | null {
  const applicationId = env.TELLER_APP_ID?.trim() ?? ''
  const environment = env.TELLER_ENV?.trim() ?? ''
  if (!applicationId || !ENVS.has(environment as TellerEnv)) return null
  const cert = decodePem(env.TELLER_CERT)
  const key = decodePem(env.TELLER_KEY)
  if (environment !== 'sandbox' && (!cert || !key)) return null
  return {
    applicationId,
    environment: environment as TellerEnv,
    ...(cert ? { cert } : {}),
    ...(key ? { key } : {}),
  }
}

export function createTellerClient(config: TellerConfig): TellerClient {
  const cert = config.cert
  const key = config.key
  return {
    listAccounts: (accessToken) => getJson('/accounts', accessToken, cert, key).then(parseAccounts),
    balances: async (accessToken, accountId) => {
      const body = await getJson(`/accounts/${encodeURIComponent(accountId)}/balances`, accessToken, cert, key)
      return parseBalance(body)
    },
    transactions: async (accessToken, accountId, startDate) => {
      const path = `/accounts/${encodeURIComponent(accountId)}/transactions?start_date=${encodeURIComponent(startDate)}`
      const body = await getJson(path, accessToken, cert, key)
      return parseTransactions(body)
    },
  }
}

function getJson(path: string, accessToken: string, cert?: string, key?: string): Promise<unknown> {
  if (!accessToken.trim()) return Promise.reject(new HubError(400, 'Teller enrollment is missing a token.'))
  const authorization = `Basic ${Buffer.from(`${accessToken}:`).toString('base64')}`
  return new Promise((resolve, reject) => {
    const req = https.request(
      {
        hostname: 'api.teller.io',
        path,
        method: 'GET',
        headers: { authorization, accept: 'application/json' },
        ...(cert && key ? { cert, key } : {}),
        timeout: 20_000,
        servername: 'api.teller.io',
      },
      (res) => {
        const chunks: Buffer[] = []
        res.on('data', (chunk: Buffer) => chunks.push(chunk))
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8')
          const status = res.statusCode ?? 0
          if (status < 200 || status >= 300) {
            reject(new HubError(502, 'Teller refused that request.'))
            return
          }
          try {
            resolve(text ? (JSON.parse(text) as unknown) : null)
          } catch {
            reject(new HubError(502, 'Teller returned something Path could not read.'))
          }
        })
      },
    )
    req.on('timeout', () => {
      req.destroy()
      reject(new HubError(502, 'Teller took too long.'))
    })
    req.on('error', () => reject(new HubError(502, 'Couldn’t reach Teller.')))
    req.end()
  })
}

function parseAccounts(body: unknown): TellerAccount[] {
  if (!Array.isArray(body)) throw new HubError(502, 'Teller returned something Path could not read.')
  return body.flatMap((item) => {
    if (!item || typeof item !== 'object') return []
    const record = item as Record<string, unknown>
    if (typeof record.id !== 'string' || typeof record.name !== 'string') return []
    const institution = record.institution
    const name =
      institution && typeof institution === 'object' && typeof (institution as { name?: unknown }).name === 'string'
        ? (institution as { name: string }).name
        : ''
    return [
      {
        id: record.id,
        name: record.name,
        type: typeof record.type === 'string' ? record.type : 'depository',
        subtype: typeof record.subtype === 'string' ? record.subtype : '',
        institution: name,
        lastFour: typeof record.last_four === 'string' ? record.last_four : '',
        enrollmentId: typeof record.enrollment_id === 'string' ? record.enrollment_id : '',
      },
    ]
  })
}

function parseBalance(body: unknown): TellerBalance {
  if (!body || typeof body !== 'object') throw new HubError(502, 'Teller returned something Path could not read.')
  const record = body as Record<string, unknown>
  return {
    ledger: typeof record.ledger === 'string' ? record.ledger : null,
    available: typeof record.available === 'string' ? record.available : null,
  }
}

function parseTransactions(body: unknown): TellerTransaction[] {
  if (!Array.isArray(body)) throw new HubError(502, 'Teller returned something Path could not read.')
  return body.flatMap((item) => {
    if (!item || typeof item !== 'object') return []
    const record = item as Record<string, unknown>
    if (typeof record.amount !== 'string' || typeof record.date !== 'string') return []
    return [
      {
        amount: record.amount,
        date: record.date,
        description: typeof record.description === 'string' ? record.description : '',
        status: typeof record.status === 'string' ? record.status : 'posted',
        type: typeof record.type === 'string' ? record.type : '',
      },
    ]
  })
}
