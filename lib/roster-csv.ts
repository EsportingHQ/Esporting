// Reads a roster sheet with one row per country and game:
//   Country, Game, Player 1 ... Player 5, Coach, Captain
// The game comes from the Game column only, so a player called "eFootball" or "Mobile Legends" is still a player.

export type RosterTeam = { country: string; players: string[]; coach?: string; captain?: string };
export type RosterGame = { csvName: string; teams: RosterTeam[] };
export type RosterSheet = { games: RosterGame[]; warnings: string[] };

/** Full CSV reader: quotes, escaped quotes, commas inside quotes, BOM, CRLF. */
export function readCsv(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, '');
  const first = src.split(/\r?\n/, 1)[0] ?? '';
  const delim = first.includes('\t') ? '\t' : (first.match(/;/g)?.length ?? 0) > (first.match(/,/g)?.length ?? 0) ? ';' : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === delim) {
      row.push(cell);
      cell = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++;
      row.push(cell);
      cell = '';
      if (row.some((x) => x.trim() !== '')) rows.push(row.map((x) => x.trim()));
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x.trim() !== '')) rows.push(row.map((x) => x.trim()));
  return rows;
}

/** Returns null when the text is not a roster sheet (no Country and Game columns). */
export function parseRosterSheet(text: string): RosterSheet | null {
  const rows = readCsv(text);
  if (rows.length < 2) return null;
  const header = rows[0].map((h) => h.toLowerCase().replace(/\s+/g, ' ').trim());
  const find = (re: RegExp) => header.findIndex((h) => re.test(h));
  const countryCol = find(/^(country|nation|team|team name)$/);
  const gameCol = find(/^(game|game title|title)$/);
  if (countryCol < 0 || gameCol < 0) return null;
  const playerCols = header.map((h, i) => (/^(player|players?) ?\d+$/.test(h) ? i : -1)).filter((i) => i >= 0);
  if (playerCols.length === 0) return null;
  const coachCol = find(/^coach/);
  const captainCol = find(/^captain/);

  const warnings: string[] = [];
  const byGame = new Map<string, RosterGame>();
  rows.slice(1).forEach((r, idx) => {
    const line = idx + 2;
    const country = r[countryCol]?.trim();
    const game = r[gameCol]?.trim();
    if (!country && !game) return;
    if (!country || !game) {
      warnings.push(`Row ${line}: needs both a country and a game, so it was skipped.`);
      return;
    }
    const players = [...new Set(playerCols.map((i) => r[i]?.trim()).filter((x): x is string => !!x))];
    if (players.length === 0) warnings.push(`Row ${line}: ${country} (${game}) has no players.`);
    const gkey = game.toLowerCase();
    let g = byGame.get(gkey);
    if (!g) {
      g = { csvName: game, teams: [] };
      byGame.set(gkey, g);
    }
    const coach = coachCol >= 0 ? r[coachCol]?.trim() || undefined : undefined;
    let captain = captainCol >= 0 ? r[captainCol]?.trim() || undefined : undefined;
    if (captain && !players.some((p) => p.toLowerCase() === captain!.toLowerCase())) {
      warnings.push(`Row ${line}: captain "${captain}" is not one of ${country}'s ${game} players, so no captain was set.`);
      captain = undefined;
    }
    const existing = g.teams.find((t) => t.country.toLowerCase() === country.toLowerCase());
    if (existing) {
      warnings.push(`Row ${line}: ${country} appears twice for ${game}. The players were merged.`);
      existing.players = [...new Set([...existing.players, ...players])];
      existing.coach ||= coach;
      existing.captain ||= captain;
    } else g.teams.push({ country, players, coach, captain });
  });
  return { games: [...byGame.values()], warnings };
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Which game of the competition does a name from the sheet mean? Null when none fits. */
export function resolveGame<T extends { id: string; name: string; slug: string }>(csvName: string, games: T[]): T | null {
  const n = norm(csvName);
  const women = /\bwomen\b|\bwomens\b|\bfemale\b/.test(n);
  const mobile = /\bmobile\b/.test(n) && !/mobile legends/.test(n);
  const bySlug = (slug: string) => games.find((g) => g.slug === slug) ?? null;
  if (/mobile legends|\bmlbb\b/.test(n)) return women ? bySlug('mlbb-women') : bySlug('mlbb');
  if (/e ?football|\befb\b/.test(n)) return mobile ? bySlug('efootball-mobile') : bySlug('efootball');
  const exact = games.find((g) => norm(g.name) === n);
  if (exact) return exact;
  const hits = games.filter((g) => norm(g.name).includes(n) || n.includes(norm(g.name)));
  return hits.length === 1 ? hits[0] : null;
}
