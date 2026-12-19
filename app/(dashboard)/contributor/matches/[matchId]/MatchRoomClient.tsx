'use client';

import { ArrowLeft } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import CancelFlow from './CancelFlow';
import PenaltyDialog from './PenaltyDialog';
import SeriesPanel, { type SetupChange } from './SeriesPanel';
import LineupPanel, { type LineupGate } from './LineupPanel';

type Status = 'scheduled' | 'delayed' | 'live' | 'completed' | 'cancelled' | 'walkover';
type MatchFormat = 'head_to_head' | 'battle_royale';

export type Team = {
	id: string;
	name: string;
	short_code: string | null;
	logo_url: string | null;
	country: string | null;
};

export type GameType = { name: string; slug: string };
export type GameTitle = {
	id: string;
	name: string;
	slug: string;
	short_code: string | null;
	game_types: GameType | null;
};

export type MatchRoomMatch = {
	id: string;
	status: Status;
	match_format: MatchFormat;
	best_of: number;
	scheduled_at: string | null;
	started_at: string | null;
	ended_at: string | null;
	home_maps_won: number | null;
	away_maps_won: number | null;
	winner_team_id: string | null;
	team_home_id: string | null;
	team_away_id: string | null;
	game_title_id: string;
	comp_instance_id: string;
	mvp_player_id?: string | null;
	bracket_round?: number | null;
	game_titles: GameTitle | null;
	comp_instances: { name: string; slug: string | null } | null;
	comp_stages: { name: string } | null;
	home_team: Team | null;
	away_team: Team | null;
};

export type MatchScore = {
	match_id: string;
	current_map_id: string | null;
	home_maps_won: number | null;
	away_maps_won: number | null;
	home_current_score: number | null;
	away_current_score: number | null;
	score_breakdown: Record<string, unknown> | null;
	last_event_id: string | null;
	updated_at: string | null;
};

export type MatchEvent = {
	id: string;
	match_id: string;
	match_map_id: string | null;
	event_type: string;
	team_id: string | null;
	player_id: string | null;
	value: number | null;
	meta: Record<string, unknown> | null;
	is_correction: boolean | null;
	corrected_event_id: string | null;
	is_void: boolean | null;
	sequence_no: number | null;
	created_at: string | null;
	teams: { name: string; short_code: string | null } | null;
	players: { gamertag: string; real_name: string | null } | null;
};

export type StatusLog = {
	id: string;
	match_id: string;
	old_status: string | null;
	new_status: string;
	reason: string | null;
	created_at: string | null;
};

export type MatchMap = {
	id: string;
	match_id: string;
	map_number: number;
	map_id: string | null;
	mode_id: string | null;
	home_score: number | null;
	away_score: number | null;
	map_winner: string | null;
	home_penalties?: number | null;
	away_penalties?: number | null;
	mvp_player_id?: string | null;
	status: string;
	started_at: string | null;
	ended_at: string | null;
	duration_seconds: number | null;
	maps: { name: string; slug: string } | null;
	modes: {
		name: string;
		slug: string;
		metric_type: string;
		unit_label: string;
	} | null;
};

export type Lineup = {
	id: string;
	team_id: string;
	role: string;
	players: {
		id: string;
		gamertag: string;
		real_name: string | null;
		avatar_url: string | null;
		country: string | null;
	} | null;
};

export type CatalogueMap = { id: string; name: string; slug: string };
export type CatalogueMode = {
	id: string;
	name: string;
	slug: string;
	metric_type: string;
	unit_label: string;
};
export type MapModeLink = { map_id: string; mode_id: string };

export type Participant = {
	id: string;
	slot_number: number;
	team_id: string | null;
	player_id: string | null;
	teams: { name: string; short_code: string | null; logo_url: string | null } | null;
	players: { gamertag: string; avatar_url: string | null } | null;
};

export type BrResult = {
	id: string;
	participant_id: string;
	placement: number;
	kills: number;
	placement_pts: number;
	kill_pts: number;
	total_pts: number;
};

type Props = {
	initialMatch: MatchRoomMatch;
	initialScore: MatchScore | null;
	initialEvents: MatchEvent[];
	initialStatusLogs: StatusLog[];
	initialMaps: MatchMap[];
	lineups: Lineup[];
	availableMaps: CatalogueMap[];
	availableModes: CatalogueMode[];
	mapModeLinks: MapModeLink[];
	participants: Participant[];
	initialBrResults: BrResult[];
};

const VALID_TRANSITIONS: Record<Status, { status: Status; label: string }[]> = {
	scheduled: [
		{ status: 'live', label: 'Go Live' },
		{ status: 'delayed', label: 'Mark Delayed' },
		{ status: 'cancelled', label: 'Cancel' },
	],
	delayed: [
		{ status: 'live', label: 'Go Live' },
		{ status: 'cancelled', label: 'Cancel' },
	],
	live: [
		{ status: 'completed', label: 'Mark Completed' },
		{ status: 'cancelled', label: 'Cancel' },
	],
	completed: [],
	cancelled: [],
	walkover: [],
};

const FOOTBALL_EVENTS = [
	{ type: 'goal', label: 'Goal', needsPlayer: false },
	{ type: 'own_goal', label: 'Own Goal', needsPlayer: false },
	{ type: 'penalty_goal', label: 'Penalty Goal', needsPlayer: false },
	{ type: 'penalty_miss', label: 'Penalty Miss', needsPlayer: false },
	{ type: 'yellow_card', label: 'Yellow Card', needsPlayer: true },
	{ type: 'red_card', label: 'Red Card', needsPlayer: true },
	{ type: 'half_time', label: 'Half Time', needsPlayer: false, noTeam: true },
	{ type: 'full_time', label: 'Full Time', needsPlayer: false, noTeam: true },
];

