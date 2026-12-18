'use client';

import { shortGameName } from '@/lib/games';

import { useState } from 'react';
import LogoUpload from '@/components/ui/LogoUpload';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { AlertCircle, Plus, Trash2, Award, Calendar, Layers, Shield } from 'lucide-react';

type Series = { id: string; name: string };
type GameTitle = { id: string; name: string; slug: string };

type Props = {
  existingSeries: Series[];
  gameTitles: GameTitle[];
};

type StageInput = {
  name: string;
  stage_type: string;
  stage_order: number;
  best_of: number;
  qualify_mode?: 'auto' | 'manual';
  qualifiers_per_group?: number;
  /** Group and league stages: does every game count for points, or does a two-game pairing count once? */
  points_mode?: 'per_game' | 'per_series';
  /** Slug of the game this stage belongs to (set when the competition has several games) */
  game_slug?: string;
};

export default function NewCompetitionClient({ existingSeries, gameTitles }: Props) {
  const router = useRouter();
  const supabase = createClient();

  const [seriesMode, setSeriesMode] = useState<'new' | 'existing'>('new');
  const [seriesId, setSeriesId] = useState('');
  const [seriesName, setSeriesName] = useState('');
  const [seriesDescription, setSeriesDescription] = useState('');

  const [instanceName, setInstanceName] = useState('');
  const [editionLabel, setEditionLabel] = useState('');
  const [format, setFormat] = useState('league');
  const [prizePool, setPrizePool] = useState('');
  const [region, setRegion] = useState('');
  const [description, setDescription] = useState('');
  const [bannerUrl, setBannerUrl] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const [selectedGames, setSelectedGames] = useState<string[]>([]);
  // Each game can have its own format when the competition covers several games
  const [gameFormats, setGameFormats] = useState<Record<string, string>>({});
  const multiGame = selectedGames.length > 1;

  const [stages, setStages] = useState<StageInput[]>([
    { name: 'Group Stage', stage_type: 'group', stage_order: 1, best_of: 1 },
  ]);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Suggested stages for each format. They replace the list only while the organiser
  // has not renamed or added anything of their own.
  const PRESET_NAMES = ['GSL Groups', 'Group Stage', 'Knockout Playoffs', 'Knockout', 'Double Elimination', 'League', 'Ranking'];
  function presetStages(next: string, slug?: string): StageInput[] {
    const tag = slug ? { game_slug: slug } : {};
    const k = (order: number): StageInput => ({
      name: 'Knockout Playoffs',
      stage_type: 'knockout',
      stage_order: order,
      best_of: 1,
      qualify_mode: 'auto',
      qualifiers_per_group: 2,
      ...tag,
    });
    if (next === 'group+knockout') {
      return [{ name: 'Group Stage', stage_type: 'group', stage_order: 1, best_of: 1, ...tag }, k(2)];
    }
    if (next === 'gsl+knockout') {
      return [{ name: 'GSL Groups', stage_type: 'gsl', stage_order: 1, best_of: 3, ...tag }, { ...k(2), best_of: 3 }];
    }
    if (next === 'knockout') return [{ ...k(1), name: 'Knockout' }];
    if (next === 'double_elimination') return [{ ...k(1), name: 'Double Elimination', stage_type: 'double_elimination' }];
    if (next === 'ranking') return [{ name: 'Ranking', stage_type: 'ranking', stage_order: 1, best_of: 1, ...tag }];
    return [{ name: 'League', stage_type: 'league', stage_order: 1, best_of: 1, ...tag }];
  }

  function changeFormat(next: string) {
    setFormat(next);
    setStages((prev) => {
      const untouched = prev.every((s) => !s.name || PRESET_NAMES.includes(s.name));
      return untouched ? presetStages(next) : prev;
    });
  }

  // Multi-game: set the format of one game. That game's stages are replaced by the suggested ones.
  function changeGameFormat(slug: string, next: string) {
    setGameFormats((prev) => ({ ...prev, [slug]: next }));
    setStages((prev) => {
      const out: StageInput[] = [];
      let placed = false;
      for (const st of prev) {
        if (st.game_slug === slug) {
          if (!placed) {
            out.push(...presetStages(next, slug));
            placed = true;
          }
        } else out.push(st);
      }
      if (!placed) out.push(...presetStages(next, slug));
      return out;
    });
  }

  function toggleGame(slug: string) {
    const prev = selectedGames;
    const next = prev.includes(slug) ? prev.filter((x) => x !== slug) : [...prev, slug];
    setSelectedGames(next);

    if (next.length > 1) {
      if (prev.length === 1) {
        // Moving to several games: the stages so far belong to the first game, the new game gets its own
        const first = prev[0];
        const firstFormat = gameFormats[first] ?? format;
        const fmt = gameFormats[slug] ?? format;
        setGameFormats((g) => ({ ...g, [first]: firstFormat, [slug]: fmt }));
        setStages((st) => [...st.map((x) => ({ ...x, game_slug: first })), ...presetStages(fmt, slug)]);
      } else if (!prev.includes(slug)) {
        const fmt = gameFormats[slug] ?? format;
        setGameFormats((g) => ({ ...g, [slug]: fmt }));
        setStages((st) => [...st, ...presetStages(fmt, slug)]);
      } else {
        setStages((st) => st.filter((x) => x.game_slug !== slug));
      }
    } else {
      // Back to one game (or none): stages are shared again
      const keep = next[0];
      const keepFormat = keep ? (gameFormats[keep] ?? format) : format;
      setFormat(keepFormat);
      setStages((st) => {
        const mine = st.filter((x) => !x.game_slug || x.game_slug === keep).map((x) => ({ ...x, game_slug: undefined }));
        return mine.length ? mine : presetStages(keepFormat);
      });
    }
  }

  function updateStage(index: number, field: keyof StageInput, value: string | number) {
    setStages((prev) =>
      prev.map((s, i) => (i === index ? { ...s, [field]: value } : s))
    );
  }

  function addStage() {
    setStages((prev) => [
      ...prev,
      { name: '', stage_type: 'knockout', stage_order: prev.length + 1, best_of: 1, ...(selectedGames.length > 1 ? { game_slug: selectedGames[0] } : {}) },
    ]);
  }

  function removeStage(index: number) {
    setStages((prev) => prev.filter((_, i) => i !== index));
  }

  // The label shown for the competition as a whole. With several games, a knockout anywhere keeps the bracket tab visible.
  function competitionFormat(): string {
    const db = (f: string) => (f === 'gsl+knockout' ? 'group+knockout' : f);
    if (!multiGame) return db(format);
    const fmts = selectedGames.map((g) => db(gameFormats[g] ?? format));
    if (fmts.every((f) => f === fmts[0])) return fmts[0];
    return fmts.some((f) => f === 'knockout' || f === 'double_elimination' || f === 'group+knockout') ? 'group+knockout' : fmts[0];
  }

  async function handleSubmit() {
    setError(null);

    if (!instanceName || selectedGames.length === 0) {
      setError('Competition name and at least one game are required');
      return;
    }
    if (!startDate || !endDate) {
      setError('Choose the start and end dates of the competition');
      return;
    }
    if (endDate < startDate) {
      setError('The end date cannot be before the start date');
      return;
    }
    if (seriesMode === 'new' && !seriesName) {
      setError('Series name is required');
      return;
    }
    if (seriesMode === 'existing' && !seriesId) {
      setError('Select an existing series');
      return;
    }

    // A stage belongs to one game and keeps its place relative to that game's other stages.
    const orderedStages = stages
      .filter((s) => s.name)
      .map((s, i) => ({ ...s, stage_order: i + 1 }));
    if (multiGame && orderedStages.some((s) => !s.game_slug)) {
      setError('Pick a game for every stage');
      return;
    }

    setLoading(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.access_token) throw new Error('Session expired, please log in again');

      const body: Record<string, unknown> = {
        instance_name: instanceName,
        edition_label: editionLabel || null,
        format: competitionFormat(),
        prize_pool: prizePool || null,
        banner_url: bannerUrl || null,
        starts_at: `${startDate}T00:00:00+01:00`,
        ends_at: `${endDate}T23:59:59+01:00`,
        description: description || null,
        game_title_slugs: selectedGames,
        stages: orderedStages.map((st) => {
          const rest: Omit<StageInput, 'game_slug'> & { game_slug?: string } = { ...st };
          delete rest.game_slug;
          return rest;
        }),
      };

      if (seriesMode === 'new') {
        body.series_name = seriesName;
        body.series_description = seriesDescription || null;
      } else {
        body.series_id = seriesId;
      }

      const res = await fetch(
        `${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/register-competition`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${session.access_token}`,
            apikey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(body),
        }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? 'Failed to create competition');

      // Points rule for group and league stages
      {
        const made = (data.competition.stages ?? []) as { id: string }[];
        for (let i = 0; i < made.length; i++) {
          if (orderedStages[i]?.points_mode !== 'per_series') continue;
          const { error: pmError } = await supabase.from('comp_stages').update({ points_mode: 'per_series' }).eq('id', made[i].id);
          if (pmError) throw new Error(`Competition created, but the points rule could not be saved: ${pmError.message}`);
        }
      }

      // Tie each stage to its game
      if (multiGame) {
        const created = (data.competition.stages ?? []) as { id: string }[];
        for (let i = 0; i < created.length; i++) {
          const gameId = gameTitles.find((g) => g.slug === orderedStages[i]?.game_slug)?.id;
          if (!gameId) continue;
          const { error: tagError } = await supabase.from('comp_stages').update({ game_title_id: gameId }).eq('id', created[i].id);
          if (tagError) throw new Error(`Competition created, but a stage could not be tied to its game: ${tagError.message}`);
        }
      }

      if (region.trim()) {
        // Region is saved right after creation (the organiser may update their own competition)
        await createClient()
          .from('comp_instances')
          .update({ region: region.trim() })
          .eq('id', data.competition.instance.id);
      }
      router.push(`/organiser/competitions/${data.competition.instance.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="max-w-2xl space-y-8 font-body">
      <div>
        <h2 className="font-display font-black text-2xl tracking-wider text-text-primary uppercase">
          Create Competition
        </h2>
        <p className="text-xs text-text-muted font-data mt-1 uppercase">
          REGISTER NEW LEAGUE, KNOCKOUT OR BR CAMPAIGN
        </p>
      </div>

      {error && (
        <div className="bg-state-loss/10 border border-state-loss/30 text-state-loss px-4 py-3 rounded text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="bg-bg-surface border border-border-line rounded p-6 space-y-6">
        {/* Series Section */}
        <div className="space-y-3">
          <label className="block text-[10px] font-display font-bold text-text-muted uppercase tracking-wider">
            Competition Series
          </label>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setSeriesMode('new')}
              className={`px-4 py-1.5 rounded text-xs font-display font-bold uppercase tracking-wider border transition-colors ${
                seriesMode === 'new'
                  ? 'bg-accent-readout border-accent-readout text-bg-void'
                  : 'bg-bg-void border-border-line text-text-muted hover:text-text-primary'
              }`}
            >
              New Series
            </button>
            <button
              type="button"
              onClick={() => setSeriesMode('existing')}
              className={`px-4 py-1.5 rounded text-xs font-display font-bold uppercase tracking-wider border transition-colors ${
                seriesMode === 'existing'
                  ? 'bg-accent-readout border-accent-readout text-bg-void'
                  : 'bg-bg-void border-border-line text-text-muted hover:text-text-primary'
              }`}
            >
              Existing Series
            </button>
          </div>

          {seriesMode === 'new' ? (
            <div className="space-y-2 pt-1">
              <input
                placeholder="Series Name (e.g. Premier Esports League)"
                value={seriesName}
                onChange={(e) => setSeriesName(e.target.value)}
                className="w-full bg-bg-void border border-border-line rounded px-3 py-2 text-sm text-text-primary placeholder-text-muted/30 focus:outline-none focus:border-accent-readout transition-colors"
              />
              <textarea
                placeholder="Series description / history (optional)"
                value={seriesDescription}
                onChange={(e) => setSeriesDescription(e.target.value)}
                className="w-full bg-bg-void border border-border-line rounded px-3 py-2 text-sm text-text-primary placeholder-text-muted/30 focus:outline-none focus:border-accent-readout transition-colors min-h-[60px]"
              />
            </div>
          ) : (
            <div className="pt-1">
              <select
                value={seriesId}
                onChange={(e) => setSeriesId(e.target.value)}
                className="w-full bg-bg-void border border-border-line rounded px-3 py-2 text-sm text-text-primary focus:outline-none focus:border-accent-readout transition-colors"
              >
                <option value="">Select an existing series</option>
                {existingSeries.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* Competition Instance Name */}
        <div className="space-y-1">
          <label className="block text-[10px] font-display font-bold text-text-muted uppercase tracking-wider">
            Competition Edition Name
          </label>
          <input
            placeholder="e.g. Premier Esports League Season 1"
            value={instanceName}
            onChange={(e) => setInstanceName(e.target.value)}
            className="w-full bg-bg-void border border-border-line rounded px-3 py-2 text-sm text-text-primary placeholder-text-muted/30 focus:outline-none focus:border-accent-readout transition-colors"
          />
        </div>

        {/* Details Row */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-1">
            <label className="block text-[10px] font-display font-bold text-text-muted uppercase tracking-wider">
              Edition Label (optional)
            </label>
            <input
              placeholder="e.g. Season 1"
              value={editionLabel}
              onChange={(e) => setEditionLabel(e.target.value)}
              className="w-full bg-bg-void border border-border-line rounded px-3 py-2 text-sm text-text-primary placeholder-text-muted/30 focus:outline-none focus:border-accent-readout transition-colors"
            />
          </div>

          <LogoUpload value={bannerUrl || null} label="Competition logo" onUploaded={(u) => setBannerUrl(u)} />

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="block text-[10px] font-display font-bold text-text-muted uppercase tracking-wider">
                Starts on
              </label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full bg-bg-void border border-border-line rounded px-3 py-2 text-sm text-text-primary focus:outline-none focus:border-accent-readout"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-[10px] font-display font-bold text-text-muted uppercase tracking-wider">
                Ends on
              </label>
              <input
                type="date"
                value={endDate}
                min={startDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full bg-bg-void border border-border-line rounded px-3 py-2 text-sm text-text-primary focus:outline-none focus:border-accent-readout"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="block text-[10px] font-display font-bold text-text-muted uppercase tracking-wider">
              Prize Pool (optional)
            </label>
            <input
              placeholder="e.g. ₦500,000"
              value={prizePool}
              onChange={(e) => setPrizePool(e.target.value)}
              className="w-full bg-bg-void border border-border-line rounded px-3 py-2 text-sm text-text-primary placeholder-text-muted/30 focus:outline-none focus:border-accent-readout transition-colors"
            />
          </div>
        </div>

        <div className="space-y-1">
          <label className="block text-[10px] font-display font-bold text-text-muted uppercase tracking-wider">
            Region
          </label>
          <input
            placeholder="e.g. Nigeria, Lagos, West Africa, Online"
            value={region}
            maxLength={60}
            onChange={(e) => setRegion(e.target.value)}
            className="w-full bg-bg-void border border-border-line rounded px-3 py-2 text-sm text-text-primary placeholder-text-muted/30 focus:outline-none focus:border-accent-readout transition-colors"
          />
          <p className="text-[11px] text-text-muted">Shown under the competition name on match pages.</p>
        </div>

        {/* Format */}
        {!multiGame && (
        <div className="space-y-1">
          <label className="block text-[10px] font-display font-bold text-text-muted uppercase tracking-wider">
            Tournament Format
          </label>
          <select
            value={format}
            onChange={(e) => changeFormat(e.target.value)}
            className="w-full bg-bg-void border border-border-line rounded px-3 py-2 text-sm text-text-primary focus:outline-none focus:border-accent-readout transition-colors"
          >
            <option value="league">League (Round-Robin with Standings Table)</option>
            <option value="knockout">Knockout (Bracket Elimination)</option>
            <option value="double_elimination">Double Elimination (Winners + Losers Bracket)</option>
            <option value="group+knockout">Group Stage + Knockout Playoffs</option>
            <option value="gsl+knockout">GSL Groups (4 teams) + Single Elimination Playoffs</option>
            <option value="ranking">Ranking (BR Lobby Accumulator)</option>
          </select>
        </div>
        )}

        {/* Description */}
        <div className="space-y-1">
          <label className="block text-[10px] font-display font-bold text-text-muted uppercase tracking-wider">
            Description (optional)
          </label>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full bg-bg-void border border-border-line rounded px-3 py-2 text-sm text-text-primary focus:outline-none focus:border-accent-readout transition-colors min-h-[80px]"
          />
        </div>

        {/* Games Covered */}
        <div className="space-y-2">
          <label className="block text-[10px] font-display font-bold text-text-muted uppercase tracking-wider">
            Games Covered
          </label>
          <div className="flex flex-wrap gap-2">
            {gameTitles.map((g) => {
              const active = selectedGames.includes(g.slug);
              return (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => toggleGame(g.slug)}
                  className={`px-3 py-1.5 rounded text-xs font-display font-bold uppercase border transition-colors ${
                    active
                      ? 'bg-accent-readout border-accent-readout text-bg-void'
                      : 'bg-bg-void border-border-line text-text-muted hover:text-text-primary'
                  }`}
                >
                  {shortGameName(g.name)}
                </button>
              );
            })}
          </div>
        </div>

        {multiGame && (
          <div className="space-y-2">
            <label className="block text-[10px] font-display font-bold text-text-muted uppercase tracking-wider">
              Format for each game
            </label>
            <p className="text-[11px] text-text-muted">
              Each game can run differently, for example a league and knockout for one game and a straight knockout for another.
              Changing a game&apos;s format replaces that game&apos;s stages below with the suggested ones.
            </p>
            <div className="space-y-2">
              {selectedGames.map((slug) => {
                const g = gameTitles.find((x) => x.slug === slug);
                return (
                  <div key={slug} className="flex items-center gap-3">
                    <span className="w-28 shrink-0 text-xs font-display font-bold uppercase text-text-primary">
                      {g ? shortGameName(g.name) : slug}
                    </span>
                    <select
                      value={gameFormats[slug] ?? format}
                      onChange={(e) => changeGameFormat(slug, e.target.value)}
                      className="flex-1 bg-bg-void border border-border-line rounded px-3 py-2 text-sm text-text-primary focus:outline-none focus:border-accent-readout transition-colors"
                    >
                      <option value="league">League (Round-Robin with Standings Table)</option>
                      <option value="knockout">Knockout (Bracket Elimination)</option>
            <option value="double_elimination">Double Elimination (Winners + Losers Bracket)</option>
                      <option value="group+knockout">Group Stage + Knockout Playoffs</option>
            <option value="gsl+knockout">GSL Groups (4 teams) + Single Elimination Playoffs</option>
                      <option value="ranking">Ranking (BR Lobby Accumulator)</option>
                    </select>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Stages list */}
        <div className="space-y-3 pt-2">
          <label className="block text-[10px] font-display font-bold text-text-muted uppercase tracking-wider">
            Competition Stages
          </label>
          <div className="space-y-2">
            {stages.map((stage, i) => (
              <div key={i} className="space-y-2">
              <div className="flex gap-2 items-center">
                {multiGame && (
                  <select
                    value={stage.game_slug ?? ''}
                    onChange={(e) => updateStage(i, 'game_slug', e.target.value)}
                    className="bg-bg-void border border-border-line rounded px-2 py-2 text-xs text-text-primary w-28 shrink-0"
                    aria-label="Game for this stage"
                  >
                    {selectedGames.map((slug) => {
                      const g = gameTitles.find((x) => x.slug === slug);
                      return (
                        <option key={slug} value={slug}>
                          {g ? shortGameName(g.name) : slug}
                        </option>
                      );
                    })}
                  </select>
                )}
                <input
                  placeholder="Stage name (e.g. Group Stage)"
                  value={stage.name}
                  onChange={(e) => updateStage(i, 'name', e.target.value)}
                  className="bg-bg-void border border-border-line rounded px-3 py-2 text-sm text-text-primary placeholder-text-muted/30 focus:outline-none focus:border-accent-readout transition-colors flex-2"
                />
                <select
                  value={stage.stage_type}
                  onChange={(e) => updateStage(i, 'stage_type', e.target.value)}
                  className="bg-bg-void border border-border-line rounded px-3 py-2 text-sm text-text-primary focus:outline-none focus:border-accent-readout transition-colors flex-1"
                >
                  <option value="league">League</option>
                  <option value="group">Group</option>
                  <option value="gsl">GSL Group (4 teams)</option>
                  <option value="knockout">Knockout</option>
                  <option value="double_elimination">Double Elimination</option>
                  <option value="ranking">Ranking</option>
                </select>
                <div className="flex items-center gap-1.5 bg-bg-void border border-border-line px-2 rounded h-[38px] shrink-0">
                  <span className="text-[10px] font-data text-text-muted">BO</span>
                  <input
                    type="number"
                    min={1}
                    max={99}
                    value={stage.best_of}
                    onChange={(e) => updateStage(i, 'best_of', Number(e.target.value))}
                    className="w-10 bg-transparent text-text-primary text-sm font-data focus:outline-none text-center"
                    title="Best of maps"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => removeStage(i)}
                  className="bg-state-loss/10 hover:bg-state-loss/20 border border-state-loss/20 text-state-loss p-2 rounded transition-colors shrink-0"
                  title="Remove Stage"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
              {(stage.stage_type === 'group' || stage.stage_type === 'league') && (
                <div className="flex flex-wrap items-center gap-2 pl-1 text-xs text-text-muted">
                  <span>Points</span>
                  <select
                    value={stage.points_mode ?? 'per_game'}
                    onChange={(e) => updateStage(i, 'points_mode', e.target.value)}
                    className="bg-bg-void border border-border-line rounded px-2 py-1 text-xs text-text-primary"
                  >
                    <option value="per_game">Per game (each game of a series is a match: 3 win, 1 draw)</option>
                    <option value="per_series">Per series (a two-game pairing counts once)</option>
                  </select>
                </div>
              )}
              {(stage.stage_type === 'knockout' || stage.stage_type === 'double_elimination') && (
                <p className="pl-1 text-[11px] text-text-muted">Knockouts use elimination, not points.</p>
              )}
              {(stage.stage_type === 'knockout' || stage.stage_type === 'double_elimination') && (
                <div className="flex flex-wrap items-center gap-2 pl-1 text-xs text-text-muted">
                  <select
                    value={stage.qualify_mode ?? 'auto'}
                    onChange={(e) => updateStage(i, 'qualify_mode', e.target.value)}
                    className="bg-bg-void border border-border-line rounded px-2 py-1.5 text-text-primary text-xs"
                  >
                    <option value="auto">Top teams from the earlier stage move on automatically</option>
                    <option value="manual">I will pick the teams myself</option>
                  </select>
                  {(stage.qualify_mode ?? 'auto') === 'auto' && (
                    <label className="flex items-center gap-2">
                      Teams through per group
                      <input
                        type="number"
                        min={1}
                        max={32}
                        value={stage.qualifiers_per_group ?? 2}
                        onChange={(e) => updateStage(i, 'qualifiers_per_group', Math.min(32, Math.max(1, Number(e.target.value) || 2)))}
                        className="w-14 bg-bg-void border border-border-line rounded px-2 py-1.5 text-text-primary text-xs"
                      />
                    </label>
                  )}
                </div>
              )}
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={addStage}
            className="inline-flex items-center gap-1 bg-bg-void hover:bg-bg-void/50 border border-border-line hover:border-accent-readout text-xs text-text-primary font-display font-bold uppercase tracking-wider px-3 py-1.5 rounded transition-all cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Stage</span>
          </button>
        </div>

        {/* Submit */}
        <div className="pt-4 border-t border-border-line">
          <button
            type="button"
            disabled={loading}
            onClick={handleSubmit}
            className="w-full bg-accent-readout hover:bg-accent-readout/80 disabled:opacity-50 text-bg-void font-display font-black text-sm uppercase tracking-widest py-3 rounded transition-all cursor-pointer"
          >
            {loading ? 'CREATING CAMPAIGN DATA...' : 'CREATE COMPETITION'}
          </button>
        </div>
      </div>
    </div>
  );
}
