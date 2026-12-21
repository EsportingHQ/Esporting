'use client';

import { useEffect, useState } from 'react';
import { Share2, X } from 'lucide-react';

// Builds the match graphic, shows it, then shares it (phone share sheet) or saves it as an image.
// The image is made first and shared on a second tap, because phones only allow sharing right after a tap.
export function ShareMatch({ matchId }: { matchId: string }) {
  const [open, setOpen] = useState(false);
  const [format, setFormat] = useState<'square' | 'story'>('square');
  const [blob, setBlob] = useState<Blob | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [canShareFile, setCanShareFile] = useState(false);

  async function make(f: 'square' | 'story') {
    setFormat(f);
    setBusy(true);
    setError(null);
    setBlob(null);
    setPreview(null);
    try {
      const res = await fetch(`/api/share/match/${matchId}?format=${f}`, { cache: 'no-store' });
      if (!res.ok) {
        let detail = '';
        try {
          detail = ((await res.json()) as { error?: string }).error ?? '';
        } catch {}
        throw new Error(detail || `Image failed (${res.status})`);
      }
      const b = await res.blob();
      if (!b.type.startsWith('image/')) throw new Error('The server did not return an image');
      setBlob(b);
      setPreview(URL.createObjectURL(b));
      const file = new File([b], 'match.png', { type: 'image/png' });
      const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
      setCanShareFile(!!nav.canShare?.({ files: [file] }));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);

  function download() {
    if (!blob || !preview) return;
    const a = document.createElement('a');
    a.href = preview;
    a.download = `esportinghq-match-${format}.png`;
    a.click();
  }

  async function share() {
    if (!blob) return;
    try {
      const file = new File([blob], `esportinghq-match-${format}.png`, { type: 'image/png' });
      await navigator.share({ files: [file], text: 'Live on EsportingHQ', url: window.location.href });
    } catch (e) {
      if ((e as Error).name !== 'AbortError') download(); // sharing not allowed here: save the image instead
    }
  }

  function close() {
    setOpen(false);
    setBlob(null);
    setPreview(null);
    setError(null);
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setOpen(true);
          void make('square');
        }}
        className="flex items-center gap-1.5 bg-bg-void px-2 py-1 rounded border border-border-line text-text-muted hover:text-text-primary cursor-pointer"
      >
        <Share2 className="w-3 h-3" />
        <span className="uppercase">Share</span>
      </button>

      {open && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-4" onClick={close}>
          <div className="w-full max-w-md max-h-[92vh] overflow-y-auto rounded-xl border border-border-line bg-bg-surface p-4 space-y-3" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-sm uppercase tracking-wider text-text-primary">Share this match</h3>
              <button onClick={close} aria-label="Close" className="text-text-muted hover:text-text-primary cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex gap-2 text-[11px] font-display font-bold uppercase tracking-wider">
              {(['square', 'story'] as const).map((f) => (
                <button
                  key={f}
                  disabled={busy}
                  onClick={() => make(f)}
                  className={`px-3 py-1.5 rounded border cursor-pointer ${format === f ? 'bg-accent-readout text-bg-void border-accent-readout' : 'border-border-strong text-text-primary'}`}
                >
                  {f === 'square' ? 'Square post' : 'Story 9:16'}
                </button>
              ))}
            </div>
            <div className="rounded border border-border-line bg-bg-void min-h-40 flex items-center justify-center overflow-hidden">
              {busy && <p className="text-xs text-text-muted py-12">Creating image…</p>}
              {!busy && error && (
                <div className="p-4 text-center space-y-2">
                  <p className="text-xs text-state-loss">Could not create the image: {error}</p>
                  <button onClick={() => make(format)} className="text-xs underline text-accent-readout cursor-pointer">
                    Try again
                  </button>
                </div>
              )}
              {!busy && preview && (
                // eslint-disable-next-line @next/next/no-img-element
                <img loading="lazy" decoding="async" src={preview} alt="Match graphic preview" className="w-full h-auto max-h-[60vh] object-contain" />
              )}
            </div>
            {preview && !busy && (
              <div className="flex gap-2">
                {canShareFile && (
                  <button onClick={share} className="flex-1 bg-accent-readout text-bg-void font-display font-black text-xs uppercase tracking-wider px-4 py-2.5 rounded cursor-pointer">
                    Share
                  </button>
                )}
                <button onClick={download} className="flex-1 border border-border-strong text-text-primary font-display font-black text-xs uppercase tracking-wider px-4 py-2.5 rounded cursor-pointer">
                  Download image
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
