import { createClient } from '@/lib/supabase/server';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

export default async function DashboardRedirectPage() {
	const cookieStore = await cookies();
	const supabase = createClient(cookieStore);

	const {
		data: { user },
	} = await supabase.auth.getUser();

	if (!user) {
		redirect('/login');
	}

	const { data: roleData } = await supabase
		.from('user_role_assignments')
		.select('roles(name)')
		.eq('user_id', user.id)
		.is('revoked_at', null);

	const roles =
		(roleData as { roles: { name: string } }[] | null)?.map(
			(r) => r.roles?.name,
		) ?? [];

	if (roles.includes('super_admin')) {
		redirect('/admin');
	}

	if (roles.includes('organiser')) {
		redirect('/organiser');
	}

	if (roles.includes('contributor')) {
		redirect('/contributor');
	}

	// Players, team owners and fans have no dashboard: they go to the live feed.
	// People who signed up as organisers (not yet approved) go to their application.
	const { data: prof } = await supabase
		.from('profiles')
		.select('account_type')
		.eq('id', user.id)
		.maybeSingle();
	const wantsOrganiser =
		prof?.account_type === 'organiser' ||
		(!prof?.account_type && user.user_metadata?.wants_organiser === true);
	if (wantsOrganiser) {
		const { count } = await supabase
			.from('organiser_applications')
			.select('id', { count: 'exact', head: true })
			.eq('user_id', user.id);
		const meta = user.user_metadata ?? {};
		// First sign-in after confirming the email: send the application they filled in at sign-up
		if (!count && typeof meta.org_name === 'string' && Array.isArray(meta.org_games) && meta.org_games.length > 0) {
			await supabase.rpc('apply_as_organiser', {
				p_org_name: meta.org_name,
				p_games: meta.org_games,
				p_experience: (meta.org_experience as string) || null,
				p_links: (meta.org_links as string) || null,
			});
			redirect('/account');
		}
		redirect(count ? '/account' : '/apply-organiser');
	}
	redirect('/');
}
