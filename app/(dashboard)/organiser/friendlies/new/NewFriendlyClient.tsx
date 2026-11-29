'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';

type Opt = { id: string; name: string };

const field =
	'w-full bg-bg-void border border-border-line rounded px-3 py-2 text-sm text-text-primary focus:outline-none focus:border-accent-readout';
const label = 'block text-[10px] font-display font-bold uppercase tracking-wider text-text-muted mb-1';

function TeamPicker({ value, onChange, teams, title, exclude }: { value: string; onChange: (id: string) => void; teams: Opt[]; title: string; exclude: string }) {
	const [q, setQ] = useState('');
	const shown = useMemo(() => {
		const s = q.trim().toLowerCase();
		return teams.filter((t) => t.id !== exclude && (!s || t.name.toLowerCase().includes(s))).slice(0, 80);
	}, [teams, q, exclude]);
	return (
		<div>
			<span className={label}>{title}</span>
			<input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search teams" className={`${field} mb-2`} />
			<select value={value} onChange={(e) => onChange(e.target.value)} className={field} size={5}>
				{shown.map((t) => (
					<option key={t.id} value={t.id}>
						{t.name}
					</option>
				))}
			</select>
		</div>
	);
}

export function NewFriendlyClient({ games, teams }: { games: Opt[]; teams: Opt[] }) {
	const router = useRouter();
	const [game, setGame] = useState(games[0]?.id ?? '');
	const [home, setHome] = useState('');
	const [away, setAway] = useState('');
	const [when, setWhen] = useState('');
	const [bestOf, setBestOf] = useState(1);
	const [region, setRegion] = useState('');
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);

	async function create() {
		setError(null);
		if (!game || !home || !away || !when) {
			setError('Pick a game, both teams and a date and time.');
			return;
		}
		setBusy(true);
		const supabase = createClient();
		const { data, error: err } = await supabase.rpc('create_friendly', {
			p_game: game,
			p_home: home,
			p_away: away,
			p_at: new Date(when).toISOString(),
			p_best_of: bestOf,
			p_region: region || null,
		});
		setBusy(false);
		if (err) {
			setError(err.message);
			return;
		}
		const res = data as { match_id: string };
		router.push(`/contributor/matches/${res.match_id}`);
	}

	return (
		<div className="space-y-4 bg-bg-surface border border-border-line rounded p-4">
			<div>
				<span className={label}>Game</span>
				<select value={game} onChange={(e) => setGame(e.target.value)} className={field}>
					{games.map((g) => (
						<option key={g.id} value={g.id}>
							{g.name}
						</option>
					))}
				</select>
			</div>
			<div className="grid sm:grid-cols-2 gap-4">
				<TeamPicker title="Home team" value={home} onChange={setHome} teams={teams} exclude={away} />
				<TeamPicker title="Away team" value={away} onChange={setAway} teams={teams} exclude={home} />
			</div>
			<div className="grid sm:grid-cols-3 gap-4">
				<div className="sm:col-span-2">
					<span className={label}>Date and time</span>
					<input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} className={field} />
				</div>
				<div>
					<span className={label}>Best of</span>
					<input type="number" min={1} max={99} value={bestOf} onChange={(e) => setBestOf(Math.min(99, Math.max(1, Number(e.target.value) || 1)))} className={field} />
				</div>
			</div>
			<div>
				<span className={label}>Region (optional)</span>
				<input value={region} onChange={(e) => setRegion(e.target.value)} maxLength={60} placeholder="e.g. Lagos, Nigeria" className={field} />
			</div>
			{error && <p className="text-xs text-state-loss">{error}</p>}
			<button
				onClick={create}
				disabled={busy}
				className="bg-accent-readout hover:bg-accent-readout/80 disabled:opacity-50 text-bg-void font-display font-black text-xs uppercase tracking-wider px-4 py-2.5 rounded cursor-pointer"
			>
				{busy ? 'Creating…' : 'Create friendly'}
			</button>
			<p className="text-[11px] text-text-muted">You are the reporter for this match. You can open the match room right after creating it.</p>
		</div>
	);
}
