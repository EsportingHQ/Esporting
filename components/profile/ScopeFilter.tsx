'use client';

import type { MatchScope } from '@/lib/profile-form';

const OPTIONS: { id: MatchScope; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'competitions', label: 'Competitions' },
  { id: 'friendlies', label: 'Friendlies' },
];

// Switches a team or player page between tournament matches and friendlies.
export default function ScopeFilter({ value, onChange }: { value: MatchScope; onChange: (v: MatchScope) => void }) {
  return (
    <div role="tablist" aria-label="Match type" className="inline-flex rounded border border-border-line bg-bg-surface p-0.5">
      {OPTIONS.map((o) => (
        <button
          key={o.id}
          role="tab"
          aria-selected={value === o.id}
          onClick={() => onChange(o.id)}
          className={`px-3 py-1.5 rounded text-[11px] font-display font-bold uppercase tracking-wider transition-colors cursor-pointer ${
            value === o.id ? 'bg-accent-readout text-bg-void' : 'text-text-muted hover:text-text-primary'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
