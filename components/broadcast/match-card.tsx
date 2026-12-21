'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ScoreFlash } from './ScoreFlash';
import { FavoriteStar } from './FavoriteStar';

export interface MatchCardProps {
  id: string;
  gameType: 'football' | 'shooter' | 'br';
  gameTitle: string;
  homeTeam: { id?: string; name: string; shortCode: string; logoUrl?: string | null };
  awayTeam: { id?: string; name: string; shortCode: string; logoUrl?: string | null };
  homeScore: number;
  awayScore: number;
  homeMapsWon?: number;
  awayMapsWon?: number;
  bestOf?: number;
  status: 'scheduled' | 'delayed' | 'live' | 'completed' | 'cancelled' | 'walkover';
  timeLabel?: string;
  breakLabel?: string;
  /** Final, Semi-final, Group A... */
  stageLabel?: string;
  stageKnockout?: boolean;
  redHome?: number;
  redAway?: number;
  scheduledAt?: string | null;
  competitionSlug?: string;
  href?: string;
  onClick?: () => void;
  showFavorites?: boolean;
  /** Team names open the team page. Off on the live feed, where a tap should open the match. */
  teamLinks?: boolean;
  /** Show the game name under the BO label (only needed when the strip above does not name the game) */
  showGame?: boolean;
}

export function RedCards({ count }: { count: number }) {
  if (!count) return null;
  return (
    <span className="flex items-center gap-0.5 shrink-0" aria-label={`${count} red card${count > 1 ? 's' : ''}`}>
      {Array.from({ length: Math.min(count, 4) }).map((_, i) => (
        <span key={i} className="inline-block w-[7px] h-[10px] rounded-[1px] bg-red-600" />
      ))}
    </span>
  );
}

