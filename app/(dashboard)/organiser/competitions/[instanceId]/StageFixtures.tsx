'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { matchKey } from '@/lib/team-import';

type Stage = {
  id: string;
  name: string;
  stage_type: string;
  stage_order: number;
  best_of: number;
  qualify_mode?: string | null;
  qualifiers_per_group?: number | null;
  bracket_teams?: number | null;
  game_title_id?: string | null;
  points_mode?: string | null;
};
type PreviewRow = { group: string | null; round: string; home: string; away: string; game: string };

const btn =
  'px-3 py-2 rounded text-xs font-display font-bold uppercase tracking-wider disabled:opacity-50';
const input =
  'bg-bg-void border border-border-line rounded px-2 py-1 text-text-primary text-xs';

function splitText(teams: number, groups: number): string {
  const base = Math.floor(teams / groups);
  const extra = teams % groups;
  if (extra === 0) return `${base} per group`;
  const sizes = [...Array(extra).fill(base + 1), ...Array(groups - extra).fill(base)];
  return sizes.join(', ');
}

const TYPE_HELP: Record<string, string> = {
  league: 'Everyone plays everyone.',
  group: 'Teams play each other inside their group. Let us draw the groups evenly, or pick them yourself.',
  gsl: 'Groups of exactly 4 teams, GSL style: two opening matches, a winners match, an elimination match and a decider. The top two go through. Each group is drawn evenly, or pick them yourself.',
  double_elimination: 'Winners bracket and losers bracket are created together. A team is out after two defeats. The winners-bracket champion meets the losers-bracket champion in the grand final. If the losers-bracket champion wins it, one more decider is played automatically.',
  knockout: 'The whole bracket is created at once. If the number of teams is not 2, 4, 8, 16..., some teams skip round 1. Winners move into the next round on their own.',
};

