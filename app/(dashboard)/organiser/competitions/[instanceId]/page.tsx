import { loadRescheduleQueue } from '../../rescheduleQueue';
import { createClient } from '@/lib/supabase/server';
import { cookies } from 'next/headers';
import { redirect, notFound } from 'next/navigation';
import CompetitionDetailClient, {
	Registration,
} from './CompetitionDetailClient';

type PageProps = {
	params: Promise<{ instanceId: string }>;
};

export default async function OrganiserCompetitionDetailPage({
	params,
}: PageProps) {
	const { instanceId } = await params;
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
		(roleData as { roles: { name: string } }[] | null)?.map(
			(r) => r.roles?.name,
		) ?? [];

	const isAdmin = roles.includes('super_admin');
	const isOrganiser = roles.includes('organiser');
	if (!isAdmin && !isOrganiser) redirect('/dashboard-redirect');

	// Fetch the competition
	const { data: instance } = await supabase
		.from('comp_instances')
		.select(
			`
			id, name, slug, edition_label, format, status, prize_pool, description, banner_url, region, starts_at, ends_at,
			organiser_id, comp_series(name)
		`,
		)
		.eq('id', instanceId)
		.is('deleted_at', null)
		.single();

	if (!instance) notFound();

	// Organisers can only manage their own competitions.
	// Super admins can access every competition.
	if (!isAdmin && instance.organiser_id !== user.id) {
		redirect('/dashboard-redirect');
	}

	// Fetch games covered
	const { data: gameTitlesRaw } = await supabase
		.from('comp_game_titles')
		.select('game_titles(id, name, slug, game_types(slug))')
		.eq('comp_instance_id', instanceId);

	const gameTitles = (gameTitlesRaw ?? []) as unknown as {
		game_titles: {
			id: string;
			name: string;
			slug: string;
			game_types: { slug: string } | null;
		} | null;
	}[];

	// Fetch stages
	const { data: stages } = await supabase
		.from('comp_stages')
		.select('id, name, stage_type, stage_order, best_of, game_title_id, qualify_mode, qualifiers_per_group, bracket_teams, points_mode')
		.eq('comp_instance_id', instanceId)
		.order('stage_order');

	// Fetch registered teams
	const { data: registrations } = await supabase
		.from('comp_registrations')
		.select(
			'id, status, registered_at, manual_group, teams(id, name, short_code, country, logo_url)',
		)
		.eq('comp_instance_id', instanceId)
		.order('registered_at', { ascending: false });

	// Fetch all teams
	const { data: allTeams } = await supabase
		.from('teams')
		.select('id, name')
		.is('deleted_at', null)
		.order('name');

	// Fetch matches for this competition
	const { data: matches } = await supabase
		.from('matches')
		.select(
			`
      id, status, scheduled_at, match_format, stage_id, notes, game_title_id,
      contrib_id, backup_contrib_id, assignment_mode, needs_cover, contrib_confirmed_at,
      game_titles(name),
      home_team:teams!matches_team_home_id_fkey(name),
      away_team:teams!matches_team_away_id_fkey(name)
    `,
		)
		.eq('comp_instance_id', instanceId)
		.is('deleted_at', null)
		.order('scheduled_at', { ascending: true, nullsFirst: false });

	// Organisers cannot read other users' roles directly, so this goes through a
	// database function that only returns people with the contributor role.
	const { data: contributors } = await supabase.rpc('list_contributors');

	return (
		<CompetitionDetailClient
			instance={instance}
			gameTitles={gameTitles ?? []}
			stages={stages ?? []}
			registrations={(registrations ?? []) as unknown as Registration[]}
			allTeams={allTeams ?? []}
			matches={matches ?? []}
			contributors={(contributors ?? []) as { id: string; name: string }[]}
			rescheduleItems={await loadRescheduleQueue(supabase, [instanceId])}
		/>
	);
}
