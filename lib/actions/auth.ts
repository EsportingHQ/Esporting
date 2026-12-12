'use server';

import { isPasswordLeaked, LEAKED_PASSWORD_MESSAGE } from '@/lib/password-safety';
import { createClient } from '@/lib/supabase/server';
import { cookies } from 'next/headers';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';

export type AuthState = { error?: string } | null;

export async function login(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const email    = formData.get('email') as string;
  const password = formData.get('password') as string;

  if (!email || !password) {
    return { error: 'Email and password are required' };
  }

  const cookieStore = await cookies();
  const supabase = createClient(cookieStore);

  const captchaToken = ((formData.get('captcha_token') as string) ?? '') || undefined;
  const { error } = await supabase.auth.signInWithPassword({ email, password, options: { captchaToken } });

  if (error) {
    return { error: 'Invalid email or password' };
  }

  // Come back to the page the person was on (only same-site paths)
  const next = ((formData.get('next') as string) ?? '').trim();
  if (next.startsWith('/') && !next.startsWith('//')) redirect(next);
  redirect('/dashboard-redirect');
}

export async function signup(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const email       = ((formData.get('email') as string) ?? '').trim();
  const password    = (formData.get('password') as string) ?? '';
  const confirm     = (formData.get('confirm_password') as string) ?? '';
  const displayName = ((formData.get('display_name') as string) ?? '').trim();
  const accountType = ((formData.get('account_type') as string) ?? '').trim();
  const wantsTO     = accountType === 'organiser';
  // Organisers sign up under their organisation or community name, not a personal name
  const orgName     = displayName;
  const orgGames    = formData.getAll('org_games').map(String);
  const orgExp      = ((formData.get('org_experience') as string) ?? '').trim();
  const orgLinks    = ((formData.get('org_links') as string) ?? '').trim();

  if (!email || !password || !displayName) {
    return { error: wantsTO ? 'Organisation name, email and password are required' : 'Name, email and password are required' };
  }
  if (!['gamer', 'team_owner', 'fan', 'organiser'].includes(accountType)) {
    return { error: 'Choose what best describes you' };
  }
  if (wantsTO && orgGames.length === 0) {
    return { error: 'Choose at least one game you will run' };
  }
  if (password.length < 8) {
    return { error: 'Password must be at least 8 characters' };
  }

  if (await isPasswordLeaked(password)) {
    return { error: LEAKED_PASSWORD_MESSAGE };
  }

  if (password !== confirm) {
    return { error: 'Passwords do not match' };
  }

  const cookieStore = await cookies();
  const supabase = createClient(cookieStore);

  // Only a display name is sent. Roles are never taken from sign-up data.
  const origin = (await headers()).get('origin') ?? '';
  const captchaToken = ((formData.get('captcha_token') as string) ?? '') || undefined;
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      captchaToken,
      data: {
        display_name: displayName,
        account_type: accountType,
        wants_organiser: wantsTO,
        // Kept so the application can be sent once the email is confirmed
        ...(wantsTO ? { org_name: orgName, org_games: orgGames, org_experience: orgExp, org_links: orgLinks } : {}),
      },
      emailRedirectTo: origin ? `${origin}/callback` : undefined,
    },
  });

  if (error) {
    return { error: error.message };
  }

  // Signed in straight away (email confirmation switched off)
  if (data.session) {
    redirect('/dashboard-redirect');
  }

  // Email confirmation on: ask them to check their inbox
  redirect('/signup?sent=1' + (wantsTO ? '&to=1' : ''));
}

export async function logout() {
  const cookieStore = await cookies();
  const supabase = createClient(cookieStore);
  await supabase.auth.signOut();
  redirect('/login');
}