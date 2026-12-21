'use client';

import Link from 'next/link';
import { PublicNav } from '@/components/layout/public-nav';
import FormSection from '@/components/profile/FormSection';
import { Shield, Users, Award, Trophy } from 'lucide-react';
import { useTeamDetail } from '@/hooks/useTeamDetail';
import ScopeFilter from '@/components/profile/ScopeFilter';
import { inScope, recordOf, sortNewestFirst, type MatchScope } from '@/lib/profile-form';
import { useState } from 'react';
import { shortGameName } from '@/lib/games';
import { flagEmoji } from '@/lib/countries';

export function TeamDetailClient({ slug }: { slug: string }) {
	const {
		team,
		roster,
		activeComps,
		form: allForm,
		isLoading,
		notFound,
		error,
	} = useTeamDetail(slug);
	const [scope, setScope] = useState<MatchScope>('all');
	// Record and form are kept per game title: pick from the games this team has played.
	const playedGames: { id: string; name: string; count: number }[] = [];
	for (const e of allForm) {
		if (!e.gameId) continue;
		const g = playedGames.find((x) => x.id === e.gameId);
		if (g) g.count += 1;
		else playedGames.push({ id: e.gameId, name: shortGameName(e.gameName), count: 1 });
	}
	playedGames.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
	const [pickedGame, setPickedGame] = useState<string | null>(null);
	const activeGameId =
		playedGames.find((g) => g.id === pickedGame)?.id ?? playedGames[0]?.id ?? null;
	const gameForm = activeGameId ? allForm.filter((e) => e.gameId === activeGameId) : allForm;
	const form = sortNewestFirst(inScope(gameForm, scope));
	const record = recordOf(form);

	// One team, one squad per game: group the players under each game they are entered for.
	const rosterGroups: { game: string; players: typeof roster }[] = [];
	for (const player of roster) {
		const games = player.games.length ? player.games : ['Unassigned'];
		for (const game of games) {
			let group = rosterGroups.find((g) => g.game === game);
			if (!group) {
				group = { game, players: [] };
				rosterGroups.push(group);
			}
			group.players.push(player);
		}
	}

	if (isLoading) {
		return (
			<div className="min-h-screen bg-bg-void text-text-primary">
				<PublicNav />
				<main className="max-w-7xl mx-auto px-4 py-12">
					<p className="text-sm text-text-muted">Loading team...</p>
				</main>
			</div>
		);
	}

	if (notFound || !team) {
		return (
			<div className="min-h-screen bg-bg-void text-text-primary">
				<PublicNav />
				<main className="max-w-7xl mx-auto px-4 py-12 space-y-4">
					<h1 className="font-display text-2xl font-black uppercase">
						Team not found
					</h1>
					<Link
						href="/teams"
						className="text-accent-readout underline"
					>
						Back to teams
					</Link>
				</main>
			</div>
		);
	}

	if (error) {
		return (
			<div className="min-h-screen bg-bg-void text-text-primary">
				<PublicNav />
				<main className="max-w-7xl mx-auto px-4 py-12 space-y-2">
					<h1 className="font-display text-2xl font-black uppercase">
						Unable to load team
					</h1>
					<p className="text-sm text-text-muted">{error.message}</p>
				</main>
			</div>
		);
	}

	return (
		<div className="flex-1 flex flex-col bg-bg-void text-text-primary">
			<PublicNav />

			<main className="max-w-7xl w-full mx-auto px-4 py-8 flex-1 grid grid-cols-1 lg:grid-cols-3 gap-8">
				{/* Profile Card / Header (Left side / Span 2 columns) */}
				<section className="lg:col-span-2 space-y-8">
					<div className="bg-bg-surface border border-border-line rounded p-6 flex items-start gap-6">
						<div className="w-16 h-16 overflow-hidden bg-bg-void border border-border-line rounded flex items-center justify-center font-display font-black text-2xl text-text-muted shrink-0 shadow-inner">
							{team.logoUrl ? (
								// eslint-disable-next-line @next/next/no-img-element
								<img loading="lazy" decoding="async" src={team.logoUrl} alt="" className="w-full h-full object-cover" />
							) : (
								team.shortCode || team.name.slice(0, 3).toUpperCase()
							)}
						</div>
						<div className="space-y-2">
							<h1 className="font-display font-black text-3xl tracking-wider uppercase leading-tight">
								{flagEmoji(team.country) && <span className="mr-2" aria-hidden="true">{flagEmoji(team.country)}</span>}
								{team.name}
							</h1>
							<div className="flex flex-wrap items-center gap-4 text-xs font-data text-text-muted pt-1">
								<span className="flex items-center gap-1">
									<Shield className="w-3.5 h-3.5" />
									<span>{team.country && team.country.toLowerCase() === team.name.toLowerCase() ? 'NATIONAL TEAM' : 'REGIONAL CLUB'}</span>
								</span>
								<span className="flex items-center gap-1">
									<Users className="w-3.5 h-3.5" />
									<span>{roster.length} ACTIVE PLAYERS</span>
								</span>
							</div>
						</div>
					</div>

					{/* Roster list */}
					<div className="space-y-4">
						<div className="flex items-center gap-2 border-b border-border-line pb-2">
							<Users className="w-4 h-4 text-accent-readout" />
							<h3 className="font-display font-bold text-base uppercase tracking-wider">
								TEAM ROSTER & ASSIGNMENTS
							</h3>
						</div>

						{rosterGroups.map((g) => (
							<div key={g.game} className="space-y-3">
								<div className="flex items-center gap-2">
									<span className="px-2 py-0.5 bg-bg-void border border-border-line text-[10px] font-display font-bold text-accent-readout tracking-wider uppercase rounded-sm">
										{g.game}
									</span>
									<span className="text-[10px] text-text-muted font-data uppercase">
										{g.players.length} players
									</span>
								</div>
								<div className="grid grid-cols-1 md:grid-cols-2 gap-4">
									{g.players.map((player) => (
										<Link key={`${g.game}-${player.id}`} href={`/players/${player.id}`}>
											<div className="bg-bg-surface border border-border-line hover:border-accent-readout/30 rounded p-4 flex items-center justify-between transition-all">
												<div>
													<span className="block font-display font-black text-base text-text-primary uppercase">
														{player.name}
													</span>
													<span className="text-[10px] text-text-muted font-data uppercase">
														{player.role}
													</span>
												</div>
											</div>
										</Link>
									))}
								</div>
							</div>
						))}
					</div>

					{/* Record and form */}
					<div className="space-y-4">
						<div className="flex items-center gap-2 border-b border-border-line pb-2">
							<Award className="w-4 h-4 text-state-win" />
							<h3 className="font-display font-bold text-base uppercase tracking-wider">
								RECORD
							</h3>
							<div className="ml-auto">
								<ScopeFilter value={scope} onChange={setScope} />
							</div>
						</div>
						{playedGames.length > 1 && (
							<div className="flex flex-wrap gap-2" role="tablist" aria-label="Game title">
								{playedGames.map((g) => (
									<button
										key={g.id}
										type="button"
										role="tab"
										aria-selected={g.id === activeGameId}
										onClick={() => setPickedGame(g.id)}
										className={`px-3 py-1 rounded-sm border text-[10px] font-display font-bold uppercase tracking-wider transition-colors ${
											g.id === activeGameId
												? 'bg-accent-readout/10 border-accent-readout text-accent-readout'
												: 'bg-bg-surface border-border-line text-text-muted hover:text-text-primary'
										}`}
									>
										{g.name}
									</button>
								))}
							</div>
						)}
						<div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
							{[
								['PLAYED', record.played],
								['WON', record.won],
								['DRAWN', record.drawn],
								['LOST', record.lost],
								['WIN RATE', `${record.winRate}%`],
								...(record.hasGoals
									? [
											['GOALS FOR', record.goalsFor],
											['GOALS AGAINST', record.goalsAgainst],
											['GOAL DIFF', record.goalsFor - record.goalsAgainst],
										]
									: []),
							].map(([label, value]) => (
								<div key={label} className="bg-bg-surface border border-border-line p-3 rounded text-center">
									<span className="block text-[9px] text-text-muted font-display font-bold uppercase tracking-wider mb-1">
										{label}
									</span>
									<span className="font-data font-bold text-lg text-text-primary">{value}</span>
								</div>
							))}
						</div>
						<FormSection entries={form} />
					</div>
				</section>

				{/* Sidebar right: Active competitions */}
				<section className="space-y-6">
					<div className="bg-bg-surface border border-border-line rounded p-4 space-y-4">
						<div className="flex items-center gap-2 border-b border-border-line pb-2">
							<Trophy className="w-4 h-4 text-accent-signal" />
							<h3 className="font-display font-bold text-sm tracking-wider uppercase">
								ACTIVE CAMPAIGNS
							</h3>
						</div>

						<div className="space-y-2">
							{activeComps.map((comp) => (
								<Link
									key={comp.slug}
									href={`/competitions/${comp.slug}`}
								>
									<div className="p-3 bg-bg-void hover:bg-bg-void/50 border border-border-line rounded flex items-center justify-between text-xs transition-colors">
										<div>
											<span className="block font-display font-bold text-text-primary uppercase">
												{comp.name}
											</span>
											<span className="text-[9px] font-data text-accent-signal uppercase tracking-wider flex items-center gap-1 mt-0.5">
												<span className="w-1 h-1 rounded-full bg-accent-signal animate-pulse"></span>
												<span>{comp.status}</span>
											</span>
										</div>
										<span className="text-text-muted hover:text-text-primary font-display font-semibold uppercase text-[10px] tracking-wider shrink-0 pl-4">
											VIEW HUB →
										</span>
									</div>
								</Link>
							))}
						</div>
					</div>
				</section>
			</main>
		</div>
	);
}
