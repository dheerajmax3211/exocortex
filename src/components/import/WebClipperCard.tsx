'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import Link from 'next/link';

export interface WebClipperEntity {
  id: string;
  name: string;
  type: string;
}

export interface WebClipperResult {
  success: boolean;
  entry_id: string;
  url: string;
  title: string;
  summary: string;
  entities: WebClipperEntity[];
  createdEntities: string[];
  message?: string;
}

export interface WebClipperCardProps {
  initialUrl?: string;
  initialTitle?: string;
  initialSelectedText?: string;
  autoClip?: boolean;
  onClipSuccess?: (result: {
    entry_id: string;
    url: string;
    title: string;
    summary: string;
    entities?: Array<{ id: string; name: string; type: string }>;
    createdEntities: string[];
  }) => void;
  onViewInBrain?: (entityId: string) => void;
  compact?: boolean;
}

function buildBookmarkletCode(origin: string): string {
  return `javascript:(function(){var u=location.href,t=document.title,s=(window.getSelection?window.getSelection().toString():'').slice(0,2000),o=${JSON.stringify(origin)};window.open(o+'/import?clipUrl='+encodeURIComponent(u)+'&clipTitle='+encodeURIComponent(t)+'&clipText='+encodeURIComponent(s)+'&autoClip=1','vb_clipper','width=560,height=720,noopener');})();`;
}

