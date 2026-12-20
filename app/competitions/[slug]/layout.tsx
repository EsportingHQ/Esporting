import type { Metadata } from 'next';
import { createClient } from '@supabase/supabase-js';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
	const { slug } = await params;
	const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!);
	const { data } = await supabase
		.from('comp_instances')
		.select('name, description, banner_url')
		.eq('slug', slug)
		.is('deleted_at', null)
		.maybeSingle();
	if (!data) return { title: 'Competition not found', robots: { index: false } };
	const title = `${data.name}: live scores, results, bracket & standings`;
	const description =
		(data.description as string | null)?.slice(0, 155) ||
		`Follow ${data.name} live on EsportingHQ: real-time scores, fixtures, results, brackets and standings.`;
	return {
		title,
		description,
		alternates: { canonical: `/competitions/${slug}` },
		openGraph: { title, description, url: `https://esportinghq.com/competitions/${slug}` },
	};
}

export default function CompetitionLayout({ children }: { children: React.ReactNode }) {
	return children;
}
