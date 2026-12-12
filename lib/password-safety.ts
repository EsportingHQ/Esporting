/**
 * Leaked-password check (free replacement for Supabase's paid "leaked password protection").
 * Uses the Have I Been Pwned range API: only the first 5 characters of the password's SHA-1 hash
 * leave this app, never the password itself. If the service is slow or down, the check is skipped
 * so nobody is blocked from signing up.
 */
export const LEAKED_PASSWORD_MESSAGE =
  'This password has appeared in a known data breach, so it is not safe to use. Please choose a different one.';

export async function isPasswordLeaked(password: string): Promise<boolean> {
  try {
    const bytes = new TextEncoder().encode(password);
    const digest = await crypto.subtle.digest('SHA-1', bytes);
    const hash = Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase();
    const prefix = hash.slice(0, 5);
    const suffix = hash.slice(5);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    const res = await fetch(`https://api.pwnedpasswords.com/range/${prefix}`, {
      headers: { 'Add-Padding': 'true' },
      signal: controller.signal,
      cache: 'no-store',
    });
    clearTimeout(timer);
    if (!res.ok) return false;

    const text = await res.text();
    return text.split('\n').some((line) => {
      const [candidate, count] = line.trim().split(':');
      return candidate === suffix && Number(count) > 0;
    });
  } catch {
    return false;
  }
}
