'use client';

import LeagueStandings from '@/components/competitions/LeagueStandings';
import KnockoutBracket from '@/components/competitions/KnockoutBracket';
import { Suspense, useState, use } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { PublicNav } from '@/components/layout/public-nav';
import { MatchCard, MatchCardProps } from '@/components/broadcast/match-card';
import { TierBadge } from '@/components/organiser/TierBadge';
import { EventBadge } from '@/components/broadcast/event-badge';
import { Trophy, Calendar, Award, ListOrdered, FileText, GitBranch, BarChart2 } from 'lucide-react';
import CompetitionStats from '@/components/competitions/CompetitionStats';
import {
	useCompetitionDetail,
	StandingRow,
	BRStandingRow,
} from '@/hooks/useCompetitionDetail';

type CompetitionTab = 'overview' | 'schedule' | 'results' | 'standings' | 'bracket' | 'stats';

function CompetitionDetail({
	params: paramsPromise,
}: {
	params: Promise<{ slug: string }>;
}) {
	// Unwrap params using React.use()
	const params = use(paramsPromise);
	const slug = params.slug;

	const [activeTab, setActiveTab] = useState<CompetitionTab>('overview');
	const router = useRouter();
	const searchParams = useSearchParams();

	const {
		competition,
		participants,
		scheduleMatches,
		resultsMatches,
		standings: leagueStandings,
		brStandings,
		isBRFormat,
		games,
		stages,
		matchGameId,
		participantGames,
		isLoading,
		error,
		notFound,
	} = useCompetitionDetail(slug);

	const formatLabel = competition?.format ?? 'league';
	const format = competition?.format ?? 'league';
	const formatHasKnockout = format === 'knockout' || format === 'double_elimination' || format === 'group+knockout';

	// A competition with several games shows one game at a time, so each game's matches, tables
	// and bracket are not mixed together. The choice lives in the address (?game=...) so it can be shared.
	const multiGame = games.length > 1;
	const gameParam = searchParams.get('game');
	const selectedGame = !multiGame || gameParam === 'all' ? null : (games.find((g) => g.slug === gameParam) ?? games[0]);
	function chooseGame(slugOrAll: string) {
		const params = new URLSearchParams(searchParams.toString());
		params.set('game', slugOrAll);
		router.replace(`?${params.toString()}`, { scroll: false });
	}
	const forGame = selectedGame ? stages.filter((st) => !st.gameId || st.gameId === selectedGame.id) : stages;
	const hasKnockout = forGame.length ? forGame.some((st) => st.type === 'knockout' || st.type === 'double_elimination') : formatHasKnockout;
	const hasTable = forGame.length
		? forGame.some((st) => ['group', 'gsl', 'league'].includes(st.type))
		: !(format === 'knockout' || format === 'double_elimination');
	const showStandings = isBRFormat || hasTable;
	// Switching to a game that has no table or bracket falls back to the overview
	const tab: CompetitionTab =
		(activeTab === 'standings' && !showStandings) || (activeTab === 'bracket' && !hasKnockout) ? 'overview' : activeTab;
	const inGame = (matchId: string) => !selectedGame || matchGameId[matchId] === selectedGame.id;
	const shownSchedule = scheduleMatches.filter((m) => inGame(m.id));
	const shownResults = resultsMatches.filter((m) => inGame(m.id));
	const shownStandings = selectedGame ? leagueStandings.filter((r) => r.gameId === selectedGame.id) : leagueStandings;
	const shownTeams =
		selectedGame && Object.keys(participantGames).length > 0
			? participants.filter((t) => participantGames[t.id]?.includes(selectedGame.id))
			: participants;

	if (isLoading) {
		return (
			<div className="min-h-screen bg-bg-void text-text-primary">
				<PublicNav />
				<main className="max-w-7xl mx-auto px-4 py-12">
					<p className="text-sm text-text-muted">
						Loading competition...
					</p>
				</main>
			</div>
		);
	}

	if (notFound || !competition) {
		return (
			<div className="min-h-screen bg-bg-void text-text-primary">
				<PublicNav />
				<main className="max-w-7xl mx-auto px-4 py-12 space-y-4">
					<h1 className="font-display text-2xl font-black uppercase">
						Competition not found
					</h1>
					<Link
						href="/competitions"
						className="text-accent-readout underline"
					>
						Back to competitions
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
						Unable to load competition
					</h1>
					<p className="text-sm text-text-muted">{error.message}</p>
				</main>
			</div>
		);
	}

	return (
		<div className="flex-1 flex flex-col bg-bg-void text-text-primary">
			<PublicNav />

			<main className="max-w-7xl w-full mx-auto px-4 py-8 flex-1 space-y-6">
				{/* Banner Card / Profile header */}
				<div className="bg-bg-surface border border-border-line rounded p-6 flex flex-col md:flex-row md:items-center justify-between gap-6">
					<div className="flex items-start gap-4">
						{competition.banner_url ? (
							// eslint-disable-next-line @next/next/no-img-element
							<img
								src={competition.banner_url}
								alt=""
								className="w-16 h-16 md:w-20 md:h-20 rounded-lg object-cover border border-border-line bg-bg-void shrink-0"
							/>
						) : null}
						<div className="space-y-2 min-w-0">
						<div className="flex items-center gap-2">
							<span className="text-[10px] font-data text-accent-readout font-bold tracking-wider uppercase">
								{isBRFormat
									? 'BATTLE ROYALE BRACKET'
									: 'ROUND-ROBIN DIVISION'}
							</span>
							<EventBadge status={competition.status === 'completed' ? 'completed' : competition.status === 'cancelled' ? 'cancelled' : 'ongoing'} />
						</div>
						<h1 className="font-display font-black text-3xl tracking-wide uppercase">
							{competition.name}
						</h1>
						{competition.champion && (
							<Link
								href={`/teams/${competition.champion.slug}`}
								className="inline-flex items-center gap-2.5 rounded-full border border-amber-400/40 bg-amber-400/10 px-3.5 py-1.5 hover:bg-amber-400/20 transition-colors"
							>
								<Trophy className="w-5 h-5 text-amber-400 fill-amber-400/30" aria-hidden="true" />
								{competition.champion.logoUrl && (
									// eslint-disable-next-line @next/next/no-img-element
									<img loading="lazy" decoding="async" src={competition.champion.logoUrl} alt="" className="w-6 h-6 rounded object-cover bg-bg-void" />
								)}
								<span className="text-[10px] font-display font-bold tracking-widest text-amber-500 uppercase">Champions</span>
								<span className="font-display font-black text-base text-text-primary">{competition.champion.name}</span>
							</Link>
						)}
						{(competition.organiserName || competition.organiserTier) && (
							<div className="flex items-center gap-2 flex-wrap">
								{competition.organiserName && (
									<span className="text-xs text-text-muted">
										by{' '}
										{competition.organiserId ? (
											<Link
												href={`/organisers/${competition.organiserId}`}
												className="font-semibold text-text-primary hover:text-accent-readout underline-offset-2 hover:underline"
											>
												{competition.organiserName}
											</Link>
										) : (
											competition.organiserName
										)}
									</span>
								)}
								<TierBadge tier={competition.organiserTier} />
							</div>
						)}
						<p className="text-xs text-text-muted max-w-xl font-body leading-relaxed">
							{competition.description ??
								'Live competition data from EsportingHQ.'}
						</p>
						{competition.status === 'registration' && (
							<Link
								href={`/competitions/${competition.slug}/register`}
								className="inline-block bg-accent-readout hover:bg-accent-readout/80 text-bg-void font-display font-black text-xs uppercase tracking-wider px-4 py-2 rounded"
							>
								Register your team
							</Link>
						)}
						</div>
					</div>

					<div className="grid grid-cols-2 gap-4 border-l border-border-line pl-6 shrink-0 text-xs font-data">
						<div>
							<span className="block text-[9px] text-text-muted font-display font-bold uppercase tracking-wider">
								PRIZE POOL
							</span>
							<span className="text-accent-signal font-semibold">
								{competition.prize_pool ?? 'TBD'}
							</span>
						</div>
						<div>
							<span className="block text-[9px] text-text-muted font-display font-bold uppercase tracking-wider">
								COMPETITION FORMAT
							</span>
							<span className="text-text-primary uppercase">
								{formatLabel}
							</span>
						</div>
					</div>
				</div>

				{/* Game filter: only for competitions with more than one game */}
				{multiGame && (
					<div className="flex items-center gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="tablist" aria-label="Game">
						{[{ slug: 'all', shortName: 'ALL GAMES', id: 'all' }, ...games].map((g) => {
							const on = g.slug === 'all' ? !selectedGame : selectedGame?.id === g.id;
							return (
								<button
									key={g.id}
									type="button"
									role="tab"
									aria-selected={on}
									onClick={() => chooseGame(g.slug)}
									className={`shrink-0 min-h-[36px] px-3.5 rounded-xl border text-xs font-display font-semibold transition-all ${
										on
											? 'bg-accent-primary/20 text-accent-primary border-accent-primary/40 font-bold'
											: 'bg-text-primary/[0.02] border-text-primary/[0.06] text-text-muted hover:text-text-primary hover:bg-text-primary/[0.05]'
									}`}
								>
									{g.shortName}
								</button>
							);
						})}
					</div>
				)}

				{/* Tab switcher */}
				<div className="flex border-b border-border-line gap-2 font-display font-bold tracking-wider text-xs overflow-x-auto whitespace-nowrap [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
					{(
						[
							{
								id: 'overview',
								label: 'OVERVIEW',
								icon: <FileText className="w-3.5 h-3.5" />,
							},
							{
								id: 'schedule',
								label: 'SCHEDULE',
								icon: <Calendar className="w-3.5 h-3.5" />,
							},
							{
								id: 'results',
								label: 'RESULTS',
								icon: <Award className="w-3.5 h-3.5" />,
							},
							...(!showStandings
								? []
								: [
										{
											id: 'standings' as const,
											label: 'STANDINGS',
											icon: <ListOrdered className="w-3.5 h-3.5" />,
										},
									]),
							...(hasKnockout
								? [
										{
											id: 'bracket' as const,
											label: 'BRACKET',
											icon: <GitBranch className="w-3.5 h-3.5" />,
										},
									]
								: []),
							{
								id: 'stats' as const,
								label: 'STATS',
								icon: <BarChart2 className="w-3.5 h-3.5" />,
							},
						] satisfies {
							id: CompetitionTab;
							label: string;
							icon: React.ReactNode;
						}[]
					).map((entry) => (
						<button
							key={entry.id}
							onClick={() => setActiveTab(entry.id)}
							className={`px-4 py-2.5 border-b-2 flex items-center gap-1.5 transition-all shrink-0 ${
								tab === entry.id
									? 'border-accent-readout text-accent-readout'
									: 'border-transparent text-text-muted hover:text-text-primary'
							}`}
						>
							{entry.icon}
							<span>{entry.label}</span>
						</button>
					))}
				</div>

				{/* Tab Contents */}
				<div className="py-2">
					{/* Tab 1: Overview */}
					{tab === 'overview' && (
						<div className="grid grid-cols-1 md:grid-cols-3 gap-6">
							<div className="md:col-span-2 bg-bg-surface border border-border-line rounded p-6 space-y-4">
								<h3 className="font-display font-bold text-lg uppercase tracking-wider text-accent-readout">
									About the Competition
								</h3>
								<p className="text-xs text-text-muted leading-relaxed font-body">
									Welcome to the flagship competitive arena of
									Esporting. Matches are conducted live and
									broadcast directly on the platform
									dashboard. All stats, scores, and event
									telemetry update in real-time.
								</p>
								<div className="grid grid-cols-2 gap-4 pt-4 text-xs font-body">
									<div className="bg-bg-void border border-border-line p-3 rounded">
										<span className="text-[10px] text-text-muted font-display font-bold uppercase block mb-1">
											Start Date
										</span>
										<span className="font-data">
											{competition.starts_at
												? new Date(
														competition.starts_at,
													).toLocaleDateString()
												: 'TBD'}
										</span>
									</div>
									<div className="bg-bg-void border border-border-line p-3 rounded">
										<span className="text-[10px] text-text-muted font-display font-bold uppercase block mb-1">
											Organizer ID
										</span>
										<span className="font-data text-accent-readout">
											{competition.organiserName ||
												'EsportingHQ'}
										</span>
									</div>
								</div>
							</div>

							<div className="bg-bg-surface border border-border-line rounded p-4 space-y-4">
								<div className="flex items-center gap-2 border-b border-border-line pb-2">
									<Trophy className="w-4 h-4 text-accent-signal" />
									<h4 className="font-display font-bold text-xs uppercase tracking-wider">
										Participating Teams
									</h4>
								</div>
								<div className="grid grid-cols-2 gap-2 text-xs font-body">
									{shownTeams.map((team) => (
										<div
											key={team.id}
											className="bg-bg-void border border-border-line px-3 py-1.5 rounded flex items-center justify-between"
										>
											<Link
												href={`/teams/${team.id}`}
												className="font-medium hover:underline hover:text-accent-primary flex items-center gap-2 min-w-0"
											>
												<span className="w-5 h-5 shrink-0 overflow-hidden rounded bg-bg-surface border border-border-line flex items-center justify-center text-[8px] font-black text-text-muted">
													{team.logoUrl ? (
														// eslint-disable-next-line @next/next/no-img-element
														<img loading="lazy" decoding="async" src={team.logoUrl} alt="" className="w-full h-full object-cover" />
													) : (
														(team.shortCode || team.name.slice(0, 2)).slice(0, 3).toUpperCase()
													)}
												</span>
												<span className="truncate">{team.name}</span>
											</Link>
											<span className="text-[9px] font-data text-text-muted">
												{team.shortCode}
											</span>
										</div>
									))}
								</div>
							</div>
						</div>
					)}

					{/* Tab 2: Schedule */}
					{tab === 'schedule' && (
						<div className="space-y-4">
							<h3 className="font-display font-bold text-sm uppercase tracking-wider text-text-muted">
								UPCOMING FIXTURES
							</h3>
							<div className="grid grid-cols-1 gap-4">
								{shownSchedule.map((match) => (
									<MatchCard
										key={match.id}
										{...match}
										href={`/competitions/${slug}/matches/${match.id}`}
									/>
								))}
							</div>
						</div>
					)}

					{/* Tab 3: Results */}
					{tab === 'results' && (
						<div className="space-y-4">
							<h3 className="font-display font-bold text-sm uppercase tracking-wider text-text-muted">
								PAST MATCH RESULTS
							</h3>
							<div className="grid grid-cols-1 gap-4">
								{shownResults.map((match) => (
									<MatchCard
										key={match.id}
										{...match}
										href={`/competitions/${slug}/matches/${match.id}`}
									/>
								))}
							</div>
						</div>
					)}

					{tab === 'stats' && <CompetitionStats compId={competition.id} gameId={selectedGame?.id} />}

					{/* Bracket */}
					{tab === 'bracket' && hasKnockout && (
						<KnockoutBracket compId={competition.id} slug={slug} gameId={selectedGame?.id} />
					)}

					{/* Tab 4: Standings */}
					{tab === 'standings' && (
						<div className="bg-bg-surface border border-border-line rounded overflow-hidden">
							{isBRFormat ? (
								/* Battle Royale Points Standings Table */
								<table className="w-full text-left border-collapse text-xs">
									<thead>
										<tr className="bg-bg-void border-b border-border-line font-display font-bold text-text-muted uppercase tracking-wider">
											<th className="py-3 px-4 w-12 text-center">
												Rank
											</th>
											<th className="py-3 px-4">
												Squad Name
											</th>
											<th className="py-3 px-4 w-20 text-center">
												Tag
											</th>
											<th className="py-3 px-4 w-24 text-center">
												Total Kills
											</th>
											<th className="py-3 px-4 w-24 text-center">
												Place Pts
											</th>
											<th className="py-3 px-4 w-24 text-center">
												Kill Pts
											</th>
											<th className="py-3 px-4 w-28 text-center text-accent-signal">
												Total Pts
											</th>
										</tr>
									</thead>
									<tbody className="divide-y divide-border-line font-data">
										{brStandings.map((row) => (
											<tr
												key={row.shortCode}
												className="hover:bg-bg-void/40 transition-colors"
											>
												<td className="py-3 px-4 text-center font-bold">
													{row.rank}
												</td>
												<td className="py-3 px-4 font-body font-medium text-text-primary">
													{row.name}
												</td>
												<td className="py-3 px-4 text-center text-text-muted">
													{row.shortCode}
												</td>
												<td className="py-3 px-4 text-center">
													{row.kills}
												</td>
												<td className="py-3 px-4 text-center">
													{row.placementPts}
												</td>
												<td className="py-3 px-4 text-center">
													{row.killPts}
												</td>
												<td className="py-3 px-4 text-center font-bold text-accent-signal">
													{row.totalPts}
												</td>
											</tr>
										))}
									</tbody>
								</table>
							) : (
								<LeagueStandings rows={shownStandings} />
							)}
						</div>
					)}
				</div>
			</main>
		</div>
	);
}

export default function CompetitionDetailPage(props: { params: Promise<{ slug: string }> }) {
	// useSearchParams (the game filter) needs a Suspense boundary
	return (
		<Suspense fallback={null}>
			<CompetitionDetail {...props} />
		</Suspense>
	);
}
