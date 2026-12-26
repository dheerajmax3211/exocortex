'use client';

import { sayError } from '@/lib/say-error';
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
          setError(sayError(data.error, 'The page could not be kept. Try again.'));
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
        setError(err?.message || 'The page could not be kept. Try again.');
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
      setBookmarkletHint('Copied. Make a new bookmark and paste this as its address.');
      setTimeout(() => setCopiedBookmarklet(false), 2500);
    } catch {
      setBookmarkletHint('Drag the button to your bookmarks bar.');
    }
  };

  const primaryFocusId =
    result?.createdEntities?.[0] || result?.entities?.[0]?.id || '';
  const focusHref = primaryFocusId ? `/?focus=${encodeURIComponent(primaryFocusId)}` : '/';

  return (
    <section
      data-testid="web-clipper-card"
      className={compact ? 'bg-field border border-ink/20 rounded-2xl p-4 space-y-4' : 'space-y-5'}
    >
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <div className="flex items-center gap-2">
            <h2 className={`${compact ? 'text-xl' : 'text-3xl'} font-serif text-ink`}>
              A web page
            </h2>
          </div>
          <p className="text-sm text-soft mt-1">
            Keep an article or a page you want to remember.
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-3">
        <div>
          <label className="block text-sm text-soft mb-1.5">
            Its address
          </label>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="url"
              required
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://..."
              data-testid="web-clipper-url-input"
              className="flex-1 bg-field border border-ink/20 px-3.5 py-2.5 rounded-xl text-base text-ink placeholder:text-soft focus:outline-none focus:border-accent"
            />
            <button
              type="submit"
              disabled={isClipping || !url.trim()}
              data-testid="web-clipper-submit"
              className="px-5 py-2.5 rounded-xl bg-accent hover:bg-accent text-paper text-base font-medium transition-colors disabled:opacity-50 whitespace-nowrap"
            >
              {isClipping ? 'Keeping it' : 'Keep this page'}
            </button>
          </div>
        </div>

        {compact && !showOptionalFields && (
          <button
            type="button"
            onClick={() => setShowOptionalFields(true)}
            className="text-sm text-accent hover:text-accent transition-colors"
          >
            Add a title or a quote
          </button>
        )}

        <div className={showOptionalFields ? 'grid grid-cols-1 gap-3' : 'hidden'}>
          <div>
            <label className="block text-sm text-soft mb-1">
              Title <span className="text-soft">(if you want your own)</span>
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Taken from the page if you leave it empty"
              data-testid="web-clipper-title-input"
              className="w-full bg-field border border-ink/20 px-3 py-2 rounded-xl text-sm text-ink placeholder:text-soft focus:outline-none focus:border-accent"
            />
          </div>

          <div>
            <label className="block text-sm text-soft mb-1">
              A quote, or why you kept it <span className="text-soft">(optional)</span>
            </label>
            <textarea
              rows={compact ? 2 : 3}
              value={selectedText}
              onChange={(e) => setSelectedText(e.target.value)}
              placeholder=""
              data-testid="web-clipper-text-input"
              className="w-full bg-field border border-ink/20 px-3 py-2 rounded-xl text-sm text-ink placeholder:text-soft focus:outline-none focus:border-accent resize-none"
            />
          </div>
        </div>
      </form>

      {error && (
        <div
          role="alert"
          data-testid="web-clipper-error"
          className="bg-bad/15 border border-bad/30 text-bad px-3.5 py-2.5 rounded-xl text-sm"
        >
          {error}
        </div>
      )}

      {result && (
        <div
          data-testid="web-clipper-result"
          className="bg-good/10 border border-good/25 rounded-xl p-4 space-y-3"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-sm text-good">
                Kept
              </div>
              <h3 className="text-base font-semibold text-ink truncate mt-0.5">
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
              className="shrink-0 text-sm px-3 py-1.5 rounded-lg bg-accent/20 hover:bg-accent/30 text-accent border border-accent/30 transition-colors"
            >
              See it on the map
            </Link>
          </div>

          {result.summary && (
            <p className="text-sm text-ink leading-relaxed">
              {result.summary}
            </p>
          )}

          {result.entities.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {result.entities.map((ent) => (
                <span
                  key={ent.id}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-sm bg-ink/5 border border-ink/20 text-ink"
                >
                  <span className="text-accent text-sm">{ent.type}</span>
                  <span>{ent.name}</span>
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 1-Click Keep pages from anywhere */}
      <div className="border-t border-ink/20 pt-4 space-y-2.5">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div>
            <div className="text-sm text-ink">
              Keep pages from anywhere
            </div>
            <p className="text-sm text-soft mt-0.5">
              Drag this button to your bookmarks bar, then press it on any page.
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
                  'Drag this to your bookmarks bar, or press Copy it.'
                );
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-accent hover:bg-accent text-paper text-sm border border-accent/40 cursor-grab active:cursor-grabbing transition-colors select-none"
            >
              Keep in Exocortex
            </a>

            <button
              type="button"
              onClick={handleCopyBookmarklet}
              data-testid="web-clipper-copy-bookmarklet"
              className="px-3 py-1.5 rounded-xl bg-ink/5 hover:bg-ink/10 text-ink text-sm border border-ink/20 transition-colors"
            >
              {copiedBookmarklet ? 'Copied' : 'Copy it'}
            </button>
          </div>
        </div>

        {bookmarkletHint && (
          <p className="text-sm text-accent">
            {bookmarkletHint}
          </p>
        )}
      </div>
    </section>
  );
}
