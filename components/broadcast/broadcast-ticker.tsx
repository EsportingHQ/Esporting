'use client';
import { useState } from 'react';
import Link from 'next/link';

import { TallyLight } from './tally-light';
import { RollDigit } from './roll-digit';

export interface TickerMatch {
  id: string;
  gameCode: string;
  compName?: string;
  stageLabel?: string;
  stageKnockout?: boolean;
  homeTeam: string;
  awayTeam: string;
  homeLogo?: string | null;
  awayLogo?: string | null;
  homeScore: number;
  awayScore: number;
  status: 'live' | 'delayed' | 'scheduled';
  timeLabel?: string;
  href?: string;
}

interface BroadcastTickerProps {
  matches: TickerMatch[];
}

function TeamBadge({ name, logo }: { name: string; logo?: string | null }) {
  return logo ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={logo} alt="" className="w-6 h-6 rounded-full object-contain bg-text-primary/[0.06] shrink-0" loading="lazy" />
  ) : (
    <span className="w-6 h-6 rounded-full bg-text-primary/[0.08] text-[10px] font-bold text-text-muted flex items-center justify-center shrink-0">
      {name.charAt(0).toUpperCase()}
    </span>
  );
}

function StatusPill({ match }: { match: TickerMatch }) {
  if (match.status === 'live') {
    return (
      <span className="text-[10px] text-accent-live font-display font-bold tracking-wider flex items-center gap-1.5 shrink-0 px-2 py-0.5 rounded-full bg-accent-live/15 border border-accent-live/30">
        <TallyLight size="sm" className="relative -top-[1px]" />
        <span>LIVE</span>
      </span>
    );
  }
  if (match.status === 'delayed') {
    return (
      <span className="text-[10px] text-amber-400 font-display tracking-wider shrink-0 px-2 py-0.5 rounded-full bg-amber-400/10 border border-amber-400/20">
        DELAYED
      </span>
    );
  }
  return <span className="text-[10px] text-text-muted font-display tracking-wider shrink-0">{match.timeLabel || 'UPCOMING'}</span>;
}

