'use client'

import { useEffect, useState, useCallback } from 'react'
import { CloudDownload, CloudUpload, Database, Download, CheckCircle2, AlertTriangle, RefreshCw } from 'lucide-react'

export default function LocalSyncPage() {
  const [status, setStatus] = useState<any>(null)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [saasOrigin, setSaasOrigin] = useState('https://scholar.dembasolution.com')
  const [loading, setLoading] = useState<'pull' | 'push' | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)

  const loadStatus = useCallback(async () => {
    const res = await fetch('/api/local-sync')
    if (res.ok) {
      const data = await res.json()
      setStatus(data)
    }
  }, [])

  useEffect(() => {
    loadStatus()
  }, [loadStatus])

  const handlePull = async () => {
    setLoading('pull'); setMsg(null); setErr(null)
    try {
      const res = await fetch('/api/local-sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'pull', email, password, saasOrigin }),
      })
      const data = await res.json()
      if (!res.ok || !data.ok) {
        setErr(data.error || 'Échec de la synchronisation SaaS → Local.')
      } else {
        setMsg(`✓ ${data.totalRows} enregistrement(s) importés depuis « ${data.organizationName} » dans votre base locale ! Actualisation…`)
        await loadStatus()
        setTimeout(() => window.location.reload(), 1200)
      }
    } catch (e: any) {
      setErr(e?.message || 'Erreur réseau')
    } finally {
      setLoading(null)
    }
  }

  const handlePush = async () => {
    setLoading('push'); setMsg(null); setErr(null)
    try {
      const res = await fetch('/api/local-sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'push', email, password, saasOrigin }),
      })
      const data = await res.json()
      if (!res.ok || !data.ok) {
        setErr(data.error || 'Échec de l’envoi Local → SaaS.')
      } else {
        setMsg(`✓ ${data.totalPushed} enregistrement(s) envoyés vers votre compte SaaS « ${data.organizationName} » (Supabase).`)
        await loadStatus()
      }
    } catch (e: any) {
      setErr(e?.message || 'Erreur réseau')
    } finally {
      setLoading(null)
    }
  }

  const handleDownloadBackup = async () => {
    const res = await fetch('/api/local-sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'backup' }),
    })
    const data = await res.json()
    if (!data?.backup) return
    const blob = new Blob([JSON.stringify(data.backup, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `d-scholar-local-backup-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(url)
  }

  const entries = Object.entries((status?.tableCounts || {}) as Record<string, number>).sort((a, b) => b[1] - a[1])

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
            <RefreshCw className="w-6 h-6 text-primary" /> Synchronisation SaaS ↔ Local (D-SCHOLAR)
          </h1>
          <p className="text-sm text-foreground-muted mt-1">
            Importez 100 % des données de votre compte SaaS en local hors-ligne, ou envoyez vos saisies locales vers Supabase.
          </p>
        </div>
        <button
          type="button"
          onClick={handleDownloadBackup}
          className="inline-flex items-center gap-2 rounded-lg border border-surface-border bg-surface px-3.5 py-2 text-xs font-semibold hover:bg-surface-hover"
        >
          <Download className="w-4 h-4 text-primary" /> Sauvegarde JSON
        </button>
      </div>

      <div className="rounded-xl border border-primary/30 bg-surface p-6 space-y-4">
        <div className="grid sm:grid-cols-3 gap-3">
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Email compte SaaS D-SCHOLAR"
            className="rounded-lg border border-surface-border bg-background px-3 py-2 text-sm text-foreground"
          />
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Mot de passe SaaS"
            className="rounded-lg border border-surface-border bg-background px-3 py-2 text-sm text-foreground"
          />
          <input
            type="url"
            value={saasOrigin}
            onChange={(e) => setSaasOrigin(e.target.value)}
            placeholder="URL SaaS"
            className="rounded-lg border border-surface-border bg-background px-3 py-2 text-sm text-foreground"
          />
        </div>

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            disabled={loading !== null}
            onClick={handlePull}
            className="inline-flex items-center gap-2 rounded-lg bg-primary px-5 py-2.5 text-sm font-bold text-white hover:opacity-90 disabled:opacity-50"
          >
            <CloudDownload className="w-4 h-4" />
            {loading === 'pull' ? 'Import intégral en cours…' : 'Importer 100 % de mes données SaaS en Local'}
          </button>
          <button
            type="button"
            disabled={loading !== null}
            onClick={handlePush}
            className="inline-flex items-center gap-2 rounded-lg border border-primary/40 bg-primary/10 px-5 py-2.5 text-sm font-bold text-primary hover:bg-primary/20 disabled:opacity-50"
          >
            <CloudUpload className="w-4 h-4" />
            {loading === 'push' ? 'Envoi vers Supabase…' : 'Envoyer ma base locale vers mon SaaS (Supabase)'}
          </button>
        </div>

        {msg && (
          <p className="text-sm text-emerald-600 font-medium flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" /> {msg}
          </p>
        )}
        {err && (
          <p className="text-sm text-danger font-medium flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" /> {err}
          </p>
        )}
      </div>

      <div className="rounded-xl border border-surface-border bg-surface p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-bold text-base flex items-center gap-2">
            <Database className="w-4 h-4 text-primary" /> Base locale : {status?.organizationName || 'D-SCHOLAR'} ({status?.totalRows ?? 0} enregistrements)
          </h2>
          {status?.dataDir && (
            <span className="text-xs text-foreground-muted font-mono">{status.dataDir}</span>
          )}
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
          {entries.map(([tbl, count]) => (
            <div key={tbl} className="rounded-lg border border-surface-border bg-background px-3 py-2 flex items-center justify-between text-xs">
              <span className="truncate text-foreground-muted">{tbl}</span>
              <span className={`font-bold ml-2 ${count > 0 ? 'text-primary' : 'text-foreground-muted/50'}`}>{count}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

