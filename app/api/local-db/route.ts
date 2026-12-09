import { NextResponse, type NextRequest } from 'next/server'
import { createLocalSupabaseServerClient } from '@/lib/local-engine/query-engine'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const ALLOWED_OPS = new Set([
  'select', 'insert', 'update', 'upsert', 'delete',
  'eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'like', 'ilike', 'is', 'in',
  'contains', 'match', 'filter', 'not', 'or', 'order', 'limit', 'range',
  'single', 'maybeSingle',
])

export async function POST(request: NextRequest) {
  if (process.env.DEMBA_LOCAL_MODE !== '1') {
    return NextResponse.json({ error: 'Local mode disabled' }, { status: 404 })
  }

  try {
    const body = await request.json()
    const sb = createLocalSupabaseServerClient()

    if (body.kind === 'auth') {
      if (body.method === 'getSession') {
        return NextResponse.json(await sb.auth.getSession())
      }
      return NextResponse.json(await sb.auth.getUser())
    }

    if (body.kind === 'rpc') {
      return NextResponse.json(await sb.rpc(String(body.fnName || ''), body.params || {}))
    }

    if (body.kind === 'query' && typeof body.table === 'string') {
      let q: any = sb.from(body.table)
      for (const op of Array.isArray(body.ops) ? body.ops : []) {
        if (op && ALLOWED_OPS.has(op.method) && typeof q[op.method] === 'function') {
          q = q[op.method](...(Array.isArray(op.args) ? op.args : []))
        }
      }
      const res = await q
      return NextResponse.json(res)
    }

    return NextResponse.json({ data: null, error: { message: 'Invalid request' } }, { status: 400 })
  } catch (err) {
    return NextResponse.json(
      { data: null, error: { message: err instanceof Error ? err.message : 'Local DB error' } },
      { status: 500 }
    )
  }
}

