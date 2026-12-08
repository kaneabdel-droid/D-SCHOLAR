import crypto from 'crypto'
import { NextResponse, type NextRequest } from 'next/server'
import { getSharedAdminUser, getLocalUser } from '@/utils/supabase/admin-identity'
import { isAdminEmail } from '@/lib/admin/auth'
import { createAdminClient } from '@/utils/supabase/admin'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type LocalTier = 'elementaire' | 'secondaire' | 'complet' | 'superieur'
type LocalPay = 'full' | 'tranche_1' | 'subscription' | 'suspended'

const TIER_PRICES: Record<LocalTier, number> = {
  elementaire: 320000,
  secondaire: 500000,
  complet: 720000,
  superieur: 800000,
}

let cachedKey: crypto.KeyObject | null = null
let cachedRaw: string | null = null

function b64u(buf: Buffer): string {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function getPrivateKey(): crypto.KeyObject {
  const raw = process.env.DSCHOLAR_LICENSE_PRIVATE_KEY_JWK?.trim()
  if (!raw) throw new Error('Variable DSCHOLAR_LICENSE_PRIVATE_KEY_JWK manquante sur Vercel.')
  if (cachedKey && cachedRaw === raw) return cachedKey
  cachedKey = crypto.createPrivateKey({ key: JSON.parse(raw), format: 'jwk' })
  cachedRaw = raw
  return cachedKey
}

export async function POST(request: NextRequest) {
  try {
    const [sharedUser, localUser] = await Promise.all([getSharedAdminUser(), getLocalUser()])
    if (!isAdminEmail(sharedUser?.email) && !isAdminEmail(localUser?.email)) {
      return NextResponse.json({ error: 'Non autorisé — veuillez vous reconnecter sur /admin/login.' }, { status: 401 })
    }

    const body = await request.json().catch(() => null)
    if (!body || typeof body !== 'object') return NextResponse.json({ error: 'Requête JSON invalide.' }, { status: 400 })

    if (body.kind === 'update') {
      const version = String(body.version || '').trim()
      if (!version) return NextResponse.json({ error: 'Version requise (ex: 1.1.0).' }, { status: 400 })
      const payload = { type: 'update', v: version, notes: String(body.notes || '').trim() || `MAJ D-SCHOLAR Local v${version}`, url: null, iat: new Date().toISOString().slice(0, 10) }
      const p64 = b64u(Buffer.from(JSON.stringify(payload), 'utf8'))
      const sig = crypto.sign('sha256', Buffer.from(p64, 'utf8'), { key: getPrivateKey(), dsaEncoding: 'ieee-p1363' })
      return NextResponse.json({ success: true, updateCode: `DSCHUPD-${p64}.${b64u(sig)}`, payload })
    }

    const schoolName = String(body.schoolName || '').trim()
    const tier = String(body.tier || 'complet') as LocalTier
    const maxDevices = Math.max(1, Math.min(500, parseInt(String(body.maxDevices || '3'), 10) || 3))
    const pay = String(body.paymentStatus || 'full') as LocalPay
    const tranche1Paid = Number(body.tranche1Paid || 0)
    const due = String(body.tranche2DueDate || '').trim() || null
    const dev = String(body.boundDeviceHash || '').trim() || null
    const existingId = String(body.licenseId || '').trim()

    if (!schoolName) return NextResponse.json({ error: "Le nom de l'établissement est obligatoire." }, { status: 400 })
    if (!(tier in TIER_PRICES)) return NextResponse.json({ error: 'Palier invalide.' }, { status: 400 })
    if ((pay === 'tranche_1' || pay === 'subscription') && !due) return NextResponse.json({ error: 'Date d’échéance 2e tranche requise.' }, { status: 400 })

    const total = TIER_PRICES[tier]
    const paid = pay === 'full' ? total : Math.min(total, Math.max(0, tranche1Paid || Math.round(total / 2)))
    const payload = {
      v: 1,
      id: existingId || `DSC-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
      gie: schoolName,
      tier,
      maxDevices,
      pay,
      total,
      paid,
      rem: pay === 'subscription' ? 0 : Math.max(0, total - paid),
      due: pay === 'tranche_1' || pay === 'subscription' ? due : null,
      dev,
      iat: new Date().toISOString().slice(0, 10),
    }
    const p64 = b64u(Buffer.from(JSON.stringify(payload), 'utf8'))
    const sig = crypto.sign('sha256', Buffer.from(p64, 'utf8'), { key: getPrivateKey(), dsaEncoding: 'ieee-p1363' })
    return NextResponse.json({ success: true, licenseKey: `DSCH-${p64}.${b64u(sig)}`, payload })
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Erreur signature.' }, { status: 500 })
  }
}


export async function GET() {
  try {
    const sharedUser = await getSharedAdminUser()
    if (!isAdminEmail(sharedUser?.email)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    const { data, error } = await createAdminClient()
      .from('souscriptions')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(50)
    if (error) return NextResponse.json({ subscriptions: [] })
    return NextResponse.json({ subscriptions: data || [] })
  } catch {
    return NextResponse.json({ subscriptions: [] })
  }
}
