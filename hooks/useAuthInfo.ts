'use client';

import { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';

/** Whether someone is signed in, and whether they are staff (admin, organiser or contributor). */
export function useAuthInfo() {
  const [signedIn, setSignedIn] = useState(false);
  const [isStaff, setIsStaff] = useState(false);

  useEffect(() => {
    const supabase = createClient();
    const check = async (uid: string | null) => {
      setSignedIn(Boolean(uid));
      if (!uid) return setIsStaff(false);
      const { data } = await supabase
        .from('user_role_assignments')
        .select('roles(name)')
        .eq('user_id', uid)
        .is('revoked_at', null);
      const names = ((data as unknown as { roles: { name: string } | null }[]) ?? []).map((r) => r.roles?.name);
      setIsStaff(names.some((n) => n === 'super_admin' || n === 'organiser' || n === 'contributor'));
    };
    supabase.auth.getSession().then(({ data }) => check(data.session?.user.id ?? null));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, session) => check(session?.user.id ?? null));
    return () => sub.subscription.unsubscribe();
  }, []);

  return { signedIn, isStaff };
}
