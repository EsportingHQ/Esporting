import { createClient } from '@/lib/supabase/server';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import Link from 'next/link';
import {
	Trophy,
	Activity,
	Users,
	Shield,
	PlusCircle,
	UserCheck,
	Settings,
	Newspaper,
} from 'lucide-react';

const stats = (
	totalComps: number,
	liveMatches: number,
	totalTeams: number,
	totalUsers: number,
) => [
	{
		label: 'Competitions',
		value: totalComps,
		icon: Trophy,
		color: 'text-accent-readout',
	},
	{
		label: 'Live Matches',
		value: liveMatches,
		icon: Activity,
		color: 'text-accent-signal',
	},
	{
		label: 'Teams',
		value: totalTeams,
		icon: Shield,
		color: 'text-state-win',
	},
	{
		label: 'Registered Users',
		value: totalUsers,
		icon: Users,
		color: 'text-text-muted',
	},
];

const actions = [
	{
		label: 'News Desk',
		href: '/admin/news',
		description:
			'Review organiser submissions, publish articles, and manage newsroom content',
		icon: Newspaper,
	},
	{
		label: 'Organiser Applications',
		href: '/admin/organiser-applications',
		description: 'Approve people who signed up as Tournament Organisers',
		icon: UserCheck,
	},
	{
		label: 'Organiser Tiers',
		href: '/admin/tier-requests',
		description: 'Review upgrade requests and set each organiser\'s level',
		icon: Shield,
	},
	{
		label: 'Name Changes',
		href: '/admin/name-changes',
		description: 'Verify organiser name changes (reason and proof)',
		icon: UserCheck,
	},
	{
		label: 'Invite Organiser',
		href: '/admin/invites',
		description:
			'Send invitation credentials to a new tournament organiser',
		icon: PlusCircle,
	},
	{
		label: 'Invite Contributor',
		href: '/contributor/new',
		description:
			'Create contributor access scoped to all matches or one competition',
		icon: Users,
	},
	{
		label: 'Match Assignments',
		href: '/admin/matches',
		description: 'Assign contributors to upcoming and live match rooms',
		icon: Activity,
	},
	{
		label: 'Manage Users',
		href: '/admin/users',
		description: 'Review operational logs and edit user role mappings',
		icon: UserCheck,
	},
	{
		label: 'Game Catalogue',
		href: '/admin/catalogue',
		description: 'Add and manage game titles, maps, and supported modes',
		icon: Settings,
	},
];

export default async function AdminPage() {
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
		.is('revoked_at', null)
		.is('comp_instance_id', null);

	const roles =
		(roleData as { roles: { name: string } }[] | null)?.map(
			(r) => r.roles?.name,
		) ?? [];

	if (!roles.includes('super_admin')) redirect('/dashboard-redirect');

	const [
		{ count: totalComps },
		{ count: liveMatches },
		{ count: totalTeams },
		{ count: totalUsers },
		{ count: pendingApps },
		{ count: pendingTiers },
		{ count: pendingNames },
	] = await Promise.all([
		supabase
			.from('comp_instances')
			.select('*', { count: 'exact', head: true }),
		supabase
			.from('matches')
			.select('*', { count: 'exact', head: true })
			.eq('status', 'live'),
		supabase.from('teams').select('*', { count: 'exact', head: true }),
		supabase.from('profiles').select('*', { count: 'exact', head: true }),
		supabase.from('organiser_applications').select('*', { count: 'exact', head: true }).eq('status', 'pending'),
		supabase.from('tier_upgrade_requests').select('*', { count: 'exact', head: true }).eq('status', 'pending'),
		supabase.from('name_change_requests').select('*', { count: 'exact', head: true }).eq('status', 'pending'),
	]);
	const waiting: Record<string, number> = {
		'/admin/organiser-applications': pendingApps ?? 0,
		'/admin/tier-requests': pendingTiers ?? 0,
		'/admin/name-changes': pendingNames ?? 0,
	};
	const waitingTotal = Object.values(waiting).reduce((a, b) => a + b, 0);

	return (
		<div className="space-y-8 font-body">
			<div>
				<h2 className="font-display font-black text-2xl tracking-wider text-text-primary uppercase">
					Platform Overview
				</h2>
				<p className="text-xs text-text-muted font-data mt-1 uppercase">
					GLOBAL METRICS MONITOR & ADMINISTRATOR COMMAND DECK
				</p>
			</div>

			{waitingTotal > 0 && (
				<div className="rounded border border-accent-primary/40 bg-accent-primary/10 px-4 py-3 text-sm text-text-primary font-body">
					<span className="font-display font-bold text-accent-primary">{waitingTotal} waiting for you.</span>{' '}
					{pendingApps ? `${pendingApps} organiser application${pendingApps > 1 ? 's' : ''}. ` : ''}
					{pendingTiers ? `${pendingTiers} tier upgrade${pendingTiers > 1 ? 's' : ''}. ` : ''}
					{pendingNames ? `${pendingNames} name change${pendingNames > 1 ? 's' : ''}.` : ''}
				</div>
			)}

			{/* Stats Matrix */}
			<div className="grid grid-cols-2 md:grid-cols-4 gap-4">
				{stats(
					totalComps ?? 0,
					liveMatches ?? 0,
					totalTeams ?? 0,
					totalUsers ?? 0,
				).map((stat) => {
					const Icon = stat.icon;
					return (
						<div
							key={stat.label}
							className="bg-bg-surface border border-border-line rounded p-5 space-y-2 relative overflow-hidden"
						>
							<div className="flex justify-between items-center">
								<span className="text-[10px] font-display font-bold text-text-muted uppercase tracking-wider">
									{stat.label}
								</span>
								<Icon className={`w-4 h-4 ${stat.color}`} />
							</div>
							<p className="text-3xl font-data font-black text-text-primary">
								{stat.value}
							</p>
						</div>
					);
				})}
			</div>

			{/* Quick Actions */}
			<div className="space-y-4">
				<h3 className="font-display font-bold text-xs uppercase tracking-widest text-text-muted">
					Quick Actions
				</h3>
				<div className="grid grid-cols-1 md:grid-cols-3 gap-4">
					{actions.map((action) => {
						const Icon = action.icon;
						return (
							<Link
								key={action.label}
								href={action.href}
								className="bg-bg-surface border border-border-line hover:border-accent-readout/30 rounded p-5 transition-all group block"
							>
								<div className="flex items-center gap-3 mb-2">
									<Icon className="w-5 h-5 text-accent-readout group-hover:scale-110 transition-transform" />
									<h4 className="font-display font-black text-base text-text-primary group-hover:text-accent-readout uppercase tracking-wide transition-colors">
										{action.label}
									</h4>
									{(waiting[action.href] ?? 0) > 0 && (
										<span className="ml-auto rounded-full bg-accent-primary px-2 py-0.5 text-[11px] font-data font-black text-white">
											{waiting[action.href]}
										</span>
									)}
								</div>
								<p className="text-xs text-text-muted leading-relaxed">
									{action.description}
								</p>
							</Link>
						);
					})}
				</div>
			</div>
		</div>
	);
}
