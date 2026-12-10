'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';

export interface BrainDropzoneProps {
  onIngestStart?: () => void;
  onIngestComplete?: (result: {
    createdEntities: string[];
    summary: string;
  }) => void;
  disabled?: boolean;
}

type ToastState = {
  type: 'loading' | 'success' | 'error';
  message: string;
} | null;

const SUPPORTED_EXTENSIONS = new Set(['.md', '.ics', '.txt', '.csv']);
const MAX_TEXT_CHARS = 15000;
const TOAST_AUTO_DISMISS_MS = 4500;

function getFileExtension(filename: string): string {
  const dotIdx = filename.lastIndexOf('.');
  return dotIdx >= 0 ? filename.slice(dotIdx).toLowerCase() : '';
}

function isFileDragEvent(e: DragEvent): boolean {
  const types = e.dataTransfer?.types;
  if (!types) return false;
  if (typeof types.includes === 'function') {
    return types.includes('Files');
  }
  return Array.from(types).includes('Files');
}

export default function BrainDropzone({
  onIngestStart,
  onIngestComplete,
  disabled = false,
}: BrainDropzoneProps) {
  const [isDragging, setIsDragging] = useState(false);
  const [isIngesting, setIsIngesting] = useState(false);
  const [toast, setToast] = useState<ToastState>(null);

  const dragDepthRef = useRef(0);
  const disabledRef = useRef(disabled);
  const isIngestingRef = useRef(isIngesting);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onIngestStartRef = useRef(onIngestStart);
  const onIngestCompleteRef = useRef(onIngestComplete);

  useEffect(() => {
    disabledRef.current = disabled;
    if (disabled) {
      dragDepthRef.current = 0;
      setIsDragging(false);
    }
  }, [disabled]);

  useEffect(() => {
    isIngestingRef.current = isIngesting;
  }, [isIngesting]);

  useEffect(() => {
    onIngestStartRef.current = onIngestStart;
  }, [onIngestStart]);

  useEffect(() => {
    onIngestCompleteRef.current = onIngestComplete;
  }, [onIngestComplete]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const showToast = useCallback(
    (type: 'loading' | 'success' | 'error', message: string, autoDismiss = true) => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
        toastTimerRef.current = null;
      }
      setToast({ type, message });
      if (autoDismiss) {
        toastTimerRef.current = setTimeout(() => {
          setToast(null);
          toastTimerRef.current = null;
        }, TOAST_AUTO_DISMISS_MS);
      }
    },
    []
  );

  const processDroppedFiles = useCallback(
    async (files: File[]) => {
      if (files.length === 0 || disabledRef.current || isIngestingRef.current) {
        return;
      }

      const mdFiles: File[] = [];
      const icsFiles: File[] = [];
      const textFiles: File[] = [];
      const unsupportedFiles: File[] = [];

      for (const file of files) {
        const ext = getFileExtension(file.name);
        if (!SUPPORTED_EXTENSIONS.has(ext)) {
          unsupportedFiles.push(file);
        } else if (ext === '.md') {
          mdFiles.push(file);
        } else if (ext === '.ics') {
          icsFiles.push(file);
        } else {
          textFiles.push(file);
        }
      }

      const supportedFiles = [...mdFiles, ...icsFiles, ...textFiles];
      if (supportedFiles.length === 0) {
        if (unsupportedFiles.length > 0) {
          showToast(
            'error',
            'Unsupported file type. Drop .md, .ics, .txt, or .csv files.'
          );
        }
        return;
      }

      isIngestingRef.current = true;
      setIsIngesting(true);
      onIngestStartRef.current?.();

      const loadingLabel =
        supportedFiles.length === 1
          ? `Ingesting ${supportedFiles[0].name}...`
          : `Ingesting ${supportedFiles.length} files...`;
      showToast('loading', loadingLabel, false);

      const collectedEntityIds: string[] = [];
      const errors: string[] = [];
      let importedFileCount = 0;

      try {
        // 1. Markdown files (batch up to 50)
        if (mdFiles.length > 0) {
          const loadedNotes = await Promise.all(
            mdFiles.slice(0, 50).map(async (f) => ({
              filename: f.name,
              content: await f.text(),
            }))
          );
          const nonEmptyNotes = loadedNotes.filter((n) => n.content.trim().length > 0);

          if (nonEmptyNotes.length === 0) {
            errors.push('Markdown file is empty.');
          } else {
            try {
              const res = await fetch('/api/import/markdown', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ notes: nonEmptyNotes }),
              });
              const data = await res.json().catch(() => ({}));
              if (!res.ok || !data?.success) {
                errors.push(data?.error || 'Markdown import failed.');
              } else {
                const count =
                  typeof data.importedNotes === 'number' && data.importedNotes > 0
                    ? data.importedNotes
                    : nonEmptyNotes.length;
                importedFileCount += count;
                if (Array.isArray(data.createdEntities)) {
                  collectedEntityIds.push(...data.createdEntities);
                }
              }
            } catch (err) {
              errors.push(
                err instanceof Error ? err.message : 'Markdown import request failed.'
              );
            }
          }
        }

        // 2. ICS calendar files (per file)
        for (const f of icsFiles) {
          const icsText = await f.text();
          if (!icsText.trim()) {
            errors.push(`${f.name} is empty.`);
            continue;
          }
          try {
            const res = await fetch('/api/import/ics', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ icsText }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data?.success) {
              errors.push(data?.error || `Failed to import ${f.name}.`);
            } else {
              importedFileCount += 1;
              if (Array.isArray(data.createdEntities)) {
                collectedEntityIds.push(...data.createdEntities);
              }
            }
          } catch (err) {
            errors.push(
              err instanceof Error ? err.message : `Failed to import ${f.name}.`
            );
          }
        }

        // 3. TXT & CSV files (per file via sync /api/ingest + /api/ingest/commit)
        for (const f of textFiles) {
          const ext = getFileExtension(f.name);
          const raw = (await f.text()).trim();
          if (!raw) {
            errors.push(`${f.name} is empty.`);
            continue;
          }

          const cappedRaw = raw.slice(0, MAX_TEXT_CHARS);
          const text = `Source file: ${f.name}\n\n${cappedRaw}`;
          const source = ext === '.csv' ? 'csv_drop' : 'txt_drop';

          try {
            const ingestRes = await fetch('/api/ingest', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ text, source }),
            });
            const ingestJson = await ingestRes.json().catch(() => ({}));
            if (!ingestRes.ok || !ingestJson?.entry_id) {
              errors.push(ingestJson?.error || `Failed to extract ${f.name}.`);
              continue;
            }

            const extraction = ingestJson.extraction || {};
            const commitRes = await fetch('/api/ingest/commit', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                entry_id: ingestJson.entry_id,
                entities: extraction.entities || [],
                edges: extraction.edges || [],
                facts: extraction.facts || [],
                event_date: extraction.event_date || null,
              }),
            });
            const commitJson = await commitRes.json().catch(() => ({}));
            if (!commitRes.ok || !commitJson?.success) {
              errors.push(commitJson?.error || `Failed to commit ${f.name}.`);
              continue;
            }

            importedFileCount += 1;
            const committedIds: string[] = Array.isArray(commitJson.createdEntities)
              ? commitJson.createdEntities
              : [];

            if (committedIds.length > 0) {
              collectedEntityIds.push(...committedIds);
            } else if (Array.isArray(extraction.entities)) {
              const fallbackIds = extraction.entities
                .filter(
                  (ent: { temp_id?: string; match?: { existing_id?: string | null } }) =>
                    ent?.temp_id?.toLowerCase() !== 'me' &&
                    typeof ent?.match?.existing_id === 'string' &&
                    ent.match.existing_id.length > 0
                )
                .map(
                  (ent: { match: { existing_id: string } }) => ent.match.existing_id
                );
              collectedEntityIds.push(...fallbackIds);
            }
          } catch (err) {
            errors.push(
              err instanceof Error ? err.message : `Failed to ingest ${f.name}.`
            );
          }
        }

        const createdEntities = Array.from(
          new Set(collectedEntityIds.filter((id) => typeof id === 'string' && id.length > 0))
        );

        if (importedFileCount >= 1) {
          window.dispatchEvent(
            new CustomEvent('vb:graph-updated', {
              detail: { createdEntities },
            })
          );

          const baseSummary =
            createdEntities.length > 0
              ? `Added ${createdEntities.length} node${createdEntities.length === 1 ? '' : 's'} to your 3D brain`
              : `Imported ${importedFileCount} file${importedFileCount === 1 ? '' : 's'} into your 3D brain`;

          const suffix =
            unsupportedFiles.length > 0
              ? ` (${unsupportedFiles.length} unsupported skipped)`
              : '';
          const summary = `${baseSummary}${suffix}`;

          showToast('success', summary);
          onIngestCompleteRef.current?.({ createdEntities, summary });
        } else {
          const errorSummary =
            errors[0] ||
            (unsupportedFiles.length > 0
              ? 'Unsupported file type. Drop .md, .ics, .txt, or .csv files.'
              : 'No readable content found to ingest.');
          showToast('error', errorSummary);
          onIngestCompleteRef.current?.({
            createdEntities: [],
            summary: errorSummary,
          });
        }
      } finally {
        isIngestingRef.current = false;
        setIsIngesting(false);
      }
    },
    [showToast]
  );

  useEffect(() => {
    const handleWindowDragEnter = (e: DragEvent) => {
      if (!isFileDragEvent(e)) return;
      e.preventDefault();
      if (disabledRef.current || isIngestingRef.current) return;
      dragDepthRef.current += 1;
      setIsDragging(true);
    };

    const handleWindowDragOver = (e: DragEvent) => {
      if (!isFileDragEvent(e)) return;
      // Always prevent default for file drags so the browser never navigates to file://
      e.preventDefault();
      if (disabledRef.current || isIngestingRef.current) return;
      if (e.dataTransfer) {
        e.dataTransfer.dropEffect = 'copy';
      }
      if (dragDepthRef.current === 0) {
        dragDepthRef.current = 1;
        setIsDragging(true);
      }
    };

    const handleWindowDragLeave = (e: DragEvent) => {
      if (!isFileDragEvent(e)) return;
      e.preventDefault();
      dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
      if (dragDepthRef.current === 0) {
        setIsDragging(false);
      }
    };

    const handleWindowDrop = (e: DragEvent) => {
      if (!isFileDragEvent(e)) return;
      // Always prevent default for file drops so the browser never navigates away
      e.preventDefault();
      dragDepthRef.current = 0;
      setIsDragging(false);
      if (disabledRef.current || isIngestingRef.current) return;
      const dropped = Array.from(e.dataTransfer?.files || []);
      void processDroppedFiles(dropped);
    };

    window.addEventListener('dragenter', handleWindowDragEnter);
    window.addEventListener('dragover', handleWindowDragOver);
    window.addEventListener('dragleave', handleWindowDragLeave);
    window.addEventListener('drop', handleWindowDrop);

    return () => {
      window.removeEventListener('dragenter', handleWindowDragEnter);
      window.removeEventListener('dragover', handleWindowDragOver);
      window.removeEventListener('dragleave', handleWindowDragLeave);
      window.removeEventListener('drop', handleWindowDrop);
    };
  }, [processDroppedFiles]);

  const handleOverlayDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = 0;
    setIsDragging(false);
    if (disabledRef.current || isIngestingRef.current) return;
    const dropped = Array.from(e.dataTransfer?.files || []);
    void processDroppedFiles(dropped);
  };

  return (
    <>
      {isDragging && !disabled && !isIngesting && (
        <div
          data-testid="brain-dropzone-overlay"
          onDragOver={(e) => {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'copy';
          }}
          onDrop={handleOverlayDrop}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#03050d]/80 backdrop-blur-md"
        >
          <div className="pointer-events-none relative mx-4 max-w-md rounded-3xl border-2 border-dashed border-cyan-400/80 bg-[#070b18]/90 px-10 py-12 text-center shadow-[0_0_80px_rgba(34,211,238,0.35),inset_0_0_40px_rgba(34,211,238,0.12)]">
            <div className="pointer-events-none mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl border border-cyan-400/40 bg-cyan-500/15 text-cyan-300 shadow-[0_0_30px_rgba(34,211,238,0.35)]">
              <svg
                width="28"
                height="28"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="pointer-events-none"
              >
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="17 8 12 3 7 8" />
                <line x1="12" y1="3" x2="12" y2="15" />
              </svg>
            </div>
            <h2 className="pointer-events-none font-serif text-xl font-semibold tracking-wide text-white">
              Drop onto Your 3D Brain
            </h2>
            <p className="pointer-events-none mt-2 text-xs leading-relaxed text-white/65">
              Release files to extract entities, link synapses, and fly directly to new nodes.
            </p>
            <div className="pointer-events-none mt-5 flex flex-wrap items-center justify-center gap-2">
              {['.md', '.ics', '.txt', '.csv'].map((ext) => (
                <span
                  key={ext}
                  className="pointer-events-none rounded-lg border border-cyan-400/30 bg-cyan-500/10 px-2.5 py-1 font-mono text-[11px] text-cyan-200"
                >
                  {ext}
                </span>
              ))}
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div
          data-testid="brain-dropzone-toast"
          role="status"
          aria-live="polite"
          className={`fixed bottom-24 right-6 z-40 flex max-w-sm items-center gap-3 rounded-2xl border px-4 py-3 font-mono text-xs shadow-[0_12px_40px_rgba(0,0,0,0.65)] backdrop-blur-xl ${
            toast.type === 'loading'
              ? 'border-cyan-400/40 bg-[#071020]/90 text-cyan-200 shadow-[0_0_30px_rgba(34,211,238,0.2)]'
              : toast.type === 'success'
                ? 'border-emerald-400/40 bg-[#061812]/90 text-emerald-200 shadow-[0_0_30px_rgba(16,185,129,0.2)]'
                : 'border-rose-400/40 bg-[#1c0910]/90 text-rose-200 shadow-[0_0_30px_rgba(244,63,94,0.2)]'
          }`}
        >
          {toast.type === 'loading' ? (
            <span className="h-3.5 w-3.5 shrink-0 animate-spin rounded-full border-2 border-cyan-300 border-t-transparent" />
          ) : toast.type === 'success' ? (
            <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-300">
              ✓
            </span>
          ) : (
            <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-rose-500/20 text-rose-300">
              !
            </span>
          )}
          <span className="leading-snug">{toast.message}</span>
          {toast.type !== 'loading' && (
            <button
              type="button"
              onClick={() => setToast(null)}
              aria-label="Dismiss notification"
              className="ml-1 shrink-0 rounded-md px-1 text-white/50 transition-colors hover:text-white"
            >
              ×
            </button>
          )}
        </div>
      )}
    </>
  );
}
