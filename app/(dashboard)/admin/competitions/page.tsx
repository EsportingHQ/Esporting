import { createClient } from '@/lib/supabase/server';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import AdminCompetitionsClient, { type CompRow } from './AdminCompetitionsClient';

export default async function AdminCompetitionsPage() {
	const cookieStore = await cookies();
	const supabase = createClient(cookieStore);

	const {
		data: { user },
	} = await supabase.auth.getUser();
	if (!user) redirect('/login');

	const { data: roleData } = await supabase
		.from('user_role_assignments')
		.select('roles(name)')
		.eq('user_id', user.id)
		.is('revoked_at', null);
	const roles =
		(roleData as { roles: { name: string } }[] | null)?.map((r) => r.roles?.name) ?? [];
	if (!roles.includes('super_admin')) redirect('/dashboard-redirect');

	// Every competition, whoever created it
	const { data } = await supabase
		.from('comp_instances')
		.select(
			`id, name, slug, status, format, starts_at, organiser_id,
			 organiser:profiles!comp_instances_organiser_id_fkey(display_name, username),
			 comp_registrations(id),
			 matches(status)`,
		)
		.is('deleted_at', null)
		.order('created_at', { ascending: false });

	// People who can be put in charge of a competition (organisers), for handing one over late
	const { data: orgRows } = await supabase.from('organiser_profiles').select('user_id');
	const orgIds = (orgRows ?? []).map((o: { user_id: string }) => o.user_id);
	const { data: orgProfiles } = orgIds.length
		? await supabase.from('profiles').select('id, display_name, username').in('id', orgIds)
		: { data: [] as { id: string; display_name: string | null; username: string }[] };
	const organisers = (orgProfiles ?? []).map((p: { id: string; display_name: string | null; username: string }) => ({
		id: p.id,
		name: p.display_name ?? p.username,
	}));

	return (
		<AdminCompetitionsClient
			competitions={(data ?? []) as unknown as CompRow[]}
			organisers={organisers}
		/>
	);
}
