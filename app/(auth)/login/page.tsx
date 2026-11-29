import { login } from '@/lib/actions/auth';
import Image from 'next/image';
import Link from 'next/link';
import PasswordInput from '@/components/ui/PasswordInput';
import GoogleSignInButton from '@/components/ui/GoogleSignInButton';
import TurnstileWidget from '@/components/ui/TurnstileWidget';

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; next?: string }>;
}) {
  const params = await searchParams;

  return (
    <div className="min-h-screen flex items-center justify-center bg-bg-void">
      <div className="w-full max-w-md px-4">
        {/* Logo / Branding */}
        <div className="flex flex-col items-center justify-center mb-8">
          <Image
            src="/esportinghq-logo-primary.png"
            alt="EsportingHQ Logo"
            width={240}
            height={56}
            priority
            className="logo-light h-12 w-auto object-contain mb-3"
          />
          <Image
            src="/esportinghq-logo-white.png"
            alt="EsportingHQ Logo"
            width={240}
            height={56}
            priority
            className="logo-dark h-12 w-auto object-contain mb-3"
          />
          <p className="text-xs font-data text-text-muted tracking-wider uppercase">
            BROADCAST CONTROL ACCESS
          </p>
        </div>

        {/* Error Banner */}
        {params.error && (
          <div className="bg-state-alert/10 border border-state-alert/30 text-state-alert rounded px-4 py-3 mb-6 text-xs font-body">
            {params.error === 'invite_failed'
              ? 'Invite link expired or invalid. Contact your administrator.'
              : decodeURIComponent(params.error)}
          </div>
        )}

        {/* Form */}
        <form className="bg-bg-surface border border-border-line rounded p-8 space-y-5">
          <input type="hidden" name="next" value={params.next ?? ''} />
          <div>
            <label
              htmlFor="email"
              className="block text-xs font-display font-bold text-text-muted mb-1.5 uppercase tracking-wider"
            >
              Email Address
            </label>
            <input
              id="email"
              name="email"
              type="email"
              required
              autoComplete="email"
              placeholder="you@example.com"
              className="w-full bg-bg-void border border-border-line rounded px-4 py-2.5 text-text-primary placeholder-text-muted/40 focus:outline-none focus:border-accent-readout text-sm font-body transition-colors"
            />
          </div>

          <div>
            <label
              htmlFor="password"
              className="block text-xs font-display font-bold text-text-muted mb-1.5 uppercase tracking-wider"
            >
              Password
            </label>
            <PasswordInput
              id="password"
              name="password"
              autoComplete="current-password"
              placeholder="••••••••"
              className="w-full bg-bg-void border border-border-line rounded px-4 py-2.5 text-text-primary placeholder-text-muted/40 focus:outline-none focus:border-accent-readout text-sm font-body transition-colors"
            />
          </div>

          <div className="text-right -mt-2">
            <Link href="/forgot-password" className="text-accent-readout text-xs">Forgot password?</Link>
          </div>

          <TurnstileWidget />

          <button
            formAction={login}
            type="submit"
            className="w-full bg-accent-readout hover:bg-accent-readout/80 text-bg-void font-display font-black rounded px-4 py-2.5 text-sm uppercase tracking-widest transition-colors focus:outline-none"
          >
            SIGN IN
          </button>
        </form>

        <div className="flex items-center gap-3 my-5">
          <span className="flex-1 h-px bg-border-line" />
          <span className="text-[10px] font-display font-bold text-text-muted uppercase tracking-wider">or</span>
          <span className="flex-1 h-px bg-border-line" />
        </div>
        <GoogleSignInButton />

        <p className="text-center text-text-muted/50 text-xs mt-6 font-body">
          New here? <Link href="/signup" className="text-accent-readout">Create an account</Link>. Contributors and organisers can also join by invitation.
        </p>
      </div>
    </div>
  );
}
