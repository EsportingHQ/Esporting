import { createClient } from '@/lib/supabase/server';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import Link from 'next/link';
import { NewFriendlyClient } from './NewFriendlyClient';

export default async function NewFriendlyPage() {
	const supabase = createClient(await cookies());
	const {
		data: { user },
	} = await supabase.auth.getUser();
	if (!user) redirect('/login');

	const [{ data: profile }, { data: games }, { data: teams }] = await Promise.all([
		supabase.from('organiser_profiles').select('tier').eq('user_id', user.id).maybeSingle(),
		supabase.from('game_titles').select('id, name').order('name'),
		supabase.from('teams').select('id, name').is('deleted_at', null).order('name').limit(2000),
	]);

	// Friendlies are two-team games, so battle royale titles are left out
	const playable = (games ?? []).filter((g) => {
		const n = g.name.toLowerCase();
		return !n.includes('battle royale') && !n.includes('pubg') && !n.includes('free fire');
	});

	const allowed = profile?.tier === 'community' || profile?.tier === 'business';

	return (
		<div className="max-w-xl space-y-6 font-body">
			<div>
				<Link href="/organiser" className="text-xs text-text-muted hover:text-text-primary font-data">
					← My competitions
				</Link>
				<h2 className="font-display font-black text-2xl tracking-wider text-text-primary uppercase mt-2">New friendly</h2>
				<p className="text-xs text-text-muted font-data mt-1">
					A friendly is a single match between two teams. It stays separate from tournaments: it never counts toward
					standings, and team and player pages show it under their own Friendlies filter.
				</p>
			</div>
			{allowed ? (
				<NewFriendlyClient games={playable} teams={teams ?? []} />
			) : (
				<div className="border border-border-line bg-bg-surface rounded p-4 text-sm text-text-muted">
					Friendlies are available to community and business organisers. Request verification from your organiser profile.
				</div>
			)}
		</div>
	);
}
