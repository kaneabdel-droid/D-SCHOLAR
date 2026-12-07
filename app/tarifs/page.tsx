import Link from 'next/link'
import { GraduationCap, HardDrive, Download, ArrowRight } from 'lucide-react'
import LanguageSelector from '@/components/LanguageSelector'
import { PALIER_CODES, PALIERS, type PalierCode } from '@/lib/abonnements/paliers'
import { montantsTranches, PLAN_CODES } from '@/lib/abonnements/plans'
import { PAYS_TELEPHONE_SUPPORTES } from '@/lib/abonnements/telephone'
import { intlLocale } from '@/lib/i18n'
import { getDictionary, getLocale } from '@/dictionaries'
import InscriptionForm from './InscriptionForm'

export default async function TarifsPage({ searchParams }: { searchParams: Promise<{ palier?: string }> }) {
  const { palier } = await searchParams
  const locale = await getLocale()
  const dict = await getDictionary(locale)
  const t = dict.tarifs

  const offres = PALIER_CODES.map((p) => ({
    palier: p,
    prix: PALIERS[p].prixMensuelFcfa,
    plans: PLAN_CODES.map((plan) => ({ plan, tranches: montantsTranches(p, plan) })),
  }))
  const descriptions: Record<PalierCode, string> = { elementaire: dict.landing.pricingElementaire, secondaire: dict.landing.pricingSecondaire, complet: dict.landing.pricingComplet, superieur: dict.landing.pricingSuperieur || "Licence / Master" }

  return (
    <div className="min-h-dvh bg-background">
      <header className="bg-[var(--sidebar)] text-white">
        <nav className="mx-auto flex max-w-5xl items-center justify-between px-4 py-5 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/10 ring-1 ring-white/15">
              <GraduationCap className="h-5 w-5" />
            </span>
            <span className="font-heading text-lg font-semibold tracking-wide">D-Scholar</span>
          </Link>
          <div className="flex items-center gap-2">
            <div className="rounded-lg bg-white/90">
              <LanguageSelector currentLang={locale} />
            </div>
            <Link href="/login" className="rounded-lg px-3 py-2 text-sm font-semibold text-white/85 hover:bg-white/10">{t.connexion}</Link>
          </div>
        </nav>
        <div className="mx-auto max-w-5xl px-4 pb-16 pt-6 sm:px-6">
          <h1 className="font-heading text-3xl font-semibold tracking-tight sm:text-4xl">{t.title}</h1>
          <p className="mt-3 max-w-2xl text-white/75">{t.subtitle}</p>
        </div>
      </header>

      <main className="mx-auto -mt-8 max-w-5xl px-4 pb-16 sm:px-6">
        <InscriptionForm
          offres={offres}
          palierInitial={PALIER_CODES.includes(palier as PalierCode) ? (palier as PalierCode) : 'complet'}
          descriptions={descriptions}
          pays={PAYS_TELEPHONE_SUPPORTES as string[]}
          locale={intlLocale(locale)}
          dict={dict}
        />
        {/* Option Local — D-SCHOLAR Installable sans Internet */}
        <section id="dscholar-local" className="mt-10 rounded-2xl border border-surface-border bg-surface p-6 sm:p-8 shadow-sm space-y-6">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1 text-xs font-bold uppercase tracking-wider text-primary">
                <HardDrive className="h-3.5 w-3.5" /> Option Local — Sans Internet requis · Essai gratuit 7 jours
              </span>
              <h2 className="mt-2 font-heading text-2xl font-bold text-foreground">D-SCHOLAR Local (Installable sur tous vos appareils)</h2>
              <p className="mt-1 text-sm text-foreground-muted">
                Licence illimitée (payable en 1 ou 2 tranches) ou Abonnement annuel (payable aussi sur 10 mois). Installation 1-clic sans décompression.
              </p>
            </div>
            <div className="flex flex-col items-start md:items-end gap-1.5 shrink-0">
              <a
                href="/downloads/D-SCHOLAR-Local-Setup.exe"
                download="D-SCHOLAR-Local-Setup.exe"
                className="inline-flex items-center gap-2 rounded-lg bg-primary px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-primary-hover"
              >
                <Download className="h-4 w-4" /> Installer sur Windows (.exe)
              </a>
              <div className="flex flex-wrap items-center gap-2.5 text-xs font-semibold">
                <a href="/downloads/D-SCHOLAR-Local-Installer-Mac.command" download="D-SCHOLAR-Local-Installer-Mac.command" className="text-primary hover:underline">macOS (1-clic)</a>
                <a href="/downloads/D-SCHOLAR-Local-Installer-Linux.sh" download className="inline-flex items-center gap-2 rounded-xl border border-surface-border bg-background px-4 py-2.5 text-sm font-bold text-foreground hover:border-primary">
                  Linux (.sh)
                </a>
                <span className="text-foreground-muted">·</span>
                <a href="/local-app/index.html" className="text-primary hover:underline">Mobile Android / iOS</a>
                <span className="text-foreground-muted">·</span>
                <a href="/downloads/d-scholar-local-v1.0.0.zip" download="d-scholar-local-v1.0.0.zip" className="text-foreground-muted hover:text-primary">Linux (.zip)</a>
              </div>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { id: 'elementaire', nom: 'Élémentaire', illimite: '320 000', tranche: '160 000', annuel: '80 000', mensuel10: '8 000' },
              { id: 'secondaire', nom: 'Secondaire', illimite: '500 000', tranche: '250 000', annuel: '125 000', mensuel10: '12 500' },
              { id: 'complet', nom: 'Complet', illimite: '720 000', tranche: '360 000', annuel: '180 000', mensuel10: '18 000', featured: true },
              { id: 'superieur', nom: 'Supérieur', illimite: '800 000', tranche: '400 000', annuel: '200 000', mensuel10: '20 000' },
            ].map((loc) => (
              <div key={loc.id} className={`rounded-xl border p-5 bg-background flex flex-col justify-between ${loc.featured ? 'border-primary ring-1 ring-primary' : 'border-surface-border'}`}>
                <div>
                  <h3 className="font-heading text-lg font-bold text-foreground">{loc.nom}</h3>
                  <div className="mt-3 space-y-2 text-xs">
                    <div className="rounded-lg bg-surface p-2.5 border border-surface-border">
                      <p className="text-foreground-muted font-medium">Licence illimitée</p>
                      <p className="text-lg font-extrabold text-foreground">{loc.illimite} <span className="text-xs font-semibold">FCFA</span></p>
                      <p className="text-[11px] text-foreground-muted">ou 2 tranches de {loc.tranche} F</p>
                    </div>
                    <div className="rounded-lg bg-surface p-2.5 border border-surface-border">
                      <p className="text-foreground-muted font-medium">Abonnement annuel</p>
                      <p className="text-base font-extrabold text-primary">{loc.annuel} <span className="text-xs font-semibold">FCFA / an</span></p>
                      <p className="text-[11px] text-foreground-muted">ou {loc.mensuel10} F / mois × 10 mois</p>
                    </div>
                  </div>
                </div>
                <Link
                  href={`/checkout-local?plan=${loc.id}`}
                  className="mt-4 w-full inline-flex items-center justify-center gap-1 rounded-lg border border-primary text-primary px-3 py-2 text-xs font-bold hover:bg-primary hover:text-white transition-colors"
                >
                  Commander Local <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            ))}
          </div>
        </section>

        <p className="mt-6 text-center text-sm text-foreground-muted">
          {t.dejaCompte} <Link href="/login" className="font-semibold text-primary hover:text-primary-hover">{t.connexion}</Link>
        </p>
      </main>
    </div>
  )
}
