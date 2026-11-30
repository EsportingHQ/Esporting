'use client';

import { useActionState, useState, startTransition } from 'react';
import Link from 'next/link';
import { login, type AuthState } from '@/lib/actions/auth';
import PasswordInput from '@/components/ui/PasswordInput';
import TurnstileWidget from '@/components/ui/TurnstileWidget';

const field =
  'w-full bg-bg-void border border-border-line rounded px-4 py-2.5 text-text-primary placeholder-text-muted/40 focus:outline-none focus:border-accent-readout text-sm font-body transition-colors';
const label =
  'block text-xs font-display font-bold text-text-muted mb-1.5 uppercase tracking-wider';

/** Inputs are controlled and the form is submitted by hand, so a failed attempt never clears what was typed. */
export default function LoginForm({ next, initialError }: { next: string; initialError?: string }) {
  const [state, run, pending] = useActionState<AuthState, FormData>(login, null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [attempt, setAttempt] = useState(0);
  const error = state?.error ?? initialError;

  return (
    <>
      {error && (
        <div className="bg-state-alert/10 border border-state-alert/30 text-state-alert rounded px-4 py-3 mb-6 text-xs font-body">
          {error === 'invite_failed' ? 'Invite link expired or invalid. Contact your administrator.' : error}
        </div>
      )}
      <form
        className="bg-bg-surface border border-border-line rounded p-8 space-y-5"
        onSubmit={(e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          startTransition(() => run(fd));
          setAttempt((n) => n + 1); // fresh CAPTCHA, tokens are single-use
        }}
      >
        <input type="hidden" name="next" value={next} />
        <div>
          <label htmlFor="email" className={label}>Email Address</label>
          <input id="email" name="email" type="email" required autoComplete="email" placeholder="you@example.com"
            value={email} onChange={(e) => setEmail(e.target.value)} className={field} />
        </div>
        <div>
          <label htmlFor="password" className={label}>Password</label>
          <PasswordInput id="password" name="password" autoComplete="current-password" placeholder="••••••••"
            value={password} onChange={setPassword} className={field} />
        </div>
        <div className="text-right -mt-2">
          <Link href="/forgot-password" className="text-accent-readout text-xs">Forgot password?</Link>
        </div>
        <TurnstileWidget key={attempt} />
        <button type="submit" disabled={pending}
          className="w-full bg-accent-readout hover:bg-accent-readout/80 disabled:opacity-60 text-bg-void font-display font-black rounded px-4 py-2.5 text-sm uppercase tracking-widest transition-colors focus:outline-none">
          {pending ? 'SIGNING IN…' : 'SIGN IN'}
        </button>
      </form>
    </>
  );
}
