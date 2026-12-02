import { createClient } from '@/lib/supabase/server';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import NameChangesClient, { type NameChangeRow } from './NameChangesClient';

export default async function NameChangesPage() {
	const cookieStore = await cookies();
	const supabase = createClient(cookieStore);
	const {
		data: { user },
	} = await supabase.auth.getUser();
	if (!user) redirect('/login');

	const { data, error } = await supabase.rpc('list_name_change_requests');
	if (error) redirect('/dashboard-redirect');

	return <NameChangesClient rows={(data ?? []) as NameChangeRow[]} />;
}
