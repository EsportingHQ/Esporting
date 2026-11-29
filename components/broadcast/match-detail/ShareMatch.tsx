'use client';

import { useState } from 'react';
import { Share2 } from 'lucide-react';

// Builds the match graphic and shares it (phone share sheet) or saves it as an image.
export function ShareMatch({ matchId }: { matchId: string }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  async function go(format: 'square' | 'story') {
    setBusy(format);
    setNote(null);
    try {
      const res = await fetch(`/api/share/match/${matchId}?format=${format}`, { cache: 'no-store' });
      if (!res.ok) throw new Error('failed');
      const blob = await res.blob();
      const file = new File([blob], `esportinghq-match-${format}.png`, { type: 'image/png' });
      const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
      if (nav.canShare?.({ files: [file] })) {
        await nav.share({ files: [file], text: 'Live on EsportingHQ', url: window.location.href });
      } else {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = file.name;
        a.click();
        URL.revokeObjectURL(a.href);
      }
      setOpen(false);
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setNote('Could not create the image. Try again.');
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-1.5 bg-bg-void px-2 py-1 rounded border border-border-line text-text-muted hover:text-text-primary cursor-pointer"
        aria-expanded={open}
      >
        <Share2 className="w-3 h-3" />
        <span className="uppercase">Share</span>
      </button>
      {open && (
        <div className="absolute right-0 top-full mt-2 w-48 rounded-lg border border-border-line bg-bg-surface shadow-xl z-50 p-1 text-xs">
          <button disabled={!!busy} onClick={() => go('square')} className="w-full text-left px-3 py-2 rounded hover:bg-bg-elevated text-text-primary cursor-pointer disabled:opacity-50">
            {busy === 'square' ? 'Creating…' : 'Square (feed post)'}
          </button>
          <button disabled={!!busy} onClick={() => go('story')} className="w-full text-left px-3 py-2 rounded hover:bg-bg-elevated text-text-primary cursor-pointer disabled:opacity-50">
            {busy === 'story' ? 'Creating…' : 'Story (9:16)'}
          </button>
          {note && <p className="px-3 py-1 text-state-loss">{note}</p>}
        </div>
      )}
    </div>
  );
}
