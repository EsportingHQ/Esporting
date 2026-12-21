import { ImageResponse } from 'next/og';
import { cookies } from 'next/headers';
import { createClient } from '@/lib/supabase/server';

// Shareable match graphic. ?format=square (1080x1080, default) or ?format=story (1080x1920).
// ?download=1 makes the browser save it as a file.

type Named = { id: string; name: string; short_code: string | null; logo_url: string | null };
const one = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? (v[0] ?? null) : (v ?? null));

async function logoData(url: string | null): Promise<string | null> {
	if (!url || !/^https?:\/\//.test(url)) return null;
	try {
		const res = await fetch(url, { signal: AbortSignal.timeout(3000) });
		if (!res.ok) return null;
		const buf = Buffer.from(await res.arrayBuffer());
		if (buf.length > 3_000_000) return null;
		const type = (res.headers.get('content-type') ?? '').split(';')[0].trim();
		// Logos can be svg, webp or png. Redraw them as PNG when the image library is available,
		// and otherwise use png, jpeg and svg as they are. Anything else is skipped.
		try {
			const sharp = (await import('sharp')).default;
			const png = await sharp(buf, { density: 300 }).resize(256, 256, { fit: 'cover' }).png().toBuffer();
			return `data:image/png;base64,${png.toString('base64')}`;
		} catch {
			if (/^image\/(png|jpeg|svg\+xml)$/.test(type)) return `data:${type};base64,${buf.toString('base64')}`;
			return null;
		}
	} catch {
		return null;
	}
}

export const runtime = 'nodejs';

export async function GET(req: Request, ctx: { params: Promise<{ matchId: string }> }) {
	try {
		return await build(req, ctx);
	} catch (e) {
		return Response.json({ error: `route: ${(e as Error).message}` }, { status: 500 });
	}
}

async function build(req: Request, { params }: { params: Promise<{ matchId: string }> }) {
	const { matchId } = await params;
	const url = new URL(req.url);
	const story = url.searchParams.get('format') === 'story';
	const W = 1080;
	const H = story ? 1920 : 1080;

	const supabase = createClient(await cookies());
	// Plain one-table lookups, so a single bad relationship can never break the whole image
	const { data: m, error: mErr } = await supabase
		.from('matches')
		.select('id, status, scheduled_at, best_of, home_maps_won, away_maps_won, team_home_id, team_away_id, game_title_id, comp_instance_id')
		.eq('id', matchId)
		.is('deleted_at', null)
		.maybeSingle();
	if (mErr) return Response.json({ error: `match: ${mErr.message}` }, { status: 500 });
	if (!m) return Response.json({ error: 'Match not found' }, { status: 404 });

	const teamIds = [m.team_home_id, m.team_away_id].filter(Boolean) as string[];
	const [teamsRes, gameRes, compRes, scoreRes] = await Promise.all([
		teamIds.length ? supabase.from('teams').select('id, name, short_code, logo_url').in('id', teamIds) : Promise.resolve({ data: [] as Named[] }),
		supabase.from('game_titles').select('name, game_type_id').eq('id', m.game_title_id).maybeSingle(),
		supabase.from('comp_instances').select('name, region, kind').eq('id', m.comp_instance_id).maybeSingle(),
		supabase.from('match_scores').select('home_current_score, away_current_score').eq('match_id', matchId).maybeSingle(),
	]);
	const teamList = (teamsRes.data ?? []) as Named[];
	const home = teamList.find((t) => t.id === m.team_home_id) ?? null;
	const away = teamList.find((t) => t.id === m.team_away_id) ?? null;
	const game = gameRes.data as { name: string; game_type_id: number } | null;
	const comp = compRes.data as { name: string; region: string | null; kind: string } | null;
	const sc = scoreRes.data as { home_current_score: number; away_current_score: number } | null;
	const typeRes = game ? await supabase.from('game_types').select('slug').eq('id', game.game_type_id).maybeSingle() : { data: null };
	const isFootball = (typeRes.data as { slug: string } | null)?.slug === 'football';
	const series = m.best_of > 1;
	const hs = series ? (m.home_maps_won ?? 0) : (sc?.home_current_score ?? 0);
	const as = series ? (m.away_maps_won ?? 0) : (sc?.away_current_score ?? 0);
	const upcoming = m.status === 'scheduled' || m.status === 'delayed';

	// Football scorers, one line per goal, own goals counted for the other side
	const scorers = { home: [] as string[], away: [] as string[] };
	if (isFootball && !upcoming) {
		const { data: evs } = await supabase
			.from('match_events')
			.select('event_type, team_id, player:players(gamertag), meta, sequence_no')
			.eq('match_id', matchId)
			.eq('is_void', false)
			.in('event_type', ['goal', 'penalty_goal', 'own_goal'])
			.order('sequence_no', { ascending: true });
		for (const e of (evs ?? []) as unknown as { event_type: string; team_id: string | null; player: { gamertag: string } | { gamertag: string }[] | null; meta: { minute?: number } | null }[]) {
			const who = one(e.player)?.gamertag ?? 'Goal';
			const tag = e.event_type === 'own_goal' ? ' (OG)' : e.event_type === 'penalty_goal' ? ' (P)' : '';
			const min = e.meta?.minute ? ` ${e.meta.minute}'` : '';
			const forHome = e.event_type === 'own_goal' ? e.team_id === m.team_away_id : e.team_id === m.team_home_id;
			(forHome ? scorers.home : scorers.away).push(`${who}${tag}${min}`);
		}
	}

	const [homeLogo, awayLogo] = await Promise.all([logoData(home?.logo_url ?? null), logoData(away?.logo_url ?? null)]);

	const label = m.status === 'live' ? 'LIVE' : upcoming ? 'UPCOMING' : isFootball ? 'FULL TIME' : 'FINAL';
	const labelColor = m.status === 'live' ? '#FF1F6D' : upcoming ? '#FFFFFF' : '#00E0FF';
	const when = m.scheduled_at
		? new Date(m.scheduled_at).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Africa/Lagos' }) + ' WAT'
		: '';

	const crest = (name: string, code: string | null, src: string | null) => (
		<div style={{ display: 'flex', width: 260, height: 260, borderRadius: 40, background: '#17171C', border: '2px solid #2A2A32', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
			{src ? (
				// eslint-disable-next-line @next/next/no-img-element
				<img loading="lazy" decoding="async" src={src} width={256} height={256} style={{ objectFit: 'cover', borderRadius: 38 }} alt="" />
			) : (
				<div style={{ display: 'flex', fontSize: 90, color: '#8A8A96' }}>{(code || name).slice(0, 3).toUpperCase()}</div>
			)}
		</div>
	);

	const teamCol = (name: string, code: string | null, src: string | null, lines: string[]) => (
		<div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: 340 }}>
			{crest(name, code, src)}
			<div style={{ display: 'flex', marginTop: 28, fontSize: 40, color: '#FFFFFF', textAlign: 'center', justifyContent: 'center' }}>{name}</div>
			<div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', marginTop: 16 }}>
				{lines.slice(0, 6).map((l, i) => (
					<div key={i} style={{ display: 'flex', fontSize: 26, color: '#A1A1AA', marginTop: 6 }}>
						{l}
					</div>
				))}
			</div>
		</div>
	);

	try {
	return new ImageResponse(
		(
			<div style={{ width: W, height: H, display: 'flex', flexDirection: 'column', background: '#0B0B0D', color: '#FFFFFF', padding: 64, justifyContent: 'space-between' }}>
				<div style={{ display: 'flex', flexDirection: 'column' }}>
					<div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
						<div style={{ display: 'flex', fontSize: 38, color: '#FF1F6D' }}>ESPORTINGHQ</div>
						<div style={{ display: 'flex', fontSize: 30, color: labelColor, border: `2px solid ${labelColor}`, borderRadius: 999, padding: '8px 28px' }}>{label}</div>
					</div>
					<div style={{ display: 'flex', flexDirection: 'column', marginTop: story ? 90 : 48 }}>
						<div style={{ display: 'flex', fontSize: 46, color: '#FFFFFF' }}>{comp?.kind === 'friendly' ? 'Friendly' : comp?.name}</div>
						<div style={{ display: 'flex', fontSize: 28, color: '#A1A1AA', marginTop: 10 }}>
							{[game?.name, comp?.region, series ? `Best of ${m.best_of}` : null].filter(Boolean).join('  ·  ')}
						</div>
					</div>
				</div>

				<div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
					<div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', width: '100%' }}>
						{teamCol(home?.name ?? 'TBD', home?.short_code ?? null, homeLogo, scorers.home)}
						<div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', marginTop: 40 }}>
							{upcoming ? (
								<div style={{ display: 'flex', fontSize: 84, color: '#FFFFFF' }}>VS</div>
							) : (
								<div style={{ display: 'flex', fontSize: 150, color: '#FFFFFF' }}>
									{hs} : {as}
								</div>
							)}
							{series && !upcoming && <div style={{ display: 'flex', fontSize: 24, color: '#A1A1AA', marginTop: 4 }}>GAMES WON</div>}
						</div>
						{teamCol(away?.name ?? 'TBD', away?.short_code ?? null, awayLogo, scorers.away)}
					</div>
					{upcoming && when && <div style={{ display: 'flex', fontSize: 40, color: '#00E0FF', marginTop: 56 }}>{when}</div>}
				</div>

				<div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '2px solid #2A2A32', paddingTop: 28 }}>
					<div style={{ display: 'flex', fontSize: 30, color: '#FFFFFF' }}>esportinghq.com</div>
					<div style={{ display: 'flex', fontSize: 26, color: '#A1A1AA' }}>Live Scores. Every Game.</div>
				</div>
			</div>
		),
		{
			width: W,
			height: H,
			headers: {
				'Cache-Control': m.status === 'live' ? 'no-store' : 'public, max-age=300, s-maxage=300',
				...(url.searchParams.get('download') ? { 'Content-Disposition': `attachment; filename="esportinghq-${matchId.slice(0, 8)}.png"` } : {}),
			},
		},
	);
	} catch (e) {
		return Response.json({ error: `image: ${(e as Error).message}` }, { status: 500 });
	}
}