export function BroadcastTicker({ matches }: BroadcastTickerProps) {
  const [isExpanded, setIsExpanded] = useState(false);
  // Longer lists scroll slower per item so it stays readable
  const duration = Math.max(30, matches.length * 18);

  return (
    <>
      {/* Mobile Collapsed State (hidden on md and up) */}
      <div className="md:hidden w-full glass border-b border-text-primary/[0.08]">
        {!isExpanded ? (
          <button
            type="button"
            onClick={() => setIsExpanded(true)}
            className="w-full flex items-center justify-center gap-2 py-2.5 min-h-[44px] font-display font-bold text-accent-live tracking-wider text-xs select-none focus-ring"
          >
            <TallyLight size="sm" />
            <span>LIVE TICKER ({matches.length})</span>
            <span className="text-text-muted text-[10px] ml-1">TAP TO EXPAND</span>
          </button>
        ) : (
          <div className="flex flex-col font-body select-none divide-y divide-text-primary/[0.06]">
            <button
              type="button"
              onClick={() => setIsExpanded(false)}
              className="w-full flex items-center justify-between px-4 py-3 min-h-[44px] font-display font-bold text-accent-live tracking-wider text-xs bg-text-primary/[0.02] focus-ring"
            >
              <div className="flex items-center gap-2">
                <TallyLight size="sm" />
                <span>LIVE TICKER</span>
              </div>
              <span className="text-text-muted text-xs">COLLAPSE ✕</span>
            </button>

            {matches.map((match) => (
              <Link
                key={match.id}
                href={match.href ?? '#'}
                className="flex items-center justify-between gap-2 px-4 py-3 min-h-[44px] hover:bg-text-primary/[0.04] transition-colors"
              >
                <div className="flex flex-col gap-1.5 min-w-0">
                  <div className="flex items-center gap-2 font-data text-xs min-w-0">
                    <TeamBadge name={match.homeTeam} logo={match.homeLogo} />
                    <span className="text-text-primary font-medium truncate max-w-[100px]">{match.homeTeam}</span>
                    <span className="font-bold text-accent-live px-1 bg-text-primary/[0.04] rounded">{match.homeScore}</span>
                    <span className="text-text-muted text-[10px]">-</span>
                    <span className="font-bold text-accent-live px-1 bg-text-primary/[0.04] rounded">{match.awayScore}</span>
                    <TeamBadge name={match.awayTeam} logo={match.awayLogo} />
                    <span className="text-text-primary font-medium truncate max-w-[100px]">{match.awayTeam}</span>
                  </div>
                  {(match.compName || match.gameCode) && (
                    <span className="text-[10px] text-text-muted uppercase tracking-wider truncate">
                      {[match.compName, match.gameCode, match.stageLabel].filter(Boolean).join(' · ')}
                    </span>
                  )}
                </div>
                <StatusPill match={match} />
              </Link>
            ))}

            {matches.length === 0 && (
              <div className="flex items-center justify-center px-4 py-4 text-text-muted text-xs tracking-wide">
                NO ACTIVE LIVE MATCHES
              </div>
            )}
          </div>
        )}
      </div>

      {/* Desktop: one continuously scrolling ticker, pauses on hover */}
      <div className="hidden md:flex w-full glass-strong border-b border-text-primary/[0.08] text-xs font-body select-none items-center h-11 overflow-hidden">
        <div className="flex items-center gap-2 px-5 font-display font-bold text-accent-glow tracking-wider shrink-0 bg-accent-primary/10 h-full border-r border-text-primary/[0.08] z-10">
          <TallyLight size="sm" />
          <span className="text-[11px]">LIVE TICKER</span>
        </div>

        {matches.length === 0 ? (
          <div className="flex items-center px-6 text-text-muted text-xs tracking-wide h-full">
            No active live matches in rotation
          </div>
        ) : (
          <div className="ticker-marquee flex-1 overflow-hidden h-full">
            <div className="ticker-track flex h-full w-max" style={{ animationDuration: `${duration}s` }}>
              {[0, 1, 2, 3].map((copy) => (
                <div key={copy} className="flex h-full shrink-0 divide-x divide-text-primary/[0.06]" aria-hidden={copy > 0}>
                  {matches.map((match) => (
                    <Link
                      key={`${copy}-${match.id}`}
                      href={match.href ?? '#'}
                      tabIndex={copy > 0 ? -1 : undefined}
                      className="flex items-center gap-4 px-6 h-full shrink-0 hover:bg-text-primary/[0.04] transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 font-data">
                        <TeamBadge name={match.homeTeam} logo={match.homeLogo} />
                        <span className="text-text-primary font-medium text-xs whitespace-nowrap">{match.homeTeam}</span>
                        <div className="flex items-center bg-text-primary/[0.04] px-2.5 py-1 rounded-lg border border-text-primary/[0.08] font-bold text-text-primary shadow-inner">
                          <RollDigit value={match.homeScore} className="text-accent-live" />
                          <span className="mx-1.5 text-text-muted text-xs font-normal">:</span>
                          <RollDigit value={match.awayScore} className="text-accent-live" />
                        </div>
                        <span className="text-text-primary font-medium text-xs whitespace-nowrap">{match.awayTeam}</span>
                        <TeamBadge name={match.awayTeam} logo={match.awayLogo} />
                      </div>
                      {match.stageLabel && (
                        <span className={`text-[10px] font-display font-bold tracking-wider uppercase px-2 py-0.5 rounded ${match.stageKnockout ? 'bg-accent-primary/15 text-accent-primary' : 'bg-text-primary/[0.06] text-text-muted'}`}>
                          {match.stageLabel}
                        </span>
                      )}
                      <StatusPill match={match} />
                    </Link>
                  ))}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </>
  );
}