function statusClass(status: string): string {
	if (status === 'live') return 'bg-green-500/15 text-green-300 border-green-500/30';
	if (status === 'delayed') return 'bg-yellow-500/15 text-yellow-300 border-yellow-500/30';
	if (status === 'cancelled') return 'bg-red-500/15 text-red-300 border-red-500/30';
	return 'bg-bg-elevated text-text-muted border-border-line';
}

function formatDate(value: string | null): string {
	if (!value) return 'Time TBD';
	return new Intl.DateTimeFormat('en', {
		month: 'short',
		day: 'numeric',
		hour: '2-digit',
		minute: '2-digit',
		hourCycle: 'h23',
	}).format(new Date(value));
}

function numberValue(value: number | null | undefined): number {
	return Number(value ?? 0);
}

function teamName(team: Team | null): string {
	return team?.name ?? 'TBD';
}

function participantName(participant: Participant): string {
	return participant.teams?.name ?? participant.players?.gamertag ?? `Slot ${participant.slot_number}`;
}

function eventLabel(event: MatchEvent): string {
	const player = event.players?.gamertag;
	const team = event.teams?.name;
	const minute = event.meta?.minute ? ` (${event.meta.minute}')` : '';
	const mapNumber = event.meta?.map_number ? ` Map ${event.meta.map_number}` : '';

	if (event.event_type === 'correction') {
		return `Correction: ${String(event.meta?.reason ?? 'Event corrected')}`;
	}
	if (event.event_type === 'goal') return `${player ?? 'Player'} scores for ${team ?? 'team'}${minute}`;
	if (event.event_type === 'own_goal') return `${player ?? 'Player'} own goal${minute}`;
	if (event.event_type === 'penalty_goal') return `${player ?? 'Player'} converts penalty${minute}`;
	if (event.event_type === 'penalty_miss') return `${player ?? 'Player'} misses penalty${minute}`;
	if (event.event_type === 'yellow_card') return `${player ?? 'Player'} yellow card${minute}`;
	if (event.event_type === 'red_card') return `${player ?? 'Player'} red card${minute}`;
	if (event.event_type === 'half_time') return 'Half Time';
	if (event.event_type === 'full_time') return 'Full Time';
	if (event.event_type === 'score_update') return `${team ?? 'Team'} score updated to ${event.value ?? 0}`;
	if (event.event_type === 'round_end') return `${team ?? 'Team'} wins round`;
	if (event.event_type === 'map_end') return `${mapNumber || 'Map'} ended`;
	if (event.event_type === 'map_selected') return `${mapNumber || 'Map'} selected`;
	if (event.event_type === 'mode_selected') return `${mapNumber || 'Mode'} selected`;
	return event.event_type.replaceAll('_', ' ');
}

function getEdgeError(data: unknown): string {
	if (data && typeof data === 'object' && 'error' in data) {
		return String((data as { error: unknown }).error);
	}
	return 'Request failed';
}

