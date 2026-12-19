'use client';

import { shortGameName } from '@/lib/games';

import { useEffect, useState, useCallback } from 'react';
import { createClient } from '@/lib/supabase/client';
import { MatchCardProps } from '@/components/broadcast/match-card';
import { fmtIn } from '@/lib/time';

export interface CompetitionDetail {
    id: string;
    name: string;
    slug: string;
    format: string;
    status: string;
    prize_pool: string | null;
    description: string | null;
    banner_url: string | null;
    starts_at: string | null;
    ends_at: string | null;
    seriesName: string;
    organiserName: string;
    organiserId: string | null;
    organiserTier: string | null;
    champion: { id: string; name: string; slug: string; logoUrl: string | null } | null;
}

export interface StandingRow {
    rank: number;
    teamId: string;
    name: string;
    shortCode: string;
    played: number;
    won: number;
    drawn: number;
    lost: number;
    gd: number;
    pts: number;
    scoreFor: number;
    scoreAgainst: number;
    metric: 'goals' | 'maps';
    gameName: string;
    gameId: string | null;
    groupName: string | null;
    teamSlug?: string | null;
}

export interface BRStandingRow {
    rank: number;
    teamId: string | null;
    name: string;
    shortCode: string;
    kills: number;
    placementPts: number;
    killPts: number;
    totalPts: number;
}

export interface CompetitionGame {
    id: string;
    slug: string;
    name: string;
    shortName: string;
}

export interface CompetitionStage {
    gameId: string | null;
    type: string;
}

export interface ParticipantTeam {
    id: string;
    name: string;
    shortCode: string;
    logoUrl: string | null;
}

function one<T>(value: T | T[] | null | undefined): T | null {
    if (Array.isArray(value)) return value[0] ?? null;
    return value ?? null;
}

interface RawTeamRef {
    id: string;
    name: string;
    short_code: string | null;
}

interface RawMatchRow {
    id: string;
    game_title_id: string | null;
    status: string;
    scheduled_at: string | null;
    match_format: string;
    home_maps_won: number | null;
    away_maps_won: number | null;
    best_of: number;
    home_team: RawTeamRef | RawTeamRef[] | null;
    away_team: RawTeamRef | RawTeamRef[] | null;
    game_titles: { name: string; slug: string; game_types?: { slug: string } | { slug: string }[] | null } | { name: string; slug: string; game_types?: { slug: string } | { slug: string }[] | null }[] | null;
    match_scores: { home_current_score: number; away_current_score: number } | { home_current_score: number; away_current_score: number }[] | null;
}

function mapGameType(gameTypeSlug: string | undefined): 'football' | 'shooter' | 'br' {
    if (gameTypeSlug === 'football') return 'football';
    if (gameTypeSlug?.includes('br')) return 'br';
    return 'shooter';
}

