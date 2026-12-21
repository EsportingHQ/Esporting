'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Check } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import LogoUpload from '@/components/ui/LogoUpload';
import { Modal, modalButton, modalPrimary } from '@/components/ui/Modal';
import { TierBadge, TIER_INFO, type OrganiserTier } from '@/components/organiser/TierBadge';

export type TierRequest = {
	id: string;
	requested_tier: 'community' | 'business';
	status: 'pending' | 'approved' | 'rejected';
	review_note: string | null;
	created_at: string;
};

export type NameRequest = {
	id: string;
	new_name: string;
	status: 'pending' | 'approved' | 'rejected';
	review_note: string | null;
	created_at: string;
};

const PROOF_TYPES: Record<string, string> = {
	'image/png': 'png',
	'image/jpeg': 'jpg',
	'image/webp': 'webp',
	'application/pdf': 'pdf',
};

const ORDER: OrganiserTier[] = ['trial', 'community', 'business'];
const field =
	'w-full bg-bg-void border border-border-line rounded px-3 py-2 text-sm text-text-primary focus:outline-none focus:border-accent-primary';

export default function ProfileClient({
	name,
	email,
	tier,
	orgName,
	liveCount,
	requests,
	avatarUrl,
	userId,
	nameRequests,
}: {
	name: string;
	email: string;
	tier: OrganiserTier;
	orgName: string;
	liveCount: number;
	requests: TierRequest[];
	avatarUrl: string | null;
	userId: string;
	nameRequests: NameRequest[];
}) {
	const router = useRouter();
	const [supabase] = useState(() => createClient());
	const options = ORDER.filter((t) => ORDER.indexOf(t) > ORDER.indexOf(tier)) as ('community' | 'business')[];
	const [target, setTarget] = useState<'community' | 'business'>(options[0] ?? 'business');
	const [org, setOrg] = useState(orgName);
	const [regNo, setRegNo] = useState('');
	const [evidence, setEvidence] = useState('');
	const [busy, setBusy] = useState(false);
	const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
	const [logo, setLogo] = useState<string | null>(avatarUrl);
	const [logoMsg, setLogoMsg] = useState<string | null>(null);
	const [nameOpen, setNameOpen] = useState(false);
	const [newName, setNewName] = useState('');
	const [reason, setReason] = useState('');
	const [proofText, setProofText] = useState('');
	const [proofFile, setProofFile] = useState<File | null>(null);
	const [nameBusy, setNameBusy] = useState(false);
	const [nameMsg, setNameMsg] = useState<string | null>(null);
	const pendingName = nameRequests.find((r) => r.status === 'pending');
	const lastName = nameRequests.find((r) => r.status !== 'pending');
	const shownName = orgName || name;
	const pending = requests.find((r) => r.status === 'pending');
	const lastReviewed = requests.find((r) => r.status !== 'pending');

	async function saveLogo(url: string) {
		setLogoMsg(null);
		const { error } = await supabase.from('profiles').update({ avatar_url: url }).eq('id', userId);
		if (error) return setLogoMsg(error.message);
		setLogo(url);
		router.refresh();
	}

	async function sendNameRequest() {
		setNameMsg(null);
		if (!newName.trim()) return setNameMsg('Enter the new name');
		if (!reason.trim()) return setNameMsg('Tell us why the name is changing');
		if (!proofText.trim() && !proofFile) return setNameMsg('Add proof: a document or a link that shows the change');
		setNameBusy(true);
		let path: string | null = null;
		if (proofFile) {
			const ext = PROOF_TYPES[proofFile.type];
			if (!ext) { setNameBusy(false); return setNameMsg('Proof must be a PNG, JPG, WebP or PDF'); }
			if (proofFile.size > 5 * 1024 * 1024) { setNameBusy(false); return setNameMsg('Proof must be under 5 MB'); }
			path = `${userId}/${crypto.randomUUID()}.${ext}`;
			const { error: upErr } = await supabase.storage.from('name-proofs').upload(path, proofFile, { contentType: proofFile.type });
			if (upErr) { setNameBusy(false); return setNameMsg(upErr.message); }
		}
		const { error } = await supabase.rpc('request_name_change', {
			p_new: newName,
			p_reason: reason,
			p_proof_text: proofText,
			p_proof_path: path,
		});
		setNameBusy(false);
		if (error) return setNameMsg(error.message);
		setNameOpen(false);
		setNewName(''); setReason(''); setProofText(''); setProofFile(null);
		router.refresh();
	}

	async function submit(e: React.FormEvent) {
		e.preventDefault();
		setBusy(true);
		setMsg(null);
		const { error } = await supabase.rpc('request_tier_upgrade', {
			p_tier: target,
			p_org_name: org,
			p_registration_no: regNo,
			p_evidence: evidence,
		});
		setBusy(false);
		if (error) return setMsg({ text: error.message, ok: false });
		setMsg({ text: 'Request sent. Esporting will review it.', ok: true });
		router.refresh();
	}

	return (
		<div className="space-y-8 font-body max-w-3xl">
			<div className="flex flex-col sm:flex-row sm:items-center gap-4">
				<div className="w-16 h-16 rounded-2xl bg-accent-primary/15 border border-accent-primary/30 flex items-center justify-center font-display font-black text-2xl text-accent-glow overflow-hidden shrink-0">
					{logo ? (
						// eslint-disable-next-line @next/next/no-img-element
						<img loading="lazy" decoding="async" src={logo} alt="" className="w-full h-full object-cover" />
					) : (
						shownName.slice(0, 1).toUpperCase()
					)}
				</div>
				<div className="space-y-1 min-w-0">
					<h2 className="font-display font-black text-2xl tracking-wide text-text-primary truncate">{shownName}</h2>
					<p className="text-xs text-text-muted truncate">{email}</p>
					<TierBadge tier={tier} />
				</div>
			</div>

			{/* Company logo */}
			<div className="bg-bg-surface border border-border-line rounded-xl p-4 space-y-2">
				<h3 className="font-display font-bold text-xs uppercase tracking-widest text-text-muted">Company logo</h3>
				<LogoUpload value={logo} onUploaded={saveLogo} label="Company logo" />
				{logoMsg && <p className="text-xs text-state-loss">{logoMsg}</p>}
			</div>

			{/* Name change (needs approval) */}
			<div className="bg-bg-surface border border-border-line rounded-xl p-4 space-y-2 text-xs">
				<h3 className="font-display font-bold text-xs uppercase tracking-widest text-text-muted">Organisation name</h3>
				<p className="text-text-primary">{shownName}</p>
				{pendingName ? (
					<p className="text-state-alert">
						Your request to change the name to <strong>{pendingName.new_name}</strong> is waiting for Esporting to verify it.
					</p>
				) : (
					<>
						{lastName?.status === 'rejected' && (
							<p className="text-state-loss">
								Your last name change was not approved{lastName.review_note ? `: ${lastName.review_note}` : '.'}
							</p>
						)}
						{lastName?.status === 'approved' && <p className="text-state-win">Your name was updated to {lastName.new_name}.</p>}
						<button
							type="button"
							onClick={() => setNameOpen(true)}
							className="text-[11px] font-display font-bold uppercase tracking-wider text-accent-glow"
						>
							Request a name change
						</button>
					</>
				)}
				<p className="text-text-muted">Name changes are checked by Esporting, so you will be asked for the reason and proof.</p>
			</div>

			<Modal open={nameOpen} title="Request a name change" onClose={() => setNameOpen(false)} busy={nameBusy}>
				<div className="space-y-3 text-xs">
					<div className="space-y-1">
						<label className="text-[10px] font-display font-bold uppercase tracking-wider text-text-muted">New name</label>
						<input value={newName} onChange={(e) => setNewName(e.target.value)} maxLength={80} className={field} />
					</div>
					<div className="space-y-1">
						<label className="text-[10px] font-display font-bold uppercase tracking-wider text-text-muted">Why is the name changing?</label>
						<textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} className={field} placeholder="e.g. We rebranded, or our business registration name changed" />
					</div>
					<div className="space-y-1">
						<label className="text-[10px] font-display font-bold uppercase tracking-wider text-text-muted">Proof: a link</label>
						<input value={proofText} onChange={(e) => setProofText(e.target.value)} className={field} placeholder="Website, social page or CAC details that show the new name" />
					</div>
					<div className="space-y-1">
						<label className="text-[10px] font-display font-bold uppercase tracking-wider text-text-muted">Proof: a document (optional)</label>
						<input type="file" accept="image/png,image/jpeg,image/webp,application/pdf" onChange={(e) => setProofFile(e.target.files?.[0] ?? null)} className="text-xs text-text-muted" />
						<p className="text-[10px] text-text-muted">PNG, JPG, WebP or PDF, up to 5 MB. Only you and Esporting can see it.</p>
					</div>
					{nameMsg && <p className="text-state-loss">{nameMsg}</p>}
					<div className="flex justify-end gap-2">
						<button type="button" className={modalButton} onClick={() => setNameOpen(false)} disabled={nameBusy}>Cancel</button>
						<button type="button" className={modalPrimary} onClick={sendNameRequest} disabled={nameBusy}>{nameBusy ? 'Sending...' : 'Send for review'}</button>
					</div>
				</div>
			</Modal>

			{/* Tier ladder */}
			<div className="space-y-3">
				<h3 className="font-display font-bold text-xs uppercase tracking-widest text-text-muted">Organiser levels</h3>
				<div className="grid sm:grid-cols-3 gap-3">
					{ORDER.map((t) => {
						const current = t === tier;
						const reached = ORDER.indexOf(t) <= ORDER.indexOf(tier);
						return (
							<div
								key={t}
								className={`rounded-xl border p-4 space-y-2 ${
									current ? 'border-accent-primary bg-accent-primary/[0.06]' : 'border-border-line bg-bg-surface'
								}`}
							>
								<div className="flex items-center justify-between">
									<span className="font-display font-bold text-sm text-text-primary">{TIER_INFO[t].label}</span>
									{reached && <Check className="w-4 h-4 text-accent-cyan" />}
								</div>
								<p className="text-xs text-text-muted leading-relaxed">{TIER_INFO[t].blurb}</p>
								{current && (
									<span className="text-[10px] font-display font-bold uppercase tracking-wider text-accent-glow">
										You are here
									</span>
								)}
							</div>
						);
					})}
				</div>
			</div>

			{tier === 'trial' && (
				<div className="bg-bg-surface border border-border-line rounded-xl p-4 text-xs space-y-1">
					<p className="font-display font-bold uppercase tracking-wider text-text-muted">Your trial limits</p>
					<p className="text-text-primary">
						Live tournaments: {liveCount} of 1 · Teams per tournament: up to 8
					</p>
					<p className="text-text-muted">Esporting looks at your first tournament after it ends before upgrading you.</p>
				</div>
			)}

			{/* Upgrade request */}
			{options.length > 0 && (
				<div className="space-y-3">
					<h3 className="font-display font-bold text-xs uppercase tracking-widest text-text-muted">Ask for an upgrade</h3>
					{pending ? (
						<div className="bg-state-alert/10 border border-state-alert/30 text-state-alert rounded-xl p-4 text-xs">
							Your request for {TIER_INFO[pending.requested_tier].label} is waiting for review.
						</div>
					) : (
						<form onSubmit={submit} className="bg-bg-surface border border-border-line rounded-xl p-5 space-y-4">
							{lastReviewed?.status === 'rejected' && (
								<p className="text-xs text-state-loss">
									Your last request was not approved{lastReviewed.review_note ? `: ${lastReviewed.review_note}` : '.'}
								</p>
							)}
							<div className="flex gap-2">
								{options.map((o) => (
									<button
										key={o}
										type="button"
										onClick={() => setTarget(o)}
										className={`px-4 py-2 rounded-lg border text-xs font-display font-bold ${
											target === o
												? 'bg-accent-primary text-white border-accent-primary'
												: 'border-border-line text-text-muted'
										}`}
									>
										{TIER_INFO[o].label}
									</button>
								))}
							</div>
							<div className="space-y-1">
								<label className="text-[10px] font-display font-bold uppercase tracking-wider text-text-muted">
									Organisation name
								</label>
								<input value={org} onChange={(e) => setOrg(e.target.value)} className={field} />
							</div>
							{target === 'business' && (
								<div className="space-y-1">
									<label className="text-[10px] font-display font-bold uppercase tracking-wider text-text-muted">
										CAC registration number
									</label>
									<input value={regNo} onChange={(e) => setRegNo(e.target.value)} placeholder="e.g. RC1234567" className={field} />
								</div>
							)}
							<div className="space-y-1">
								<label className="text-[10px] font-display font-bold uppercase tracking-wider text-text-muted">
									{target === 'business'
										? 'Website, socials and anything that proves the business'
										: 'Where we can see your community: socials, past events, school or club details'}
								</label>
								<textarea value={evidence} onChange={(e) => setEvidence(e.target.value)} rows={4} className={field} />
							</div>
							{msg && <p className={`text-xs ${msg.ok ? 'text-state-win' : 'text-state-loss'}`}>{msg.text}</p>}
							<button
								disabled={busy}
								className="px-5 py-2.5 rounded-lg bg-accent-primary text-white font-display font-black text-xs uppercase tracking-wider disabled:opacity-50"
							>
								{busy ? 'Sending...' : 'Send request'}
							</button>
						</form>
					)}
				</div>
			)}
		</div>
	);
}
