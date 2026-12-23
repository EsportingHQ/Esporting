'use client';

import { shortGameName } from '@/lib/games';

import { useState, useEffect, useCallback, useRef } from 'react';
import { createClient } from '@/lib/supabase/client';
import { MatchCardProps } from '@/components/broadcast/match-card';
import { TickerMatch } from '@/components/broadcast/broadcast-ticker';
import { ToastMessage } from '@/components/ui/ScoreToast';
import { useNotificationPrefs } from './useNotificationPrefs';
import { useFavorites } from './useFavorites';
import { usePageVisible } from './usePageVisible';
import { fmtClock, ymdInTz, zonedMidnight } from '@/lib/time';

export interface CompetitionGroup {
  id: string;
  name: string;
  slug: string;
  gameTitle: string;
  gameType: 'football' | 'shooter' | 'br';
  logoUrl: string | null;
  liveCount: number;
  matches: MatchCardProps[];
}

type RawTeamObj = { id: string; name: string; short_code: string | null; logo_url?: string | null };
type RawTeam = RawTeamObj | RawTeamObj[] | null;
type RawGameTitle = { name: string; slug: string; game_types?: { slug: string } | { slug: string }[] | null } | { name: string; slug: string; game_types?: { slug: string } | { slug: string }[] | null }[] | null;
type RawCompObj = { id: string; name: string; slug: string; banner_url?: string | null };
type RawCompInstance = RawCompObj | RawCompObj[] | null;

interface RawMatchRow {
  id: string;
  status: string;
  scheduled_at: string | null;
  match_format: string;
  home_maps_won: number | null;
  away_maps_won: number | null;
  best_of: number;
  comp_instance_id: string;
  home_team: RawTeam;
  away_team: RawTeam;
  game_titles: RawGameTitle;
  comp_instance: RawCompInstance;
  match_scores: { home_current_score: number; away_current_score: number }[] | { home_current_score: number; away_current_score: number } | null;
  match_maps?: { status: string }[] | null;
  bracket_round?: number | null;
  bracket_slot?: number | null;
  bracket_side?: string | null;
  stage_id?: string | null;
  comp_stages?: { name: string; stage_type: string } | { name: string; stage_type: string }[] | null;
  comp_groups?: { name: string } | { name: string }[] | null;
  stage_label?: string;
  stage_knockout?: boolean;
  home_team_id?: string | null;
  live_label?: string;
  red_home?: number;
  red_away?: number;
}

function one<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

function mapGameType(gameTypeSlug: string | undefined): 'football' | 'shooter' | 'br' {
  if (gameTypeSlug === 'football') return 'football';
  if (gameTypeSlug?.includes('br')) return 'br';
  return 'shooter';
}

function mapStatusLabel(status: string, scheduledAt: string | null, football: boolean): string {
  if (status === 'live') return 'LIVE';
  if (status === 'completed' || status === 'walkover') return football ? 'FT' : 'ENDED';
  if (status === 'cancelled') return 'CANC';
  if (scheduledAt) {
    return fmtClock(scheduledAt);
  }
  return 'TBD';
}

// Extra live state: HT (latest event is half time), BREAK (between games of a series), red-card counts.
type EvRow = { match_id: string; event_type: string; team_id: string | null; created_at: string };
const HT_WINDOW_MS = 25 * 60 * 1000;

function applyLiveState(rows: RawMatchRow[], events: EvRow[]) {
  const byMatch = new Map<string, EvRow[]>();
  for (const e of events) {
    if (!byMatch.has(e.match_id)) byMatch.set(e.match_id, []);
    byMatch.get(e.match_id)!.push(e);
  }
  for (const row of rows) {
    const evs = (byMatch.get(row.id) ?? []).sort((a, b) => a.created_at.localeCompare(b.created_at));
    const homeId = one(row.home_team)?.id;
    row.red_home = evs.filter((e) => e.event_type === 'red_card' && e.team_id === homeId).length;
    row.red_away = evs.filter((e) => e.event_type === 'red_card' && e.team_id && e.team_id !== homeId).length;
    if (row.status !== 'live') continue;
    const football = mapGameType(one(one(row.game_titles)?.game_types ?? null)?.slug) === 'football';
    const last = evs.filter((e) => !['correction', 'status_change'].includes(e.event_type)).pop();
    if (football && last?.event_type === 'half_time' && Date.now() - new Date(last.created_at).getTime() < HT_WINDOW_MS) {
      row.live_label = 'HT';
      continue;
    }
    const maps = row.match_maps ?? [];
    if ((row.best_of ?? 1) > 1 && maps.length > 1) {
      const anyLive = maps.some((m) => m.status === 'live');
      const done = maps.filter((m) => m.status === 'completed').length;
      if (!anyLive && done > 0 && done < maps.length) row.live_label = 'BREAK';
    }
  }
}


