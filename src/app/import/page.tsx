'use client';

import { sayError } from '@/lib/say-error';
import React, { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import ToolPage from '@/components/calm/ToolPage';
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
        alert(sayError(data.error, 'The calendar could not be read.'));
      }
    } catch (err) {
      console.error(err);
      alert('The calendar could not be read.');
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
      alert('The list could not be checked. Try again.');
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
        alert(data.message || `${data.count} are kept.`);
        router.push('/');
      } else {
        alert(sayError(data.error, 'They were not kept. Try again.'));
      }
    } catch (e) {
      console.error(e);
      alert('They were not kept. Try again.');
    } finally {
      setIsCommitting(false);
    }
  };

  return (
    <ToolPage title="Notes, lists and web pages" about="Bring in things you have already written down somewhere else.">
      <div className="space-y-12">
        <WebClipperCard
          initialUrl={clipParams.initialUrl}
          initialTitle={clipParams.initialTitle}
          initialSelectedText={clipParams.initialSelectedText}
          autoClip={clipParams.autoClip}
        />

        <div className="space-y-6">
          <div className="flex items-center justify-between gap-4 flex-wrap">
            <div>
              <h2 className="font-serif text-3xl">Files and lists</h2>
              <p className="text-sm text-soft mt-1">
                {mode === 'list'
                  ? 'Films you have seen, books you have read, places you have eaten.'
                  : mode === 'markdown'
                    ? 'Notes saved as .md files, from Obsidian or anywhere else.'
                    : 'Events from Google or Apple Calendar, saved as an .ics file.'}
              </p>
            </div>
            <div className="flex bg-paper border border-ink/20 rounded-xl p-1 text-sm">
              <button
                type="button"
                onClick={() => setMode('list')}
                className={`px-3 py-1.5 rounded-lg transition-colors ${mode === 'list' ? 'bg-accent text-paper' : 'text-soft hover:text-ink'}`}
              >
                A list
              </button>
              <button
                type="button"
                onClick={() => setMode('markdown')}
                className={`px-3 py-1.5 rounded-lg transition-colors ${mode === 'markdown' ? 'bg-accent text-paper' : 'text-soft hover:text-ink'}`}
              >
                Notes
              </button>
              <button
                type="button"
                onClick={() => setMode('ics')}
                className={`px-3 py-1.5 rounded-lg transition-colors ${mode === 'ics' ? 'bg-warn text-paper' : 'text-soft hover:text-ink'}`}
              >
                Calendar
              </button>
            </div>
          </div>

          {mode === 'ics' ? (
            <div className="space-y-4">
              <div>
                <label className="block text-sm text-soft mb-2">
                  Your calendar file
                </label>
                <input
                  type="file"
                  accept=".ics"
                  onChange={handleIcsFile}
                  className="w-full bg-field border border-ink/20 p-3 rounded-xl text-sm text-ink file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-sm file:bg-warn/30 file:text-warn hover:file:bg-warn/50 cursor-pointer"
                />
              </div>
              {icsFilename && (
                <div className="bg-field border border-ink/20 p-3 rounded-xl text-sm text-warn">
                  Ready: {icsFilename}
                </div>
              )}
              {icsResult && (
                <div className="bg-good/15 border border-good/30 text-good p-3 rounded-xl text-sm">
                  {icsResult}
                </div>
              )}
              <button
                type="button"
                onClick={handleIcsImport}
                disabled={isCommitting || !icsText.trim()}
                className="w-full bg-warn hover:bg-warn text-paper py-3 rounded-xl font-medium text-base transition-colors disabled:opacity-50"
              >
                {isCommitting ? 'Bringing them in' : 'Bring in the events'}
              </button>
            </div>
          ) : mode === 'markdown' ? (
            <div className="space-y-4">
              <div>
                <label className="block text-sm text-soft mb-2">
                  Your notes
                </label>
                <input
                  type="file"
                  accept=".md"
                  multiple
                  onChange={handleMarkdownFiles}
                  className="w-full bg-field border border-ink/20 p-3 rounded-xl text-sm text-ink file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-sm file:bg-accent/30 file:text-accent hover:file:bg-accent/50 cursor-pointer"
                />
              </div>

              {mdNotes.length > 0 && (
                <div className="bg-field border border-ink/20 p-4 rounded-xl space-y-2">
                  <div className="text-sm text-accent">
                    {mdNotes.length} {mdNotes.length === 1 ? 'note is' : 'notes are'} ready
                  </div>
                  <div className="max-h-36 overflow-y-auto space-y-1 text-sm text-ink">
                    {mdNotes.map((n, i) => (
                      <div key={i} className="truncate">• {n.filename}</div>
                    ))}
                  </div>
                </div>
              )}

              {mdResult && (
                <div
                  role="status"
                  className={`border p-3 rounded-xl text-sm ${mdResult.ok
                    ? 'bg-good/15 border-good/30 text-good'
                    : 'bg-warn/15 border-warn/30 text-warn'}`}
                >
                  {mdResult.text}
                </div>
              )}

              <button
                type="button"
                onClick={handleMarkdownImport}
                disabled={isCommitting || mdNotes.length === 0}
                className="w-full bg-accent hover:bg-accent text-paper py-3 rounded-xl font-medium text-base transition-colors disabled:opacity-50"
              >
                {isCommitting ? `Bringing them in${mdProgress ? ` ${mdProgress}` : ''}` : 'Bring in the notes'}
              </button>
            </div>
          ) : (
            <>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm text-soft mb-2">What is in the list?</label>
              <select 
                className="w-full bg-field border border-ink/20 p-2.5 rounded-xl text-base text-ink focus:outline-none focus:border-accent"
                value={entityType}
                onChange={e => setEntityType(e.target.value)}
              >
                <option value="movie">Films</option>
                <option value="show">TV shows</option>
                <option value="restaurant">Restaurants</option>
                <option value="book">Books</option>
                <option value="dish">Dishes</option>
              </select>
            </div>

            <div>
              <label className="block text-sm text-soft mb-2">Choose a file</label>
              <input 
                type="file" 
                accept=".csv,.txt"
                onChange={handleFileUpload}
                className="w-full bg-field border border-ink/20 p-2 rounded-xl text-sm text-ink file:mr-2 file:py-1 file:px-2 file:rounded-lg file:border-0 file:text-sm file:bg-ink/10 file:text-ink"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm text-soft mb-2">
              Or type them, one on each line. You can add a score out of 10 and a year.
            </label>
            <textarea 
              className="w-full h-44 bg-field border border-ink/20 p-3.5 rounded-xl text-sm text-ink placeholder:text-soft focus:outline-none focus:border-accent resize-none leading-relaxed"
              value={inputText}
              onChange={e => setInputText(e.target.value)}
              placeholder={"Inception | 9 | 2010\nThe Godfather | 10 | 1972\nInterstellar | 9 | 2014"}
            />
          </div>

          <button 
            onClick={handleProcess}
            disabled={loading || !inputText.trim()}
            className="w-full bg-accent hover:bg-accent text-paper py-3 rounded-xl font-medium text-base transition-colors disabled:opacity-50"
          >
            {loading ? 'Checking the list' : 'Check the list'}
          </button>

          {preview && (
            <div className="bg-field border border-ink/20 p-5 rounded-xl space-y-4 animate-in fade-in">
              <div className="flex justify-between items-center border-b border-ink/20 pb-3">
                <h3 className="font-serif text-2xl text-ink">What will be added</h3>
                <span className="text-sm text-soft">{preview.total || (preview.new.length + preview.duplicates.length)} in the list</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="bg-good/10 border border-good/20 p-4 rounded-xl">
                  <div className="flex justify-between items-center mb-2">
                    <span className="text-sm text-good font-semibold">New</span>
                    <span className="text-sm font-bold text-good">{preview.new.length}</span>
                  </div>
                  <div className="max-h-48 overflow-y-auto space-y-1">
                    {preview.new.map((i, idx) => (
                      <div key={idx} className="text-sm text-ink truncate">
                        • {i.normalized_title || i.title} {i.year ? `(${i.year})` : ''} {i.rating_10 ? `${i.rating_10} out of 10` : ''}
                      </div>
                    ))}
                  </div>
                </div>

                <div className="bg-warn/10 border border-warn/20 p-4 rounded-xl">
                  <div className="flex justify-between items-center mb-2">
                    <span className="text-sm text-warn font-semibold">Already here</span>
                    <span className="text-sm font-bold text-warn">{preview.duplicates.length}</span>
                  </div>
                  <div className="max-h-48 overflow-y-auto space-y-1">
                    {preview.duplicates.map((i, idx) => (
                      <div key={idx} className="text-sm text-soft truncate">
                        • {i.normalized_title || i.title}
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <button 
                onClick={handleCommit}
                disabled={isCommitting || preview.new.length === 0}
                className="w-full bg-good hover:bg-good text-paper py-3 rounded-xl font-medium text-base transition-colors disabled:opacity-50"
              >
                {isCommitting ? 'Keeping them' : `Keep ${preview.new.length}`}
              </button>
            </div>
          )}
            </>
          )}
        </div>
      </div>
    </ToolPage>
  );
}
