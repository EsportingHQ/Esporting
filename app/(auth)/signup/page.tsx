import Link from 'next/link';
import Image from 'next/image';
import SignupForm from '@/components/auth/SignupForm';
import GoogleSignInButton from '@/components/ui/GoogleSignInButton';

export default async function SignupPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; sent?: string; to?: string; type?: string }>;
}) {
  const params = await searchParams;

  return (
    <div className="min-h-screen flex items-center justify-center bg-bg-void">
      <div className="w-full max-w-md px-4">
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
            Create your account
          </p>
        </div>

        {params.sent ? (
          <div className="bg-bg-surface border border-border-line rounded p-8 space-y-3 text-center">
            <p className="font-display font-bold text-base text-text-primary uppercase tracking-wide">
              Check your email
            </p>
            <p className="text-xs text-text-muted leading-relaxed">
              We sent you a confirmation link. Open it, then sign in. Can&apos;t find it? Check your spam or junk folder.
              {params.to
                ? ' Your organiser application is sent as soon as you confirm, and Esporting will review it.'
                : ''}
            </p>
            <Link href="/login" className="inline-block text-xs text-accent-readout">
              Go to sign in
            </Link>
          </div>
        ) : (
          <SignupForm defaultType={params.type === 'organiser' ? 'organiser' : ''} />
        )}

        {!params.sent && (
          <>
            <div className="flex items-center gap-3 my-5">
              <span className="flex-1 h-px bg-border-line" />
              <span className="text-[10px] font-display font-bold text-text-muted uppercase tracking-wider">or</span>
              <span className="flex-1 h-px bg-border-line" />
            </div>
            <GoogleSignInButton label="Sign up with Google" />
          </>
        )}

        <p className="text-center text-text-muted/60 text-xs mt-6 font-body">
          Already have an account?{' '}
          <Link href="/login" className="text-accent-readout">Sign in</Link>
        </p>
      </div>
    </div>
  );
}
