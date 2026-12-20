import type { MetadataRoute } from 'next';
import { createClient } from '@supabase/supabase-js';

const BASE_URL = 'https://esportinghq.com';

// Static pages first, then competitions, matches, teams, players and news from the database.
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const routes: MetadataRoute.Sitemap = [
    {
      url: `${BASE_URL}`,
      lastModified: new Date(),
      changeFrequency: 'hourly',
      priority: 1.0,
    },
    {
      url: `${BASE_URL}/competitions`,
      lastModified: new Date(),
      changeFrequency: 'hourly',
      priority: 0.9,
    },
    {
      url: `${BASE_URL}/news`,
      lastModified: new Date(),
      changeFrequency: 'daily',
      priority: 0.8,
    },
    {
      url: `${BASE_URL}/terms`,
      lastModified: new Date('2026-11-11'),
      changeFrequency: 'yearly',
      priority: 0.3,
    },
    {
      url: `${BASE_URL}/privacy`,
      lastModified: new Date('2026-11-11'),
      changeFrequency: 'yearly',
      priority: 0.3,
    },
  ];

  // Competitions, matches, teams, players and news come from the database
  try {
    const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!);
    const [comps, matches, teams, players, news] = await Promise.all([
      supabase.from('comp_instances').select('slug').is('deleted_at', null).eq('kind', 'tournament').neq('status', 'draft').limit(1000),
      supabase
        .from('matches')
        .select('id, comp_instances!inner(slug, kind, status)')
        .is('deleted_at', null)
        .in('status', ['live', 'completed', 'scheduled', 'walkover'])
        .not('team_home_id', 'is', null)
        .not('team_away_id', 'is', null)
        .eq('comp_instances.kind', 'tournament')
        .neq('comp_instances.status', 'draft')
        .order('scheduled_at', { ascending: false })
        .limit(3000),
      supabase.from('teams').select('slug').is('deleted_at', null).not('slug', 'is', null).limit(1000),
      supabase.from('players').select('id').is('deleted_at', null).limit(1000),
      supabase.from('news_articles').select('slug, published_at, updated_at').eq('status', 'published').is('deleted_at', null).limit(1000),
    ]);
    const d = (v: string | null | undefined) => (v ? new Date(v) : new Date());
    for (const c of comps.data ?? []) routes.push({ url: `${BASE_URL}/competitions/${c.slug}`, lastModified: new Date(), changeFrequency: 'daily', priority: 0.8 });
    for (const m of (matches.data ?? []) as unknown as { id: string; comp_instances: { slug: string } | { slug: string }[] }[]) {
      const slug = Array.isArray(m.comp_instances) ? m.comp_instances[0]?.slug : m.comp_instances?.slug;
      if (slug) routes.push({ url: `${BASE_URL}/competitions/${slug}/matches/${m.id}`, lastModified: new Date(), changeFrequency: 'hourly', priority: 0.6 });
    }
    for (const t of teams.data ?? []) routes.push({ url: `${BASE_URL}/teams/${t.slug}`, lastModified: new Date(), changeFrequency: 'weekly', priority: 0.5 });
    for (const p of players.data ?? []) routes.push({ url: `${BASE_URL}/players/${p.id}`, lastModified: new Date(), changeFrequency: 'weekly', priority: 0.4 });
    for (const n of news.data ?? []) routes.push({ url: `${BASE_URL}/news/${n.slug}`, lastModified: d(n.updated_at ?? n.published_at), changeFrequency: 'weekly', priority: 0.6 });
  } catch {
    // If the database is unreachable the static pages are still listed
  }

  return routes;
}
