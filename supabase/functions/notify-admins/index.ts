// Emails the central admins when something needs their attention.
// Called only by the database (pg_net) with a shared secret, so it is deployed without JWT checks.
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const SITE = 'https://esportinghq.com'

const esc = (v: unknown) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!))

type P = Record<string, unknown>

function describe(event: string, p: P, email: string) {
  const who = `${esc(p.name ?? p.org_name ?? 'Someone')}${email ? ` (${esc(email)})` : ''}`
  switch (event) {
    case 'new_user':
      return { subject: `New sign-up: ${p.name ?? email}`, title: 'New sign-up', link: `${SITE}/admin/users`, cta: 'Open users',
        rows: [['Name', p.name], ['Email', email], ['Account type', p.account_type]] }
    case 'organiser_application':
      return { subject: `Organiser application: ${p.org_name ?? email}`, title: 'Organiser application waiting', link: `${SITE}/admin/organiser-applications`, cta: 'Review application',
        rows: [['Organisation', p.org_name], ['Email', email], ['Games', Array.isArray(p.games) ? (p.games as string[]).join(', ') : p.games], ['Experience', p.experience], ['Links', p.links]] }
    case 'tier_upgrade':
      return { subject: `Tier upgrade request: ${p.org_name ?? email}`, title: 'Tier upgrade request waiting', link: `${SITE}/admin/tier-requests`, cta: 'Review request',
        rows: [['Organisation', p.org_name], ['Email', email], ['Requested tier', p.requested_tier], ['Registration no.', p.registration_no]] }
    case 'name_change':
      return { subject: `Name change request: ${p.old_name} → ${p.new_name}`, title: 'Name change request waiting', link: `${SITE}/admin/name-changes`, cta: 'Review request',
        rows: [['Current name', p.old_name], ['New name', p.new_name], ['Email', email], ['Reason', p.reason]] }
    default:
      return { subject: `EsportingHQ: ${event}`, title: event, link: `${SITE}/admin`, cta: 'Open admin', rows: [['Details', who]] }
  }
}

function html(d: ReturnType<typeof describe>) {
  const rows = d.rows
    .filter(([, v]) => v !== undefined && v !== null && String(v).trim() !== '')
    .map(([k, v]) => `<tr><td style="padding:8px 0;color:#A1A1AA;font-size:13px;width:140px;vertical-align:top">${esc(k)}</td><td style="padding:8px 0;color:#FAFAFA;font-size:14px;font-weight:600">${esc(v)}</td></tr>`)
    .join('')
  return `<!doctype html><html><body style="margin:0;background:#000;font-family:Arial,Helvetica,sans-serif">
<div style="max-width:520px;margin:0 auto;padding:32px 20px">
<img src="${SITE}/email/logo.png" alt="EsportingHQ" height="36" style="display:block;margin-bottom:24px">
<div style="background:#0A0A0A;border:1px solid #27272A;border-radius:14px;padding:24px">
<div style="color:#FF1F6D;font-size:12px;font-weight:700;letter-spacing:.12em;text-transform:uppercase">Admin alert</div>
<h1 style="color:#FAFAFA;font-size:22px;margin:8px 0 16px">${esc(d.title)}</h1>
<table style="width:100%;border-collapse:collapse">${rows}</table>
<a href="${d.link}" style="display:inline-block;margin-top:20px;background:#FF1F6D;color:#fff;text-decoration:none;font-weight:700;font-size:14px;padding:12px 22px;border-radius:10px">${esc(d.cta)}</a>
</div>
<p style="color:#71717A;font-size:12px;margin-top:18px">You get this because you are a central admin on EsportingHQ.</p>
</div></body></html>`
}

serve(async (req: Request) => {
  try {
    const supabase = createClient(Deno.env.get('SUPABASE_URL')!, (Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? Deno.env.get('SERVICE_ROLE_KEY'))!, {
      auth: { autoRefreshToken: false, persistSession: false },
    })
    const { data: ok } = await supabase.rpc('check_notify_secret', { p_secret: req.headers.get('x-notify-secret') ?? '' })
    if (ok !== true) return new Response('unauthorized', { status: 401 })
    const { event, payload } = await req.json()

    // Who sent it
    let email = ''
    if (payload?.user_id) {
      const { data } = await supabase.auth.admin.getUserById(payload.user_id)
      email = data?.user?.email ?? ''
    }

    // Who to tell: ADMIN_NOTIFY_EMAILS if set, otherwise every super admin
    let to = (Deno.env.get('ADMIN_NOTIFY_EMAILS') ?? '').split(',').map((s) => s.trim()).filter(Boolean)
    if (to.length === 0) {
      const { data: rows } = await supabase
        .from('user_role_assignments')
        .select('user_id, roles!inner(name)')
        .eq('roles.name', 'super_admin')
        .is('revoked_at', null)
        .is('comp_instance_id', null)
      const found: string[] = []
      for (const r of rows ?? []) {
        const { data } = await supabase.auth.admin.getUserById((r as { user_id: string }).user_id)
        if (data?.user?.email) found.push(data.user.email)
      }
      to = found
    }
    if (to.length === 0) return new Response(JSON.stringify({ ok: true, sent: 0 }), { status: 200 })

    const key = Deno.env.get('RESEND_API_KEY')
    if (!key) return new Response('RESEND_API_KEY missing', { status: 500 })

    const d = describe(event, payload ?? {}, email)
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: Deno.env.get('NOTIFY_FROM') ?? 'EsportingHQ <noreply@esportinghq.com>',
        to,
        subject: d.subject,
        html: html(d),
      }),
    })
    if (!res.ok) return new Response(`resend ${res.status}: ${await res.text()}`, { status: 502 })
    return new Response(JSON.stringify({ ok: true, sent: to.length }), { status: 200 })
  } catch (e) {
    return new Response(String(e), { status: 500 })
  }
})