function mapTimeLabel(status: string, scheduledAt: string | null): string {
    if (status === 'live') return 'LIVE NOW';
    if (status === 'completed') return 'Finished';
    if (status === 'delayed') return 'Delayed';
    if (status === 'scheduled' && scheduledAt) {
        return fmtIn(scheduledAt, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    }
    if (status === 'scheduled') return 'Date to be announced';
    return status;
}

function mapRowToCard(row: RawMatchRow, competitionSlug: string): MatchCardProps {
    const home = one(row.home_team);
    const away = one(row.away_team);
    const gameTitle = one(row.game_titles);
    const gameTypeObj = one(gameTitle?.game_types ?? null);
    const scoreRow = one(row.match_scores);

    return {
        id: row.id,
        gameType: mapGameType(gameTypeObj?.slug),
        gameTitle: gameTitle?.name ? shortGameName(gameTitle.name) : '',
        homeTeam: { id: home?.id ?? '', name: home?.name ?? 'TBD', shortCode: home?.short_code ?? '' },
        awayTeam: { id: away?.id ?? '', name: away?.name ?? 'TBD', shortCode: away?.short_code ?? '' },
        homeScore: scoreRow?.home_current_score ?? 0,
        awayScore: scoreRow?.away_current_score ?? 0,
        homeMapsWon: row.home_maps_won ?? undefined,
        awayMapsWon: row.away_maps_won ?? undefined,
        bestOf: row.best_of ?? 1,
        status: row.status as MatchCardProps['status'],
        timeLabel: mapTimeLabel(row.status, row.scheduled_at),
        competitionSlug,
    };
}

const MATCH_QUERY = `
    id, game_title_id, status, scheduled_at, match_format, home_maps_won, away_maps_won, best_of,
    home_team:teams!matches_team_home_id_fkey(id, name, short_code),
    away_team:teams!matches_team_away_id_fkey(id, name, short_code),
    game_titles(name, slug, game_types(slug)),
    match_scores(home_current_score, away_current_score)
`;

export function useCompetitionDetail(slug: string) {
    const [competition, setCompetition] = useState<CompetitionDetail | null>(null);
    const [participants, setParticipants] = useState<ParticipantTeam[]>([]);
    const [scheduleMatches, setScheduleMatches] = useState<MatchCardProps[]>([]);
    const [resultsMatches, setResultsMatches] = useState<MatchCardProps[]>([]);
    const [standings, setStandings] = useState<StandingRow[]>([]);
    const [brStandings, setBrStandings] = useState<BRStandingRow[]>([]);
    const [isBRFormat, setIsBRFormat] = useState(false);
    const [games, setGames] = useState<CompetitionGame[]>([]);
    const [stages, setStages] = useState<CompetitionStage[]>([]);
    const [matchGameId, setMatchGameId] = useState<Record<string, string>>({});
    const [participantGames, setParticipantGames] = useState<Record<string, string[]>>({});
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState<Error | null>(null);
    const [notFound, setNotFound] = useState(false);

    const load = useCallback(async () => {
        setIsLoading(true);
        setError(null);
        setNotFound(false);

    const supabase = createClient();

    try {
        const { data: instanceRaw, error: instanceErr } = await supabase
            .from('comp_instances')
            .select(`
                id, name, slug, format, status, prize_pool, description, banner_url, starts_at, ends_at, champion_team_id,
                comp_series(name),
                organiser_id
            `)
            .eq('slug', slug)
            .is('deleted_at', null)
            .single();

        if (instanceErr || !instanceRaw) {
            setNotFound(true);
            setIsLoading(false);
            return;
        }

        const seriesName = one(instanceRaw.comp_series as { name: string } | { name: string }[] | null)?.name ?? '';

        const { data: orgProfile } = instanceRaw.organiser_id
            ? await supabase
                .from('organiser_profiles')
                .select('tier, org_name')
                .eq('user_id', instanceRaw.organiser_id)
                .maybeSingle()
            : { data: null };

        const { data: champ } = instanceRaw.status === 'completed' && instanceRaw.champion_team_id
            ? await supabase
                .from('teams')
                .select('id, name, slug, logo_url')
                .eq('id', instanceRaw.champion_team_id)
                .maybeSingle()
            : { data: null };

        const instance: CompetitionDetail = {
        id: instanceRaw.id,
        name: instanceRaw.name,
        slug: instanceRaw.slug,
        format: instanceRaw.format,
        status: instanceRaw.status,
        prize_pool: instanceRaw.prize_pool,
        description: instanceRaw.description,
        starts_at: instanceRaw.starts_at,
        ends_at: instanceRaw.ends_at,
        banner_url: instanceRaw.banner_url ?? null,
        seriesName,
        organiserName: orgProfile?.org_name ?? '',
        organiserId: instanceRaw.organiser_id ?? null,
        organiserTier: orgProfile?.tier ?? null,
        champion: champ ? { id: champ.id, name: champ.name, slug: champ.slug, logoUrl: champ.logo_url } : null,
        };
        setCompetition(instance);

        const isBR = instance.format === 'ranking';
        setIsBRFormat(isBR);

        // The games of this competition, with the stages and squads that belong to each
        const [{ data: gameRows }, { data: stageAll }, { data: assignRows }] = await Promise.all([
            supabase.from('comp_game_titles').select('game_titles(id, slug, name)').eq('comp_instance_id', instance.id),
            supabase.from('comp_stages').select('game_title_id, stage_type').eq('comp_instance_id', instance.id),
            supabase.from('player_game_assignments').select('team_id, game_title_id').eq('comp_instance_id', instance.id).limit(5000),
        ]);
        setGames(
            ((gameRows ?? []) as unknown as { game_titles: { id: string; slug: string; name: string } | { id: string; slug: string; name: string }[] | null }[])
                .map((r) => one(r.game_titles))
                .filter((g): g is { id: string; slug: string; name: string } => !!g)
                .map((g) => ({ id: g.id, slug: g.slug, name: g.name, shortName: shortGameName(g.name) }))
                .sort((a, b) => a.shortName.localeCompare(b.shortName)),
        );
        setStages(((stageAll ?? []) as { game_title_id: string | null; stage_type: string }[]).map((x) => ({ gameId: x.game_title_id, type: x.stage_type })));
        const byTeam: Record<string, string[]> = {};
        for (const a of (assignRows ?? []) as { team_id: string; game_title_id: string }[]) {
            const list = byTeam[a.team_id] ?? (byTeam[a.team_id] = []);
            if (!list.includes(a.game_title_id)) list.push(a.game_title_id);
        }
        setParticipantGames(byTeam);

        // Registered teams
        const { data: regs } = await supabase
            .from('comp_registrations')
            .select('teams(id, name, short_code, logo_url)')
            .eq('comp_instance_id', instance.id)
            .eq('status', 'approved');

        const teams: ParticipantTeam[] = (regs ?? [])
            .map((r: { teams: { id: string; name: string; short_code: string | null; logo_url: string | null } | { id: string; name: string; short_code: string | null; logo_url: string | null }[] | null }) => one(r.teams))
            .filter(Boolean)
            .map((t) => ({ id: t!.id, name: t!.name, shortCode: t!.short_code ?? '', logoUrl: t!.logo_url ?? null }));
        setParticipants(teams);

        // Matches — scheduled/delayed/live go to schedule, completed go to results
        const { data: matchesRaw } = await supabase
            .from('matches')
            .select(MATCH_QUERY)
            .eq('comp_instance_id', instance.id)
            .is('deleted_at', null)
            .order('scheduled_at', { ascending: true, nullsFirst: false });

        const rows = (matchesRaw ?? []) as unknown as RawMatchRow[];

        const upcoming = rows.filter((r) => ['scheduled', 'delayed', 'live'].includes(r.status));
        const completed = rows.filter((r) => r.status === 'completed');

        setScheduleMatches(upcoming.map((r) => mapRowToCard(r, slug)));
        setResultsMatches(completed.map((r) => mapRowToCard(r, slug)));
        setMatchGameId(Object.fromEntries(rows.filter((r) => r.game_title_id).map((r) => [r.id, r.game_title_id as string])));

        if (isBR) {
            // BR standings — aggregate br_match_results across all this competition's matches
            const { data: brRows } = await supabase
                .from('br_match_results')
                .select(`
                    kills, placement_pts, kill_pts, total_pts,
                    match_participants!inner(team_id, match_id, teams(id, name, short_code)),
                    matches!br_match_results_match_id_fkey(comp_instance_id)
                `)
                .eq('matches.comp_instance_id', instance.id);

            const totalsByTeam = new Map<string, BRStandingRow>();

            for (const row of (brRows ?? []) as unknown as {
                kills: number;
                placement_pts: number;
                kill_pts: number;
                total_pts: number;
                match_participants: { team_id: string | null; teams: { id: string; name: string; short_code: string | null } | { id: string; name: string; short_code: string | null }[] | null } | { team_id: string | null; teams: { id: string; name: string; short_code: string | null } | { id: string; name: string; short_code: string | null }[] | null }[] | null;
                }[]) {
                const participant = one(row.match_participants);
                const team = one(participant?.teams ?? null);
                const key = team?.id ?? participant?.team_id ?? 'unknown';

                const existing = totalsByTeam.get(key);
                if (existing) {
                    existing.kills += row.kills;
                    existing.placementPts += row.placement_pts;
                    existing.killPts += row.kill_pts;
                    existing.totalPts += row.total_pts;
                } else {
                    totalsByTeam.set(key, {
                    rank: 0,
                    teamId: team?.id ?? null,
                    name: team?.name ?? 'Unknown',
                    shortCode: team?.short_code ?? '',
                    kills: row.kills,
                    placementPts: row.placement_pts,
                    killPts: row.kill_pts,
                    totalPts: row.total_pts,
                    });
                }
            }

            const sorted = Array.from(totalsByTeam.values())
                .sort((a, b) => b.totalPts - a.totalPts)
                .map((row, i) => ({ ...row, rank: i + 1 }));

            setBrStandings(sorted);
        } else {
            // standings are scoped by stage_id, not comp_instance_id directly —
            // fetch this competition's stage ids first
            const { data: stageRows } = await supabase
                .from('comp_stages')
                .select('id')
                .eq('comp_instance_id', instance.id);

            const stageIds = (stageRows ?? []).map((s: { id: string }) => s.id);

            const { data: realStandings } = stageIds.length
                ? await supabase
                    .from('standings')
                    .select('rank, played, wins, draws, losses, score_diff, score_for, score_against, points, meta, teams(id, name, short_code, slug), game_titles(id, name), comp_groups(name)')
                    .in('stage_id', stageIds)
                    .order('game_title_id', { ascending: true })
                    .order('rank', { ascending: true })
                : { data: [] };

            const mapped: StandingRow[] = ((realStandings ?? []) as unknown as {
                rank: number | null;
                played: number;
                wins: number;
                draws: number;
                losses: number;
                score_diff: number;
                score_for: number;
                score_against: number;
                points: number;
                meta: { metric?: string } | null;
                game_titles: { id: string; name: string } | { id: string; name: string }[] | null;
                comp_groups: { name: string } | { name: string }[] | null;
                teams: { id: string; name: string; short_code: string | null; slug: string | null } | { id: string; name: string; short_code: string | null; slug: string | null }[] | null;
            }[]).map((row, i) => {
                const team = one(row.teams);
                return {
                    rank: row.rank ?? i + 1,
                    teamId: team?.id ?? '',
                    teamSlug: team?.slug ?? null,
                    name: team?.name ?? 'Unknown',
                    shortCode: team?.short_code ?? '',
                    played: row.played,
                    won: row.wins,
                    drawn: row.draws,
                    lost: row.losses,
                    gd: Number(row.score_diff ?? 0),
                    pts: Number(row.points),
                    scoreFor: Number(row.score_for ?? 0),
                    scoreAgainst: Number(row.score_against ?? 0),
                    metric: row.meta?.metric === 'goals' ? 'goals' : 'maps',
                    gameName: one(row.game_titles)?.name ?? '',
                    gameId: one(row.game_titles)?.id ?? null,
                    groupName: one(row.comp_groups)?.name ?? null,
                };
            });

                mapped.sort((a, b) => a.gameName.localeCompare(b.gameName) || (a.groupName ?? '').localeCompare(b.groupName ?? '', undefined, { numeric: true }) || a.rank - b.rank);
                setStandings(mapped);
        }

        setIsLoading(false);
        } catch (err) {
            setError(err instanceof Error ? err : new Error(String(err)));
            setIsLoading(false);
        }
    }, [slug]);

    useEffect(() => {
        Promise.resolve().then(() => load());
    }, [load]);

    return {
        competition,
        participants,
        scheduleMatches,
        resultsMatches,
        standings,
        brStandings,
        isBRFormat,
        games,
        stages,
        matchGameId,
        participantGames,
        isLoading,
        error,
        notFound,
    };
}