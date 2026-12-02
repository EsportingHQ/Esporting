'use client';

import { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';

export const RECOVERY_FLAG = 'esporting_recovery';
const MAX_AGE_MS = 10 * 60 * 1000;

/** True if a password-reset link was opened in the last few minutes (the flag expires so it cannot go stale). */
export function recoveryPending(): boolean {
  try {
    const at = Number(sessionStorage.getItem(RECOVERY_FLAG) ?? 0);
    return at > 0 && Date.now() - at < MAX_AGE_MS;
  } catch {
    return false;
  }
}
export function clearRecovery() {
  try { sessionStorage.removeItem(RECOVERY_FLAG); } catch { /* storage can be blocked */ }
}

/**
 * A reset-password link signs the person in. If the link lands on any page other than /reset-password
 * (for example because the redirect list in Supabase falls back to another address), this sends them to
 * the new-password form instead of silently logging them in.
 */
export default function AuthRecoveryRedirect() {
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    const { data: sub } = createClient().auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') {
        try { sessionStorage.setItem(RECOVERY_FLAG, String(Date.now())); } catch { /* ignore */ }
        if (pathname !== '/reset-password') router.replace('/reset-password');
      }
      if (event === 'SIGNED_OUT') clearRecovery();
    });
    return () => sub.subscription.unsubscribe();
  }, [pathname, router]);

  return null;
}
