'use client';

import { ORGANISER_GAMES } from '@/lib/organiser-application';

const field =
  'w-full bg-bg-void border border-border-line rounded px-4 py-2.5 text-text-primary placeholder-text-muted/40 focus:outline-none focus:border-accent-readout text-sm font-body transition-colors';
const label =
  'block text-xs font-display font-bold text-text-muted mb-1.5 uppercase tracking-wider';

export interface OrganiserValues { games: string[]; experience: string; links: string }

/** The extra sign-up fields for people who say they run tournaments. Controlled, so nothing is lost on an error. */
export default function OrganiserFields({
  values,
  onChange,
}: {
  values: OrganiserValues;
  onChange: (v: OrganiserValues) => void;
}) {
  return (
    <div className="space-y-5 rounded border border-accent-readout/30 bg-accent-readout/[0.04] p-4">
      <p className="text-[11px] text-text-muted font-body leading-relaxed">
        Your account is created under your organisation or community name. Esporting reviews every organiser before they can create competitions, and your
        application is sent when you confirm your email.
      </p>
      <div>
        <span className={label}>Games you will run</span>
        <div className="grid grid-cols-2 gap-2">
          {ORGANISER_GAMES.map((g) => (
            <label key={g} className="flex items-center gap-2 text-xs text-text-primary">
              <input type="checkbox" name="org_games" value={g} checked={values.games.includes(g)}
                onChange={(e) => onChange({
                  ...values,
                  games: e.target.checked ? [...values.games, g] : values.games.filter((x) => x !== g),
                })} />
              {g}
            </label>
          ))}
        </div>
      </div>
      <div>
        <label htmlFor="org_experience" className={label}>Tournaments you have run (optional)</label>
        <textarea id="org_experience" name="org_experience" rows={2} value={values.experience}
          onChange={(e) => onChange({ ...values, experience: e.target.value })} className={field} />
      </div>
      <div>
        <label htmlFor="org_links" className={label}>Links, Instagram, Discord, YouTube (optional)</label>
        <textarea id="org_links" name="org_links" rows={2} value={values.links}
          onChange={(e) => onChange({ ...values, links: e.target.value })} className={field} />
      </div>
    </div>
  );
}
