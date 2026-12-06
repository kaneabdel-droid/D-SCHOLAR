import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { isAdminEmail } from '@/lib/admin/auth'
import { ADMIN_SESSION_COOKIE_NAME, verifyAdminSessionToken } from '@/lib/admin/session'
import { withRetry } from '@/utils/supabase/retry'

// Routes accessibles sans session : connexion / récupération de mot de passe,
// landing, démo publique (/decouvrir-dscholar), inscription (/tarifs), vérification
// des documents (/verifier), activation des comptes familles (/activer) et /api
// (webhooks et cron, authentifiés par leur propre secret).
const ROUTES_PUBLIQUES = ['/login', '/guide', '/forgot-password', '/update-password', '/auth', '/api', '/decouvrir-dscholar', '/tarifs', '/verifier', '/activer', '/checkout-local', '/downloads', '/local-app']


const ADMIN_COOKIE_OPTIONS = {
  name: 'sb-demba-admin',
  domain: '.dembasolution.com',
  sameSite: 'lax' as const,
  secure: true,
}

function createAdminIdentityMiddlewareClient(
  request: NextRequest,
  response: NextResponse
) {
  const signedToken = request.cookies.get(ADMIN_SESSION_COOKIE_NAME)?.value
  return {
    auth: {
      async getUser() {
        const verified = await verifyAdminSessionToken(signedToken)
        if (verified) {
          return { data: { user: { id: `superadmin:${verified.email}`, email: verified.email } }, error: null }
        }
        if (!process.env.ADMIN_IDENTITY_SUPABASE_URL || !process.env.ADMIN_IDENTITY_SUPABASE_ANON_KEY) {
          return { data: { user: null }, error: null }
        }
        return createServerClient(
          process.env.ADMIN_IDENTITY_SUPABASE_URL!,
          process.env.ADMIN_IDENTITY_SUPABASE_ANON_KEY!,
          {
            cookieOptions: ADMIN_COOKIE_OPTIONS,
            cookies: {
              getAll() {
                return request.cookies.getAll()
              },
              setAll(cookiesToSet) {
                cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
                cookiesToSet.forEach(({ name, value, options }) =>
                  response.cookies.set(name, value, options)
                )
              },
            },
          }
        ).auth.getUser()
      },
    },
  } as any
}

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
          supabaseResponse = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  // IMPORTANT : aucune logique entre createServerClient et auth.getUser() (sinon
  // déconnexions aléatoires difficiles à diagnostiquer).
  const { pathname } = request.nextUrl

  // Point d'entrée de l'espace admin : jamais redirigé (sinon boucle).
  if (pathname === '/admin/login') {
    return supabaseResponse
  }

  const {
    data: { user },
  } = await supabase.auth.getUser()

  // Espace admin plateforme : même SSO inter-produits DembaSolution que D-QUINCA
  // (session partagée .dembasolution.com d'abord, session admin locale ensuite).
  if (pathname.startsWith('/admin')) {
    const sharedAdminUser = await withRetry(() =>
      createAdminIdentityMiddlewareClient(request, supabaseResponse)
        .auth.getUser()
        .then(({ data }: any) => data.user)
    ).catch(() => null)

    if (isAdminEmail((sharedAdminUser as any)?.email) || isAdminEmail((user as any)?.email)) {
      return supabaseResponse
    }

    // Connexion admin centralisée sur SIGGIE (www.dembasolution.com), retour ici
    // après authentification — même parcours que D-QUINCA. /admin/login local
    // reste utilisable en secours (session admin propre à D-Scholar).
    const returnTo = `https://scholar.dembasolution.com${pathname}${request.nextUrl.search}`
    return NextResponse.redirect(`https://www.dembasolution.com/admin/login?next=${encodeURIComponent(returnTo)}`)
  }

  if (!user && pathname !== '/' && !ROUTES_PUBLIQUES.some((r) => pathname.startsWith(r))) {
    const url = request.nextUrl.clone()
    url.pathname = '/login'
    url.search = ''
    return NextResponse.redirect(url)
  }

  // Renvoyer supabaseResponse tel quel : un nouvel objet réponse perdrait les
  // cookies de session rafraîchis.
  return supabaseResponse
}
