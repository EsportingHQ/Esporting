import LoginForm from '@/components/auth/LoginForm';
import Image from 'next/image';
import Link from 'next/link';
import GoogleSignInButton from '@/components/ui/GoogleSignInButton';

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

        <LoginForm next={params.next ?? ''} initialError={params.error ? decodeURIComponent(params.error) : undefined} />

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
