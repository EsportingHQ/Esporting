import { NextResponse, type NextRequest } from 'next/server';
import { cookies } from 'next/headers';
import type { EmailOtpType } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/server';

/**
 * Email links that carry a token_hash land here. The check happens on the server, so it works in any
 * browser or device (unlike the code-exchange link, which only works in the browser that asked for it).
 * For a password reset the person is sent to the new-password form with a short-lived recovery session.
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const tokenHash = searchParams.get('token_hash');
  const type = searchParams.get('type') as EmailOtpType | null;

  if (!tokenHash || !type) {
    return NextResponse.redirect(`${origin}/reset-password?error=invalid`);
  }

  const supabase = createClient(await cookies());
  const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
  if (error) {
    return NextResponse.redirect(`${origin}/reset-password?error=expired`);
  }

  if (type === 'recovery') {
    return NextResponse.redirect(`${origin}/reset-password?verified=1`);
  }
  return NextResponse.redirect(`${origin}/dashboard-redirect`);
}
