'use client'

import { useState, useEffect } from 'react'
import { KeyRound, Copy, Check, ShieldAlert, ShieldCheck, RefreshCw, Laptop, AlertTriangle } from 'lucide-react'

type LocalTier = 'elementaire' | 'secondaire' | 'complet' | 'superieur'
type LocalPay = 'full' | 'tranche_1' | 'subscription' | 'suspended'

const TIER_PRICES: Record<LocalTier, number> = {
  elementaire: 320000,
  secondaire: 500000,
  complet: 720000,
  superieur: 800000,
}

export default function LicencesClient({ hasSigningKey = true }: { hasSigningKey?: boolean }) {
  const [tier, setTier] = useState<LocalTier>('complet')
  const [paymentStatus, setPaymentStatus] = useState<LocalPay>('full')
  const [maxDevices, setMaxDevices] = useState<number>(3)
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState<{ licenseKey: string; payload: any } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [saasSubscriptions, setSaasSubscriptions] = useState<any[]>([])
  const [history, setHistory] = useState<{ id: string; org: string; tier: string; pay: string; maxDevices: number; due: string | null; key: string; at: string }[]>([])

  useEffect(() => {
    fetch('/api/admin/licences', { credentials: 'same-origin' }).then((r) => r.json()).then((d) => { if (Array.isArray(d?.subscriptions)) setSaasSubscriptions(d.subscriptions) }).catch(() => {})
    try {
      const raw = window.localStorage.getItem('demba_lic_history_d-scholar')
      if (raw) setHistory(JSON.parse(raw))
    } catch {}
  }, [])

  const [updLoading, setUpdLoading] = useState(false)
  const [updCode, setUpdCode] = useState<string | null>(null)
  const [updError, setUpdError] = useState<string | null>(null)
  const [updCopied, setUpdCopied] = useState(false)

  const totalPrice = TIER_PRICES[tier]
  const defaultTranche = Math.round(totalPrice / 2)
  const defaultDueDate = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)

  async function postApi(payload: Record<string, unknown>) {
    const res = await fetch('/api/admin/licences', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
    const data = await res.json().catch(() => null)
    if (!res.ok) return { error: data?.error || `Erreur serveur (${res.status}).` }
    return data
  }

  async function handleGenerate(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setLoading(true); setError(null); setResult(null)
    try {
      const fd = new FormData(e.currentTarget)
      const res = await postApi({
        kind: 'license',
        schoolName: fd.get('schoolName'),
        tier,
        maxDevices,
        paymentStatus,
        tranche1Paid: fd.get('tranche1Paid'),
        tranche2DueDate: fd.get('tranche2DueDate'),
        boundDeviceHash: fd.get('boundDeviceHash'),
        licenseId: fd.get('licenseId'),
      })
      if (res?.error) setError(res.error)
      else if (res?.licenseKey) {
        setResult({ licenseKey: res.licenseKey, payload: res.payload })
        const entry = { id: res.payload.id, org: res.payload.gie, tier: res.payload.tier, pay: res.payload.pay, maxDevices: res.payload.maxDevices, due: res.payload.due, key: res.licenseKey, at: new Date().toISOString().slice(0, 10) }
        setHistory((prev) => {
          const next = [entry, ...prev].slice(0, 50)
          try { window.localStorage.setItem('demba_lic_history_d-scholar', JSON.stringify(next)) } catch {}
          return next
        })
      }
    } finally { setLoading(false) }
  }

  async function handleGenerateUpdate(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setUpdLoading(true); setUpdError(null); setUpdCode(null)
    try {
      const fd = new FormData(e.currentTarget)
      const res = await postApi({ kind: 'update', version: fd.get('version'), notes: fd.get('notes') })
      if (res?.error) setUpdError(res.error)
      else if (res?.updateCode) setUpdCode(res.updateCode)
    } finally { setUpdLoading(false) }
  }

  async function copyText(text: string, isUpdate = false) {
    await navigator.clipboard.writeText(text)
    if (isUpdate) { setUpdCopied(true); setTimeout(() => setUpdCopied(false), 2000) }
    else { setCopied(true); setTimeout(() => setCopied(false), 2000) }
  }

  const inputClass = 'mt-1 block w-full rounded-lg border border-surface-border bg-background px-3 py-2 text-sm text-foreground'

  return (
    <div className="space-y-8 max-w-5xl">
      <div>
        <h1 className="text-2xl font-bold font-heading flex items-center gap-2">
          <KeyRound className="h-6 w-6 text-primary" /> Licences Locales D-SCHOLAR (ECDSA P-256)
        </h1>
        <p className="mt-1 text-sm text-foreground-muted">Émettez des clés signées `DSCH-...` (nombre de postes libre, intégral ou 2 tranches avec suspension).</p>
      </div>

      {!hasSigningKey && (
        <div className="rounded-xl border border-warning/40 bg-warning/10 p-4 flex items-start gap-3 text-sm">
          <AlertTriangle className="h-5 w-5 text-warning shrink-0 mt-0.5" />
          <p>Ajoutez <code className="font-mono font-bold">DSCHOLAR_LICENSE_PRIVATE_KEY_JWK</code> dans Vercel → Settings → Environment Variables puis redéployez.</p>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        <form onSubmit={handleGenerate} className="lg:col-span-3 rounded-xl border border-surface-border bg-surface p-6 space-y-4">
          <h2 className="text-base font-semibold">Émettre ou mettre à jour une clé D-SCHOLAR Local</h2>
          <div>
            <label htmlFor="schoolName" className="block text-sm font-medium">Nom de l&apos;établissement *</label>
            <input id="schoolName" name="schoolName" required placeholder="Ex: Groupe Scolaire Excellence" className={inputClass} />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="tier" className="block text-sm font-medium">Palier</label>
              <select id="tier" value={tier} onChange={(e) => setTier(e.target.value as LocalTier)} className={inputClass}>
                <option value="elementaire">Élémentaire — 320 000 FCFA</option>
                <option value="secondaire">Secondaire — 500 000 FCFA</option>
                <option value="complet">Complet — 720 000 FCFA</option>
                <option value="superieur">Supérieur — 800 000 FCFA</option>
              </select>
            </div>
            <div>
              <label htmlFor="maxDevices" className="block text-sm font-medium flex items-center gap-1.5"><Laptop className="h-4 w-4 text-primary" /> Nombre de postes *</label>
              <input id="maxDevices" type="number" min={1} max={500} required value={maxDevices} onChange={(e) => setMaxDevices(Math.max(1, Number(e.target.value) || 1))} className={inputClass} />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="paymentStatus" className="block text-sm font-medium">Statut paiement</label>
              <select id="paymentStatus" value={paymentStatus} onChange={(e) => setPaymentStatus(e.target.value as LocalPay)} className={inputClass}>
                <option value="full">Intégral (Illimitée définitive)</option>
                <option value="tranche_1">1re tranche réglée</option>
                <option value="suspended">Suspension</option>
              </select>
            </div>
            <div>
              <label htmlFor="licenseId" className="block text-sm font-medium">ID Licence existant (optionnel)</label>
              <input id="licenseId" name="licenseId" placeholder="Ex: DSC-A1B2C3D4" className={inputClass} />
            </div>
          </div>
          {(paymentStatus === 'tranche_1' || paymentStatus === 'subscription') && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 rounded-lg border border-warning/40 bg-warning/10 p-4">
              <div><label className="block text-xs font-semibold">1re tranche (FCFA)</label><input name="tranche1Paid" type="number" defaultValue={defaultTranche} className={inputClass} /></div>
              <div><label className="block text-xs font-semibold">Échéance 2e tranche</label><input name="tranche2DueDate" type="date" required defaultValue={defaultDueDate} className={inputClass} /></div>
            </div>
          )}
          <div>
            <label htmlFor="boundDeviceHash" className="block text-sm font-medium">Empreinte appareil (optionnel)</label>
            <input id="boundDeviceHash" name="boundDeviceHash" placeholder="Laissez vide pour liaison auto" className={inputClass} />
          </div>
          {error && <p className="rounded-lg bg-danger/10 p-3 text-sm text-danger">{error}</p>}
          <button type="submit" disabled={loading} className="w-full rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">
            {loading ? 'Signature cryptographique...' : 'Générer la clé signée'}
          </button>
        </form>

        <div className="lg:col-span-2 rounded-xl border border-surface-border bg-surface p-6">
          <h2 className="text-base font-semibold mb-3">Clé générée</h2>
          {result ? (
            <div className="space-y-4">
              <div className="rounded-lg p-3 text-xs font-medium bg-success/10 text-success border border-success/30 flex items-center gap-2">
                {result.payload.pay === 'full' ? <ShieldCheck className="h-4 w-4 shrink-0" /> : <ShieldAlert className="h-4 w-4 shrink-0" />}
                <span>{result.payload.tier.toUpperCase()} — {result.payload.maxDevices} poste(s)</span>
              </div>
              <textarea readOnly rows={5} value={result.licenseKey} className="w-full rounded-lg border border-surface-border bg-background p-3 font-mono text-xs break-all" />
              <button type="button" onClick={() => copyText(result.licenseKey)} className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-foreground text-background px-4 py-2 text-sm font-semibold">
                {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />} {copied ? 'Clé copiée !' : 'Copier la clé'}
              </button>
            </div>
          ) : (
            <p className="text-sm text-foreground-muted italic">Remplissez le formulaire pour générer une clé D-SCHOLAR Local.</p>
          )}
        </div>
      </div>

      <div className="rounded-xl border border-surface-border bg-surface p-6">
        <h2 className="text-base font-semibold flex items-center gap-2 mb-4"><RefreshCw className="h-5 w-5 text-primary" /> Code de Mise à Jour (`DSCHUPD-...`)</h2>
        <form onSubmit={handleGenerateUpdate} className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
          <div><label className="block text-xs font-medium">Version *</label><input name="version" required placeholder="1.2.0" className={inputClass} /></div>
          <div><label className="block text-xs font-medium">Notes</label><input name="notes" placeholder="Améliorations bulletins..." className={inputClass} /></div>
          <button type="submit" disabled={updLoading} className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white">{updLoading ? '...' : 'Générer code MAJ'}</button>
        </form>
        {updError && <p className="mt-3 text-sm text-danger">{updError}</p>}
        {updCode && (
          <div className="mt-4 flex gap-2">
            <input readOnly value={updCode} className="flex-1 rounded-lg border border-surface-border bg-background px-3 py-2 font-mono text-xs" />
            <button type="button" onClick={() => copyText(updCode, true)} className="rounded-lg border border-surface-border px-3 py-2 text-xs font-semibold">{updCopied ? 'Copié' : 'Copier'}</button>
          </div>
        )}
      </div>

      {history.length > 0 && (
        <div className="rounded-xl border border-surface-border bg-surface p-6 space-y-3">
          <h2 className="font-semibold text-base">Historique des licences émises ({history.length})</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="text-foreground-muted border-b border-surface-border">
                <tr>
                  <th className="text-left py-2">ID</th>
                  <th className="text-left py-2">Organisation</th>
                  <th className="text-left py-2">Palier</th>
                  <th className="text-left py-2">Type</th>
                  <th className="text-left py-2">Postes</th>
                  <th className="text-left py-2">Échéance</th>
                  <th className="text-right py-2">Action</th>
                </tr>
              </thead>
              <tbody>
                {history.map((h) => (
                  <tr key={h.id + h.at} className="border-b border-surface-border/50">
                    <td className="py-2 font-mono font-semibold">{h.id}</td>
                    <td className="py-2">{h.org}</td>
                    <td className="py-2 uppercase">{h.tier}</td>
                    <td className="py-2">{h.pay}</td>
                    <td className="py-2">{h.maxDevices}</td>
                    <td className="py-2">{h.due || 'Illimité'}</td>
                    <td className="py-2 text-right">
                      <button type="button" onClick={() => copyText(h.key)} className="text-primary font-semibold hover:underline">Copier clé</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="rounded-xl border border-surface-border bg-surface p-6 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold text-base">Abonnements SaaS &amp; Paiements enregistrés ({saasSubscriptions.length})</h2>
          <span className="text-xs text-foreground-muted">Synchronisé avec Supabase</span>
        </div>
        {saasSubscriptions.length === 0 ? (
          <p className="text-xs text-foreground-muted">Aucun abonnement enregistré pour le moment.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="text-foreground-muted border-b border-surface-border">
                <tr>
                  <th className="text-left py-2">Date</th>
                  <th className="text-left py-2">Palier / Plan</th>
                  <th className="text-left py-2">Montant</th>
                  <th className="text-left py-2">Statut</th>
                  <th className="text-left py-2">Moyen / Provider</th>
                </tr>
              </thead>
              <tbody>
                {saasSubscriptions.slice(0, 20).map((s: any, idx: number) => (
                  <tr key={String(s.id || idx)} className="border-b border-surface-border/50">
                    <td className="py-2 text-foreground-muted">{String(s.created_at || '').slice(0, 10) || '—'}</td>
                    <td className="py-2 font-semibold uppercase">{String(s.palier || s.plan || s.tier || '—')}</td>
                    <td className="py-2 font-bold">{Number(s.montant_fcfa || s.montant || s.amount || 0).toLocaleString('fr-FR')} F</td>
                    <td className="py-2">{String(s.statut || s.status || '—')}</td>
                    <td className="py-2 text-foreground-muted">{String(s.provider || s.moyen_paiement || '—')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}