export function MatchCard({
  id,
  gameType,
  gameTitle,
  showGame = false,
  homeTeam,
  awayTeam,
  homeScore,
  awayScore,
  homeMapsWon = 0,
  awayMapsWon = 0,
  bestOf = 1,
  status,
  timeLabel,
  breakLabel,
  stageLabel,
  stageKnockout = false,
  redHome = 0,
  redAway = 0,
  href,
  onClick,
  showFavorites = true,
  teamLinks = true,
}: MatchCardProps) {
  const router = useRouter();
  const isLive = status === 'live';
  // Scores appear once the match goes live
  const notStarted = status === 'scheduled' || status === 'delayed';
  const isCompleted = status === 'completed';

  // Any best-of-2+ match (football included) shows games won, not the goals of one game
  const isSeries = gameType !== 'br' && bestOf > 1;
  const isEnded = isCompleted || status === 'walkover';
  const borderStatusClass = isLive
    ? 'border-l-4 border-l-accent-primary shadow-[inset_4px_0_15px_rgba(255,31,109,0.15)]'
    : isEnded
    ? 'border-l-4 border-l-accent-cyan'
    : 'border-l-4 border-l-text-primary/[0.1]';

  const accessibleLabel = `${homeTeam.name} ${homeScore}, ${awayTeam.name} ${awayScore}. ${gameTitle}. ${stageLabel ? stageLabel + '. ' : ''}Status: ${status}. ${timeLabel || ''}`;

  const isHomeWinner = isEnded && (isSeries ? homeMapsWon > awayMapsWon : homeScore > awayScore);
  const isAwayWinner = isEnded && (isSeries ? awayMapsWon > homeMapsWon : awayScore > homeScore);

  const handleCardClick = () => {
    if (onClick) {
      onClick();
    } else if (href) {
      router.push(href);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.target !== e.currentTarget) return; // a team link inside the card handles its own keys
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      handleCardClick();
    }
  };

  return (
    <div
      tabIndex={0}
      role={href ? 'link' : 'article'}
      aria-label={accessibleLabel}
      onClick={handleCardClick}
      onKeyDown={handleKeyDown}
      className={`glass glass-hover rounded-xl px-3 sm:px-4 py-2 sm:py-2.5 select-none focus-ring transition-all duration-300 ${borderStatusClass} ${
        onClick || href ? 'cursor-pointer hover:border-accent-primary/40 hover:shadow-[0_8px_25px_rgba(255,31,109,0.1)] hover:-translate-y-0.5' : ''
      }`}
    >
      <div className="flex items-center justify-between gap-3 sm:gap-4">
        {/* Left: Status / Time / Meta */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0 min-w-[70px] sm:min-w-[90px]">
          <div className="flex flex-col gap-1 items-start">
            <span
              className={`font-data font-bold text-xs sm:text-sm leading-none ${
                isLive && breakLabel
                  ? 'text-state-alert'
                  : isLive
                  ? 'text-accent-primary animate-pulse'
                  : isEnded
                  ? 'text-accent-cyan'
                  : status === 'delayed'
                  ? 'text-state-alert'
                  : 'text-text-primary'
              }`}
            >
              {status === 'delayed' ? `${timeLabel ?? ''}` : timeLabel}
            </span>
            <div className="flex items-center gap-1.5 text-[10px] sm:text-[11px] text-text-muted font-data leading-none">
              {gameType !== 'br' && (
                <span className="text-[11px] sm:text-xs text-text-muted font-display font-bold tracking-wider uppercase">
                  BO{bestOf}
                </span>
              )}
            </div>
            {stageLabel && (
              <span
                className={`max-w-[84px] sm:max-w-[110px] truncate rounded px-1.5 py-0.5 text-[9px] font-display font-bold tracking-wider uppercase leading-none ${
                  stageKnockout ? 'bg-text-primary text-bg-void' : 'bg-text-primary/[0.06] text-text-muted'
                }`}
              >
                {stageLabel}
              </span>
            )}
            {showGame && gameTitle && (
              <span className="max-w-[84px] sm:max-w-[110px] truncate text-[9px] text-text-muted/80 font-display font-semibold tracking-wider uppercase leading-none">
                {gameTitle}
              </span>
            )}
          </div>
        </div>

        {/* Center: Teams (stacked compactly) */}
        <div className="flex flex-col justify-center gap-1 min-w-0 flex-1">
          {/* Home Team */}
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-5 h-5 sm:w-6 sm:h-6 overflow-hidden rounded-md bg-text-primary/[0.04] border border-text-primary/[0.08] flex items-center justify-center font-display font-black text-[9px] sm:text-[10px] text-text-primary shrink-0 shadow-inner">
              {homeTeam.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img loading="lazy" decoding="async" src={homeTeam.logoUrl} alt="" className="w-full h-full object-cover rounded-md" />
              ) : homeTeam.shortCode ? homeTeam.shortCode.slice(0, 3) : homeTeam.name.slice(0, 2).toUpperCase()}
            </div>
            <span
              title={homeTeam.name}
              className={`font-body font-semibold text-xs sm:text-sm leading-tight transition-colors truncate ${
                isHomeWinner ? 'text-state-win font-bold' : 'text-text-primary'
              }`}
            >
              {teamLinks && homeTeam.id ? (
                <Link
                  href={`/teams/${homeTeam.id}`}
                  onClick={(e) => e.stopPropagation()}
                  className="min-w-0 truncate hover:underline hover:text-accent-primary"
                >
                  {homeTeam.name}
                </Link>
              ) : (
                homeTeam.name
              )}
            </span>
            <RedCards count={redHome} />
          </div>

          {/* Away Team */}
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-5 h-5 sm:w-6 sm:h-6 overflow-hidden rounded-md bg-text-primary/[0.04] border border-text-primary/[0.08] flex items-center justify-center font-display font-black text-[9px] sm:text-[10px] text-text-primary shrink-0 shadow-inner">
              {awayTeam.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img loading="lazy" decoding="async" src={awayTeam.logoUrl} alt="" className="w-full h-full object-cover rounded-md" />
              ) : awayTeam.shortCode ? awayTeam.shortCode.slice(0, 3) : awayTeam.name.slice(0, 2).toUpperCase()}
            </div>
            <span
              title={awayTeam.name}
              className={`font-body font-semibold text-xs sm:text-sm leading-tight transition-colors truncate ${
                isAwayWinner ? 'text-state-win font-bold' : 'text-text-primary'
              }`}
            >
              {teamLinks && awayTeam.id ? (
                <Link
                  href={`/teams/${awayTeam.id}`}
                  onClick={(e) => e.stopPropagation()}
                  className="min-w-0 truncate hover:underline hover:text-accent-primary"
                >
                  {awayTeam.name}
                </Link>
              ) : (
                awayTeam.name
              )}
            </span>
            <RedCards count={redAway} />
          </div>
        </div>

        {/* Right: Scores & Action/Favorite */}
        <div className="flex items-center gap-3 sm:gap-4 shrink-0">
          {!notStarted && (
          <div className="flex flex-col items-end justify-center gap-1 min-w-[1.25rem] sm:min-w-[1.5rem] font-data text-sm sm:text-base font-bold leading-tight">
            <div className={isLive ? 'text-text-primary font-bold' : isHomeWinner ? 'text-state-win font-bold' : isCompleted ? 'text-state-win/70' : 'text-text-primary'}>
              <ScoreFlash
                value={isSeries ? homeMapsWon : homeScore}
                isLive={isLive}
                teamName={homeTeam.name}
              />
            </div>
            <div className={isLive ? 'text-text-primary font-bold' : isAwayWinner ? 'text-state-win font-bold' : isCompleted ? 'text-state-win/70' : 'text-text-primary'}>
              <ScoreFlash
                value={isSeries ? awayMapsWon : awayScore}
                isLive={isLive}
                teamName={awayTeam.name}
              />
            </div>
          </div>
          )}

          {showFavorites && (homeTeam.id || awayTeam.id) && (
            <div
              className="pl-1 sm:pl-2 border-l border-text-primary/[0.08]"
              onClick={(e) => e.stopPropagation()}
            >
              <FavoriteStar
                entityType="team"
                entityId={homeTeam.id || awayTeam.id || id}
                entityName={homeTeam.name}
                size="sm"
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
