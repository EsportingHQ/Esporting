import { createClient } from '@/lib/supabase/server';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import Link from 'next/link';
import MatchReporterRow from '../competitions/[instanceId]/MatchReporterRow';
import MatchRemoveActions from '../MatchRemoveActions';

type Named = { name: string } | { name: string }[] | null;
const nm = (v: Named) => (Array.isArray(v) ? v[0]?.name : v?.name) ?? 'TBD';

export default async function MyFriendliesPage() {
	const supabase = createClient(await cookies());
	const {
		data: { user },
	} = await supabase.auth.getUser();
	if (!user) redirect('/login');

	const { data: comps } = await supabase
		.from('comp_instances')
		.select('id')
		.eq('organiser_id', user.id)
		.eq('kind', 'friendly')
		.is('deleted_at', null);
	const ids = (comps ?? []).map((c) => c.id);

	const { data: matches } = ids.length
		? await supabase
				.from('matches')
				.select(
					`id, status, scheduled_at, best_of, contrib_id, backup_contrib_id, assignment_mode, needs_cover, contrib_confirmed_at,
					 game_titles(name),
					 home_team:teams!matches_team_home_id_fkey(name),
					 away_team:teams!matches_team_away_id_fkey(name),
					 comp_instances(slug)`,
				)
				.in('comp_instance_id', ids)
				.is('deleted_at', null)
				.order('scheduled_at', { ascending: false })
		: { data: [] };
	const { data: contributors } = await supabase.rpc('list_contributors');
	const people = (contributors ?? []) as { id: string; name: string }[];

	return (
		<div className="space-y-6 font-body max-w-3xl">
			<div className="flex items-center justify-between gap-3">
				<div>
					<Link href="/organiser" className="text-xs text-text-muted hover:text-text-primary font-data">
						← My competitions
					</Link>
					<h2 className="font-display font-black text-2xl tracking-wider text-text-primary uppercase mt-2">My friendlies</h2>
				</div>
				<Link
					href="/organiser/friendlies/new"
					className="bg-accent-readout hover:bg-accent-readout/80 text-bg-void font-display font-black text-xs uppercase tracking-wider px-4 py-2.5 rounded"
				>
					+ NEW FRIENDLY
				</Link>
			</div>

			{(matches ?? []).length === 0 && <p className="text-sm text-text-muted">No friendlies yet.</p>}

			<div className="space-y-3">
				{(matches ?? []).map((m) => {
					const home = nm(m.home_team as Named);
					const away = nm(m.away_team as Named);
					const comp = Array.isArray(m.comp_instances) ? m.comp_instances[0] : m.comp_instances;
					return (
						<div key={m.id} className="bg-bg-surface border border-border-line rounded p-4 space-y-3">
							<div className="flex items-start justify-between gap-3">
								<div className="min-w-0">
									<p className="font-display font-black text-base uppercase text-text-primary truncate">
										{home} vs {away}
									</p>
									<p className="text-xs text-text-muted font-data">
										{nm(m.game_titles as Named)} · BO{m.best_of} ·{' '}
										{m.scheduled_at
											? new Date(m.scheduled_at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false })
											: 'No time'}{' '}
										· {m.status}
									</p>
								</div>
								<div className="flex gap-2 shrink-0 text-[11px] font-display font-bold uppercase tracking-wider">
									<Link href={`/contributor/matches/${m.id}`} className="px-3 py-1 rounded border border-border-line hover:border-accent-readout/50">
										Match room
									</Link>
									{comp?.slug && (
										<Link href={`/competitions/${comp.slug}/matches/${m.id}`} className="px-3 py-1 rounded border border-border-line hover:border-accent-readout/50">
											Public page
										</Link>
									)}
								</div>
							</div>
							<div className="border-t border-border-line pt-2">
								<MatchReporterRow match={m} contributors={people} />
							</div>
							{['scheduled', 'delayed'].includes(m.status) && <MatchRemoveActions matchId={m.id} label={`${home} vs ${away}`} />}
						</div>
					);
				})}
			</div>
		</div>
	);
}