// Name of a knockout round, counted back from the final
function knockoutRoundName(round: number, total: number, slot: number): string {
  const left = total - round;
  if (left === 0) return slot > 1 ? '3rd place' : 'Final';
  if (left === 1) return 'Semi-final';
  if (left === 2) return 'Quarter-final';
  return `Round of ${2 ** (left + 1)}`;
}

const stageRounds = new Map<string, number>();

/** Gives every match a short stage label for its card: Final, Semi-final, Group A, ... */
async function attachStageLabels(supabase: ReturnType<typeof createClient>, rows: RawMatchRow[]) {
  const need = [...new Set(rows.filter((r) => r.bracket_round != null && r.stage_id && !stageRounds.has(r.stage_id)).map((r) => r.stage_id as string))];
  if (need.length) {
    const { data } = await supabase.from('matches').select('stage_id, bracket_round').in('stage_id', need).not('bracket_round', 'is', null).is('bracket_side', null).is('deleted_at', null).limit(2000);
    const max = new Map<string, number>();
    for (const m of (data ?? []) as { stage_id: string; bracket_round: number }[]) {
      max.set(m.stage_id, Math.max(max.get(m.stage_id) ?? 0, m.bracket_round));
    }
    for (const id of need) stageRounds.set(id, max.get(id) ?? 0);
  }
  for (const r of rows) {
    const stage = one(r.comp_stages);
    const group = one(r.comp_groups);
    if (r.bracket_round != null && r.bracket_side === 'grand') {
      r.stage_label = 'Grand final';
      r.stage_knockout = true;
    } else if (r.bracket_round != null && r.bracket_side === 'winners') {
      r.stage_label = `Winners R${r.bracket_round}`;
      r.stage_knockout = true;
    } else if (r.bracket_round != null && r.bracket_side === 'losers') {
      r.stage_label = `Losers R${r.bracket_round}`;
      r.stage_knockout = true;
    } else if (r.bracket_round != null && !r.bracket_side && r.stage_id && stageRounds.get(r.stage_id)) {
      r.stage_label = knockoutRoundName(r.bracket_round, stageRounds.get(r.stage_id) as number, r.bracket_slot ?? 1);
      r.stage_knockout = true;
    } else if (group?.name) {
      r.stage_label = group.name;
    } else if (stage?.name) {
      r.stage_label = stage.name;
    }
  }
}

function mapRowToCardProps(row: RawMatchRow): MatchCardProps {
  const home = one(row.home_team);
  const away = one(row.away_team);
  const gameTitle = one(row.game_titles);
  const gameTypeObj = one(gameTitle?.game_types ?? null);
  const scoreRow = one(row.match_scores);

  return {
    id: row.id,
    gameType: mapGameType(gameTypeObj?.slug),
    gameTitle: gameTitle?.name ? shortGameName(gameTitle.name) : '',
    homeTeam: { id: home?.id ?? '', name: home?.name ?? 'TBD', shortCode: home?.short_code ?? '', logoUrl: home?.logo_url ?? null },
    awayTeam: { id: away?.id ?? '', name: away?.name ?? 'TBD', shortCode: away?.short_code ?? '', logoUrl: away?.logo_url ?? null },
    scheduledAt: row.scheduled_at,
    homeScore: scoreRow?.home_current_score ?? 0,
    awayScore: scoreRow?.away_current_score ?? 0,
    homeMapsWon: row.home_maps_won ?? undefined,
    awayMapsWon: row.away_maps_won ?? undefined,
    bestOf: row.best_of ?? 1,
    status: row.status as MatchCardProps['status'],
    timeLabel: row.live_label ?? mapStatusLabel(row.status, row.scheduled_at, mapGameType(gameTypeObj?.slug) === 'football'),
    breakLabel: row.live_label,
    stageLabel: row.stage_label,
    stageKnockout: row.stage_knockout,
    redHome: row.red_home ?? 0,
    redAway: row.red_away ?? 0,
    competitionSlug:
      one(row.comp_instance)?.slug ??
        (row.comp_instance_id === 'e88e0b35-1782-4143-b857-af6d3d7ae807'
          ? 'lagos-mobile-championship-season-1-2026'
          : row.comp_instance_id),
  };
}

