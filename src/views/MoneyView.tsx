import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { QuietInput, TextButton } from '../components/bits.tsx'
import { dollarsToCents, formatCents, projectBalances, type ProjectionPoint, type Recurring } from '../finance.ts'
import { useGoals } from '../goals.tsx'
import type { Payout, PayoutKind, PayoutStatus } from '../model.ts'
import { Link } from '../router.tsx'
import { hrefFor } from '../routes.ts'
import { authedJson } from '../sync-client.ts'

type AccountRow = {
  id: string
  name: string
  institution: string
  type: string
  lastFour: string
  netCents: number
}

type BalanceBody = {
  configured?: boolean
  enrolled?: boolean
  totalCents?: number | null
  accounts?: AccountRow[]
  environment?: string | null
}

type ProjectionBody = {
  configured?: boolean
  points?: ProjectionPoint[]
  recurring?: Recurring[]
  note?: string
}

type PublicEnrollment = { id: string; institution: string; enrolledAt: string }

type TellerConnectEnrollment = {
  accessToken?: string
  enrollment?: { id?: string; institution?: { name?: string } }
}

type TellerConnectInstance = { open: () => void }

declare global {
  interface Window {
    TellerConnect?: {
      setup: (config: {
        applicationId: string
        environment?: string
        products?: string[]
        onSuccess?: (enrollment: TellerConnectEnrollment) => void
      }) => TellerConnectInstance
    }
  }
}

const SAMPLE_TODAY = '2026-12-07'
const SAMPLE_RECURRING: Recurring[] = [
  { merchant: 'payroll', kind: 'income', amountCents: 320_000, intervalDays: 14, nextDate: '2026-12-12', occurrences: 6 },
  { merchant: 'rent', kind: 'bill', amountCents: 180_000, intervalDays: 30, nextDate: '2026-12-20', occurrences: 4 },
  { merchant: 'netflix', kind: 'bill', amountCents: 1_599, intervalDays: 30, nextDate: '2026-12-15', occurrences: 5 },
]

export function MoneyView() {
  const sample = sampleRequested()
  useEffect(() => {
    document.title = sample ? 'Money · test data · Path' : 'Money · Path'
  }, [sample])
  if (sample) return <SampleMoney />
  return <LiveMoney />
}

function SampleMoney() {
  const [days, setDays] = useState<30 | 60 | 90>(30)
  const points = projectBalances({
    startCents: 428_000,
    today: SAMPLE_TODAY,
    days,
    recurring: SAMPLE_RECURRING,
    payouts: [
      {
        id: 'sample-brand',
        title: 'North face',
        amountCents: 75_000,
        date: '2026-12-28',
        status: 'expected',
        kind: 'brand',
        createdAt: SAMPLE_TODAY,
        source: 'app',
        updatedAt: SAMPLE_TODAY,
        updatedBy: 'app',
      },
    ],
  })
  return (
    <div data-testid="money-sample">
      <PageHead />
      <p className="mt-6 max-w-sm text-[15px] leading-relaxed text-white" data-testid="money-test-banner">
        Test data. Not from a bank.
      </p>
      <NowBlock
        totalCents={428_000}
        accounts={[
          { id: 's1', name: 'Checking', institution: 'Sandbox Bank', type: 'depository', lastFour: '4242', netCents: 350_000 },
          { id: 's2', name: 'Savings', institution: 'Sandbox Bank', type: 'depository', lastFour: '1111', netCents: 120_000 },
          { id: 's3', name: 'Card', institution: 'Sandbox Card', type: 'credit', lastFour: '9999', netCents: -42_000 },
        ]}
      />
      <ProjectedBlock days={days} onDays={setDays} points={points} recurring={SAMPLE_RECURRING} note="Sample projection from the figures above." />
      <section className="mt-16" aria-label="Timeline">
        <h2 className="text-[13px] text-[#9a9a9a]">Timeline</h2>
        <ul className="mt-6 grid gap-6">
          <li>
            <p className="text-[13px] text-[#6f6f6f]">Dec 12 · payday · detected</p>
            <p className="mt-1 text-[16px]">payroll · {formatCents(320_000)}</p>
          </li>
          <li>
            <p className="text-[13px] text-[#6f6f6f]">Dec 28 · brand · expected</p>
            <p className="mt-1 text-[16px]">North face · {formatCents(75_000)}</p>
          </li>
        </ul>
      </section>
    </div>
  )
}

