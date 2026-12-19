import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
}

function createAdminClient() {
  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? Deno.env.get('SERVICE_ROLE_KEY')
  if (!supabaseUrl || !serviceRoleKey) throw new Error('Missing SUPABASE_URL or service role key')
  return createClient(supabaseUrl, serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } })
}

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })

  try {
    const authHeader = req.headers.get('Authorization')
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Missing Authorization header' }), { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
    }

    let { match_id, match_map_id, event_type, team_id, player_id, value, meta } = await req.json()

    if (!match_id || !event_type) {
      return new Response(JSON.stringify({ error: 'match_id and event_type are required' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
    }

    const ALLOWED_EVENTS = [
      'goal', 'own_goal', 'penalty_goal', 'penalty_miss',
      'yellow_card', 'red_card', 'half_time', 'full_time', 'extra_time',
      'score_update', 'round_end', 'map_end', 'penalty_shootout',
      'map_selected', 'mode_selected'
    ]
    if (!ALLOWED_EVENTS.includes(event_type)) {
      return new Response(JSON.stringify({ error: `Invalid event_type: '${event_type}'`, allowed: ALLOWED_EVENTS }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
    }

    const adminClient = createAdminClient()

    const token = authHeader.replace('Bearer ', '')
    const { data: { user }, error: userError } = await adminClient.auth.getUser(token)
    if (userError || !user) {
      return new Response(JSON.stringify({ error: 'Invalid or expired token' }), { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
    }

    const { data: match, error: matchError } = await adminClient
      .from('matches')
      .select('id, status, contrib_id, match_format, game_title_id, team_home_id, team_away_id, best_of, comp_instance_id, bracket_round')
      .eq('id', match_id)
      .single()
    if (matchError || !match) {
      return new Response(JSON.stringify({ error: 'Match not found' }), { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
    }

    const requiresLive = !['map_selected', 'mode_selected'].includes(event_type)
    if (requiresLive && match.status !== 'live') {
      return new Response(JSON.stringify({ error: `Match is not live. Current status: '${match.status}'`, hint: 'Trigger the match to live first using trigger-match-status' }), { status: 422, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
    }

    const isAssigned = match.contrib_id === user.id
    if (!isAssigned) {
      const { data: roleData } = await adminClient
        .from('user_role_assignments')
        .select('roles(name)')
        .eq('user_id', user.id)
        .is('revoked_at', null)
        .is('comp_instance_id', null)
      const isAdmin = (roleData as { roles: { name: string } }[] | null)?.some(r => r.roles?.name === 'super_admin')
      if (!isAdmin) {
        return new Response(JSON.stringify({ error: 'You are not assigned to this match' }), { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
      }
    }

    // A team with a single registered player: every goal, own goal, penalty and card belongs to that
    // player, so the contributor never has to pick one (and nobody else can be picked).
    if (
      ['goal', 'own_goal', 'penalty_goal', 'penalty_miss', 'yellow_card', 'red_card'].includes(event_type) &&
      team_id && (team_id === match.team_home_id || team_id === match.team_away_id)
    ) {
      const { data: squad } = await adminClient
        .from('player_game_assignments')
        .select('player_id, players(gamertag)')
        .eq('comp_instance_id', match.comp_instance_id)
        .eq('game_title_id', match.game_title_id)
        .eq('team_id', team_id)
        .eq('is_active', true)
      if (squad && squad.length === 1) {
        const only = squad[0] as { player_id: string, players: { gamertag: string } | { gamertag: string }[] | null }
        if (player_id && player_id !== only.player_id) {
          const tag = Array.isArray(only.players) ? only.players[0]?.gamertag : only.players?.gamertag
          return new Response(JSON.stringify({ error: `Only ${tag ?? 'the registered player'} plays for this team` }), { status: 422, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
        }
        player_id = only.player_id
      }
    }

    const validationError = await validateEvent({ match, event_type, team_id, player_id, value, match_map_id, meta, adminClient })
    if (validationError) {
      return new Response(JSON.stringify({ error: validationError }), { status: 422, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
    }

    const { data: event, error: insertError } = await adminClient
      .from('match_events')
      .insert({
        match_id,
        match_map_id: match_map_id ?? null,
        event_type,
        team_id: team_id ?? null,
        player_id: player_id ?? null,
        value: value ?? null,
        meta: meta ?? {},
        triggered_by: user.id,
        is_correction: false,
        is_void: false
      })
      .select()
      .single()
    if (insertError) throw insertError

    await handleSideEffects({ match, event, event_type, match_map_id, team_id, value, meta, adminClient })

    return new Response(JSON.stringify({ success: true, event_id: event.id, match_id, event_type, timestamp: event.created_at }), { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
  } catch (err) {
    const error = err instanceof Error ? err : new Error(String(err))
    console.error('post-match-event error:', error)
    return new Response(JSON.stringify({ error: 'Internal server error', detail: error.message }), { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
  }
})

async function validateEvent({ match, event_type, team_id, player_id, value, match_map_id, meta, adminClient }: {
  match: Record<string, string | number>,
  event_type: string,
  team_id: string | null,
  player_id: string | null,
  value: number | null,
  match_map_id: string | null,
  meta: Record<string, unknown> | null | undefined,
  adminClient: ReturnType<typeof createAdminClient>
}): Promise<string | null> {

  if (['goal', 'own_goal', 'penalty_goal', 'penalty_miss'].includes(event_type)) {
    if (match.match_format !== 'head_to_head') return 'Football events can only be posted on head_to_head matches'

    if (Number(match.best_of) > 1 || match_map_id) {
      if (!match_map_id) return 'Start a match first, goals are logged against the live match'
      const { data: liveMatch } = await adminClient.from('match_maps').select('id, status').eq('id', match_map_id).eq('match_id', match.id).single()
      if (!liveMatch) return 'match_map_id does not belong to this match'
      if (liveMatch.status !== 'live') return 'That match is not live. Start it before logging goals'
    }

    if (!team_id) return `team_id is required for event '${event_type}'`
    if (team_id !== match.team_home_id && team_id !== match.team_away_id) return 'team_id does not belong to this match'

    if (player_id) {
      const { data: lineup } = await adminClient.from('match_lineups').select('id').eq('match_id', match.id).eq('player_id', player_id).eq('team_id', team_id).single()
      if (!lineup) return 'Player is not in the lineup for this match'
    }
  }

  if (['yellow_card', 'red_card'].includes(event_type)) {
    if (!team_id) return 'team_id is required for card events'
    if (!player_id) return 'player_id is required for card events'
    if (team_id !== match.team_home_id && team_id !== match.team_away_id) return 'team_id does not belong to this match'
  }

  if (event_type === 'score_update') {
    if (!match_map_id) return 'match_map_id is required for score_update events'
    if (!team_id) return 'team_id is required for score_update events'
    const { data: matchMap } = await adminClient.from('match_maps').select('id, status').eq('id', match_map_id).eq('match_id', match.id).single()
    if (!matchMap) return 'match_map_id does not belong to this match'
    if (matchMap.status !== 'live') return `Map is not live. Current map status: '${matchMap.status}'`
    if (value === null || value === undefined || value < 0) return 'value must be a non-negative number for score_update'
    if (team_id !== match.team_home_id && team_id !== match.team_away_id) return 'team_id does not belong to this match'
  }

  if (event_type === 'map_end') {
    if (!match_map_id) return 'match_map_id is required for map_end'
    const { data: matchMap } = await adminClient.from('match_maps').select('id, status, home_score, away_score').eq('id', match_map_id).eq('match_id', match.id).single()
    if (!matchMap) return 'match_map_id does not belong to this match'
    if (matchMap.status !== 'live') return 'Map is not currently live'

    const { data: titleRow } = await adminClient.from('game_titles').select('game_types(slug)').eq('id', match.game_title_id).single()
    const typeRel = (titleRow as { game_types?: { slug?: string } | { slug?: string }[] | null } | null)?.game_types
    const typeSlug = Array.isArray(typeRel) ? typeRel[0]?.slug : typeRel?.slug
    if (typeSlug === 'football') {
      // A game level after full time can go to penalties. Knockouts must have a winner, so penalties are required there.
      const { data: gl } = await adminClient.from('match_events').select('event_type, team_id, value')
        .eq('match_id', match.id).eq('match_map_id', match_map_id)
        .in('event_type', ['goal', 'penalty_goal', 'own_goal']).or('is_void.is.null,is_void.eq.false')
      let hs = 0, as_ = 0
      for (const g of (gl ?? []) as { event_type: string, team_id: string | null, value: number | null }[]) {
        const v = Number(g.value ?? 1)
        const forHome = g.event_type === 'own_goal' ? g.team_id === match.team_away_id : g.team_id === match.team_home_id
        if (forHome) hs += v; else as_ += v
      }
      if (hs === as_) {
        const m = (meta ?? {}) as Record<string, unknown>
        const given = (m.home_penalties ?? '') !== '' || (m.away_penalties ?? '') !== ''
        if (given || match.bracket_round != null) {
          const hp = Number(m.home_penalties), ap = Number(m.away_penalties)
          if (!Number.isInteger(hp) || !Number.isInteger(ap) || hp < 0 || ap < 0 || m.home_penalties === '' || m.away_penalties === '') {
            return 'This game is level after full time. Enter the penalty shoot-out score for both teams.'
          }
          if (hp === ap) return 'A penalty shoot-out cannot end level. Check the shoot-out score.'
        }
      }
      return null
    }
    if (typeSlug === 'moba') {
      const w = (meta as Record<string, unknown> | null | undefined)?.winner
      if (w !== 'home' && w !== 'away') return 'Pick which team won this game before ending it'
      return null
    }

    const { data: scoreEvents, error: scoreEventsError } = await adminClient
      .from('match_events')
      .select('team_id')
      .eq('match_id', match.id)
      .eq('match_map_id', match_map_id)
      .eq('event_type', 'score_update')
      .or('is_void.is.null,is_void.eq.false')
    if (scoreEventsError) return 'Could not check the scores for this game. Please try again.'
    const scoredTeams = new Set((scoreEvents ?? []).map((e: { team_id: string | null }) => e.team_id))
    if (!scoredTeams.has(match.team_home_id) || !scoredTeams.has(match.team_away_id)) return 'Enter the score for both teams before ending this game'
  }

  if (event_type === 'penalty_shootout') {
    if (Number(match.best_of) > 1) return 'Penalties for a series are entered when each game ends'
    const { data: gl } = await adminClient.from('match_events').select('event_type, team_id, value')
      .eq('match_id', match.id).in('event_type', ['goal', 'penalty_goal', 'own_goal']).or('is_void.is.null,is_void.eq.false')
    let hs = 0, as_ = 0
    for (const g of (gl ?? []) as { event_type: string, team_id: string | null, value: number | null }[]) {
      const v = Number(g.value ?? 1)
      const forHome = g.event_type === 'own_goal' ? g.team_id === match.team_away_id : g.team_id === match.team_home_id
      if (forHome) hs += v; else as_ += v
    }
    if (hs !== as_) return 'Penalties are only played when the match is level'
    const m = (meta ?? {}) as Record<string, unknown>
    const hp = Number(m.home_penalties), ap = Number(m.away_penalties)
    if (!Number.isInteger(hp) || !Number.isInteger(ap) || hp < 0 || ap < 0 || m.home_penalties === '' || m.away_penalties === '') return 'Enter the penalty score for both teams'
    if (hp === ap) return 'A penalty shoot-out cannot end level'
  }

  if (['map_selected', 'mode_selected'].includes(event_type)) {
    if (!match_map_id) return 'match_map_id is required for map/mode selection'
  }

  return null
}

async function handleSideEffects({ match, event, event_type, match_map_id, team_id, value, meta, adminClient }: {
  match: Record<string, string | number>,
  event: Record<string, unknown>,
  event_type: string,
  match_map_id: string | null,
  team_id: string | null,
  value: number | null,
  meta: Record<string, unknown>,
  adminClient: ReturnType<typeof createAdminClient>
}) {

  if (event_type === 'score_update' && match_map_id && team_id) {
    const isHome = team_id === match.team_home_id
    if (isHome) await adminClient.from('match_maps').update({ home_score: value }).eq('id', match_map_id)
    else await adminClient.from('match_maps').update({ away_score: value }).eq('id', match_map_id)
  }

  if (['goal', 'penalty_goal', 'own_goal'].includes(event_type) && match_map_id) {
    await syncMapScoreFromGoals(adminClient, match, match_map_id)
  }

  if (event_type === 'map_end' && match_map_id) {
    const { data: mapData } = await adminClient.from('match_maps').select('home_score, away_score').eq('id', match_map_id).single()

    const { data: titleRow2 } = await adminClient.from('game_titles').select('game_types(slug)').eq('id', match.game_title_id).single()
    const rel2 = (titleRow2 as { game_types?: { slug?: string } | { slug?: string }[] | null } | null)?.game_types
    const slug2 = Array.isArray(rel2) ? rel2[0]?.slug : rel2?.slug
    if (slug2 === 'football') {
      await syncMapScoreFromGoals(adminClient, match, match_map_id)
      const { data: fresh } = await adminClient.from('match_maps').select('home_score, away_score').eq('id', match_map_id).single()
      if (fresh && mapData) { mapData.home_score = fresh.home_score; mapData.away_score = fresh.away_score }
    }

    if (mapData) {
      const pickedWinner = (meta as Record<string, unknown> | null | undefined)?.winner
      const pm = (meta ?? {}) as Record<string, unknown>
      const shootout = slug2 === 'football' && mapData.home_score === mapData.away_score &&
        Number.isInteger(Number(pm.home_penalties)) && Number.isInteger(Number(pm.away_penalties)) &&
        Number(pm.home_penalties) !== Number(pm.away_penalties)
      const mapWinner = shootout
        ? (Number(pm.home_penalties) > Number(pm.away_penalties) ? 'home' : 'away') :
        pickedWinner === 'home' || pickedWinner === 'away' ? pickedWinner :
        mapData.home_score > mapData.away_score ? 'home' :
        mapData.away_score > mapData.home_score ? 'away' : 'draw'
      const durationSeconds = meta?.duration_seconds as number ?? null

      await adminClient.from('match_maps').update({
        status: 'completed',
        map_winner: mapWinner,
        ...(shootout ? { home_penalties: Number(pm.home_penalties), away_penalties: Number(pm.away_penalties) } : {}),
        ended_at: new Date().toISOString(),
        duration_seconds: durationSeconds
      }).eq('id', match_map_id)

      const { data: allMaps } = await adminClient.from('match_maps').select('map_winner').eq('match_id', match.id).eq('status', 'completed')
      if (allMaps) {
        const homeMapsWon = allMaps.filter((m: { map_winner: string }) => m.map_winner === 'home').length
        const awayMapsWon = allMaps.filter((m: { map_winner: string }) => m.map_winner === 'away').length
        await adminClient.from('matches').update({ home_maps_won: homeMapsWon, away_maps_won: awayMapsWon }).eq('id', match.id)
      }
    }
  }

  if (event_type === 'penalty_shootout') {
    await adminClient.from('matches').update({ home_penalties: Number(meta?.home_penalties), away_penalties: Number(meta?.away_penalties) }).eq('id', match.id)
  }

  if (event_type === 'full_time') {
    // Final score = the goals actually logged (own goals count for the other team), so a stale
    // or reset score row can never decide the result.
    const { data: gl } = await adminClient
      .from('match_events')
      .select('event_type, team_id, value, match_map_id')
      .eq('match_id', match.id)
      .in('event_type', ['goal', 'penalty_goal', 'own_goal'])
      .or('is_void.is.null,is_void.eq.false')
    let hs = 0, as_ = 0
    for (const g of (gl ?? []) as { event_type: string, team_id: string | null, value: number | null }[]) {
      const v = Number(g.value ?? 1)
      const forHome = g.event_type === 'own_goal' ? g.team_id === match.team_away_id : g.team_id === match.team_home_id
      if (forHome) hs += v; else as_ += v
    }
    let winner = hs > as_ ? match.team_home_id : as_ > hs ? match.team_away_id : null
    if (winner === null) {
      // Level: a saved penalty shoot-out decides it
      const { data: pk } = await adminClient.from('matches').select('home_penalties, away_penalties').eq('id', match.id).single()
      if (pk && pk.home_penalties != null && pk.away_penalties != null && pk.home_penalties !== pk.away_penalties) {
        winner = pk.home_penalties > pk.away_penalties ? match.team_home_id : match.team_away_id
      }
    }

    await adminClient.from('matches').update({ status: 'completed', ended_at: new Date().toISOString(), winner_team_id: winner }).eq('id', match.id)
    await adminClient.from('match_status_log').insert({
      match_id: match.id,
      old_status: 'live',
      new_status: 'completed',
      triggered_by: event.triggered_by,
      reason: 'Full time'
    })
  }

  if (event_type === 'map_selected' && match_map_id && meta?.map_id) {
    await adminClient.from('match_maps').update({ map_id: meta.map_id as string }).eq('id', match_map_id)
  }

  if (event_type === 'mode_selected' && match_map_id && meta?.mode_id) {
    await adminClient.from('match_maps').update({ mode_id: meta.mode_id as string }).eq('id', match_map_id)
  }
}

async function syncMapScoreFromGoals(adminClient: ReturnType<typeof createAdminClient>, match: Record<string, string | number>, matchMapId: string) {
  const { data: goals } = await adminClient
    .from('match_events')
    .select('event_type, team_id, value')
    .eq('match_id', match.id)
    .eq('match_map_id', matchMapId)
    .in('event_type', ['goal', 'penalty_goal', 'own_goal'])
    .or('is_void.is.null,is_void.eq.false')

  let home = 0
  let away = 0
  for (const g of (goals ?? []) as { event_type: string, team_id: string | null, value: number | null }[]) {
    const v = Number(g.value ?? 1)
    const forHome = g.event_type === 'own_goal' ? g.team_id === match.team_away_id : g.team_id === match.team_home_id
    if (forHome) home += v; else away += v
  }
  await adminClient.from('match_maps').update({ home_score: home, away_score: away }).eq('id', matchMapId)
}