export default function WebClipperCard({
  initialUrl = '',
  initialTitle = '',
  initialSelectedText = '',
  autoClip = false,
  onClipSuccess,
  onViewInBrain,
  compact = false,
}: WebClipperCardProps) {
  const [url, setUrl] = useState(initialUrl);
  const [title, setTitle] = useState(initialTitle);
  const [selectedText, setSelectedText] = useState(initialSelectedText);
  const [showOptionalFields, setShowOptionalFields] = useState(
    Boolean(!compact || initialTitle || initialSelectedText)
  );
  const [isClipping, setIsClipping] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<WebClipperResult | null>(null);
  const [bookmarkletCode, setBookmarkletCode] = useState('');
  const [copiedBookmarklet, setCopiedBookmarklet] = useState(false);
  const [bookmarkletHint, setBookmarkletHint] = useState<string | null>(null);

  const bookmarkletRef = useRef<HTMLAnchorElement | null>(null);
  const hasAutoClippedRef = useRef(false);
  const onClipSuccessRef = useRef(onClipSuccess);

  useEffect(() => {
    onClipSuccessRef.current = onClipSuccess;
  }, [onClipSuccess]);

  // Sync controlled initial props when populated asynchronously (e.g. from URL query params)
  useEffect(() => {
    if (initialUrl) setUrl(initialUrl);
  }, [initialUrl]);

  useEffect(() => {
    if (initialTitle) {
      setTitle(initialTitle);
      setShowOptionalFields(true);
    }
  }, [initialTitle]);

  useEffect(() => {
    if (initialSelectedText) {
      setSelectedText(initialSelectedText);
      setShowOptionalFields(true);
    }
  }, [initialSelectedText]);

  // Assign javascript: href imperatively to avoid React 19 JSX javascript: URL warnings
  useEffect(() => {
    const origin = window.location.origin;
    const code = buildBookmarkletCode(origin);
    setBookmarkletCode(code);
    if (bookmarkletRef.current) {
      bookmarkletRef.current.setAttribute('href', code);
    }
  }, []);

  const executeClip = useCallback(
    async (targetUrl: string, targetTitle: string, targetText: string) => {
      const cleanUrl = targetUrl.trim();
      if (!cleanUrl) {
        setError('Please enter a valid http(s) URL.');
        return;
      }

      setIsClipping(true);
      setError(null);

      try {
        const res = await fetch('/api/clip', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            url: cleanUrl,
            ...(targetTitle.trim() ? { title: targetTitle.trim() } : {}),
            ...(targetText.trim() ? { selectedText: targetText.trim() } : {}),
          }),
        });

        const data = await res.json();
        if (!res.ok || !data.success) {
          setError(data.error || 'Failed to clip URL into your brain.');
          return;
        }

        const clipped: WebClipperResult = {
          success: true,
          entry_id: data.entry_id,
          url: data.url || cleanUrl,
          title: data.title || targetTitle || cleanUrl,
          summary: data.summary || '',
          entities: Array.isArray(data.entities) ? data.entities : [],
          createdEntities: Array.isArray(data.createdEntities) ? data.createdEntities : [],
          message: data.message,
        };

        setResult(clipped);
        onClipSuccessRef.current?.({
          entry_id: clipped.entry_id,
          url: clipped.url,
          title: clipped.title,
          summary: clipped.summary,
          entities: data.entities || [],
          createdEntities: clipped.createdEntities,
        });
      } catch (err: any) {
        setError(err?.message || 'Network error while clipping URL.');
      } finally {
        setIsClipping(false);
      }
    },
    []
  );

  // One-shot auto-clip guard for bookmarklet popups (safe under React 19 StrictMode)
  useEffect(() => {
    if (!autoClip || !initialUrl.trim() || hasAutoClippedRef.current) return;
    hasAutoClippedRef.current = true;
    void executeClip(initialUrl, initialTitle, initialSelectedText);
  }, [autoClip, initialUrl, initialTitle, initialSelectedText, executeClip]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void executeClip(url, title, selectedText);
  };

  const handleCopyBookmarklet = async () => {
    const code = bookmarkletCode || buildBookmarkletCode(window.location.origin);
    try {
      await navigator.clipboard.writeText(code);
      setCopiedBookmarklet(true);
      setBookmarkletHint('Bookmarklet copied! Create a new bookmark and paste this as its URL.');
      setTimeout(() => setCopiedBookmarklet(false), 2500);
    } catch {
      setBookmarkletHint('Drag the "+ Clip to Exocortex" button directly to your bookmarks bar.');
    }
  };

  const primaryFocusId =
    result?.createdEntities?.[0] || result?.entities?.[0]?.id || '';
  const focusHref = primaryFocusId ? `/?focus=${encodeURIComponent(primaryFocusId)}` : '/';

  return (
    <section
      data-testid="web-clipper-card"
      className={`bg-[#12121c] border border-white/10 rounded-2xl shadow-xl ${
        compact ? 'p-4 space-y-4' : 'p-6 space-y-5'
      }`}
    >
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-block w-2 h-2 rounded-full bg-cyan-400 shadow-[0_0_8px_rgba(34,211,238,0.8)]" />
            <h2 className={`${compact ? 'text-lg' : 'text-xl'} font-serif font-bold text-white`}>
              Web Clipper &amp; Bookmarklet
            </h2>
          </div>
          <p className="text-xs text-white/55 mt-1">
            Paste any article, repo, or reference URL to extract entities, summary, and links into your 3D brain.
          </p>
        </div>

        <span className="text-[11px] font-mono text-cyan-300 bg-cyan-500/10 px-2.5 py-0.5 rounded border border-cyan-500/20">
          1-Click Capture
        </span>
      </div>

      <form onSubmit={handleSubmit} className="space-y-3">
        <div>
          <label className="block text-[11px] font-mono uppercase text-white/60 mb-1.5">
            Page URL
          </label>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="url"
              required
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://..."
              data-testid="web-clipper-url-input"
              className="flex-1 bg-white/5 border border-white/10 px-3.5 py-2.5 rounded-xl text-sm text-white placeholder-white/30 focus:outline-none focus:border-cyan-400"
            />
            <button
              type="submit"
              disabled={isClipping || !url.trim()}
              data-testid="web-clipper-submit"
              className="px-5 py-2.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-sm font-medium transition-colors disabled:opacity-50 whitespace-nowrap"
            >
              {isClipping ? 'Clipping...' : 'Clip to Brain'}
            </button>
          </div>
        </div>

        {compact && !showOptionalFields && (
          <button
            type="button"
            onClick={() => setShowOptionalFields(true)}
            className="text-[11px] font-mono text-cyan-300/80 hover:text-cyan-200 transition-colors"
          >
            + Add optional title or quote
          </button>
        )}

        <div className={showOptionalFields ? 'grid grid-cols-1 gap-3' : 'hidden'}>
          <div>
            <label className="block text-[11px] font-mono uppercase text-white/55 mb-1">
              Title <span className="text-white/35">(optional override)</span>
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Auto-detected from page metadata if blank"
              data-testid="web-clipper-title-input"
              className="w-full bg-white/5 border border-white/10 px-3 py-2 rounded-xl text-xs text-white placeholder-white/30 focus:outline-none focus:border-cyan-400"
            />
          </div>

          <div>
            <label className="block text-[11px] font-mono uppercase text-white/55 mb-1">
              Selected Quote / Notes <span className="text-white/35">(optional)</span>
            </label>
            <textarea
              rows={compact ? 2 : 3}
              value={selectedText}
              onChange={(e) => setSelectedText(e.target.value)}
              placeholder="Highlighted snippet or personal takeaway..."
              data-testid="web-clipper-text-input"
              className="w-full bg-white/5 border border-white/10 px-3 py-2 rounded-xl text-xs text-white placeholder-white/30 focus:outline-none focus:border-cyan-400 resize-none"
            />
          </div>
        </div>
      </form>

      {error && (
        <div
          role="alert"
          data-testid="web-clipper-error"
          className="bg-rose-500/15 border border-rose-500/30 text-rose-200 px-3.5 py-2.5 rounded-xl text-xs font-mono"
        >
          {error}
        </div>
      )}

      {result && (
        <div
          data-testid="web-clipper-result"
          className="bg-emerald-500/10 border border-emerald-500/25 rounded-xl p-4 space-y-3"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[11px] font-mono uppercase text-emerald-300">
                Clipped to Memory
              </div>
              <h3 className="text-sm font-semibold text-white truncate mt-0.5">
                {result.title}
              </h3>
            </div>
            <Link
              href={focusHref}
              data-testid="web-clipper-view-brain"
              onClick={
                onViewInBrain && primaryFocusId
                  ? (e) => {
                      e.preventDefault();
                      onViewInBrain(primaryFocusId);
                    }
                  : undefined
              }
              className="shrink-0 text-xs font-mono px-3 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-200 border border-cyan-400/30 transition-colors"
            >
              View in 3D Brain &rarr;
            </Link>
          </div>

          {result.summary && (
            <p className="text-xs text-white/75 leading-relaxed">
              {result.summary}
            </p>
          )}

          {result.entities.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {result.entities.map((ent) => (
                <span
                  key={ent.id}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-mono bg-white/5 border border-white/10 text-white/85"
                >
                  <span className="text-cyan-300/80 uppercase text-[10px]">{ent.type}</span>
                  <span>{ent.name}</span>
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 1-Click Browser Bookmarklet */}
      <div className="border-t border-white/10 pt-4 space-y-2.5">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div>
            <div className="text-xs font-mono uppercase text-white/70">
              Browser Bookmarklet
            </div>
            <p className="text-[11px] text-white/45 mt-0.5">
              Drag this button to your bookmarks bar to clip any webpage in 1 click.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <a
              ref={bookmarkletRef}
              href="#bookmarklet"
              draggable={true}
              data-testid="web-clipper-bookmarklet"
              onClick={(e) => {
                e.preventDefault();
                setBookmarkletHint(
                  'Drag "+ Clip to Exocortex" to your browser bookmarks bar, or click Copy Bookmarklet.'
                );
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-indigo-600/80 hover:bg-indigo-500 text-white text-xs font-mono border border-indigo-400/40 shadow-[0_0_15px_rgba(99,102,241,0.3)] cursor-grab active:cursor-grabbing transition-colors select-none"
            >
              + Clip to Exocortex
            </a>

            <button
              type="button"
              onClick={handleCopyBookmarklet}
              data-testid="web-clipper-copy-bookmarklet"
              className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-white/80 text-xs font-mono border border-white/10 transition-colors"
            >
              {copiedBookmarklet ? 'Copied!' : 'Copy Bookmarklet'}
            </button>
          </div>
        </div>

        {bookmarkletHint && (
          <p className="text-[11px] font-mono text-cyan-300/80">
            {bookmarkletHint}
          </p>
        )}
      </div>
    </section>
  );
}
