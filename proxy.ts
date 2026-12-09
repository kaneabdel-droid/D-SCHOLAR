import { NextResponse } from 'next/server'
import { type NextRequest } from 'next/server'
import { updateSession } from '@/utils/supabase/proxy'

// Next 16 : la convention `middleware` est dÃ©prÃ©ciÃ©e au profit de `proxy`
// (cf. node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/proxy.md).
export async function proxy(request: NextRequest) {
  if (process.env.DEMBA_LOCAL_MODE === '1') {
    if (request.nextUrl.pathname === '/' || request.nextUrl.pathname === '/login') { const url = request.nextUrl.clone(); url.pathname = '/dashboard'; return NextResponse.redirect(url) }
    return NextResponse.next({ request })
  }
  return await updateSession(request)
}

export const config = {
  matcher: [
    // Tout sauf les fichiers statiques et les images.
    '/((?!_next/static|_next/image|favicon.ico|downloads/|local-app/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|exe|zip|command|sh)$).*)',
  ],
}

