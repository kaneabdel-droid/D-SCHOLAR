import { NextResponse, type NextRequest } from 'next/server'
import { readLocalDb, writeLocalDb, replaceAllTablesFromSaas, getLocalDataDir } from '@/lib/local-engine/store'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const DEFAULT_SAAS_ORIGIN = 'https://scholar.dembasolution.com'

export async function GET() {
  if (process.env.DEMBA_LOCAL_MODE !== '1') {
    return NextResponse.json({ error: 'Local mode disabled' }, { status: 404 })
  }
  const db = readLocalDb()
  const tableCounts: Record<string, number> = {}
  let totalRows = 0
  for (const [tbl, rows] of Object.entries(db.tables || {})) {
    const n = Array.isArray(rows) ? rows.length : 0
    tableCounts[tbl] = n
    totalRows += n
  }
  const activeGie = (db.tables['etablissements'] || []).find((g) => g.id === db.activeGieId)
  return NextResponse.json({
    ok: true,
    organizationName: activeGie?.nom || db.saasMeta?.organizationName || 'D-SCHOLAR Local',
    dataDir: getLocalDataDir(),
    updatedAt: db.updatedAt,
    saasMeta: db.saasMeta || null,
    totalRows,
    tableCounts,
  })
}

export async function POST(request: NextRequest) {
  if (process.env.DEMBA_LOCAL_MODE !== '1') {
    return NextResponse.json({ error: 'Local mode disabled' }, { status: 404 })
  }
  try {
    const body = await request.json()
    const action = String(body.action || 'pull')
    const saasOrigin = String(body.saasOrigin || DEFAULT_SAAS_ORIGIN).trim().replace(/\/+$/, '')

    if (action === 'backup') {
      const db = readLocalDb()
      return NextResponse.json({ ok: true, backup: db })
    }

    if (action === 'restore' && body.backup && typeof body.backup === 'object' && body.backup.tables) {
      writeLocalDb(body.backup)
      return NextResponse.json({ ok: true, restored: true })
    }

    const email = String(body.email || '').trim()
    const password = String(body.password || '')
    if (!email || !password) {
      return NextResponse.json({ ok: false, error: 'Veuillez renseigner votre email et mot de passe SaaS.' }, { status: 400 })
    }

    if (action === 'pull') {
      const res = await fetch(`${saasOrigin}/api/local-bridge`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'export', email, password }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok || !data?.ok) {
        return NextResponse.json({ ok: false, error: data?.error || `Erreur SaaS (${res.status})` }, { status: res.status || 500 })
      }
      const imported = replaceAllTablesFromSaas({
        rawTables: data.rawTables || {},
        tenantId: data.tenantId,
        organizationName: data.organizationName,
        userEmail: data.userEmail || email,
        userId: data.userId,
      })
      return NextResponse.json({
        ok: true,
        organizationName: data.organizationName,
        totalRows: imported.totalRows,
        tableCounts: imported.tableCounts,
      })
    }

    if (action === 'push') {
      const db = readLocalDb()
      const rawTables: Record<string, any[]> = {}
      for (const [tbl, rows] of Object.entries(db.tables || {})) {
        if (tbl === 'etablissements' || tbl === 'utilisateurs') continue
        if (Array.isArray(rows) && rows.length > 0) rawTables[tbl] = rows
      }
      const res = await fetch(`${saasOrigin}/api/local-bridge`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'import', email, password, stores: {}, rawTables }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok || !data?.ok) {
        return NextResponse.json({ ok: false, error: data?.error || `Erreur SaaS (${res.status})` }, { status: res.status || 500 })
      }
      db.saasMeta = { ...(db.saasMeta || {}), lastPushAt: new Date().toISOString() }
      writeLocalDb(db)
      const counts = (data.importedCounts || {}) as Record<string, number>
      const totalPushed = Object.values(counts).reduce((s, n) => s + Number(n || 0), 0)
      return NextResponse.json({
        ok: true,
        organizationName: data.organizationName,
        totalPushed,
        importedCounts: counts,
      })
    }

    return NextResponse.json({ ok: false, error: 'Action inconnue' }, { status: 400 })
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Erreur réseau vers le SaaS' },
      { status: 500 }
    )
  }
}

