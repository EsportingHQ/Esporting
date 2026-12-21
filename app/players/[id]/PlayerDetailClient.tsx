'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Modal, modalButton } from '@/components/ui/Modal';
import { PublicNav } from '@/components/layout/public-nav';
import FormSection from '@/components/profile/FormSection';
import { Shield, Play, Flame, History } from 'lucide-react';
import { usePlayerDetail, playerStats, type MvpEntry } from '@/hooks/usePlayerDetail';
import ScopeFilter from '@/components/profile/ScopeFilter';
import { inScope, sortNewestFirst, type MatchScope } from '@/lib/profile-form';

export function PlayerDetailClient({ id }: { id: string }) {
	const { player, assignments, teamHistory, form: allForm, mvps: allMvps, isLoading, notFound, error } =
		usePlayerDetail(id);
	const [openMvp, setOpenMvp] = useState<'match' | 'map' | null>(null);
	const [scope, setScope] = useState<MatchScope>('all');
	const form = sortNewestFirst(inScope(allForm, scope));
	const mvps = { match: inScope(allMvps.match, scope), map: inScope(allMvps.map, scope) };
	const list: MvpEntry[] = openMvp ? mvps[openMvp] : [];

	if (isLoading) {
		return (
			<div className="min-h-screen bg-bg-void text-text-primary">
				<PublicNav />
				<main className="max-w-7xl mx-auto px-4 py-12">
					<p className="text-sm text-text-muted">Loading player...</p>
				</main>
			</div>
		);
	}

	if (notFound || !player) {
		return (
			<div className="min-h-screen bg-bg-void text-text-primary">
				<PublicNav />
				<main className="max-w-7xl mx-auto px-4 py-12 space-y-4">
					<h1 className="font-display text-2xl font-black uppercase">
						Player not found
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
						Unable to load player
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
				{/* Profile Card / Info */}
				<section className="lg:col-span-2 space-y-8">
					<div className="bg-bg-surface border border-border-line rounded p-6 flex flex-col sm:flex-row items-center sm:items-start gap-6">
						<div className="w-20 h-20 rounded bg-bg-void border border-border-line flex items-center justify-center font-display font-black text-3xl text-accent-readout shrink-0 shadow-inner">
							{player.displayName.substring(0, 2).toUpperCase()}
						</div>

						<div className="space-y-3 text-center sm:text-left">
							<div>
								<h1 className="font-display font-black text-2xl tracking-wider uppercase leading-tight">
									{player.displayName}
								</h1>
								<span className="text-xs font-data text-accent-readout">
									@{player.username}
								</span>
							</div>

							<p className="text-xs text-text-muted max-w-lg leading-relaxed font-body">
								{player.bio}
							</p>

							<div className="pt-2">
								<span className="text-[10px] text-text-muted font-display font-bold uppercase block mb-1">
									CURRENT SQUAD
								</span>
								{player.teamSlug ? (
									<Link
										href={`/teams/${player.teamSlug}`}
										className="inline-flex items-center gap-2 bg-bg-void hover:bg-bg-void/50 border border-border-line px-3 py-1.5 rounded transition-colors text-xs font-body"
									>
										{player.teamLogo ? (
											// eslint-disable-next-line @next/next/no-img-element
											<img loading="lazy" decoding="async" src={player.teamLogo} alt="" className="w-5 h-5 rounded object-cover" />
										) : (
											<Shield className="w-4 h-4 text-text-muted" />
										)}
										<span className="font-medium text-text-primary uppercase">
											{player.teamName ?? 'Unassigned'}
										</span>
									</Link>
								) : (
									<div className="inline-flex items-center gap-2 bg-bg-void border border-border-line px-3 py-1.5 rounded text-xs font-body text-text-muted">
										<Shield className="w-4 h-4" />
										<span>Unassigned</span>
									</div>
								)}
							</div>
						</div>
					</div>

					{/* Stats matrix */}
					<div className="flex justify-end">
						<ScopeFilter value={scope} onChange={setScope} />
					</div>
					<div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
						{playerStats(allForm, allMvps, scope).map((stat) => {
							const body = (
								<>
									<span className="block text-[9px] text-text-muted font-display font-bold uppercase tracking-wider mb-1">
										{stat.label}
									</span>
									<span className="font-data font-bold text-xl text-text-primary">
										{stat.value}
									</span>
								</>
							);
							const cls = 'bg-bg-surface border border-border-line p-4 rounded text-center';
							const kind = stat.mvp;
							return kind ? (
								<button
									key={stat.label}
									type="button"
									onClick={() => setOpenMvp(kind)}
									className={`${cls} hover:border-accent-readout/40 transition-colors cursor-pointer`}
									aria-label={`${stat.label}: ${stat.value}. Show details`}
								>
									{body}
								</button>
							) : (
								<div key={stat.label} className={cls}>
									{body}
								</div>
							);
						})}
					</div>

					<FormSection entries={form} />
				</section>

				{/* Sidebar right: Game assignments */}
				<section className="space-y-6">
					<div className="bg-bg-surface border border-border-line rounded p-4 space-y-4">
						<div className="flex items-center gap-2 border-b border-border-line pb-2">
							<History className="w-4 h-4 text-accent-readout" />
							<h3 className="font-display font-bold text-sm tracking-wider uppercase">
								TEAM HISTORY
							</h3>
						</div>
						{teamHistory.length === 0 ? (
							<p className="text-xs text-text-muted font-body">No team history yet.</p>
						) : (
							<ol className="space-y-3 font-body">
								{teamHistory.map((t, i) => {
									const fmt = (d: string) =>
										new Date(d).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' });
									return (
										<li key={`${t.teamId}-${t.joinedAt}-${i}`}>
											<Link
												href={`/teams/${t.teamSlug}`}
												className="p-3 bg-bg-void border border-border-line rounded flex items-center gap-3 text-xs hover:border-accent-readout/30 transition-colors"
											>
												{t.teamLogo ? (
													// eslint-disable-next-line @next/next/no-img-element
													<img loading="lazy" decoding="async" src={t.teamLogo} alt="" className="w-8 h-8 rounded object-cover shrink-0" />
												) : (
													<Shield className="w-8 h-8 text-text-muted shrink-0" />
												)}
												<div className="min-w-0 flex-1">
													<span className="block font-display font-bold text-text-primary truncate">{t.teamName}</span>
													<span className="text-[10px] text-text-muted">
														{t.role} · {fmt(t.joinedAt)} – {t.leftAt ? fmt(t.leftAt) : 'Present'}
													</span>
												</div>
												<span
													className={`text-[9px] font-display font-bold uppercase tracking-wider px-1.5 py-0.5 rounded border ${
														t.leftAt
															? 'border-border-line text-text-muted'
															: 'border-accent-readout/40 text-accent-readout'
													}`}
												>
													{t.leftAt ? 'Past' : 'Current'}
												</span>
											</Link>
										</li>
									);
								})}
							</ol>
						)}
					</div>

					<div className="bg-bg-surface border border-border-line rounded p-4 space-y-4">
						<div className="flex items-center gap-2 border-b border-border-line pb-2">
							<Flame className="w-4 h-4 text-accent-signal" />
							<h3 className="font-display font-bold text-sm tracking-wider uppercase">
								GAME DISCIPLINE
							</h3>
						</div>

						<div className="space-y-3 font-body">
							{assignments.length === 0 && (
								<p className="text-xs text-text-muted">Not entered in any competition yet.</p>
							)}
							{assignments.map((a) => (
								<Link
									key={`${a.competitionSlug}-${a.teamId}-${a.gameId}`}
									href={`/competitions/${a.competitionSlug}`}
									className="p-3 bg-bg-void border border-border-line rounded flex items-center justify-between text-xs hover:border-accent-readout/30 transition-colors"
								>
									<div className="flex items-center gap-2 min-w-0">
										{a.teamLogo && (
											// eslint-disable-next-line @next/next/no-img-element
											<img loading="lazy" decoding="async" src={a.teamLogo} alt="" className="w-7 h-7 rounded object-cover shrink-0" />
										)}
										<div className="min-w-0">
											<span className="block font-display font-bold text-text-primary">{a.gameName}</span>
											<span className="text-[10px] text-text-muted">
												{a.teamName} · {a.competitionName}
											</span>
										</div>
									</div>
									<Play className="w-4 h-4 text-accent-readout shrink-0 ml-2" />
								</Link>
							))}
						</div>
					</div>
				</section>
			</main>

			<Modal
				open={openMvp !== null}
				title={openMvp === 'map' ? 'Map MVP awards' : 'Match MVP awards'}
				onClose={() => setOpenMvp(null)}
			>
				<div className="space-y-3 text-sm">
					{list.length === 0 ? (
						<p className="text-text-muted">None yet.</p>
					) : (
						<ul className="max-h-[50vh] divide-y divide-border-line overflow-y-auto rounded border border-border-line">
							{list.map((m) => (
								<li key={m.id} className="space-y-0.5 px-3 py-2">
									<p className="font-semibold text-text-primary">
										{[m.mapName, m.modeName].filter(Boolean).join(' · ') ||
											(m.kind === 'match' ? 'Overall match MVP' : 'Game MVP')}
									</p>
									<p className="text-xs text-text-muted">
										{[
											m.gameName,
											m.mapNumber ? `Game ${m.mapNumber}` : null,
											m.opponentName ? `vs ${m.opponentName}` : null,
											m.competitionName,
											m.at ? new Date(m.at).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' }) : null,
										]
											.filter(Boolean)
											.join(' · ')}
									</p>
								</li>
							))}
						</ul>
					)}
					<div className="flex justify-end">
						<button type="button" onClick={() => setOpenMvp(null)} className={modalButton}>
							Close
						</button>
					</div>
				</div>
			</Modal>
		</div>
	);
}
