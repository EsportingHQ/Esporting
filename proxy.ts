import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { DEFAULT_TZ, TZ_COOKIE, isValidTz } from '@/lib/time'

// Remember the visitor's time zone (from their IP location, WAT if unknown) for a day
function withTimeZone(request: NextRequest, response: NextResponse) {
  if (!request.cookies.has(TZ_COOKIE)) {
    const ip = request.headers.get('x-vercel-ip-timezone')
    const tz = isValidTz(ip) ? ip : DEFAULT_TZ
    response.cookies.set(TZ_COOKIE, tz, { path: '/', maxAge: 60 * 60 * 24, sameSite: 'lax' })
  }
  return response
}

export async function proxy(request: NextRequest) {
  return withTimeZone(request, await handle(request))
}

async function handle(request: NextRequest) {
  const { pathname: path } = request.nextUrl

  // Visitors without a login cookie (most fans, and every search-engine bot) cannot have a session,
  // so skip the Supabase round trip for them. This keeps free-plan CPU usage down.
  const hasSessionCookie = request.cookies
    .getAll()
    .some((c) => c.name.startsWith('sb-') && c.name.includes('auth-token'))
  if (!hasSessionCookie) {
    const needsLogin = ['/admin', '/organiser', '/contributor'].some((route) => path.startsWith(route))
    if (needsLogin) {
      const loginUrl = new URL('/login', request.url)
      loginUrl.searchParams.set('redirectTo', path)
      return NextResponse.redirect(loginUrl)
    }
    return NextResponse.next({ request })
  }

  let supabaseResponse = NextResponse.next({
    request,
  })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          )
          supabaseResponse = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  const { data: { user } } = await supabase.auth.getUser()

  const { pathname } = request.nextUrl

  const dashboardRoutes = ['/admin', '/organiser', '/contributor']
  const isDashboardRoute = dashboardRoutes.some(route =>
    pathname.startsWith(route)
  )

  if (isDashboardRoute && !user) {
    const loginUrl = new URL('/login', request.url)
    loginUrl.searchParams.set('redirectTo', pathname)
    return NextResponse.redirect(loginUrl)
  }

  if (pathname === '/login' && user) {
    return NextResponse.redirect(new URL('/dashboard-redirect', request.url))
  }

  return supabaseResponse
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
}