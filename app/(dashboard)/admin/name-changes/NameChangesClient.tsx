'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';

export type NameChangeRow = {
	id: string;
	user_id: string;
	old_name: string | null;
	new_name: string;
	reason: string;
	proof_text: string | null;
	proof_path: string | null;
	status: 'pending' | 'approved' | 'rejected';
	review_note: string | null;
	created_at: string;
};

export default function NameChangesClient({ rows }: { rows: NameChangeRow[] }) {
	const router = useRouter();
	const [supabase] = useState(() => createClient());
	const [busy, setBusy] = useState<string | null>(null);
	const [notes, setNotes] = useState<Record<string, string>>({});
	const [error, setError] = useState<string | null>(null);
	const pending = rows.filter((r) => r.status === 'pending');
	const done = rows.filter((r) => r.status !== 'pending');

	async function openProof(path: string) {
		setError(null);
		const { data, error: e } = await supabase.storage.from('name-proofs').createSignedUrl(path, 300);
		if (e || !data) return setError(e?.message ?? 'Could not open the file');
		window.open(data.signedUrl, '_blank', 'noopener');
	}

	async function review(id: string, approve: boolean) {
		setBusy(id);
		setError(null);
		const { error: e } = await supabase.rpc('review_name_change', {
			p_id: id,
			p_approve: approve,
			p_note: notes[id]?.trim() || null,
		});
		setBusy(null);
		if (e) return setError(e.message);
		router.refresh();
	}

	return (
		<div className="space-y-8 font-body">
			<div>
				<h2 className="font-display font-black text-2xl tracking-wider text-text-primary uppercase">Name Changes</h2>
				<p className="text-xs text-text-muted font-data mt-1 uppercase">
					Organiser name change requests ({pending.length} waiting)
				</p>
			</div>

			{error && (
				<div className="bg-state-alert/10 border border-state-alert/30 text-state-alert rounded px-4 py-3 text-xs">{error}</div>
			)}

			<div className="space-y-3">
				{pending.length === 0 && <p className="text-xs text-text-muted italic">No name changes waiting.</p>}
				{pending.map((r) => (
					<div key={r.id} className="bg-bg-surface border border-border-line rounded p-4 space-y-3 text-xs">
						<p className="text-text-primary">
							<span className="text-text-muted">{r.old_name ?? 'Unnamed'}</span>
							<span className="mx-2 text-text-muted">→</span>
							<span className="font-display font-black text-sm">{r.new_name}</span>
						</p>
						<p className="text-text-primary whitespace-pre-wrap">
							<span className="text-text-muted">Reason: </span>
							{r.reason}
						</p>
						{r.proof_text && (
							<p className="text-text-primary break-words">
								<span className="text-text-muted">Proof: </span>
								{/^https?:\/\//i.test(r.proof_text) ? (
									<a href={r.proof_text} target="_blank" rel="noopener noreferrer" className="text-accent-readout underline">
										{r.proof_text}
									</a>
								) : (
									r.proof_text
								)}
							</p>
						)}
						{r.proof_path && (
							<button type="button" onClick={() => openProof(r.proof_path!)} className="text-accent-readout underline">
								Open proof document
							</button>
						)}
						<input
							placeholder="Note to the organiser (optional)"
							value={notes[r.id] ?? ''}
							onChange={(e) => setNotes({ ...notes, [r.id]: e.target.value })}
							className="w-full bg-bg-void border border-border-line rounded px-3 py-2 text-xs"
						/>
						<div className="flex gap-2">
							<button
								disabled={busy === r.id}
								onClick={() => review(r.id, true)}
								className="px-4 py-2 rounded bg-accent-primary text-white font-display font-bold uppercase tracking-wider disabled:opacity-50"
							>
								Approve
							</button>
							<button
								disabled={busy === r.id}
								onClick={() => review(r.id, false)}
								className="px-4 py-2 rounded border border-border-line text-text-muted font-display font-bold uppercase tracking-wider disabled:opacity-50"
							>
								Reject
							</button>
						</div>
					</div>
				))}
			</div>

			{done.length > 0 && (
				<div className="space-y-2">
					<h3 className="font-display font-bold text-xs uppercase tracking-widest text-text-muted">Reviewed</h3>
					{done.map((r) => (
						<p key={r.id} className="text-xs text-text-muted">
							{r.old_name ?? 'Unnamed'} → {r.new_name} · {r.status}
							{r.review_note ? ` · ${r.review_note}` : ''}
						</p>
					))}
				</div>
			)}
		</div>
	);
}