export default function StageFixtures({
  compId,
  stage,
  fixtureCount,
  teamCount,
  teams: allTeams,
  locked,
  followsGroups = false,
}: {
  compId: string;
  stage: Stage;
  fixtureCount: number;
  teamCount: number;
  teams: { id: string; name: string; manual_group: number | null }[];
  locked: boolean;
  followsGroups?: boolean;
}) {
  const router = useRouter();
  const [supabase] = useState(() => createClient());
  // A stage tied to one game only involves the teams entered in that game, and keeps its own groups
  const gameStage = !!stage.game_title_id;
  const [gameTeams, setGameTeams] = useState<{ id: string; name: string; manual_group: number | null }[] | null>(null);
  const teams = gameStage ? (gameTeams ?? []) : allTeams;
  const count = gameStage ? teams.length : teamCount;
  const [groups, setGroups] = useState(2);
  const [mode, setMode] = useState<'auto' | 'manual'>(
    !gameStage && teams.length > 0 && teams.every((t) => t.manual_group) ? 'manual' : 'auto',
  );
  const [assign, setAssign] = useState<Record<string, number>>(() =>
    gameStage ? {} : Object.fromEntries(teams.filter((t) => t.manual_group).map((t) => [t.id, t.manual_group as number])),
  );
  const [savedAssign, setSavedAssign] = useState<Record<string, number>>(assign);
  const [pasteText, setPasteText] = useState('');
  const [pasteMsg, setPasteMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!gameStage) return;
    let cancelled = false;
    (async () => {
      const [{ data: pga }, { data: grp }] = await Promise.all([
        supabase
          .from('player_game_assignments')
          .select('team_id')
          .eq('comp_instance_id', compId)
          .eq('game_title_id', stage.game_title_id as string)
          .eq('is_active', true),
        supabase.from('stage_group_assignments').select('team_id, grp').eq('stage_id', stage.id),
      ]);
      if (cancelled) return;
      const entered = new Set((pga ?? []).map((r: { team_id: string }) => r.team_id));
      const saved = new Map((grp ?? []).map((r: { team_id: string; grp: number }) => [r.team_id, r.grp]));
      const list = allTeams
        .filter((t) => entered.has(t.id))
        .map((t) => ({ ...t, manual_group: saved.get(t.id) ?? null }));
      const map = Object.fromEntries(list.filter((t) => t.manual_group).map((t) => [t.id, t.manual_group as number]));
      setGameTeams(list);
      setAssign(map);
      setSavedAssign(map);
      if (list.length > 0 && list.every((t) => t.manual_group)) {
        setMode('manual');
        setGroups(Math.max(2, ...Object.values(map)));
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameStage, stage.id, stage.game_title_id, compId]);
  const [double, setDouble] = useState(false);
  const [perDay, setPerDay] = useState(2);
  const [seed, setSeed] = useState(() => Math.random() * 1.8 - 0.9);
  const [preview, setPreview] = useState<PreviewRow[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);

  const type = stage.stage_type;
  const isGroupy = type === 'group' || type === 'gsl';
  const isKO = type === 'knockout' || type === 'double_elimination';

  async function changeStage(patch: {
    stage_type?: string;
    best_of?: number;
    qualify_mode?: string;
    qualifiers_per_group?: number;
    bracket_teams?: number | null;
    points_mode?: string;
  }) {
    setMsg(null);
    setPreview(null);
    const { error } = await supabase.from('comp_stages').update(patch).eq('id', stage.id);
    if (error) return setMsg({ text: error.message, ok: false });
    router.refresh();
  }

  const assignedAll = teams.length > 0 && teams.every((t) => assign[t.id]);
  const dirty = JSON.stringify(assign) !== JSON.stringify(savedAssign);
  const manualReady = mode === 'manual' ? assignedAll && !dirty : true;
  const sizes = Array.from({ length: groups }, (_, i) => teams.filter((t) => assign[t.id] === i + 1).length);

  async function saveGroups(list: Record<string, number>) {
    setBusy('groups');
    setMsg(null);
    const payload = Object.entries(list).map(([team_id, group]) => ({ team_id, group }));
    const { error } = gameStage
      ? await supabase.rpc('set_stage_groups', { p_comp: compId, p_stage: stage.id, p_assignments: payload })
      : await supabase.rpc('set_manual_groups', { p_comp: compId, p_assignments: payload });
    setBusy(null);
    if (error) {
      setMsg({ text: error.message, ok: false });
      return false;
    }
    setSavedAssign(list);
    setPreview(null);
    return true;
  }

  // Paste groups such as "Group A: Nigeria, Ghana, Kenya" (one group per line), or "Group A" followed by team lines.
  function applyPaste() {
    const byKey = new Map(teams.map((t) => [matchKey(t.name), t.id]));
    const next: Record<string, number> = {};
    const unknown: string[] = [];
    let current = 0;
    let highest = 0;
    const toNumber = (label: string) => (/^\d+$/.test(label) ? Number(label) : label.toUpperCase().charCodeAt(0) - 64);
    for (const raw of pasteText.split(/\r?\n/)) {
      const line = raw.trim();
      if (!line) continue;
      const withTeams = line.match(/^(?:group\s+)?([A-Za-z]|\d{1,2})\s*[:\-–]\s*(.+)$/i);
      const headerOnly = line.match(/^group\s+([A-Za-z]|\d{1,2})\s*:?$/i);
      let names: string[];
      if (withTeams) {
        current = toNumber(withTeams[1]);
        names = withTeams[2].split(/[,;|]/);
      } else if (headerOnly) {
        current = toNumber(headerOnly[1]);
        continue;
      } else {
        names = line.split(/[,;|]/);
      }
      if (current < 1 || current > 26) continue;
      for (const name of names.map((n) => n.trim()).filter(Boolean)) {
        const id = byKey.get(matchKey(name));
        if (id) {
          next[id] = current;
          highest = Math.max(highest, current);
        } else unknown.push(name);
      }
    }
    setAssign(next);
    if (highest > 0) setGroups(Math.max(highest, 1));
    setPreview(null);
    const placed = Object.keys(next).length;
    const missing = teams.length - placed;
    setPasteMsg(
      `${placed} team${placed === 1 ? '' : 's'} placed in ${highest} group${highest === 1 ? '' : 's'}.` +
        (missing > 0 ? ` ${missing} still not placed.` : '') +
        (unknown.length ? ` Not recognised (check the spelling or enter the team first): ${unknown.join(', ')}.` : ''),
    );
  }

  async function switchMode(next: 'auto' | 'manual') {
    setMode(next);
    setPreview(null);
    if (next === 'auto' && Object.keys(savedAssign).length > 0) {
      setAssign({});
      await saveGroups({});
    }
  }

  async function doPreview(newSeed?: number) {
    const s = newSeed ?? seed;
    setBusy('preview');
    setMsg(null);
    const { data, error } = await supabase.rpc('preview_fixtures', {
      p_comp: compId, p_stage: stage.id, p_groups: groups, p_double: double, p_seed: s,
    });
    setBusy(null);
    if (error) return setMsg({ text: error.message, ok: false });
    setSeed(s);
    setPreview(data as PreviewRow[]);
  }

  async function confirm() {
    setBusy('gen');
    setMsg(null);
    const { data, error } = await supabase.rpc('generate_fixtures_seeded', {
      p_comp: compId, p_stage: stage.id, p_groups: groups, p_double: double, p_seed: seed,
    });
    setBusy(null);
    if (error) return setMsg({ text: error.message, ok: false });
    setPreview(null);
    setMsg({ text: `${data} fixtures created. Set their times in the Matches tab.`, ok: true });
    router.refresh();
  }

  async function autoSchedule() {
    setBusy('sched');
    setMsg(null);
    const { data, error } = await supabase.rpc('auto_schedule_stage', {
      p_comp: compId, p_stage: stage.id, p_per_day: perDay,
    });
    setBusy(null);
    if (error) return setMsg({ text: error.message, ok: false });
    setMsg({ text: `${data} fixtures given dates inside the competition window. You can still change any time in the Matches tab.`, ok: true });
    router.refresh();
  }

  async function clear() {
    if (!window.confirm('Remove all fixtures in this stage? Groups are removed too.')) return;
    setBusy('clear');
    setMsg(null);
    const { data, error } = await supabase.rpc('clear_stage_fixtures', { p_comp: compId, p_stage: stage.id });
    setBusy(null);
    if (error) return setMsg({ text: error.message, ok: false });
    setMsg({ text: `${data} fixtures removed.`, ok: true });
    router.refresh();
  }

  // group preview rows by group name
  const sections = new Map<string, PreviewRow[]>();
  for (const r of preview ?? []) {
    const k = r.group ?? 'Fixtures';
    sections.set(k, [...(sections.get(k) ?? []), r]);
  }

  return (
    <div className="bg-bg-surface border border-border-line rounded p-4 space-y-3 text-xs">
      <div className="flex justify-between items-center">
        <span className="font-display font-bold text-sm text-text-primary uppercase">
          {stage.stage_order}. {stage.name}
        </span>
        <span className="font-data text-text-muted uppercase">
          {type} · BO{stage.best_of} · {fixtureCount} fixtures
        </span>
      </div>

      {type === 'ranking' ? (
        <p className="text-text-muted">Ranking stages are lobby based. Add lobbies in the Schedule tab.</p>
      ) : fixtureCount === 0 ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-4">
            <label className="flex items-center gap-2 text-text-muted">
              Format
              <select
                value={type}
                disabled={locked}
                onChange={(e) => changeStage({ stage_type: e.target.value })}
                className={input}
              >
                <option value="league">League (everyone plays everyone)</option>
                <option value="group">Groups</option>
                <option value="gsl">GSL groups (4 teams)</option>
                <option value="knockout">Knockout</option>
                <option value="double_elimination">Double elimination</option>
              </select>
            </label>
            <label className="flex items-center gap-2 text-text-muted">
              Best of
              <input
                type="number"
                min={1}
                max={99}
                defaultValue={stage.best_of}
                disabled={locked}
                onBlur={(e) => {
                  const v = Math.min(99, Math.max(1, Number(e.target.value) || 1));
                  if (v !== stage.best_of) changeStage({ best_of: v });
                }}
                className={`${input} w-16`}
              />
            </label>
            {isGroupy && (
              <div className="flex items-center gap-1 bg-bg-void border border-border-line rounded p-0.5">
                {(['auto', 'manual'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    disabled={locked || busy !== null}
                    onClick={() => switchMode(m)}
                    className={`px-3 py-1 rounded text-[11px] font-display font-bold uppercase tracking-wider ${
                      mode === m ? 'bg-accent-readout text-bg-void' : 'text-text-muted'
                    }`}
                  >
                    {m === 'auto' ? 'Auto draw' : 'I pick groups'}
                  </button>
                ))}
              </div>
            )}
            {isGroupy && (
              <label className="flex items-center gap-2 text-text-muted">
                Groups
                <input
                  type="number"
                  min={1}
                  max={26}
                  value={groups}
                  onChange={(e) => { setGroups(Math.max(1, Number(e.target.value) || 1)); setPreview(null); }}
                  className={`${input} w-16`}
                />
              </label>
            )}
            {!isKO && type !== 'gsl' && (
              <label className="flex items-center gap-2 text-text-muted">
                Points
                <select
                  value={stage.points_mode ?? 'per_game'}
                  disabled={locked || busy !== null}
                  onChange={(e) => changeStage({ points_mode: e.target.value })}
                  className={input}
                >
                  <option value="per_game">Per game (each game of a series is a match: 3 win, 1 draw)</option>
                  <option value="per_series">Per series (two legs count once)</option>
                </select>
              </label>
            )}
            {!isKO && type !== 'gsl' && (
              <label className="flex items-center gap-2 text-text-muted">
                <input type="checkbox" checked={double} onChange={(e) => { setDouble(e.target.checked); setPreview(null); }} />
                Home and away (two legs)
              </label>
            )}
          </div>
          <p className="text-text-muted">
            {count} teams {gameStage ? 'entered in this game' : 'registered'}. {TYPE_HELP[type]}
          </p>
          {isKO && (
            <div className="space-y-2 border border-border-line rounded p-3 bg-bg-void">
              <p className="font-bold text-text-primary">Who plays in the bracket?</p>
              <div className="flex flex-wrap items-center gap-1 bg-bg-surface border border-border-line rounded p-0.5 w-fit">
                {(['auto', 'manual'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    disabled={locked || busy !== null}
                    onClick={() => changeStage({ qualify_mode: m })}
                    className={`px-3 py-1 rounded text-[11px] font-display font-bold uppercase tracking-wider ${
                      (stage.qualify_mode ?? 'auto') === m ? 'bg-accent-readout text-bg-void' : 'text-text-muted'
                    }`}
                  >
                    {m === 'auto'
                      ? followsGroups
                        ? 'Top teams move on automatically'
                        : 'Random draw of all teams'
                      : 'I pick the teams'}
                  </button>
                ))}
              </div>
              {(stage.qualify_mode ?? 'auto') === 'auto' && followsGroups && (
                <label className="flex items-center gap-2 text-text-muted">
                  Teams that go through from each group
                  <input
                    type="number"
                    min={1}
                    max={32}
                    defaultValue={stage.qualifiers_per_group ?? 2}
                    disabled={locked}
                    onBlur={(e) => {
                      const v = Math.min(32, Math.max(1, Number(e.target.value) || 2));
                      if (v !== (stage.qualifiers_per_group ?? 2)) changeStage({ qualifiers_per_group: v });
                    }}
                    className={`${input} w-16`}
                  />
                </label>
              )}
              {(stage.qualify_mode ?? 'auto') === 'auto' && followsGroups && (
                <p className="text-text-muted">
                  Once every group match is finished, press Generate. The top teams of each group are put into the bracket,
                  group winners against runners-up of another group.
                </p>
              )}
              {(stage.qualify_mode ?? 'auto') === 'manual' && (
                <>
                  <label className="flex items-center gap-2 text-text-muted">
                    Teams in the bracket
                    <input
                      type="number"
                      min={2}
                      max={64}
                      defaultValue={stage.bracket_teams ?? Math.max(count, 2)}
                      disabled={locked}
                      onBlur={(e) => {
                        const v = Math.min(64, Math.max(2, Number(e.target.value) || 2));
                        if (v !== stage.bracket_teams) changeStage({ bracket_teams: v });
                      }}
                      className={`${input} w-16`}
                    />
                  </label>
                  <p className="text-text-muted">
                    Press Generate to create an empty bracket, then choose the teams for each match yourself.
                  </p>
                </>
              )}
            </div>
          )}
          {isGroupy && mode === 'manual' && (
            <div className="space-y-2 border border-border-line rounded p-3 bg-bg-void">
              <p className="text-text-muted">
                Groups can be any size. Choose a group for every team, or paste them all at once. Each group needs at least 2 teams.
              </p>
              <div className="space-y-1">
                <textarea
                  value={pasteText}
                  onChange={(e) => setPasteText(e.target.value)}
                  placeholder={'Group A: Nigeria, Ghana, Kenya, Egypt, Morocco\nGroup B: Brazil, France, Spain, Japan, Korea, Mexico'}
                  rows={4}
                  disabled={locked}
                  className={`${input} w-full font-data`}
                />
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={locked || !pasteText.trim() || teams.length === 0}
                    onClick={applyPaste}
                    className={`${btn} bg-bg-surface border border-border-line text-text-primary`}
                  >
                    Place teams from this list
                  </button>
                  {pasteMsg && <span className="text-text-muted">{pasteMsg}</span>}
                </div>
              </div>
              <div className="grid sm:grid-cols-2 gap-2">
                {teams.map((t) => (
                  <label key={t.id} className="flex items-center justify-between gap-2">
                    <span className="truncate text-text-primary">{t.name}</span>
                    <select
                      value={assign[t.id] ?? 0}
                      disabled={locked}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        setAssign((prev) => {
                          const n = { ...prev };
                          if (v === 0) delete n[t.id];
                          else n[t.id] = v;
                          return n;
                        });
                        setPreview(null);
                      }}
                      className={input}
                    >
                      <option value={0}>Pick group</option>
                      {Array.from({ length: groups }, (_, i) => (
                        <option key={i} value={i + 1}>Group {String.fromCharCode(65 + i)}</option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
              <p className="text-text-muted">
                {sizes.map((n, i) => `Group ${String.fromCharCode(65 + i)}: ${n}`).join(' · ')}
                {assignedAll ? '' : ` · ${teams.filter((t) => !assign[t.id]).length} not placed yet`}
              </p>
              <button
                disabled={busy !== null || locked || !assignedAll || !dirty || sizes.some((n) => n < 2)}
                onClick={() => saveGroups(assign)}
                className={`${btn} bg-accent-readout text-bg-void`}
              >
                {busy === 'groups' ? 'Saving...' : dirty ? 'Save groups' : 'Groups saved'}
              </button>
            </div>
          )}
          {isGroupy && mode === 'auto' && count >= 2 && (
            <p className="text-text-muted">
              {groups > count / 2
                ? `Too many groups: each group needs at least 2 teams, so ${Math.floor(count / 2)} is the most.`
                : `${count} teams in ${groups} group${groups > 1 ? 's' : ''}: ${splitText(count, groups)}.`}
            </p>
          )}
          {count < 2 && (
            <p className="text-state-alert">
              {gameStage ? 'Enter at least 2 teams in this game (Teams tab, pick the game) first.' : 'Register at least 2 teams in the Teams tab first.'}
            </p>
          )}

          {!preview ? (
            <button
              disabled={busy !== null || locked || count < 2 || !manualReady}
              onClick={() => doPreview()}
              className={`${btn} bg-accent-readout text-bg-void`}
            >
              {busy === 'preview' ? 'Building preview...' : 'Preview fixtures'}
            </button>
          ) : (
            <div className="space-y-3">
              <div className="max-h-80 overflow-y-auto space-y-3 border border-border-line rounded p-3 bg-bg-void">
                {[...sections.entries()].map(([name, rows]) => (
                  <div key={name}>
                    <p className="font-display font-bold uppercase tracking-wider text-text-muted mb-1">{name}</p>
                    {rows.map((r, i) => (
                      <p key={i} className="text-text-primary">
                        <span className="text-text-muted">{r.round} · </span>
                        {r.home} vs {r.away}
                        <span className="text-text-muted"> · {r.game}</span>
                      </p>
                    ))}
                  </div>
                ))}
              </div>
              <p className="text-text-muted">
                This is a preview only. Nothing is saved until you confirm. {preview.length} fixtures.
              </p>
              <div className="flex flex-wrap gap-2">
                <button disabled={busy !== null} onClick={confirm} className={`${btn} bg-accent-readout text-bg-void`}>
                  {busy === 'gen' ? 'Creating...' : 'Confirm and create'}
                </button>
                <button
                  disabled={busy !== null}
                  onClick={() => doPreview(Math.random() * 1.8 - 0.9)}
                  className={`${btn} bg-bg-void border border-border-line text-text-primary`}
                >
                  Shuffle again
                </button>
                <button
                  disabled={busy !== null}
                  onClick={() => setPreview(null)}
                  className={`${btn} bg-bg-void border border-border-line text-text-muted`}
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-text-muted">
            This stage has {fixtureCount} fixtures. To redo the draw or change the format, clear them first.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-text-muted">
              Matches per day
              <input
                type="number"
                min={1}
                max={12}
                value={perDay}
                onChange={(e) => setPerDay(Math.min(12, Math.max(1, Number(e.target.value) || 1)))}
                className={`${input} w-16`}
              />
            </label>
            <button disabled={busy !== null || locked} onClick={autoSchedule} className={`${btn} bg-accent-readout text-bg-void`}>
              {busy === 'sched' ? 'Scheduling...' : 'Auto-set dates'}
            </button>
          </div>
        <div className="flex flex-wrap gap-2">
          <button
            disabled={busy !== null || locked}
            onClick={clear}
            className={`${btn} bg-bg-void border border-border-line text-text-muted`}
          >
            {busy === 'clear' ? 'Removing...' : 'Clear fixtures'}
          </button>
        </div>
        </div>
      )}
      {isKO && fixtureCount > 0 && (stage.qualify_mode ?? 'auto') === 'manual' && (
        <ManualBracket stageId={stage.id} teams={teams} locked={locked} />
      )}
      {isKO && fixtureCount > 0 && <LevelMatches stageId={stage.id} locked={locked} />}
      {msg && <p className={msg.ok ? 'text-state-win' : 'text-state-loss'}>{msg.text}</p>}
    </div>
  );
}

type Level = {
  id: string;
  bracket_round: number;
  home: { id: string; name: string } | null;
  away: { id: string; name: string } | null;
};

// A knockout match that ended level has no winner yet. The organiser picks who went through
// (extra time, penalties) and the bracket moves them on.
function LevelMatches({ stageId, locked }: { stageId: string; locked: boolean }) {
  const [supabase] = useState(() => createClient());
  const [rows, setRows] = useState<Level[]>([]);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data } = await supabase
      .from('matches')
      .select(
        'id, bracket_round, home:teams!matches_team_home_id_fkey(id, name), away:teams!matches_team_away_id_fkey(id, name)',
      )
      .eq('stage_id', stageId)
      .eq('status', 'completed')
      .is('winner_team_id', null)
      .not('bracket_round', 'is', null)
      .is('deleted_at', null)
      .order('bracket_round');
    const list = (data ?? []) as unknown as {
      id: string;
      bracket_round: number;
      home: Level['home'] | Level['home'][];
      away: Level['away'] | Level['away'][];
    }[];
    setRows(
      list.map((r) => ({
        id: r.id,
        bracket_round: r.bracket_round,
        home: Array.isArray(r.home) ? (r.home[0] ?? null) : r.home,
        away: Array.isArray(r.away) ? (r.away[0] ?? null) : r.away,
      })),
    );
  }, [supabase, stageId]);

  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);

  async function pick(matchId: string, teamId: string) {
    setErr(null);
    const { error } = await supabase.rpc('set_knockout_winner', { p_match: matchId, p_team: teamId });
    if (error) return setErr(error.message);
    load();
  }

  if (rows.length === 0 && !err) return null;
  return (
    <div className="border border-state-alert/40 rounded p-3 space-y-2">
      <p className="text-xs font-bold text-state-alert">Level after the match. Pick who goes through:</p>
      {rows.map((m) => (
        <div key={m.id} className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-text-muted">Round {m.bracket_round}</span>
          {[m.home, m.away].map((t) =>
            t ? (
              <button
                key={t.id}
                disabled={locked}
                onClick={() => pick(m.id, t.id)}
                className={`${btn} bg-bg-void border border-border-line text-text-primary`}
              >
                {t.name} goes through
              </button>
            ) : null,
          )}
        </div>
      ))}
      {err && <p className="text-state-loss text-xs">{err}</p>}
    </div>
  );
}

type Slot = {
  id: string;
  bracket_round: number;
  bracket_slot: number;
  status: string;
  team_home_id: string | null;
  team_away_id: string | null;
  next_match_id: string | null;
  next_side: string | null;
  bracket_side: string | null;
  loser_next_match_id: string | null;
  loser_next_side: string | null;
};

// Manual bracket: the organiser puts a team into every open place. Places that are filled by
// the winner of an earlier match are not editable.
function ManualBracket({
  stageId,
  teams,
  locked,
}: {
  stageId: string;
  teams: { id: string; name: string }[];
  locked: boolean;
}) {
  const [supabase] = useState(() => createClient());
  const [slots, setSlots] = useState<Slot[]>([]);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data } = await supabase
      .from('matches')
      .select('id, bracket_round, bracket_slot, bracket_side, status, team_home_id, team_away_id, next_match_id, next_side, loser_next_match_id, loser_next_side')
      .eq('stage_id', stageId)
      .not('bracket_round', 'is', null)
      .is('deleted_at', null)
      .order('bracket_round')
      .order('bracket_slot');
    setSlots((data ?? []) as Slot[]);
  }, [supabase, stageId]);

  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);

  const fed = new Set(
    slots.flatMap((m) => [
      ...(m.next_match_id && m.next_side ? [`${m.next_match_id}:${m.next_side}`] : []),
      ...(m.loser_next_match_id && m.loser_next_side ? [`${m.loser_next_match_id}:${m.loser_next_side}`] : []),
    ]),
  );
  const used = new Set(slots.flatMap((m) => [m.team_home_id, m.team_away_id]).filter(Boolean) as string[]);

  async function pick(matchId: string, side: 'home' | 'away', teamId: string) {
    setErr(null);
    const { error } = await supabase.rpc('set_bracket_team', {
      p_match: matchId,
      p_side: side,
      p_team: teamId || null,
    });
    if (error) setErr(error.message);
    load();
  }

  const rows = slots.filter((m) => (m.bracket_side ?? 'winners') === 'winners').filter((m) => m.bracket_round === 1 || !fed.has(`${m.id}:home`) || !fed.has(`${m.id}:away`));
  if (rows.length === 0) return null;

  return (
    <div className="space-y-2 border border-border-line rounded p-3 bg-bg-void">
      <p className="font-bold text-text-primary">Choose the teams</p>
      <div className="space-y-2">
        {rows.map((m) => (
          <div key={m.id} className="flex flex-wrap items-center gap-2">
            <span className="w-28 text-text-muted">
              Round {m.bracket_round} · Match {m.bracket_slot}
            </span>
            {(['home', 'away'] as const).map((side) => {
              const current = side === 'home' ? m.team_home_id : m.team_away_id;
              if (fed.has(`${m.id}:${side}`)) {
                return (
                  <span key={side} className="w-44 text-text-muted italic">
                    Winner of the earlier match
                  </span>
                );
              }
              return (
                <select
                  key={side}
                  value={current ?? ''}
                  disabled={locked || m.status !== 'scheduled'}
                  onChange={(e) => pick(m.id, side, e.target.value)}
                  className={`${input} w-44`}
                >
                  <option value="">Pick team</option>
                  {teams
                    .filter((t) => t.id === current || !used.has(t.id))
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                </select>
              );
            })}
          </div>
        ))}
      </div>
      {err && <p className="text-state-loss">{err}</p>}
    </div>
  );
}