function LiveMoney() {
  const { syncSettings, payouts, savePayout, deletePayout } = useGoals()
  const [config, setConfig] = useState<{ configured: boolean; environment: string | null; applicationId: string | null } | null>(null)
  const [balances, setBalances] = useState<BalanceBody | null>(null)
  const [projection, setProjection] = useState<ProjectionBody | null>(null)
  const [enrollments, setEnrollments] = useState<PublicEnrollment[]>([])
  const [days, setDays] = useState<30 | 60 | 90>(30)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    if (!syncSettings.token) return
    try {
      const [configRes, balanceRes, projectionRes, enrollmentRes] = await Promise.all([
        authedJson(syncSettings, '/api/finance/config'),
        authedJson(syncSettings, '/api/finance/balances'),
        authedJson(syncSettings, `/api/finance/projection?days=${days}`),
        authedJson(syncSettings, '/api/finance/enrollments'),
      ])
      if (configRes.status === 401 || balanceRes.status === 401) {
        setError('That token was refused.')
        return
      }
      setError(null)
      setConfig(readConfig(configRes.body))
      setBalances(balanceRes.status === 200 ? (balanceRes.body as BalanceBody) : null)
      setProjection(projectionRes.status === 200 ? (projectionRes.body as ProjectionBody) : null)
      setEnrollments(readEnrollments(enrollmentRes.body))
    } catch {
      setError('Couldn’t reach Path.')
    }
  }, [syncSettings, days])

  useEffect(() => {
    if (!syncSettings.token) return
    // oxlint-disable-next-line react/set-state-in-effect -- fetch Teller state, then record it
    void load()
  }, [load, syncSettings.token])

  async function connect() {
    if (!config?.applicationId || !config.environment) return
    setBusy(true)
    setError(null)
    try {
      await loadTellerScript()
      const connectApi = window.TellerConnect
      if (!connectApi) throw new Error('Couldn’t load Teller.')
      const session = connectApi.setup({
        applicationId: config.applicationId,
        environment: config.environment,
        products: ['balance', 'transactions'],
        onSuccess: (enrollment) => {
          void (async () => {
            const accessToken = enrollment.accessToken ?? ''
            const enrollmentId = enrollment.enrollment?.id ?? ''
            const institution = enrollment.enrollment?.institution?.name ?? ''
            const saved = await authedJson(syncSettings, '/api/finance/enrollments', {
              method: 'POST',
              body: { accessToken, enrollmentId, institution },
            })
            if (saved.status !== 200) {
              setError(messageOf(saved.body, 'Couldn’t save that bank.'))
              setBusy(false)
              return
            }
            setBusy(false)
            await load()
          })()
        },
      })
      session.open()
      setBusy(false)
    } catch (caught) {
      setBusy(false)
      setError(caught instanceof Error ? caught.message : 'Couldn’t open Teller.')
    }
  }

  async function disconnect(id: string) {
    const result = await authedJson(syncSettings, `/api/finance/enrollments?id=${encodeURIComponent(id)}`, { method: 'DELETE' })
    if (result.status !== 200) {
      setError(messageOf(result.body, 'Couldn’t disconnect that bank.'))
      return
    }
    await load()
  }

  const configured = config?.configured === true
  const enrolled = balances?.enrolled === true

  return (
    <div data-testid="money-view">
      <PageHead />
      {!syncSettings.token ? (
        <p className="mt-12 text-[15px] leading-relaxed text-[#9a9a9a]" data-testid="money-disconnected">
          Not connected. Paste the Path token in Sync. Bank access stays on the server.
        </p>
      ) : config === null && !error ? (
        <p className="mt-12 text-[15px] text-[#6f6f6f]">Loading</p>
      ) : !configured ? (
        <div className="mt-12 max-w-sm" data-testid="money-disconnected">
          <p className="text-[15px] leading-relaxed text-white">Not connected.</p>
          <p className="mt-3 text-[15px] leading-relaxed text-[#9a9a9a]">
            Teller is not set up on the server yet. Balances stay blank until TELLER_APP_ID and TELLER_ENV are set.
            Development and production also need TELLER_CERT and TELLER_KEY.
          </p>
        </div>
      ) : (
        <>
          <div className="mt-8 flex flex-wrap gap-5">
            <TextButton type="button" onClick={() => void connect()} disabled={busy}>
              Connect bank
            </TextButton>
            <TextButton type="button" onClick={() => void load()}>
              Refresh
            </TextButton>
          </div>
          {config?.environment === 'sandbox' ? (
            <p className="mt-3 text-[13px] text-[#6f6f6f]">Sandbox. These are Teller’s test accounts, not a live bank.</p>
          ) : null}
          {enrollments.length > 0 ? (
            <ul className="mt-6 grid gap-3">
              {enrollments.map((item) => (
                <li key={item.id} className="flex flex-wrap items-baseline gap-x-5">
                  <span className="text-[15px]">{item.institution || 'Bank'}</span>
                  <TextButton type="button" onClick={() => void disconnect(item.id)}>
                    Disconnect
                  </TextButton>
                </li>
              ))}
            </ul>
          ) : null}
          {enrolled ? (
            <NowBlock totalCents={balances?.totalCents ?? 0} accounts={balances?.accounts ?? []} />
          ) : (
            <p className="mt-12 text-[15px] text-[#9a9a9a]">No bank connected. Connect one to see balances. Nothing here is invented.</p>
          )}
          <ProjectedBlock
            days={days}
            onDays={setDays}
            points={enrolled ? (projection?.points ?? []) : []}
            recurring={enrolled ? (projection?.recurring ?? []) : []}
            note={enrolled ? projection?.note : undefined}
          />
          <Timeline payouts={payouts} recurring={enrolled ? (projection?.recurring ?? []) : []} onSave={savePayout} onDelete={deletePayout} />
        </>
      )}
      {error ? (
        <p role="alert" className="mt-8 text-[14px] text-white">
          {error}
        </p>
      ) : null}
    </div>
  )
}

