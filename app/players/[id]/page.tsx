import { Metadata } from 'next';
import { PlayerDetailClient } from './PlayerDetailClient';

export async function generateMetadata({
	params,
}: {
	params: Promise<{ id: string }>;
}): Promise<Metadata> {
	const { id } = await params;
	const { createClient } = await import('@/lib/supabase/server');
	const { cookies } = await import('next/headers');
	const supabase = await createClient(await cookies());
	const { data: player } = await supabase
		.from('players')
		.select('gamertag, real_name')
		.eq('id', id)
		.single();

	if (!player) return { title: 'Player Not Found' };

	const name = player.gamertag || player.real_name || 'Player';

	return {
		title: `${name} Player Profile`,
		description: `View esports profile, match history, and stats for ${name} on Esporting.`,
		alternates: {
			canonical: `/players/${id}`,
		},
		openGraph: {
			title: `${name} | Esporting`,
			description: `View esports profile, match history, and stats for ${name}.`,
			url: `https://esportinghq.com/players/${id}`,
		},
	};
}

export default async function PlayerDetailPage({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	const { id } = await params;
	return <PlayerDetailClient id={id} />;
}
