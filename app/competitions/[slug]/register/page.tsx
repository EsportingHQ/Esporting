'use client';

import { use, useEffect, useState } from 'react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
import { PublicNav } from '@/components/layout/public-nav';

type Game = { id: string; name: string };
type Player = { gamertag: string; name: string };
type Existing = { id: string; status: string; team_name: string; review_note: string | null } | null;

const field =
	'w-full bg-bg-void border border-border-line rounded px-3 py-2 text-sm text-text-primary focus:outline-none focus:border-accent-readout';
const label = 'block text-[10px] font-display font-bold uppercase tracking-wider text-text-muted mb-1';

export default function RegisterPage({ params }: { params: Promise<{ slug: string }> }) {
	const { slug } = use(params);
	const [state, setState] = useState<'loading' | 'signed_out' | 'closed' | 'ready' | 'missing'>('loading');
	const [comp, setComp] = useState<{ id: string; name: string } | null>(null);
	const [games, setGames] = useState<Game[]>([]);
	const [existing, setExisting] = useState<Existing>(null);
	const [teamName, setTeamName] = useState('');
	const [tag, setTag] = useState('');
	const [picked, setPicked] = useState<string[]>([]);
	const [players, setPlayers] = useState<Player[]>([{ gamertag: '', name: '' }, { gamertag: '', name: '' }]);
	const [contact, setContact] = useState('');
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);

	async function load() {
		const supabase = createClient();
		const { data: c } = await supabase
			.from('comp_instances')
			.select('id, name, status, kind, comp_game_titles(game_titles(id, name))')
			.eq('slug', slug)
			.is('deleted_at', null)
			.maybeSingle();
		if (!c) return setState('missing');
		setComp({ id: c.id, name: c.name });
		const gs = ((c.comp_game_titles ?? []) as unknown as { game_titles: Game | Game[] | null }[])
			.map((g) => (Array.isArray(g.game_titles) ? g.game_titles[0] : g.game_titles))
			.filter((g): g is Game => !!g);
		setGames(gs);
		if (gs.length === 1) setPicked([gs[0].id]);
		if (c.status !== 'registration' || c.kind !== 'tournament') return setState('closed');
		const {
			data: { user },
		} = await supabase.auth.getUser();
		if (!user) return setState('signed_out');
		const { data: mine } = await supabase
			.from('registration_requests')
			.select('id, status, team_name, review_note')
			.eq('comp_instance_id', c.id)
			.eq('user_id', user.id)
			.order('created_at', { ascending: false })
			.limit(1);
		setExisting((mine?.[0] as Existing) ?? null);
		setState('ready');
	}

	useEffect(() => {
		// eslint-disable-next-line react-hooks/set-state-in-effect
		void load();
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [slug]);

	async function submit() {
		if (!comp) return;
		setError(null);
		setBusy(true);
		const supabase = createClient();
		const { error: err } = await supabase.rpc('submit_registration', {
			p_comp: comp.id,
			p_team_name: teamName,
			p_team_tag: tag,
			p_games: picked,
			p_players: players.filter((p) => p.gamertag.trim()),
			p_contact: contact,
		});
		setBusy(false);
		if (err) return setError(err.message);
		await load();
	}

	async function withdraw() {
		if (!existing) return;
		const supabase = createClient();
		await supabase.rpc('withdraw_registration', { p_request: existing.id });
		await load();
	}

	const live = existing && (existing.status === 'pending' || existing.status === 'approved');

	return (
		<div className="flex-1 flex flex-col bg-bg-void text-text-primary min-h-screen">
			<PublicNav />
			<main className="max-w-xl w-full mx-auto px-4 py-8 space-y-6">
				<div>
					<Link href={`/competitions/${slug}`} className="text-xs text-text-muted hover:text-text-primary font-data">
						← {comp?.name ?? 'Competition'}
					</Link>
					<h1 className="font-display font-black text-2xl tracking-wider uppercase mt-2">Register your team</h1>
				</div>

				{state === 'loading' && <p className="text-sm text-text-muted">Loading…</p>}
				{state === 'missing' && <p className="text-sm text-text-muted">Competition not found.</p>}
				{state === 'closed' && <p className="text-sm text-text-muted">Registration is not open for this competition.</p>}
				{state === 'signed_out' && (
					<div className="border border-border-line bg-bg-surface rounded p-4 text-sm space-y-3">
						<p>Sign in with your player account to register a team.</p>
						<div className="flex gap-3">
							<Link href={`/login?next=${encodeURIComponent(`/competitions/${slug}/register`)}`} className="bg-accent-readout text-bg-void font-display font-black text-xs uppercase tracking-wider px-4 py-2 rounded">
								Sign in
							</Link>
							<Link href="/signup" className="border border-border-strong font-display font-black text-xs uppercase tracking-wider px-4 py-2 rounded">
								Create account
							</Link>
						</div>
					</div>
				)}

				{state === 'ready' && live && existing && (
					<div className="border border-border-line bg-bg-surface rounded p-4 space-y-2 text-sm">
						<p className="font-display font-bold uppercase">{existing.team_name}</p>
						{existing.status === 'pending' ? (
							<>
								<p className="text-text-muted">Your registration is waiting for the organiser to review it.</p>
								<button onClick={withdraw} className="text-xs text-state-loss underline cursor-pointer">
									Withdraw registration
								</button>
							</>
						) : (
							<p className="text-state-win font-semibold">Approved. Your team is in the competition.</p>
						)}
					</div>
				)}

				{state === 'ready' && !live && (
					<div className="space-y-4 bg-bg-surface border border-border-line rounded p-4">
						{existing?.status === 'rejected' && (
							<p className="text-xs text-state-loss">
								Your last registration was not accepted{existing.review_note ? `: ${existing.review_note}` : '.'} You can apply again.
							</p>
						)}
						<div className="grid grid-cols-3 gap-3">
							<div className="col-span-2">
								<span className={label}>Team name</span>
								<input value={teamName} onChange={(e) => setTeamName(e.target.value)} maxLength={40} className={field} />
							</div>
							<div>
								<span className={label}>Tag</span>
								<input value={tag} onChange={(e) => setTag(e.target.value)} maxLength={8} placeholder="FNC" className={field} />
							</div>
						</div>
						<div>
							<span className={label}>Games you are entering</span>
							<div className="flex flex-wrap gap-2">
								{games.map((g) => {
									const on = picked.includes(g.id);
									return (
										<button
											type="button"
											key={g.id}
											onClick={() => setPicked(on ? picked.filter((x) => x !== g.id) : [...picked, g.id])}
											className={`px-3 py-1.5 rounded border text-xs font-display font-bold uppercase tracking-wider cursor-pointer ${on ? 'bg-accent-readout text-bg-void border-accent-readout' : 'border-border-strong text-text-primary'}`}
										>
											{g.name}
										</button>
									);
								})}
							</div>
						</div>
						<div className="space-y-2">
							<span className={label}>Players (gamertag, real name optional)</span>
							{players.map((p, i) => (
								<div key={i} className="grid grid-cols-2 gap-2">
									<input value={p.gamertag} onChange={(e) => setPlayers(players.map((x, j) => (j === i ? { ...x, gamertag: e.target.value } : x)))} placeholder={`Player ${i + 1} gamertag`} maxLength={30} className={field} />
									<input value={p.name} onChange={(e) => setPlayers(players.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} placeholder="Real name (optional)" maxLength={60} className={field} />
								</div>
							))}
							{players.length < 20 && (
								<button type="button" onClick={() => setPlayers([...players, { gamertag: '', name: '' }])} className="text-xs text-accent-readout underline cursor-pointer">
									+ Add player
								</button>
							)}
						</div>
						<div>
							<span className={label}>Captain contact (phone or handle, for the organiser)</span>
							<input value={contact} onChange={(e) => setContact(e.target.value)} maxLength={80} className={field} />
						</div>
						{error && <p className="text-xs text-state-loss">{error}</p>}
						<button onClick={submit} disabled={busy} className="bg-accent-readout hover:bg-accent-readout/80 disabled:opacity-50 text-bg-void font-display font-black text-xs uppercase tracking-wider px-4 py-2.5 rounded cursor-pointer">
							{busy ? 'Submitting…' : 'Submit registration'}
						</button>
						<p className="text-[11px] text-text-muted">The organiser reviews every registration. Players only appear on the team once it is approved. Registration is free for now.</p>
					</div>
				)}
			</main>
		</div>
	);
}
