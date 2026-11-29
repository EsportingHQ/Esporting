'use client';

import { useCallback, useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';

type Req = {
	id: string;
	team_name: string;
	team_tag: string | null;
	players: { gamertag: string; name: string | null }[];
	contact: string | null;
	team_exists: boolean;
	status: string;
	game_title_ids: string[];
	created_at: string;
};

// Teams that applied from the public registration page. Approving puts the team and squad into the
// competition; rejecting leaves them out. Nothing reaches a roster before approval.
export default function RegistrationRequests({
	compId,
	gameNames,
	onChanged,
}: {
	compId: string;
	gameNames: Record<string, string>;
	onChanged: () => void;
}) {
	const [rows, setRows] = useState<Req[]>([]);
	const [busy, setBusy] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);

	const load = useCallback(async () => {
		const supabase = createClient();
		const { data } = await supabase
			.from('registration_requests')
			.select('id, team_name, team_tag, players, contact, team_exists, status, game_title_ids, created_at')
			.eq('comp_instance_id', compId)
			.eq('status', 'pending')
			.order('created_at', { ascending: true });
		setRows((data ?? []) as Req[]);
	}, [compId]);

	useEffect(() => {
		// eslint-disable-next-line react-hooks/set-state-in-effect
		void load();
	}, [load]);

	async function review(id: string, approve: boolean) {
		setError(null);
		setBusy(id);
		const supabase = createClient();
		const { error: err } = await supabase.rpc('review_registration', { p_request: id, p_approve: approve, p_note: null });
		setBusy(null);
		if (err) return setError(err.message);
		await load();
		if (approve) onChanged();
	}

	if (rows.length === 0) return null;

	return (
		<div className="bg-bg-surface border border-accent-readout/40 rounded p-4 space-y-3">
			<h4 className="font-display font-bold text-sm uppercase tracking-wider text-text-primary">
				Registration requests ({rows.length})
			</h4>
			{error && <p className="text-xs text-state-loss">{error}</p>}
			{rows.map((r) => (
				<div key={r.id} className="border border-border-line rounded p-3 text-xs space-y-2">
					<div className="flex items-start justify-between gap-3">
						<div className="min-w-0">
							<p className="font-display font-black text-sm uppercase text-text-primary">
								{r.team_name} {r.team_tag ? <span className="text-text-muted">[{r.team_tag}]</span> : null}
							</p>
							<p className="text-text-muted">{r.game_title_ids.map((g) => gameNames[g] ?? 'Game').join(' · ')}</p>
							{r.contact && <p className="text-text-muted">Contact: {r.contact}</p>}
						</div>
						<div className="flex gap-2 shrink-0">
							<button
								disabled={busy === r.id}
								onClick={() => review(r.id, true)}
								className="px-3 py-1.5 rounded bg-accent-readout text-bg-void font-display font-black uppercase tracking-wider disabled:opacity-50 cursor-pointer"
							>
								Approve
							</button>
							<button
								disabled={busy === r.id}
								onClick={() => review(r.id, false)}
								className="px-3 py-1.5 rounded border border-state-loss/50 text-state-loss font-display font-black uppercase tracking-wider disabled:opacity-50 cursor-pointer"
							>
								Reject
							</button>
						</div>
					</div>
					{r.team_exists && (
						<p className="text-state-alert">
							A team with this name already exists on the platform. Approving adds these players to that team, so check it is the same team.
						</p>
					)}
					<p className="text-text-muted">
						Players: {r.players.map((p) => (p.name ? `${p.gamertag} (${p.name})` : p.gamertag)).join(', ')}
					</p>
				</div>
			))}
		</div>
	);
}
