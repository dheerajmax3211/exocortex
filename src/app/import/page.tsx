'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import Navigation from '@/components/ui/Navigation';
import WebClipperCard from '@/components/import/WebClipperCard';
import Link from 'next/link';
import { importMarkdownNotes } from '@/lib/import-markdown';

export default function ImportPage() {
  const [mode, setMode] = useState<'list' | 'markdown' | 'ics'>('list');
  const [inputText, setInputText] = useState('');
  const [entityType, setEntityType] = useState('movie');
  const [preview, setPreview] = useState<{new: any[], duplicates: any[], total: number} | null>(null);
  const [loading, setLoading] = useState(false);
  const [isCommitting, setIsCommitting] = useState(false);
  const [mdNotes, setMdNotes] = useState<Array<{ filename: string; content: string }>>([]);
  const [mdResult, setMdResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [mdProgress, setMdProgress] = useState<string | null>(null);
  const [icsText, setIcsText] = useState<string>('');
  const [icsFilename, setIcsFilename] = useState<string | null>(null);
  const [icsResult, setIcsResult] = useState<string | null>(null);
  const [clipParams, setClipParams] = useState<{
    initialUrl: string;
    initialTitle: string;
    initialSelectedText: string;
    autoClip: boolean;
  }>({
    initialUrl: '',
    initialTitle: '',
    initialSelectedText: '',
    autoClip: false,
  });
  const hasHandledSearchRef = useRef(false);
  const router = useRouter();

  useEffect(() => {
    if (hasHandledSearchRef.current) return;
    const params = new URLSearchParams(window.location.search);
    const clipUrl = params.get('clipUrl') || '';
    const clipTitle = params.get('clipTitle') || '';
    const clipText = params.get('clipText') || '';
    const autoClip = params.get('autoClip') === '1';

    if (clipUrl || clipTitle || clipText || autoClip) {
      hasHandledSearchRef.current = true;
      setClipParams({
        initialUrl: clipUrl,
        initialTitle: clipTitle,
        initialSelectedText: clipText,
        autoClip,
      });
      window.history.replaceState({}, '', '/import');
    }
  }, []);

  const handleIcsFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIcsFilename(file.name);
    setIcsText(await file.text());
    setIcsResult(null);
  };

  const handleIcsImport = async () => {
    if (!icsText.trim()) return;
    setIsCommitting(true);
    setIcsResult(null);
    try {
      const res = await fetch('/api/import/ics', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ icsText }),
      });
      const data = await res.json();
      if (data.success) {
        setIcsResult(data.message);
      } else {
        alert(data.error || 'Calendar import failed.');
      }
    } catch (err) {
      console.error(err);
      alert('Calendar import failed.');
    } finally {
      setIsCommitting(false);
    }
  };

  const handleMarkdownFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []).filter(f => f.name.toLowerCase().endsWith('.md'));
    if (files.length === 0) return;

    const loaded = await Promise.all(
      files.map(async f => ({
        filename: f.name,
        content: await f.text(),
      }))
    );
    setMdNotes(loaded);
    setMdResult(null);
  };

  const handleMarkdownImport = async () => {
    if (mdNotes.length === 0) return;
    setIsCommitting(true);
    setMdResult(null);
    setMdProgress(null);
    try {
      const result = await importMarkdownNotes(mdNotes, undefined, (done, total) => setMdProgress(`${done} of ${total}`));
      const failed = new Set(result.failedNotes);
      setMdResult({
        ok: failed.size === 0,
        text: failed.size === 0
          ? `Imported ${result.importedNotes} notes and ${result.createdLinks} links.`
          : `Imported ${result.importedNotes} notes. ${failed.size} did not import and are still listed above, so you can try them again.`,
      });
      setMdNotes(mdNotes.filter(n => failed.has(n.filename)));
    } finally {
      setIsCommitting(false);
      setMdProgress(null);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result as string;
      setInputText(content);
    };
    reader.readAsText(file);
  };

  const handleProcess = async () => {
    if (!inputText.trim()) return;
    setLoading(true);
    setPreview(null);

    try {
      const items = inputText.split('\n').map(i => i.trim()).filter(Boolean);
      const res = await fetch('/api/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items, type: entityType, action: 'preview' })
      });
      const data = await res.json();
      setPreview(data);
    } catch (e) {
      console.error('Preview error:', e);
      alert('Failed to preview items.');
    } finally {
      setLoading(false);
    }
  };

  const handleCommit = async () => {
    if (!preview || preview.new.length === 0) return;
    setIsCommitting(true);
    try {
      const res = await fetch('/api/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: preview.new, type: entityType, action: 'commit' })
      });
      const data = await res.json();
      if (data.success) {
        alert(data.message || `Successfully committed ${data.count} items!`);
        router.push('/');
      } else {
        alert(data.error || 'Failed to commit items.');
      }
    } catch (e) {
      console.error(e);
      alert('Commit failed');
    } finally {
      setIsCommitting(false);
    }
  };

  return (
    <main className="min-h-screen bg-[#0a0a0f] text-white p-4 sm:p-6 pb-28">
      <div className="max-w-2xl mx-auto w-full space-y-6">
        <div className="flex items-center justify-between">
          <Link href="/settings" className="text-xs font-mono text-white/60 hover:text-white transition-colors">
            &larr; Back to Settings
          </Link>
          <span className="text-[11px] font-mono text-indigo-400 bg-indigo-500/10 px-2 py-0.5 rounded border border-indigo-500/20">
            Bulk Memory Ingestion
          </span>
        </div>

        <WebClipperCard
          initialUrl={clipParams.initialUrl}
          initialTitle={clipParams.initialTitle}
          initialSelectedText={clipParams.initialSelectedText}
          autoClip={clipParams.autoClip}
        />

        <div className="bg-[#12121c] border border-white/10 p-6 rounded-2xl shadow-xl space-y-6">
          <div className="flex items-center justify-between gap-4 flex-wrap">
            <div>
              <h1 className="text-2xl font-serif font-bold text-white">Bulk Import</h1>
              <p className="text-xs text-white/50 mt-1">
                {mode === 'list'
                  ? 'Paste a list of movies, restaurants, or books to ingest them into your consumed memory set.'
                  : mode === 'markdown'
                    ? 'Import Obsidian or Markdown (.md) notes with [[wikilinks]], #tags, and YAML frontmatter.'
                    : 'Import Google or Apple Calendar (.ics) events onto your 4D timeline and brain.'}
              </p>
            </div>
            <div className="flex bg-black/40 border border-white/10 rounded-xl p-1 text-xs font-mono">
              <button
                type="button"
                onClick={() => setMode('list')}
                className={`px-3 py-1.5 rounded-lg transition-colors ${mode === 'list' ? 'bg-indigo-600 text-white' : 'text-white/60 hover:text-white'}`}
              >
                Lists / CSV
              </button>
              <button
                type="button"
                onClick={() => setMode('markdown')}
                className={`px-3 py-1.5 rounded-lg transition-colors ${mode === 'markdown' ? 'bg-cyan-600 text-white' : 'text-white/60 hover:text-white'}`}
              >
                Obsidian / .md Vault
              </button>
              <button
                type="button"
                onClick={() => setMode('ics')}
                className={`px-3 py-1.5 rounded-lg transition-colors ${mode === 'ics' ? 'bg-amber-600 text-white' : 'text-white/60 hover:text-white'}`}
              >
                Calendar (.ics)
              </button>
            </div>
          </div>

          {mode === 'ics' ? (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-mono uppercase text-white/60 mb-2">
                  Select Calendar Export (.ics)
                </label>
                <input
                  type="file"
                  accept=".ics"
                  onChange={handleIcsFile}
                  className="w-full bg-white/5 border border-white/10 p-3 rounded-xl text-xs text-white/70 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:bg-amber-600/30 file:text-amber-200 hover:file:bg-amber-600/50 cursor-pointer"
                />
              </div>
              {icsFilename && (
                <div className="bg-white/5 border border-white/10 p-3 rounded-xl text-xs font-mono text-amber-300">
                  Ready to import: {icsFilename}
                </div>
              )}
              {icsResult && (
                <div className="bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 p-3 rounded-xl text-xs font-mono">
                  {icsResult}
                </div>
              )}
              <button
                type="button"
                onClick={handleIcsImport}
                disabled={isCommitting || !icsText.trim()}
                className="w-full bg-amber-600 hover:bg-amber-500 text-white py-3 rounded-xl font-medium text-sm transition-colors disabled:opacity-50"
              >
                {isCommitting ? 'Importing Calendar Events...' : 'Import Calendar Events to 4D Brain'}
              </button>
            </div>
          ) : mode === 'markdown' ? (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-mono uppercase text-white/60 mb-2">
                  Select Markdown (.md) Notes
                </label>
                <input
                  type="file"
                  accept=".md"
                  multiple
                  onChange={handleMarkdownFiles}
                  className="w-full bg-white/5 border border-white/10 p-3 rounded-xl text-xs text-white/70 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:bg-cyan-600/30 file:text-cyan-200 hover:file:bg-cyan-600/50 cursor-pointer"
                />
              </div>

              {mdNotes.length > 0 && (
                <div className="bg-white/5 border border-white/10 p-4 rounded-xl space-y-2">
                  <div className="text-xs font-mono text-cyan-300">
                    {mdNotes.length} Markdown file{mdNotes.length === 1 ? '' : 's'} ready to import:
                  </div>
                  <div className="max-h-36 overflow-y-auto space-y-1 text-xs font-mono text-white/70">
                    {mdNotes.map((n, i) => (
                      <div key={i} className="truncate">• {n.filename}</div>
                    ))}
                  </div>
                </div>
              )}

              {mdResult && (
                <div
                  role="status"
                  className={`border p-3 rounded-xl text-xs font-mono ${mdResult.ok
                    ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                    : 'bg-amber-500/15 border-amber-500/30 text-amber-300'}`}
                >
                  {mdResult.text}
                </div>
              )}

              <button
                type="button"
                onClick={handleMarkdownImport}
                disabled={isCommitting || mdNotes.length === 0}
                className="w-full bg-cyan-600 hover:bg-cyan-500 text-white py-3 rounded-xl font-medium text-sm transition-colors disabled:opacity-50"
              >
                {isCommitting ? `Importing${mdProgress ? ` ${mdProgress}` : ''}...` : `Import ${mdNotes.length} Notes & [[Wikilinks]]`}
              </button>
            </div>
          ) : (
            <>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-mono uppercase text-white/60 mb-2">Category Type</label>
              <select 
                className="w-full bg-white/5 border border-white/10 p-2.5 rounded-xl text-sm text-white focus:outline-none focus:border-indigo-500"
                value={entityType}
                onChange={e => setEntityType(e.target.value)}
              >
                <option value="movie">Movies</option>
                <option value="show">TV Shows</option>
                <option value="restaurant">Restaurants</option>
                <option value="book">Books</option>
                <option value="dish">Dishes</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-mono uppercase text-white/60 mb-2">Upload CSV / Text</label>
              <input 
                type="file" 
                accept=".csv,.txt"
                onChange={handleFileUpload}
                className="w-full bg-white/5 border border-white/10 p-2 rounded-xl text-xs text-white/70 file:mr-2 file:py-1 file:px-2 file:rounded-lg file:border-0 file:text-xs file:bg-white/10 file:text-white"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-mono uppercase text-white/60 mb-2">
              Paste Items (one per line, optional: <code className="text-indigo-400">Title | Rating /10 | Year</code>)
            </label>
            <textarea 
              className="w-full h-44 bg-white/5 border border-white/10 p-3.5 rounded-xl font-mono text-xs text-white placeholder-white/30 focus:outline-none focus:border-indigo-500 resize-none leading-relaxed"
              value={inputText}
              onChange={e => setInputText(e.target.value)}
              placeholder={"Inception | 9 | 2010\nThe Godfather | 10 | 1972\nInterstellar | 9 | 2014"}
            />
          </div>

          <button 
            onClick={handleProcess}
            disabled={loading || !inputText.trim()}
            className="w-full bg-indigo-600 hover:bg-indigo-500 text-white py-3 rounded-xl font-medium text-sm transition-colors disabled:opacity-50"
          >
            {loading ? 'Normalizing & Checking for Duplicates...' : 'Preview Import & Deduplicate'}
          </button>

          {preview && (
            <div className="bg-white/5 border border-white/10 p-5 rounded-xl space-y-4 animate-in fade-in">
              <div className="flex justify-between items-center border-b border-white/10 pb-3">
                <h3 className="font-serif font-bold text-lg text-white">Import Diff Summary</h3>
                <span className="text-xs font-mono text-white/50">{preview.total || (preview.new.length + preview.duplicates.length)} parsed</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="bg-emerald-500/10 border border-emerald-500/20 p-4 rounded-xl">
                  <div className="flex justify-between items-center mb-2">
                    <span className="text-xs font-mono uppercase text-emerald-400 font-semibold">New to Add</span>
                    <span className="text-xs font-bold text-emerald-400">{preview.new.length}</span>
                  </div>
                  <div className="max-h-48 overflow-y-auto space-y-1">
                    {preview.new.map((i, idx) => (
                      <div key={idx} className="text-xs text-white/80 font-mono truncate">
                        • {i.normalized_title || i.title} {i.year ? `(${i.year})` : ''} {i.rating_10 ? `[★ ${i.rating_10}/10]` : ''}
                      </div>
                    ))}
                  </div>
                </div>

                <div className="bg-amber-500/10 border border-amber-500/20 p-4 rounded-xl">
                  <div className="flex justify-between items-center mb-2">
                    <span className="text-xs font-mono uppercase text-amber-400 font-semibold">Already in Brain</span>
                    <span className="text-xs font-bold text-amber-400">{preview.duplicates.length}</span>
                  </div>
                  <div className="max-h-48 overflow-y-auto space-y-1">
                    {preview.duplicates.map((i, idx) => (
                      <div key={idx} className="text-xs text-white/60 font-mono truncate">
                        • {i.normalized_title || i.title}
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <button 
                onClick={handleCommit}
                disabled={isCommitting || preview.new.length === 0}
                className="w-full bg-emerald-600 hover:bg-emerald-500 text-white py-3 rounded-xl font-medium text-sm transition-colors disabled:opacity-50"
              >
                {isCommitting ? 'Committing to Brain...' : `Commit ${preview.new.length} New Entities to Memory`}
              </button>
            </div>
          )}
            </>
          )}
        </div>
      </div>

      <Navigation />
    </main>
  );
}