function PageHead() {
  return (
    <>
      <Link href={hrefFor({ name: 'now' })} className="text-[14px] text-[#9a9a9a] hover:text-white">
        Now
      </Link>
      <h1 className="mt-8 text-[1.75rem] font-medium tracking-[-0.03em]">Money</h1>
    </>
  )
}

function NowBlock({ totalCents, accounts }: { totalCents: number; accounts: AccountRow[] }) {
  return (
    <section className="mt-14" aria-label="Now">
      <h2 className="text-[13px] text-[#9a9a9a]">Now</h2>
      <p className="mt-4 text-[1.75rem] font-medium tracking-[-0.03em] tabular-nums">{formatCents(totalCents)}</p>
      <p className="mt-2 text-[13px] text-[#6f6f6f]">Cash minus card balances.</p>
      <ul className="mt-8 grid gap-5">
        {accounts.map((account) => (
          <li key={account.id} className="flex items-baseline justify-between gap-6">
            <div>
              <p className="text-[16px]">{account.name}</p>
              <p className="mt-1 text-[12px] text-[#6f6f6f]">
                {account.institution}
                {account.lastFour ? ` · ${account.lastFour}` : ''}
                {account.type === 'credit' ? ' · card' : ''}
              </p>
            </div>
            <p className="text-[16px] tabular-nums">{formatCents(account.netCents)}</p>
          </li>
        ))}
      </ul>
    </section>
  )
}

