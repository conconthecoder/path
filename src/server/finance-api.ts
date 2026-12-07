import { accountNetCents, clampDays, detectRecurring, flowCents, normalizeMerchant, parseTellerCents, projectBalances, type Flow } from '../finance.ts'
import { HubError, type HubState } from '../hub.ts'
import { shiftUtcDay, utcDay } from '../snapshots.ts'
import { publicEnrollment, type EnrollmentStore } from './enrollments.ts'
import type { TellerClient, TellerConfig } from './teller.ts'

type ApiResponse = {
  status: number
  body: unknown
  etag?: string
  headers: Record<string, string>
}

export type FinanceDeps = {
  teller?: TellerConfig | null
  enrollments?: EnrollmentStore
  tellerClient?: TellerClient
  readHub: () => Promise<HubState>
}

const CORS: Record<string, string> = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
  'access-control-allow-headers': 'Authorization, Content-Type, If-Match, X-Path-Source',
  'access-control-expose-headers': 'ETag',
  'cache-control': 'no-store',
}

export async function routeFinance(
  method: string,
  path: string,
  search: URLSearchParams,
  body: unknown,
  deps: FinanceDeps,
): Promise<ApiResponse | null> {
  if (!path.startsWith('/api/finance')) return null
  if (method === 'GET' && path === '/api/finance/config') return json(200, configBody(deps.teller ?? null))
  if (method === 'GET' && path === '/api/finance/balances') return balances(deps)
  if (method === 'GET' && path === '/api/finance/projection') return projection(search, deps)
  if (method === 'POST' && path === '/api/finance/enrollments') return enroll(body, deps)
  if (method === 'DELETE' && path === '/api/finance/enrollments') return disconnect(search, deps)
  if (method === 'GET' && path === '/api/finance/enrollments') return listEnrollments(deps)
  return json(404, { error: 'No Path route here.' })
}

function configBody(config: TellerConfig | null) {
  if (!config) return { configured: false, environment: null, applicationId: null }
  return { configured: true, environment: config.environment, applicationId: config.applicationId }
}

async function listEnrollments(deps: FinanceDeps): Promise<ApiResponse> {
  const store = requireEnrollments(deps)
  const items = await store.list()
  return json(200, { configured: Boolean(deps.teller), enrollments: items.map(publicEnrollment) })
}

async function enroll(body: unknown, deps: FinanceDeps): Promise<ApiResponse> {
  const config = requireTeller(deps)
  const client = requireClient(deps)
  const store = requireEnrollments(deps)
  const record = bodyRecord(body)
  const accessToken = typeof record.accessToken === 'string' ? record.accessToken.trim() : ''
  if (!accessToken) throw new HubError(400, 'Enrollment needs an accessToken.')
  const enrollmentId =
    typeof record.enrollmentId === 'string' && record.enrollmentId.trim()
      ? record.enrollmentId.trim()
      : typeof record.id === 'string' && record.id.trim()
        ? record.id.trim()
        : ''
  if (!enrollmentId) throw new HubError(400, 'Enrollment needs an enrollmentId.')
  const institution = typeof record.institution === 'string' ? record.institution.trim().slice(0, 80) : ''
  await client.listAccounts(accessToken)
  const saved = {
    id: enrollmentId,
    accessToken,
    institution,
    environment: config.environment,
    enrolledAt: new Date().toISOString(),
  }
  await store.save(saved)
  return json(200, { enrollment: publicEnrollment(saved) })
}

async function disconnect(search: URLSearchParams, deps: FinanceDeps): Promise<ApiResponse> {
  const store = requireEnrollments(deps)
  const id = search.get('id') ?? ''
  if (!id.trim()) throw new HubError(400, 'Disconnect needs an id.')
  await store.remove(id.trim())
  return json(200, { deleted: id.trim() })
}

async function balances(deps: FinanceDeps): Promise<ApiResponse> {
  if (!deps.teller) return json(200, { configured: false, enrolled: false, totalCents: null, accounts: [] })
  const store = requireEnrollments(deps)
  const client = requireClient(deps)
  const enrollments = await store.list()
  if (enrollments.length === 0) return json(200, { configured: true, enrolled: false, totalCents: null, accounts: [] })
  const accounts = []
  let total = 0
  for (const enrollment of enrollments) {
    const listed = await client.listAccounts(enrollment.accessToken)
    for (const account of listed) {
      const balance = await client.balances(enrollment.accessToken, account.id)
      const net = accountNetCents(account.type, balance.ledger, balance.available)
      total += net
      accounts.push({
        id: account.id,
        name: account.name,
        type: account.type,
        subtype: account.subtype,
        institution: account.institution || enrollment.institution,
        lastFour: account.lastFour,
        enrollmentId: enrollment.id,
        ledgerCents: balance.ledger === null ? null : parseTellerCents(balance.ledger),
        availableCents: balance.available === null ? null : parseTellerCents(balance.available),
        netCents: net,
      })
    }
  }
  return json(200, { configured: true, enrolled: true, environment: deps.teller.environment, totalCents: total, accounts })
}

async function projection(search: URLSearchParams, deps: FinanceDeps): Promise<ApiResponse> {
  const days = clampDays(Number(search.get('days') ?? '30'))
  const today = utcDay(new Date())
  if (!deps.teller) {
    return json(200, { configured: false, enrolled: false, days, startCents: null, points: [], recurring: [] })
  }
  const store = requireEnrollments(deps)
  const client = requireClient(deps)
  const enrollments = await store.list()
  if (enrollments.length === 0) {
    return json(200, { configured: true, enrolled: false, days, startCents: null, points: [], recurring: [] })
  }
  const flows: Flow[] = []
  let startCents = 0
  const startDate = shiftUtcDay(today, -120)
  for (const enrollment of enrollments) {
    const listed = await client.listAccounts(enrollment.accessToken)
    for (const account of listed) {
      const balance = await client.balances(enrollment.accessToken, account.id)
      startCents += accountNetCents(account.type, balance.ledger, balance.available)
      const txns = await client.transactions(enrollment.accessToken, account.id, startDate)
      for (const txn of txns) {
        if (txn.status === 'pending') continue
        const cents = flowCents(account.type, txn.amount)
        const merchant = normalizeMerchant(txn.description)
        if (cents === null || !merchant) continue
        flows.push({ merchant, date: txn.date, cents, accountType: account.type })
      }
    }
  }
  const hub = await deps.readHub()
  const recurring = detectRecurring(flows, today)
  const points = projectBalances({ startCents, today, days, recurring, payouts: hub.payouts })
  return json(200, {
    configured: true,
    enrolled: true,
    days,
    startCents,
    points,
    recurring,
    note: 'Starts at today’s balance. Each later day adds detected income and expected payouts, and subtracts detected bills. A payday payout within three days of detected income is counted once.',
  })
}

function requireTeller(deps: FinanceDeps): TellerConfig {
  if (!deps.teller) throw new HubError(503, 'Teller is not configured.')
  return deps.teller
}

function requireClient(deps: FinanceDeps): TellerClient {
  if (!deps.tellerClient) throw new HubError(503, 'Teller is not configured.')
  return deps.tellerClient
}

function requireEnrollments(deps: FinanceDeps): EnrollmentStore {
  if (!deps.enrollments) throw new HubError(500, 'BLOB_READ_WRITE_TOKEN is not configured.')
  return deps.enrollments
}

function bodyRecord(body: unknown): Record<string, unknown> {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HubError(400, 'Body must be a JSON object.')
  return body as Record<string, unknown>
}

function json(status: number, body: unknown): ApiResponse {
  return { status, body, headers: { ...CORS } }
}
