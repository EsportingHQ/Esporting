'use client';

import { useState } from 'react';
import { Modal, modalButton, modalPrimary } from '@/components/ui/Modal';

// Shown when a football game or match ends level.
// Knockouts must have a winner, so penalties are required there. Elsewhere it is a yes or no.
export default function PenaltyDialog({
	open,
	required,
	homeName,
	awayName,
	scoreText,
	onConfirm,
	onClose,
}: {
	open: boolean;
	required: boolean;
	homeName: string;
	awayName: string;
	scoreText: string;
	onConfirm: (pens: { home: string; away: string } | null) => Promise<void> | void;
	onClose: () => void;
}) {
	const [step, setStep] = useState<'ask' | 'score'>('ask');
	const [home, setHome] = useState('');
	const [away, setAway] = useState('');
	const [busy, setBusy] = useState(false);
	const [err, setErr] = useState<string | null>(null);
	const showScore = required || step === 'score';

	function reset() {
		setStep('ask');
		setHome('');
		setAway('');
		setErr(null);
	}

	function close() {
		if (busy) return;
		reset();
		onClose();
	}

	async function submit(pens: { home: string; away: string } | null) {
		setErr(null);
		if (pens) {
			const h = Number(pens.home);
			const a = Number(pens.away);
			if (pens.home === '' || pens.away === '' || !Number.isInteger(h) || !Number.isInteger(a) || h < 0 || a < 0) {
				return setErr('Enter the penalty score for both teams.');
			}
			if (h === a) return setErr('A shoot-out cannot end level.');
		}
		setBusy(true);
		try {
			await onConfirm(pens);
			setBusy(false);
			reset();
		} catch (e) {
			setBusy(false);
			setErr(e instanceof Error ? e.message : 'Something went wrong');
		}
	}

	const field = 'mt-1 w-full rounded-lg border border-border-line bg-bg-surface px-3 py-2 text-sm text-text-primary';

	return (
		<Modal open={open} title="Level after full time" onClose={close} busy={busy}>
			<div className="space-y-3 text-sm">
				<p className="text-text-muted">
					{homeName} {scoreText} {awayName}.{' '}
					{required ? 'A knockout needs a winner, so enter the penalty shoot-out score.' : 'Does it go to penalties?'}
				</p>
				{showScore ? (
					<div className="grid grid-cols-2 gap-3">
						<label className="text-xs text-text-muted">
							{homeName} penalties
							<input value={home} onChange={(e) => setHome(e.target.value)} type="number" min="0" className={field} autoFocus />
						</label>
						<label className="text-xs text-text-muted">
							{awayName} penalties
							<input value={away} onChange={(e) => setAway(e.target.value)} type="number" min="0" className={field} />
						</label>
					</div>
				) : null}
				{err ? <p className="text-xs text-red-400">{err}</p> : null}
				<div className="flex flex-wrap justify-end gap-2">
					<button type="button" className={modalButton} onClick={close} disabled={busy}>
						Back
					</button>
					{showScore ? (
						<button type="button" className={modalPrimary} onClick={() => submit({ home, away })} disabled={busy}>
							Save penalties and end
						</button>
					) : (
						<>
							<button type="button" className={modalButton} onClick={() => submit(null)} disabled={busy}>
								No, end as a draw
							</button>
							<button type="button" className={modalPrimary} onClick={() => setStep('score')} disabled={busy}>
								Yes, penalties
							</button>
						</>
					)}
				</div>
			</div>
		</Modal>
	);
}
