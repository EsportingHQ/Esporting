import type { Metadata } from 'next';
import { createClient } from '@supabase/supabase-js';

export async function generateMetadata({ params }: { params: Promise<{ slug: string; matchId: string }> }): Promise<Metadata> {
	const { slug, matchId } = await params;
	const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!);
	const { data } = await supabase
		.from('matches')
		.select(
			'status, home_team:teams!matches_team_home_id_fkey(name), away_team:teams!matches_team_away_id_fkey(name), comp_instances(name), game_titles(name)',
		)
		.eq('id', matchId)
		.is('deleted_at', null)
		.maybeSingle();
	const one = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? (v[0] ?? null) : (v ?? null));
	const home = one(data?.home_team as { name: string } | { name: string }[] | null)?.name;
	const away = one(data?.away_team as { name: string } | { name: string }[] | null)?.name;
	if (!data || !home || !away) return { title: 'Match', alternates: { canonical: `/competitions/${slug}/matches/${matchId}` } };
	const comp = one(data.comp_instances as { name: string } | { name: string }[] | null)?.name ?? '';
	const game = one(data.game_titles as { name: string } | { name: string }[] | null)?.name ?? '';
	const title = `${home} vs ${away}: live score${comp ? ` | ${comp}` : ''}`;
	const description = `${home} vs ${away}${game ? ` (${game})` : ''}${comp ? ` in ${comp}` : ''}: live score, match timeline, lineups and stats on EsportingHQ.`;
	return {
		title,
		description,
		alternates: { canonical: `/competitions/${slug}/matches/${matchId}` },
		openGraph: { title, description, url: `https://esportinghq.com/competitions/${slug}/matches/${matchId}` },
	};
}

export default function MatchLayout({ children }: { children: React.ReactNode }) {
	return children;
}
