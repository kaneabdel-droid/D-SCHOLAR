import crypto from 'crypto'
import { NextResponse, type NextRequest } from 'next/server'
import { createAdminClient } from '@/utils/supabase/admin'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type LocalTier = 'elementaire' | 'secondaire' | 'complet' | 'superieur'
type LocalFormule = 'unlimited_full' | 'unlimited_tranche1' | 'annual' | 'annual_10m'
type LocalMethod = 'maketou' | 'caisse'

const LOCAL_PRICES: Record<LocalTier, Record<LocalFormule, number>> = {
  elementaire: { unlimited_full: 320000, unlimited_tranche1: 160000, annual: 80000, annual_10m: 8000 },
  secondaire: { unlimited_full: 500000, unlimited_tranche1: 250000, annual: 125000, annual_10m: 12500 },
  complet: { unlimited_full: 720000, unlimited_tranche1: 360000, annual: 180000, annual_10m: 18000 },
  superieur: { unlimited_full: 800000, unlimited_tranche1: 400000, annual: 200000, annual_10m: 20000 },
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null)
    if (!body || typeof body !== 'object') return NextResponse.json({ ok: false, error: 'Requête JSON invalide.' }, { status: 400 })

    const plan = String(body.plan || 'complet') as LocalTier
    const formule = String(body.formule || 'unlimited_full') as LocalFormule
    const method = String(body.method || 'maketou') as LocalMethod
    const schoolName = String(body.schoolName || '').trim()
    const email = String(body.email || '').trim()
    const phoneLocal = String(body.phoneLocal || '').trim()
    const maxDevices = Math.max(1, Math.min(500, parseInt(String(body.maxDevices || '3'), 10) || 3))

    if (!(plan in LOCAL_PRICES)) return NextResponse.json({ ok: false, error: 'Palier invalide.' }, { status: 400 })
    if (!['unlimited_full', 'unlimited_tranche1', 'annual', 'annual_10m'].includes(formule)) return NextResponse.json({ ok: false, error: 'Formule invalide.' }, { status: 400 })
    if (!['maketou', 'caisse'].includes(method)) return NextResponse.json({ ok: false, error: 'Moyen de paiement invalide.' }, { status: 400 })
    if (!schoolName) return NextResponse.json({ ok: false, error: "Veuillez indiquer le nom de l'établissement." }, { status: 400 })
    if (!email || !email.includes('@')) return NextResponse.json({ ok: false, error: 'Adresse e-mail invalide.' }, { status: 400 })
    if (!phoneLocal) return NextResponse.json({ ok: false, error: 'Veuillez renseigner votre numéro de téléphone.' }, { status: 400 })

    const montant = LOCAL_PRICES[plan][formule]
    const reference = `DSCLOC-${crypto.randomBytes(4).toString('hex').toUpperCase()}`

    if (method === 'caisse') {
      return NextResponse.json({ ok: true, caisse: true, reference, montant, plan, formule, schoolName, maxDevices })
    }

    const maketouApiKey = process.env.MAKETOU_API_KEY
    const maketouApiUrl = process.env.MAKETOU_API_URL || 'https://api.maketou.net'
    if (!maketouApiKey) {
      return NextResponse.json({ ok: false, error: 'Maketou non configuré sur ce serveur. Utilisez Paiement direct caisse.' }, { status: 400 })
    }

    let maketouProductId: string | null = null
    try {
      const { data: produit } = await createAdminClient().from('maketou_produits').select('product_id').eq('montant', montant).maybeSingle()
      maketouProductId = produit?.product_id || null
    } catch { /* ignore */ }
    maketouProductId = maketouProductId || process.env.MAKETOU_PRODUCT_ID || null

    if (!maketouProductId) {
      return NextResponse.json(
        { ok: false, error: `Aucun produit Maketou configuré pour ${montant.toLocaleString('fr-FR')} FCFA. Choisissez Paiement direct caisse ou configurez ce montant sur Maketou.` },
        { status: 400 }
      )
    }

    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://scholar.dembasolution.com'
    const res = await fetch(`${maketouApiUrl}/api/v1/stores/cart/checkout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${maketouApiKey}`, Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        productDocumentId: maketouProductId,
        email,
        firstName: schoolName,
        lastName: 'D-Scholar',
        phone: phoneLocal,
        redirectURL: `${siteUrl}/tarifs?local_ref=${encodeURIComponent(reference)}`,
        meta: { paymentId: reference },
      }),
      signal: AbortSignal.timeout(15000),
    })
    const parsed = await res.json().catch(() => null)
    if (!res.ok || !parsed?.redirectUrl) {
      return NextResponse.json({ ok: false, error: parsed?.message || `Maketou a répondu ${res.status}` }, { status: 400 })
    }

    return NextResponse.json({ ok: true, checkoutUrl: parsed.redirectUrl, reference })
  } catch (err) {
    return NextResponse.json({ ok: false, error: err instanceof Error ? err.message : 'Erreur serveur.' }, { status: 500 })
  }
}