export default function MatchRoomClient({
	initialMatch,
	initialScore,
	initialEvents,
	initialStatusLogs,
	initialMaps,
	lineups,
	availableMaps,
	availableModes,
	mapModeLinks,
	participants,
	initialBrResults,
}: Props) {
	const supabase = useMemo(() => createClient(), []);
	const [match, setMatch] = useState(initialMatch);
	const [score, setScore] = useState(initialScore);
	const [events, setEvents] = useState(initialEvents);
	const [statusLogs, setStatusLogs] = useState(initialStatusLogs);
	const [maps, setMaps] = useState(initialMaps);
	const [brResults, setBrResults] = useState(initialBrResults);
	const [message, setMessage] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [pending, setPending] = useState<string | null>(null);
	const [eventType, setEventType] = useState('goal');
	const [eventTeamId, setEventTeamId] = useState(match.team_home_id ?? '');
	const [eventPlayerId, setEventPlayerId] = useState('');
	// Who played changes while the match room is open, so the lineups are kept fresh here
	const [lineupRows, setLineupRows] = useState<Lineup[]>(lineups);
	// A team with exactly one registered player: that player is used for every event automatically
	const [soloPlayers, setSoloPlayers] = useState<Record<string, { id: string; gamertag: string } | null>>({});
	const [eventMinute, setEventMinute] = useState('');
	const [homeScoreInput, setHomeScoreInput] = useState('0');
	const [awayScoreInput, setAwayScoreInput] = useState('0');
	const [durationMinutes, setDurationMinutes] = useState('');
	const [correctionEventId, setCorrectionEventId] = useState('');
	const [correctionReason, setCorrectionReason] = useState('');
	const [replacementType, setReplacementType] = useState('');
	// Who played / MVP rules, reported by the Who played panel
	const [gate, setGate] = useState<LineupGate>({
		lineupReady: false,
		mvpReady: false,
		startBlocker: 'Loading rosters...',
		endBlocker: 'Loading rosters...',
	});
	const [brRows, setBrRows] = useState(
		participants.map((participant, index) => ({
			participant_id: participant.id,
			placement: index + 1,
			kills: 0,
		})),
	);

	// A single football match that is level at the end: ask about penalties first
	const [penaltyEnd, setPenaltyEnd] = useState<null | 'status' | 'fulltime'>(null);
	const isFootball = match.game_titles?.game_types?.slug === 'football';
	const isBattleRoyale = match.match_format === 'battle_royale';
	// Head-to-head, non-football games (shooters, MOBA) are played as a series of games
	// Football becomes a series too when the organiser sets best of 3 or more
	const isSeries = !isBattleRoyale && (!isFootball || (match.best_of ?? 1) > 1);
	const visibleEvents = events.filter((event) => !event.is_void);
	// Series score = games won so far. It only changes when a game or match is ended.
	const seriesHome = maps.filter((m) => m.status === 'completed' && m.map_winner === 'home').length;
	const seriesAway = maps.filter((m) => m.status === 'completed' && m.map_winner === 'away').length;
	// The game being played right now. Never falls back to a game that hasn't started.
	const liveMap = maps.find((map) => map.status === 'live') ?? null;
	const selectedEventConfig =
		FOOTBALL_EVENTS.find((item) => item.type === eventType) ?? FOOTBALL_EVENTS[0];
	const lineupTeams = isBattleRoyale
		? participants.flatMap((p) => (p.team_id && p.teams ? [{ id: p.team_id, name: p.teams.name }] : []))
		: [
				...(match.team_home_id ? [{ id: match.team_home_id, name: teamName(match.home_team) }] : []),
				...(match.team_away_id ? [{ id: match.team_away_id, name: teamName(match.away_team) }] : []),
			];
	const eventPlayers = lineupRows.filter((lineup) => lineup.team_id === eventTeamId);
	const soloPlayer = soloPlayers[eventTeamId] ?? null;
	const needsPlayerPick = selectedEventConfig.needsPlayer && !soloPlayer && !eventPlayerId;

	const refreshLineups = useCallback(async () => {
		const { data } = await supabase
			.from('match_lineups')
			.select('id, team_id, role, players(id, gamertag, real_name, avatar_url, country)')
			.eq('match_id', match.id);
		if (!data) return;
		setLineupRows(
			(data as unknown as (Omit<Lineup, 'players'> & { players: Lineup['players'] | Lineup['players'][] })[]).map(
				(row) => ({ ...row, players: Array.isArray(row.players) ? (row.players[0] ?? null) : row.players }),
			),
		);
	}, [match.id, supabase]);

	// Teams with a single registered player for this game in this competition
	useEffect(() => {
		if (!isFootball) return;
		const ids = [match.team_home_id, match.team_away_id].filter((id): id is string => !!id);
		let cancelled = false;
		(async () => {
			const out: Record<string, { id: string; gamertag: string } | null> = {};
			for (const teamId of ids) {
				const { data } = await supabase
					.from('player_game_assignments')
					.select('players(id, gamertag)')
					.eq('comp_instance_id', match.comp_instance_id)
					.eq('game_title_id', match.game_title_id)
					.eq('team_id', teamId)
					.eq('is_active', true);
				const rows = (data ?? []) as unknown as { players: { id: string; gamertag: string } | { id: string; gamertag: string }[] | null }[];
				const players = rows.map((r) => (Array.isArray(r.players) ? r.players[0] : r.players)).filter(Boolean) as { id: string; gamertag: string }[];
				out[teamId] = players.length === 1 ? players[0] : null;
			}
			if (!cancelled) setSoloPlayers(out);
		})();
		return () => {
			cancelled = true;
		};
	}, [isFootball, match.team_home_id, match.team_away_id, match.comp_instance_id, match.game_title_id, supabase]);

	const refreshMaps = useCallback(async () => {
		const { data } = await supabase
			.from('match_maps')
			.select(
				'id, match_id, map_number, map_id, mode_id, home_score, away_score, map_winner, home_penalties, away_penalties, mvp_player_id, status, started_at, ended_at, duration_seconds, maps(name, slug), modes(name, slug, metric_type, unit_label)',
			)
			.eq('match_id', match.id)
			.order('map_number', { ascending: true });

		if (data) setMaps(data as unknown as MatchMap[]);
	}, [match.id, supabase]);

	const refreshEvents = useCallback(async () => {
		const { data } = await supabase
			.from('match_events')
			.select('*, teams(name, short_code), players(gamertag, real_name)')
			.eq('match_id', match.id)
			.order('sequence_no', { ascending: false })
			.limit(40);

		if (data) setEvents(data as unknown as MatchEvent[]);
	}, [match.id, supabase]);

	useEffect(() => {
		const channel = supabase
			.channel(`contributor-match-room:${match.id}`)
			.on(
				'postgres_changes',
				{
					event: '*',
					schema: 'public',
					table: 'match_scores',
					filter: `match_id=eq.${match.id}`,
				},
				(payload) => setScore(payload.new as MatchScore),
			)
			.on(
				'postgres_changes',
				{
					event: '*',
					schema: 'public',
					table: 'matches',
					filter: `id=eq.${match.id}`,
				},
				(payload) => {
					setMatch((current) => ({ ...current, ...(payload.new as Partial<MatchRoomMatch>) }));
				},
			)
			.on(
				'postgres_changes',
				{
					event: '*',
					schema: 'public',
					table: 'match_status_log',
					filter: `match_id=eq.${match.id}`,
				},
				(payload) => {
					if (payload.eventType === 'INSERT') {
						setStatusLogs((current) => [payload.new as StatusLog, ...current]);
					}
				},
			)
			.on(
				'postgres_changes',
				{
					event: '*',
					schema: 'public',
					table: 'match_events',
					filter: `match_id=eq.${match.id}`,
				},
				async (payload) => {
					if (payload.eventType === 'UPDATE') {
						const updated = payload.new as MatchEvent;
						setEvents((current) =>
							current.map((event) =>
								event.id === updated.id ? { ...event, ...updated } : event,
							),
						);
						return;
					}

					if (payload.eventType === 'INSERT') {
						const inserted = payload.new as MatchEvent;
						const { data } = await supabase
							.from('match_events')
							.select('*, teams(name, short_code), players(gamertag, real_name)')
							.eq('id', inserted.id)
							.single();

						setEvents((current) => {
							const next = ((data as MatchEvent | null) ?? inserted) as MatchEvent;
							if (current.some((event) => event.id === next.id)) return current;
							return [next, ...current].sort(
								(a, b) => numberValue(b.sequence_no) - numberValue(a.sequence_no),
							);
						});

						if (
							['map_selected', 'mode_selected', 'score_update', 'map_end'].includes(
								inserted.event_type,
							)
						) {
							void refreshMaps();
						}
					}
				},
			)
			.subscribe();

		return () => {
			void supabase.removeChannel(channel);
		};
	}, [match.id, refreshMaps, supabase]);

	async function edgeCall(functionName: string, body: Record<string, unknown>) {
		setError(null);
		setMessage(null);

		const {
			data: { session },
		} = await supabase.auth.getSession();

		if (!session?.access_token) {
			throw new Error('Your session has expired. Please sign in again.');
		}

		const response = await fetch(
			`${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/${functionName}`,
			{
				method: 'POST',
				headers: {
					Authorization: `Bearer ${session.access_token}`,
					apikey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '',
					'Content-Type': 'application/json',
				},
				body: JSON.stringify(body),
			},
		);
		const data = (await response.json().catch(() => null)) as unknown;

		if (!response.ok) {
			throw new Error(getEdgeError(data));
		}

		return data;
	}

	async function refreshBrResults() {
		const { data } = await supabase
			.from('br_match_results')
			.select('id, participant_id, placement, kills, placement_pts, kill_pts, total_pts')
			.eq('match_id', match.id)
			.order('placement', { ascending: true });

		if (data) setBrResults(data as unknown as BrResult[]);
	}

	async function runAction(label: string, action: () => Promise<unknown>) {
		setPending(label);
		try {
			await action();
			setMessage('Saved');
		} catch (err) {
			setError(err instanceof Error ? err.message : String(err));
		} finally {
			setPending(null);
		}
	}

	async function updateStatus(nextStatus: Status, reason?: string) {
		const blocker =
			nextStatus === 'live' ? gate.startBlocker : nextStatus === 'completed' ? gate.endBlocker : null;
		if (blocker) {
			setError(blocker);
			return;
		}
		if (nextStatus === 'completed' && isFootball && !isSeries && numberValue(score?.home_current_score) === numberValue(score?.away_current_score)) {
			setPenaltyEnd('status');
			return;
		}
		await runAction(`status-${nextStatus}`, async () => {
			await edgeCall('trigger-match-status', {
				match_id: match.id,
				new_status: nextStatus,
				reason: reason || null,
			});
		});
	}

	// Pop-up flows: these throw so the pop-up can show the error and stay open.
	async function delayMatch(reason: string) {
		await edgeCall('trigger-match-status', { match_id: match.id, new_status: 'delayed', reason: reason || null });
	}

	async function cancelMatch(reason: string, carryOver: boolean | null) {
		await edgeCall('trigger-match-status', { match_id: match.id, new_status: 'cancelled', reason });
		if (carryOver !== null) {
			const { error: carryError } = await supabase.rpc('set_cancel_carry_over', {
				p_match: match.id,
				p_carry: carryOver,
			});
			if (carryError) throw new Error(carryError.message);
		}
		setMatch((current) => ({ ...current, status: 'cancelled' }));
		setMessage('Cancelled. The organiser will see it under Needs rescheduling.');
	}

	async function awardWalkover(winnerId: string, reason: string) {
		const { error: walkError } = await supabase.rpc('declare_walkover', {
			p_match: match.id,
			p_winner: winnerId,
			p_reason: reason,
		});
		if (walkError) throw new Error(walkError.message);
		setMatch((current) => ({ ...current, status: 'walkover', winner_team_id: winnerId }));
		setMessage('Walkover recorded.');
	}

	// Has anything been recorded yet? Decides whether the carry-over question is asked.
	const hasPlay =
		events.some((e) => !e.is_void && e.event_type !== 'map_selected' && e.event_type !== 'mode_selected') ||
		maps.some((m) => m.status === 'completed') ||
		(score?.home_current_score ?? 0) > 0 ||
		(score?.away_current_score ?? 0) > 0;

	// Single football match ended level: save the shoot-out (if there was one), then end the match
	async function finishLevelMatch(pens: { home: string; away: string } | null) {
		const how = penaltyEnd;
		if (pens) {
			await edgeCall('post-match-event', {
				match_id: match.id,
				event_type: 'penalty_shootout',
				meta: { home_penalties: pens.home, away_penalties: pens.away },
			});
		}
		if (how === 'fulltime') {
			await edgeCall('post-match-event', { match_id: match.id, event_type: 'full_time', meta: {} });
		} else {
			await edgeCall('trigger-match-status', { match_id: match.id, new_status: 'completed', reason: null });
		}
		setPenaltyEnd(null);
		await refreshMaps();
		await refreshEvents();
		setMessage('Saved');
	}

	// Series length for this match: the stage sets the default, the contributor can change it before play starts.
	async function changeBestOf(next: number) {
		setError(null);
		setMessage(null);
		const { error: bestOfError } = await supabase.rpc('set_match_best_of', { p_match: match.id, p_best_of: next });
		if (bestOfError) {
			setError(bestOfError.message);
			return;
		}
		setMatch((current) => ({ ...current, best_of: next }));
		await refreshMaps();
		setMessage(`Series set to best of ${next}.`);
	}

	async function postFootballEvent() {
		if (needsPlayerPick) {
			setError(`Pick the player for this ${selectedEventConfig.label.toLowerCase()}.`);
			return;
		}
		if (eventType === 'full_time' && isFootball && !isSeries && numberValue(score?.home_current_score) === numberValue(score?.away_current_score)) {
			setPenaltyEnd('fulltime');
			return;
		}
		await runAction('event', async () => {
			await edgeCall('post-match-event', {
				match_id: match.id,
				event_type: eventType,
				match_map_id: isSeries && liveMap ? liveMap.id : undefined,
				team_id: selectedEventConfig.noTeam ? null : eventTeamId || null,
				player_id: selectedEventConfig.noTeam ? null : soloPlayer?.id ?? (eventPlayerId || null),
				value: ['goal', 'own_goal', 'penalty_goal'].includes(eventType) ? 1 : null,
				meta: eventMinute ? { minute: Number(eventMinute) } : {},
			});
			setEventMinute('');
			await refreshMaps();
			await refreshEvents();
		});
	}

	// Save map/mode choices for several games at once (no game is started).
	async function saveSeriesSetup(changes: SetupChange[]) {
		if (changes.length === 0) return;
		await runAction('series-setup', async () => {
			try {
				for (const change of changes) {
					await edgeCall('select-map-mode', {
						match_id: match.id,
						match_map_id: change.slotId,
						map_id: change.mapId || null,
						mode_id: change.modeId || null,
						start_map: false,
					});
				}
			} finally {
				// Show what was saved even if a later game failed
				await refreshMaps();
			}
		});
	}

	// Start one game using the map/mode already saved for it.
	// The server refuses unless every game is set up and the earlier games have ended.
	async function startGame(slot: MatchMap) {
		if (match.status !== 'live' && gate.startBlocker) {
			setError(gate.startBlocker);
			return;
		}
		await runAction(`start-${slot.id}`, async () => {
			// Starting a game also takes the match live if it is not live yet.
			if (match.status === 'scheduled' || match.status === 'delayed') {
				await edgeCall('trigger-match-status', {
					match_id: match.id,
					new_status: 'live',
					reason: null,
				});
				setMatch((current) => ({ ...current, status: 'live' }));
			}
			await edgeCall('select-map-mode', {
				match_id: match.id,
				match_map_id: slot.id,
				map_id: slot.map_id,
				mode_id: slot.mode_id,
				start_map: true,
			});
			setHomeScoreInput('0');
			setAwayScoreInput('0');
			await refreshMaps();
		});
	}

	async function postScoreUpdate(teamId: string, value: string) {
		if (!liveMap) return;
		const nextHome = teamId === match.team_home_id ? Number(value) : Number(homeScoreInput);
		const nextAway = teamId === match.team_away_id ? Number(value) : Number(awayScoreInput);

		await edgeCall('post-match-event', {
			match_id: match.id,
			match_map_id: liveMap.id,
			event_type: 'score_update',
			team_id: teamId,
			value: Number(value),
			meta: {
				home_score: nextHome,
				away_score: nextAway,
				map_number: liveMap.map_number,
			},
		});
	}

	async function saveScore() {
		await runAction('score-update', async () => {
			if (!match.team_home_id || !match.team_away_id) return;
			await postScoreUpdate(match.team_home_id, homeScoreInput);
			await postScoreUpdate(match.team_away_id, awayScoreInput);
			await refreshMaps();
			await refreshEvents();
		});
	}

	async function endMap(winner?: 'home' | 'away', penalties?: { home: string; away: string }) {
		if (!liveMap) return;
		await runAction('map-end', async () => {
			await edgeCall('post-match-event', {
				match_id: match.id,
				match_map_id: liveMap.id,
				event_type: 'map_end',
				meta: {
					map_number: liveMap.map_number,
					...(winner ? { winner } : {}),
					...(penalties ? { home_penalties: penalties.home, away_penalties: penalties.away } : {}),
					duration_seconds: durationMinutes
						? Math.round(Number(durationMinutes) * 60)
						: null,
				},
			});
			setDurationMinutes('');
			setHomeScoreInput('0');
			setAwayScoreInput('0');
			await refreshMaps();
			await refreshEvents();
		});
	}

	async function correctEvent() {
		await runAction('correction', async () => {
			await edgeCall('correct-match-event', {
				match_id: match.id,
				corrected_event_id: correctionEventId,
				reason: correctionReason || null,
				replacement_event_type: replacementType || null,
				replacement_team_id: replacementType ? eventTeamId || null : null,
				replacement_player_id: replacementType ? (soloPlayer?.id ?? (eventPlayerId || null)) : null,
				replacement_value: ['goal', 'own_goal', 'penalty_goal'].includes(replacementType)
					? 1
					: null,
				replacement_meta:
					replacementType && eventMinute ? { minute: Number(eventMinute) } : {},
			});
			setCorrectionEventId('');
			setCorrectionReason('');
			setReplacementType('');
		});
	}

	async function submitBrResults() {
		await runAction('br-results', async () => {
			await edgeCall('post-br-results', {
				match_id: match.id,
				results: brRows,
			});
			await refreshBrResults();
		});
	}

	return (
		<div className="space-y-6">
			<PenaltyDialog
				open={penaltyEnd !== null}
				required={match.bracket_round != null}
				homeName={teamName(match.home_team)}
				awayName={teamName(match.away_team)}
				scoreText={`${numberValue(score?.home_current_score)}-${numberValue(score?.away_current_score)}`}
				onClose={() => setPenaltyEnd(null)}
				onConfirm={finishLevelMatch}
			/>
			<div className="flex items-center justify-between gap-4">
				<a
					href="/contributor"
					className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-border-line bg-bg-surface px-4 py-2 text-sm font-semibold text-text-primary transition-colors hover:border-accent-primary hover:text-accent-primary"
				>
					<ArrowLeft className="h-4 w-4" aria-hidden="true" />
					Back to matches
				</a>
				<div className="flex items-center gap-3">
					{message ? <span className="text-sm text-green-300">{message}</span> : null}
					{error ? <span className="text-sm text-red-300">{error}</span> : null}
				</div>
			</div>

			<section className="rounded-lg border border-border-line bg-bg-surface p-5">
				<div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
					<div>
						<div className="flex flex-wrap items-center gap-2 text-xs text-text-muted">
							<span>{match.comp_instances?.name ?? 'Competition'}</span>
							<span>{match.comp_stages?.name ?? 'Stage TBD'}</span>
							<span>{match.game_titles?.name ?? 'Game'}</span>
						</div>
						<h2 className="mt-3 text-2xl font-bold">
							{isBattleRoyale
								? 'Battle Royale Match'
								: `${teamName(match.home_team)} vs ${teamName(match.away_team)}`}
						</h2>
						<p className="mt-2 text-sm text-text-muted">
							Scheduled {formatDate(match.scheduled_at)} - Best of {match.best_of}
						</p>
					</div>
					<span
						className={`inline-flex w-fit items-center rounded-full border px-3 py-1 text-xs font-semibold uppercase ${statusClass(match.status)}`}
					>
						{match.status === 'live' ? 'Live' : match.status}
					</span>
				</div>
			</section>

			<div className="grid gap-6 xl:grid-cols-[1.35fr_0.9fr]">
				<div className="space-y-6">
					<LineupPanel
						matchId={match.id}
						compId={match.comp_instance_id}
						gameId={match.game_title_id}
						status={match.status}
						mvpRequired={!isFootball}
						teams={lineupTeams}
						initialMvpId={match.mvp_player_id ?? null}
						bestOf={match.best_of}
						maps={maps}
						onGateChange={(next) => {
							setGate(next);
							void refreshLineups();
						}}
					/>
					<section className="rounded-lg border border-border-line bg-bg-surface p-5">
						<div className="mb-5 flex items-center justify-between">
							<h3 className="font-semibold">Live Scoreboard</h3>
							<span className="text-xs text-text-muted">
								Updated {formatDate(score?.updated_at ?? null)}
							</span>
						</div>

						{isBattleRoyale ? (
							<div className="overflow-x-auto">
								<table className="w-full min-w-[560px] text-sm">
									<thead className="text-left text-xs uppercase text-text-muted">
										<tr>
											<th className="py-2">#</th>
											<th>Participant</th>
											<th>Kills</th>
											<th>Placement Pts</th>
											<th>Kill Pts</th>
											<th>Total</th>
										</tr>
									</thead>
									<tbody>
										{brResults.map((result) => {
											const participant = participants.find(
												(item) => item.id === result.participant_id,
											);
											return (
												<tr key={result.id} className="border-t border-border-line">
													<td className="py-3">{result.placement}</td>
													<td>{participant ? participantName(participant) : 'Participant'}</td>
													<td>{result.kills}</td>
													<td>{result.placement_pts}</td>
													<td>{result.kill_pts}</td>
													<td className="font-semibold">{result.total_pts}</td>
												</tr>
											);
										})}
									</tbody>
								</table>
								{brResults.length === 0 ? (
									<p className="py-6 text-center text-sm text-text-muted">
										No BR results posted yet.
									</p>
								) : null}
							</div>
						) : (
							<div className="grid grid-cols-[1fr_auto_1fr] items-center gap-4">
								<div>
									<p className="text-sm text-text-muted">{match.home_team?.short_code}</p>
									<p className="text-lg font-semibold">{teamName(match.home_team)}</p>
								</div>
								<div className="rounded-lg bg-bg-surface px-6 py-4 text-4xl font-bold">
									{isSeries ? seriesHome : numberValue(score?.home_current_score)}
									<span className="px-4 text-text-muted">-</span>
									{isSeries ? seriesAway : numberValue(score?.away_current_score)}
								</div>
								<div className="text-right">
									<p className="text-sm text-text-muted">{match.away_team?.short_code}</p>
									<p className="text-lg font-semibold">{teamName(match.away_team)}</p>
								</div>
							</div>
						)}
					</section>

					{isSeries ? (
						<SeriesPanel
							match={match}
							maps={maps}
							events={events}
							availableMaps={availableMaps}
							availableModes={availableModes}
							mapModeLinks={mapModeLinks}
							pending={pending}
							homeScoreInput={homeScoreInput}
							awayScoreInput={awayScoreInput}
							durationMinutes={durationMinutes}
							onHomeScoreChange={setHomeScoreInput}
							onAwayScoreChange={setAwayScoreInput}
							onDurationChange={setDurationMinutes}
							onSaveSetup={saveSeriesSetup}
							onStartGame={startGame}
							onSaveScore={saveScore}
							onEndGame={endMap}
						/>
					) : null}

					<section className="rounded-lg border border-border-line bg-bg-surface p-5">
						<h3 className="mb-4 font-semibold">Event Logging</h3>

						{isFootball && isSeries && !liveMap ? (
							<p className="text-sm text-text-muted">
								Start a match in the Series panel above. The event log opens as soon as it is live,
								and every goal you log counts for that match.
							</p>
						) : isFootball ? (
							<div className="grid gap-4 md:grid-cols-2">
								{isSeries && liveMap ? (
									<p className="md:col-span-2 text-sm font-semibold text-accent-primary">
										Logging for Match {liveMap.map_number}: {Number(liveMap.home_score ?? 0)} - {Number(liveMap.away_score ?? 0)}
									</p>
								) : null}
								<label className="text-sm text-text-muted">
									Event
									<select
										value={eventType}
										onChange={(event) => setEventType(event.target.value)}
										className="mt-2 w-full rounded-lg border border-border-line bg-bg-surface px-3 py-2 text-text-primary"
									>
										{FOOTBALL_EVENTS.filter((item) => !(isSeries && item.type === 'full_time')).map((item) => (
											<option key={item.type} value={item.type}>
												{item.label}
											</option>
										))}
									</select>
								</label>
								<label className="text-sm text-text-muted">
									Team
									<select
										value={eventTeamId}
										onChange={(event) => {
											setEventTeamId(event.target.value);
											setEventPlayerId('');
										}}
										disabled={selectedEventConfig.noTeam}
										className="mt-2 w-full rounded-lg border border-border-line bg-bg-surface px-3 py-2 text-text-primary disabled:opacity-50"
									>
										{match.home_team ? (
											<option value={match.home_team.id}>{match.home_team.name}</option>
										) : null}
										{match.away_team ? (
											<option value={match.away_team.id}>{match.away_team.name}</option>
										) : null}
									</select>
								</label>
								{soloPlayer && !selectedEventConfig.noTeam ? (
									<div className="text-sm text-text-muted">
										Player
										<div className="mt-2 w-full rounded-lg border border-border-line bg-bg-surface px-3 py-2 text-text-primary">
											{soloPlayer.gamertag}
											<span className="ml-2 text-xs text-text-muted">only player on this team, picked for you</span>
										</div>
									</div>
								) : (
									<label className="text-sm text-text-muted">
										Player
										<select
											value={eventPlayerId}
											onChange={(event) => setEventPlayerId(event.target.value)}
											disabled={selectedEventConfig.noTeam}
											className="mt-2 w-full rounded-lg border border-border-line bg-bg-surface px-3 py-2 text-text-primary disabled:opacity-50"
										>
											<option value="">{selectedEventConfig.needsPlayer ? 'Pick a player' : 'No player'}</option>
											{eventPlayers.map((lineup) => (
												<option key={lineup.id} value={lineup.players?.id ?? ''}>
													{lineup.players?.gamertag ?? 'Player'}
												</option>
											))}
										</select>
									</label>
								)}
								<label className="text-sm text-text-muted">
									Minute
									<input
										value={eventMinute}
										onChange={(event) => setEventMinute(event.target.value)}
										type="number"
										min="0"
										className="mt-2 w-full rounded-lg border border-border-line bg-bg-surface px-3 py-2 text-text-primary"
									/>
								</label>
								<button
									type="button"
									onClick={postFootballEvent}
									disabled={pending === 'event'}
									className="rounded-lg bg-green-600 px-4 py-2 text-sm font-semibold text-text-primary hover:bg-green-500 disabled:opacity-50 md:col-span-2"
								>
									Log Event
								</button>
							</div>
						) : null}

						{isSeries && !isFootball ? (
							<p className="text-sm text-text-muted">
								Games in this series are set up, started, scored and ended in the Series panel above.
							</p>
						) : null}

						{isBattleRoyale ? (
							<div className="space-y-3">
								{brRows.map((row, index) => {
									const participant = participants.find(
										(item) => item.id === row.participant_id,
									);
									return (
										<div
											key={row.participant_id}
											className="grid gap-3 rounded-lg border border-border-line bg-bg-surface p-3 md:grid-cols-[1fr_120px_120px]"
										>
											<p className="self-center text-sm">
												{participant ? participantName(participant) : `Slot ${index + 1}`}
											</p>
											<input
												value={row.placement}
												onChange={(event) => {
													const placement = Number(event.target.value);
													setBrRows((current) =>
														current.map((item) =>
															item.participant_id === row.participant_id
																? { ...item, placement }
																: item,
														),
													);
												}}
												type="number"
												min="1"
												className="rounded-lg border border-border-line bg-bg-surface px-3 py-2 text-text-primary"
											/>
											<input
												value={row.kills}
												onChange={(event) => {
													const kills = Number(event.target.value);
													setBrRows((current) =>
														current.map((item) =>
															item.participant_id === row.participant_id
																? { ...item, kills }
																: item,
														),
													);
												}}
												type="number"
												min="0"
												className="rounded-lg border border-border-line bg-bg-surface px-3 py-2 text-text-primary"
											/>
										</div>
									);
								})}
								<button
									type="button"
									onClick={submitBrResults}
									disabled={pending === 'br-results' || participants.length === 0}
									className="w-full rounded-lg bg-green-600 px-4 py-2 text-sm font-semibold text-text-primary hover:bg-green-500 disabled:opacity-50"
								>
									Submit BR Results
								</button>
							</div>
						) : null}
					</section>

					<section className="rounded-lg border border-border-line bg-bg-surface p-5">
						<h3 className="mb-4 font-semibold">Correction Flow</h3>
						<div className="grid gap-4 md:grid-cols-2">
							<label className="text-sm text-text-muted">
								Event to void
								<select
									value={correctionEventId}
									onChange={(event) => setCorrectionEventId(event.target.value)}
									className="mt-2 w-full rounded-lg border border-border-line bg-bg-surface px-3 py-2 text-text-primary"
								>
									<option value="">Select recent event</option>
									{visibleEvents
										.filter((event) => !event.is_correction)
										.slice(0, 12)
										.map((event) => (
											<option key={event.id} value={event.id}>
												{eventLabel(event)}
											</option>
										))}
								</select>
							</label>
							<label className="text-sm text-text-muted">
								Optional replacement
								<select
									value={replacementType}
									onChange={(event) => setReplacementType(event.target.value)}
									className="mt-2 w-full rounded-lg border border-border-line bg-bg-surface px-3 py-2 text-text-primary"
								>
									<option value="">Void only</option>
									{FOOTBALL_EVENTS.filter((item) => !item.noTeam).map((item) => (
										<option key={item.type} value={item.type}>
											{item.label}
										</option>
									))}
								</select>
							</label>
							<label className="text-sm text-text-muted md:col-span-2">
								Reason
								<input
									value={correctionReason}
									onChange={(event) => setCorrectionReason(event.target.value)}
									className="mt-2 w-full rounded-lg border border-border-line bg-bg-surface px-3 py-2 text-text-primary"
									placeholder="Wrong team credited"
								/>
							</label>
							<button
								type="button"
								onClick={correctEvent}
								disabled={pending === 'correction' || !correctionEventId}
								className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-text-primary hover:bg-red-500 disabled:opacity-50 md:col-span-2"
							>
								Void Event
							</button>
						</div>
					</section>
				</div>

				<div className="space-y-6">
					<section className="rounded-lg border border-border-line bg-bg-surface p-5">
						<h3 className="mb-4 font-semibold">Status Controls</h3>
						{(match.status === 'scheduled' || match.status === 'delayed'
							? gate.startBlocker
							: match.status === 'live'
								? gate.endBlocker
								: null) ? (
							<p className="mb-3 text-xs text-amber-600 dark:text-amber-400">
								{match.status === 'live' ? gate.endBlocker : gate.startBlocker}
							</p>
						) : null}
						{!isBattleRoyale && ['scheduled', 'delayed', 'live'].includes(match.status) ? (
							<div className="mb-3">
								<label htmlFor="best-of" id="best-of-label" className="mb-1 block text-xs font-semibold text-text-muted">
									Games in this match
								</label>
								{(() => {
									const locked = hasPlay || maps.some((m) => m.status === 'live' || m.status === 'completed');
									const btn =
										'flex h-9 w-9 items-center justify-center rounded-lg border border-border-line bg-bg-surface text-lg font-bold text-text-primary disabled:opacity-40';
									return (
										<div id="best-of" className="flex items-center gap-3" role="group" aria-label="Games in this match">
											<button type="button" className={btn} aria-label="Fewer games" disabled={locked || match.best_of <= 1} onClick={() => changeBestOf(match.best_of - 1)}>
												−
											</button>
											<span className="min-w-[5.5rem] text-center text-sm font-semibold text-text-primary">Best of {match.best_of}</span>
											<button type="button" className={btn} aria-label="More games" disabled={locked || match.best_of >= 99} onClick={() => changeBestOf(match.best_of + 1)}>
												+
											</button>
										</div>
									);
								})()}
								<p className="mt-1 text-[11px] text-text-muted">
									Set before the first game. It shows on the live feed.
								</p>
							</div>
						) : null}
						<div className="grid gap-2">
							{VALID_TRANSITIONS[match.status]?.filter((action) => action.status === 'live' || action.status === 'completed').map((action) => (
								<button
									key={action.status}
									type="button"
									onClick={() => updateStatus(action.status)}
									disabled={
										pending === `status-${action.status}` ||
										(action.status === 'live' && !!gate.startBlocker) ||
										(action.status === 'completed' && !!gate.endBlocker)
									}
									title={
										action.status === 'live'
											? (gate.startBlocker ?? undefined)
											: action.status === 'completed'
												? (gate.endBlocker ?? undefined)
												: undefined
									}
									className="rounded-lg bg-accent-primary px-4 py-2 text-left text-sm font-semibold text-white disabled:opacity-50"
								>
									{action.label}
								</button>
							))}
							{match.status === 'scheduled' || match.status === 'delayed' || match.status === 'live' ? (
								<CancelFlow
									status={match.status}
									home={match.team_home_id ? { id: match.team_home_id, name: teamName(match.home_team) } : null}
									away={match.team_away_id ? { id: match.team_away_id, name: teamName(match.away_team) } : null}
									hasPlay={hasPlay}
									onDelay={delayMatch}
									onCancel={cancelMatch}
									onWalkover={awardWalkover}
								/>
							) : null}
							{match.status === 'cancelled' ? (
								<p className="text-xs text-text-muted">
									Cancelled. The organiser will see this under Needs rescheduling and set a new date.
								</p>
							) : null}
							{VALID_TRANSITIONS[match.status]?.length === 0 ? (
								<p className="rounded-lg bg-bg-surface p-4 text-sm text-text-muted">
									This match is in a terminal state.
								</p>
							) : null}
						</div>
					</section>

					<section className="rounded-lg border border-border-line bg-bg-surface p-5">
						<h3 className="mb-4 font-semibold">Live Event Feed</h3>
						<div className="max-h-[480px] space-y-3 overflow-y-auto pr-1">
							{visibleEvents.map((event) => (
								<div key={event.id} className="rounded-lg border border-border-line bg-bg-surface p-3">
									<p className="text-sm font-medium">{eventLabel(event)}</p>
									<p className="mt-1 text-xs text-text-muted">{formatDate(event.created_at)}</p>
								</div>
							))}
							{visibleEvents.length === 0 ? (
								<p className="rounded-lg bg-bg-surface p-4 text-sm text-text-muted">
									No events logged yet.
								</p>
							) : null}
						</div>
					</section>

					<section className="rounded-lg border border-border-line bg-bg-surface p-5">
						<h3 className="mb-4 font-semibold">Status Timeline</h3>
						<div className="space-y-3">
							{statusLogs.map((log) => (
								<div key={log.id} className="rounded-lg bg-bg-surface p-3">
									<p className="text-sm">
										{log.old_status ?? 'created'} {'->'} {log.new_status}
									</p>
									<p className="mt-1 text-xs text-text-muted">
										{log.reason ?? 'No reason'} - {formatDate(log.created_at)}
									</p>
								</div>
							))}
							{statusLogs.length === 0 ? (
								<p className="rounded-lg bg-bg-surface p-4 text-sm text-text-muted">
									No status changes yet.
								</p>
							) : null}
						</div>
					</section>

					<section className="rounded-lg border border-border-line bg-bg-surface p-5">
						<h3 className="mb-4 font-semibold">Lineups</h3>
						<div className="grid gap-4 md:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">
							{[match.home_team, match.away_team].filter(Boolean).map((team) => (
								<div key={team?.id} className="rounded-lg bg-bg-surface p-4">
									<p className="mb-3 text-sm font-semibold">{team?.name}</p>
									<div className="space-y-2">
										{lineupRows
											.filter((lineup) => lineup.team_id === team?.id)
											.map((lineup) => (
												<div key={lineup.id} className="flex items-center justify-between text-sm">
													<span>{lineup.players?.gamertag ?? 'Player'}</span>
													<span className="text-xs text-text-muted">{lineup.role}</span>
												</div>
											))}
									</div>
								</div>
							))}
						</div>
					</section>
				</div>
			</div>
		</div>
	);
}