function ProjectedBlock({
  days,
  onDays,
  points,
  recurring,
  note,
}: {
  days: 30 | 60 | 90
  onDays: (days: 30 | 60 | 90) => void
  points: ProjectionPoint[]
  recurring: Recurring[]
  note?: string
}) {
  return (
    <section className="mt-16" aria-label="Projected">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h2 className="text-[13px] text-[#9a9a9a]">Projected</h2>
        <div className="flex gap-4" role="group" aria-label="Horizon">
          {([30, 60, 90] as const).map((value) => (
            <TextButton key={value} type="button" aria-pressed={days === value} onClick={() => onDays(value)}>
              {value}
            </TextButton>
          ))}
        </div>
      </div>
      {points.length === 0 ? <p className="mt-6 text-[15px] text-[#6f6f6f]">No projection yet.</p> : <BalanceChart points={points} />}
      {note ? <p className="mt-4 max-w-sm text-[13px] leading-relaxed text-[#6f6f6f]">{note}</p> : null}
      {recurring.length > 0 ? (
        <ul className="mt-6 grid gap-2">
          {recurring.map((item) => (
            <li key={`${item.kind}:${item.merchant}`} className="text-[14px] text-[#9a9a9a]">
              {item.merchant} · {item.kind === 'bill' ? '−' : '+'}
              {formatCents(item.amountCents)} · every {item.intervalDays} days · next {item.nextDate}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  )
}

function Timeline({
  payouts,
  recurring,
  onSave,
  onDelete,
}: {
  payouts: Payout[]
  recurring: Recurring[]
  onSave: (input: { id?: string; title: string; amountCents: number; date: string; status: PayoutStatus; kind: PayoutKind }) => void
  onDelete: (id: string) => void
}) {
  const income = recurring.filter((item) => item.kind === 'income')
  const ordered = [...payouts].sort((left, right) => (left.date < right.date ? -1 : left.date > right.date ? 1 : 0))
  return (
    <section className="mt-16" aria-label="Timeline">
      <h2 className="text-[13px] text-[#9a9a9a]">Timeline</h2>
      <p className="mt-3 max-w-sm text-[15px] text-[#6f6f6f]">Paydays and brand-deal payouts. Add them here, or from the API.</p>
      {income.length === 0 && ordered.length === 0 ? <p className="mt-6 text-[15px] text-[#6f6f6f]">Nothing scheduled.</p> : null}
      <ul className="mt-6 grid gap-6">
        {income.map((item) => (
          <li key={item.merchant}>
            <p className="text-[13px] text-[#6f6f6f]">{item.nextDate} · payday · detected</p>
            <p className="mt-1 text-[16px]">
              {item.merchant} · {formatCents(item.amountCents)}
            </p>
          </li>
        ))}
        {ordered.map((payout) => (
          <li key={payout.id}>
            <p className="text-[13px] text-[#6f6f6f]">
              {payout.date} · {payout.kind} · {payout.status}
            </p>
            <p className="mt-1 text-[16px]">
              {payout.title} · {formatCents(payout.amountCents)}
            </p>
            <div className="flex gap-5">
              <TextButton
                type="button"
                onClick={() =>
                  onSave({
                    id: payout.id,
                    title: payout.title,
                    amountCents: payout.amountCents,
                    date: payout.date,
                    status: payout.status === 'expected' ? 'received' : 'expected',
                    kind: payout.kind,
                  })
                }
              >
                Mark {payout.status === 'expected' ? 'received' : 'expected'}
              </TextButton>
              <TextButton type="button" onClick={() => onDelete(payout.id)}>
                Delete
              </TextButton>
            </div>
          </li>
        ))}
      </ul>
      <PayoutForm onSave={onSave} />
    </section>
  )
}

function PayoutForm({
  onSave,
}: {
  onSave: (input: { title: string; amountCents: number; date: string; status: PayoutStatus; kind: PayoutKind }) => void
}) {
  const [title, setTitle] = useState('')
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState('')
  const [kind, setKind] = useState<PayoutKind>('brand')
  const [status, setStatus] = useState<PayoutStatus>('expected')
  const [formError, setFormError] = useState<string | null>(null)

  function submit(event: FormEvent) {
    event.preventDefault()
    const cents = dollarsToCents(amount)
    if (!title.trim() || cents === null || cents < 1 || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      setFormError('Need a name, an amount, and a YYYY-MM-DD date.')
      return
    }
    onSave({ title: title.trim(), amountCents: cents, date, status, kind })
    setTitle('')
    setAmount('')
    setDate('')
    setFormError(null)
  }

  return (
    <form onSubmit={submit} className="mt-10 grid max-w-sm gap-4">
      <QuietInput value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Name" aria-label="Payout name" />
      <QuietInput value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="Amount" aria-label="Payout amount" inputMode="decimal" />
      <QuietInput value={date} onChange={(event) => setDate(event.target.value)} placeholder="YYYY-MM-DD" aria-label="Payout date" />
      <div className="flex flex-wrap gap-4" role="group" aria-label="Kind">
        {(['payday', 'brand', 'other'] as const).map((value) => (
          <TextButton key={value} type="button" aria-pressed={kind === value} onClick={() => setKind(value)}>
            {value}
          </TextButton>
        ))}
      </div>
      <div className="flex gap-4" role="group" aria-label="Status">
        {(['expected', 'received'] as const).map((value) => (
          <TextButton key={value} type="button" aria-pressed={status === value} onClick={() => setStatus(value)}>
            {value}
          </TextButton>
        ))}
      </div>
      <TextButton type="submit">Add payout</TextButton>
      {formError ? <p className="text-[13px] text-white">{formError}</p> : null}
    </form>
  )
}

function BalanceChart({ points }: { points: ProjectionPoint[] }) {
  const width = 640
  const height = 160
  const pad = 8
  const values = points.map((point) => point.balanceCents)
  const min = Math.min(...values)
  const max = Math.max(...values)
  const span = max - min || 1
  const coords = points.map((point, index) => {
    const x = pad + (index / Math.max(points.length - 1, 1)) * (width - pad * 2)
    const y = pad + (1 - (point.balanceCents - min) / span) * (height - pad * 2)
    return `${x.toFixed(2)},${y.toFixed(2)}`
  })
  const last = points[points.length - 1]
  return (
    <figure className="mt-6">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={last ? `Projected ${formatCents(last.balanceCents)} on ${last.date}` : 'Projection'}
        className="h-40 w-full"
      >
        <polyline fill="none" stroke="#ffffff" strokeWidth="1.5" points={coords.join(' ')} />
      </svg>
      <figcaption className="mt-2 flex justify-between text-[12px] text-[#6f6f6f] tabular-nums">
        <span>{points[0]?.date}</span>
        <span>
          {formatCents(min)} – {formatCents(max)}
        </span>
        <span>{last?.date}</span>
      </figcaption>
    </figure>
  )
}

function sampleRequested(): boolean {
  const hash = window.location.hash
  const query = hash.includes('?') ? hash.slice(hash.indexOf('?') + 1) : ''
  return new URLSearchParams(query).get('sample') === '1'
}

function loadTellerScript(): Promise<void> {
  if (window.TellerConnect) return Promise.resolve()
  return new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = 'https://cdn.teller.io/connect/connect.js'
    script.async = true
    script.onload = () => resolve()
    script.onerror = () => reject(new Error('Couldn’t load Teller.'))
    document.head.append(script)
  })
}

function readConfig(body: unknown): { configured: boolean; environment: string | null; applicationId: string | null } {
  if (!body || typeof body !== 'object') return { configured: false, environment: null, applicationId: null }
  const record = body as Record<string, unknown>
  return {
    configured: record.configured === true,
    environment: typeof record.environment === 'string' ? record.environment : null,
    applicationId: typeof record.applicationId === 'string' ? record.applicationId : null,
  }
}

function readEnrollments(body: unknown): PublicEnrollment[] {
  if (!body || typeof body !== 'object' || !Array.isArray((body as { enrollments?: unknown }).enrollments)) return []
  return (body as { enrollments: unknown[] }).enrollments.flatMap((item) => {
    if (!item || typeof item !== 'object') return []
    const record = item as Record<string, unknown>
    if (typeof record.id !== 'string') return []
    return [{ id: record.id, institution: typeof record.institution === 'string' ? record.institution : '', enrolledAt: '' }]
  })
}

function messageOf(body: unknown, fallback: string): string {
  if (body && typeof body === 'object' && typeof (body as { error?: unknown }).error === 'string') return (body as { error: string }).error
  return fallback
}
