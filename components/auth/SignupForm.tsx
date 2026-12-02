'use client';

import { useActionState, useState, startTransition } from 'react';
import { signup, type AuthState } from '@/lib/actions/auth';
import PasswordInput from '@/components/ui/PasswordInput';
import TurnstileWidget from '@/components/ui/TurnstileWidget';
import OrganiserFields, { type OrganiserValues } from '@/components/auth/OrganiserFields';

const field =
  'w-full bg-bg-void border border-border-line rounded px-4 py-2.5 text-text-primary placeholder-text-muted/40 focus:outline-none focus:border-accent-readout text-sm font-body transition-colors';
const label =
  'block text-xs font-display font-bold text-text-muted mb-1.5 uppercase tracking-wider';

/** Inputs are controlled and the form is submitted by hand, so a failed attempt never clears what was typed. */
export default function SignupForm({ defaultType = '' }: { defaultType?: string }) {
  const [state, run, pending] = useActionState<AuthState, FormData>(signup, null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [type, setType] = useState(defaultType);
  const [org, setOrg] = useState<OrganiserValues>({ games: [], experience: '', links: '' });
  const [attempt, setAttempt] = useState(0);

  return (
    <>
      {state?.error && (
        <div className="bg-state-alert/10 border border-state-alert/30 text-state-alert rounded px-4 py-3 mb-6 text-xs font-body">
          {state.error}
        </div>
      )}
      <form
        className="bg-bg-surface border border-border-line rounded p-8 space-y-5"
        onSubmit={(e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          startTransition(() => run(fd));
          setAttempt((n) => n + 1);
        }}
      >
        <div>
          <label htmlFor="display_name" className={label}>{type === 'organiser' ? 'Organisation / community name' : 'Your name'}</label>
          <input id="display_name" name="display_name" required autoComplete={type === 'organiser' ? 'organization' : 'name'}
            placeholder={type === 'organiser' ? 'e.g. Apex Esports Organisation' : undefined}
            value={name} onChange={(e) => setName(e.target.value)} className={field} />
        </div>
        <div>
          <label htmlFor="email" className={label}>Email address</label>
          <input id="email" name="email" type="email" required autoComplete="email" placeholder="you@example.com"
            value={email} onChange={(e) => setEmail(e.target.value)} className={field} />
        </div>
        <div>
          <label htmlFor="password" className={label}>Password</label>
          <PasswordInput id="password" name="password" minLength={8} autoComplete="new-password" placeholder="At least 8 characters"
            value={password} onChange={setPassword} className={field} />
        </div>
        <div>
          <label htmlFor="confirm_password" className={label}>Confirm password</label>
          <PasswordInput id="confirm_password" name="confirm_password" minLength={8} autoComplete="new-password" placeholder="Type it again"
            value={confirm} onChange={setConfirm} className={field} />
        </div>
        <div>
          <label htmlFor="account_type" className={label}>What best describes you?</label>
          <select id="account_type" name="account_type" required value={type} onChange={(e) => setType(e.target.value)} className={field}>
            <option value="" disabled>Select one</option>
            <option value="gamer">Gamer / Player</option>
            <option value="team_owner">Team owner</option>
            <option value="fan">Esports fan</option>
            <option value="organiser">Tournament organiser</option>
          </select>
          <p className="text-[11px] text-text-muted/70 mt-1.5 font-body">
            This is set when you sign up. Organisers are checked and approved by Esporting before they can create competitions.
          </p>
        </div>
        {type === 'organiser' && <OrganiserFields values={org} onChange={setOrg} />}
        <TurnstileWidget key={attempt} />
        <button type="submit" disabled={pending}
          className="w-full bg-accent-readout hover:bg-accent-readout/80 disabled:opacity-60 text-bg-void font-display font-black rounded px-4 py-2.5 text-sm uppercase tracking-widest transition-colors focus:outline-none">
          {pending ? 'Creating…' : 'Create account'}
        </button>
      </form>
    </>
  );
}