function groupMatchesByCompetition(rows: RawMatchRow[]): CompetitionGroup[] {
  const byComp = new Map<string, CompetitionGroup>();

  for (const row of rows) {
    // Support both alias names during migration/cache refresh
    const comp =
      one((row as RawMatchRow & { comp_instances?: RawCompInstance }).comp_instances) ??
      one(row.comp_instance);

    const compId = comp?.id ?? row.comp_instance_id;

    const fallbackName = 'Competition';
    const fallbackSlug = row.comp_instance_id;

    const compName = comp?.name ?? fallbackName;
    const compSlug = comp?.slug ?? fallbackSlug;

    const gameTitle = one(row.game_titles);
    const gameTypeObj = one(gameTitle?.game_types ?? null);
    const gameType = mapGameType(gameTypeObj?.slug);

    if (!byComp.has(compId)) {
      byComp.set(compId, {
        id: compId,
        name: compName,
        slug: compSlug,
        gameTitle: gameTitle?.name ? shortGameName(gameTitle.name) : '',
        gameType,
        logoUrl: comp?.banner_url ?? null,
        liveCount: 0,
        matches: [],
      });
    }

    const group = byComp.get(compId)!;
    const cardProps = mapRowToCardProps(row);
    group.matches.push(cardProps);

    if (row.status === 'live') group.liveCount += 1;
  }

  // The strip shows one game only when every match in it is the same game; mixed strips
  // rely on the game label on each match row.
  for (const g of byComp.values()) {
    if (new Set(g.matches.map((m) => m.gameTitle)).size > 1) g.gameTitle = '';
  }
  return Array.from(byComp.values());
}

const MATCH_QUERY = `
  id, status, scheduled_at, match_format, home_maps_won, away_maps_won, best_of, comp_instance_id,
  home_team:teams!matches_team_home_id_fkey(id, name, short_code, logo_url),
  away_team:teams!matches_team_away_id_fkey(id, name, short_code, logo_url),
  game_titles(name, slug, game_types(slug)),
  comp_instance:comp_instances!matches_comp_instance_id_fkey(id, name, slug, banner_url),
  match_scores(home_current_score, away_current_score),
  match_maps(status),
  bracket_round, bracket_slot, bracket_side, stage_id,
  comp_stages(name, stage_type),
  comp_groups(name)
`;

export function dayKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function useLiveFeed(day: Date) {
  const dayStr = dayKey(day);
  const [matchDays, setMatchDays] = useState<Record<string, number>>({});
  const [liveTotal, setLiveTotal] = useState(0);
  const [tickerMatches, setTickerMatches] = useState<TickerMatch[]>([]);
  const [groups, setGroups] = useState<CompetitionGroup[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const { prefs } = useNotificationPrefs();
  const { favorites } = useFavorites();
  // Latest follows, read inside the realtime handler without re-subscribing
  const favoritesRef = useRef(favorites);
  useEffect(() => {
    favoritesRef.current = favorites;
  }, [favorites]);
  // Matches already known to be live, so a pop-up fires only when a match actually goes live
  const liveSeen = useRef<Set<string>>(new Set());
  const liveInitialised = useRef(false);
  // Latest "match is live" pop-up, callable from the polling path without re-creating the fetcher
  const notifyLiveRef = useRef<(matchId: string) => void>(() => {});
  const visible = usePageVisible();

  const addToast = useCallback((toast: Omit<ToastMessage, 'id'>) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
    setToasts((prev) => [...prev, { ...toast, id }]);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notifyIfFollowed = useCallback(
    async (supabase: ReturnType<typeof createClient>, matchId: string) => {
      const { data } = await supabase.from('matches').select(MATCH_QUERY).eq('id', matchId).maybeSingle();
      const row = data as unknown as RawMatchRow | null;
      if (!row) return;
      const home = one(row.home_team);
      const away = one(row.away_team);
      const comp = one(row.comp_instance);
      const follows = favoritesRef.current;
      const followed = follows.some(
        (f) =>
          (f.type === 'team' && (f.id === home?.id || f.id === away?.id)) ||
          (f.type === 'competition' && f.id === row.comp_instance_id),
      );
      if (!followed) return;
      const scoreRow = one(row.match_scores);
      addToast({
        gameCode: shortGameName(one(row.game_titles)?.name ?? ''),
        homeTeam: home?.name ?? 'TBD',
        awayTeam: away?.name ?? 'TBD',
        newScore: `${row.best_of > 1 ? (row.home_maps_won ?? 0) : (scoreRow?.home_current_score ?? 0)} - ${row.best_of > 1 ? (row.away_maps_won ?? 0) : (scoreRow?.away_current_score ?? 0)}`,
        eventType: 'Match is now live',
        matchId: row.id,
        competitionSlug: comp?.slug ?? '',
      });
    },
    [addToast],
  );

  const dayCountsAt = useRef(0);
  const refetchGroups = useCallback(async (supabase: ReturnType<typeof createClient>) => {
    const [yy, mm, dd] = dayStr.split('-').map(Number);
    const start = zonedMidnight(yy, mm, dd);
    const end = zonedMidnight(yy, mm, dd + 1);

    // Round trip 1: everything that does not depend on anything else, all at once
    const dayCountsStale = Date.now() - dayCountsAt.current > 5 * 60_000;
    const [dayRes, liveRes, countRes] = await Promise.all([
      supabase
        .from('matches')
        .select(MATCH_QUERY)
        .in('status', ['live', 'scheduled', 'delayed', 'completed', 'walkover'])
        .is('deleted_at', null)
        .or('match_format.eq.battle_royale,and(team_home_id.not.is.null,team_away_id.not.is.null)')
        .gte('scheduled_at', start.toISOString())
        .lt('scheduled_at', end.toISOString())
        .order('scheduled_at', { ascending: true })
        .limit(300),
      supabase.from('matches').select(MATCH_QUERY).eq('status', 'live').is('deleted_at', null).limit(100),
      // The calendar dots change rarely, so they are re-read every 5 minutes, not every poll
      dayCountsStale
        ? supabase
            .from('matches')
            .select('scheduled_at')
            .in('status', ['live', 'scheduled', 'delayed', 'completed', 'walkover'])
            .is('deleted_at', null)
            .or('match_format.eq.battle_royale,and(team_home_id.not.is.null,team_away_id.not.is.null)')
            .gte('scheduled_at', new Date(Date.now() - 45 * 86400000).toISOString())
            .lt('scheduled_at', new Date(Date.now() + 120 * 86400000).toISOString())
            .limit(2000)
        : Promise.resolve(null),
    ]);

    if (dayRes.error) throw dayRes.error;
    const rows = (dayRes.data ?? []) as unknown as RawMatchRow[];
    const allLive = (liveRes.data ?? []) as unknown as RawMatchRow[];

    // Round trip 2: stage names, match events and competition names, again all at once
    const evIds = rows.filter((r) => r.status === 'live' || r.status === 'completed').map((r) => r.id);
    const compIds = [...new Set([...rows, ...allLive].map((r) => r.comp_instance_id))];
    const [, evRes, compRes] = await Promise.all([
      attachStageLabels(supabase, [...rows, ...allLive]),
      evIds.length
        ? supabase
            .from('match_events')
            .select('match_id, event_type, team_id, created_at')
            .in('match_id', evIds)
            .eq('is_void', false)
            .in('event_type', ['half_time', 'red_card', 'goal', 'penalty_goal', 'own_goal', 'yellow_card', 'penalty_miss', 'full_time'])
            .limit(3000)
        : Promise.resolve({ data: [] as EvRow[], error: null }),
      compIds.length
        ? supabase.from('comp_instances').select('id, name, slug, banner_url').in('id', compIds)
        : Promise.resolve({ data: [] as { id: string; name: string; slug: string; banner_url: string | null }[], error: null }),
    ]);
    if (evIds.length) applyLiveState(rows, (evRes.data ?? []) as EvRow[]);
    if (compRes.error) throw compRes.error;

    const compMap = new Map((compRes.data ?? []).map((c) => [c.id, c]));
    // Matches of a competition the public cannot see (a draft, such as the Test Lab) are left out of the feed
    const rowsWithComp = rows.filter((r) => compMap.has(r.comp_instance_id)).map((row) => ({ ...row, comp_instance: compMap.get(row.comp_instance_id) ?? null }));
    setGroups(groupMatchesByCompetition(rowsWithComp));

    const visibleLive = allLive.filter((r) => compMap.has(r.comp_instance_id));
    const liveRows = visibleLive.slice(0, 6);
    setLiveTotal(visibleLive.length);
    // A match that has just gone live (seen by polling, when no live connection is open) pops up for followers
    const newlyLive = visibleLive.filter((r) => !liveSeen.current.has(r.id));
    liveSeen.current = new Set(visibleLive.map((r) => r.id));
    if (liveInitialised.current) newlyLive.forEach((r) => notifyLiveRef.current(r.id));
    liveInitialised.current = true;

    if (countRes) {
      const counts: Record<string, number> = {};
      for (const r of countRes.data ?? []) {
        if (!r.scheduled_at) continue;
        const k = ymdInTz(r.scheduled_at);
        counts[k] = (counts[k] ?? 0) + 1;
      }
      setMatchDays(counts);
      dayCountsAt.current = Date.now();
    }

    const slugById = new Map((compRes.data ?? []).map((c) => [c.id, c.slug]));
    const compNameById = new Map((compRes.data ?? []).map((c) => [c.id, c.name]));

    const ticker: TickerMatch[] = liveRows.map((row) => {
      const home = one(row.home_team);
      const away = one(row.away_team);
      const gameTitle = one(row.game_titles);
      const scoreRow = one(row.match_scores);

      return {
        id: row.id,
        gameCode: gameTitle?.name ? shortGameName(gameTitle.name) : '',
        compName: compNameById.get(row.comp_instance_id) ?? '',
        stageLabel: row.stage_label,
        stageKnockout: row.stage_knockout,
        homeTeam: home?.name ?? 'TBD',
        awayTeam: away?.name ?? 'TBD',
        homeLogo: home?.logo_url ?? null,
        awayLogo: away?.logo_url ?? null,
        homeScore: row.best_of > 1 ? (row.home_maps_won ?? 0) : (scoreRow?.home_current_score ?? 0),
        awayScore: row.best_of > 1 ? (row.away_maps_won ?? 0) : (scoreRow?.away_current_score ?? 0),
        status: 'live',
        href: `/competitions/${slugById.get(row.comp_instance_id) ?? 'match'}/matches/${row.id}`,
      };
    });
    setTickerMatches(ticker);
  }, [dayStr]);

  useEffect(() => {
    notifyLiveRef.current = (matchId: string) => {
      if (prefs.matchStart) void notifyIfFollowed(createClient(), matchId);
    };
  }, [prefs.matchStart, notifyIfFollowed]);

  // 1) First load (and whenever the day changes)
  useEffect(() => {
    const supabase = createClient();
    const load = async () => {
      setIsLoading(true);
      try {
        await refetchGroups(supabase);
      } catch (err) {
        setError(err instanceof Error ? err : new Error(String(err)));
      } finally {
        setIsLoading(false);
      }
    };
    load();
  }, [refetchGroups]);

  const hasLive = liveTotal > 0;

  // 2) Keeping fresh without a live connection: look again every 20 seconds (every 60 while a live
  //    connection is also open as a safety net). Background tabs do not poll; they refresh on return.
  useEffect(() => {
    const supabase = createClient();
    const tick = () => {
      if (document.hidden) return;
      refetchGroups(supabase).catch((err) => setError(err instanceof Error ? err : new Error(String(err))));
    };
    const timer = window.setInterval(tick, hasLive ? 60_000 : 20_000);
    return () => window.clearInterval(timer);
  }, [refetchGroups, hasLive]);

  const firstVisibility = useRef(true);
  useEffect(() => {
    if (firstVisibility.current) {
      firstVisibility.current = false;
      return;
    }
    if (!visible) return;
    // Back in the tab: refresh straight away so it never shows stale scores
    const supabase = createClient();
    const timer = window.setTimeout(() => {
      refetchGroups(supabase).catch((err) => setError(err instanceof Error ? err : new Error(String(err))));
    }, 0);
    return () => window.clearTimeout(timer);
  }, [visible, refetchGroups]);

  // 3) The live connection: only while the tab is in front AND at least one match is live.
  //    Free-plan Realtime allows 200 connections at once, so idle and background tabs must not hold one.
  useEffect(() => {
    if (!hasLive || !visible) return;
    const supabase = createClient();
    const refresh = () => {
      refetchGroups(supabase).catch((err) => setError(err instanceof Error ? err : new Error(String(err))));
    };
    const channel = supabase
      .channel('public-live-feed')
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'match_scores' }, refresh)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'match_events' }, refresh)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'match_maps' }, refresh)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'matches' }, (payload) => {
        const newRow = payload.new as { status?: string; id?: string };
        // Pop up only when a match really goes live, and only for matches the person follows
        if (newRow.status === 'live' && newRow.id && !liveSeen.current.has(newRow.id)) {
          liveSeen.current.add(newRow.id);
          notifyLiveRef.current(newRow.id);
        }
        refresh();
      })
      .subscribe();

    return () => {
      channel.unsubscribe();
    };
  }, [refetchGroups, hasLive, visible]);

  const liveCount = liveTotal;

  return {
    tickerMatches,
    groups,
    matchDays,
    liveCount,
    isLoading,
    error,
    toasts,
    dismissToast,
  };
}