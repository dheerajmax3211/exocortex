export interface MarkdownNote {
  filename: string;
  content: string;
}

export interface MarkdownImportResult {
  importedNotes: number;
  createdLinks: number;
  createdEntities: string[];
  /** Filenames that did not import, so the person can retry them. */
  failedNotes: string[];
}

export const MAX_NOTES_PER_REQUEST = 50;
const MAX_BATCH_CHARS = 3_000_000; // Hosted request bodies are capped at 4.5 MB.

function toBatches(notes: MarkdownNote[]): MarkdownNote[][] {
  const batches: MarkdownNote[][] = [];
  let current: MarkdownNote[] = [];
  let size = 0;
  for (const note of notes) {
    if (current.length === MAX_NOTES_PER_REQUEST || (current.length > 0 && size + note.content.length > MAX_BATCH_CHARS)) {
      batches.push(current);
      current = [];
      size = 0;
    }
    current.push(note);
    size += note.content.length;
  }
  if (current.length > 0) batches.push(current);
  return batches;
}

async function postBatch(notes: MarkdownNote[]): Promise<MarkdownImportResult> {
  const res = await fetch('/api/import/markdown', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ notes }),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.success) throw new Error(data?.error || 'Markdown import failed.');
  return data;
}

/** Import any number of notes. One failed batch does not stop the others. */
export async function importMarkdownNotes(
  notes: MarkdownNote[],
  send: (batch: MarkdownNote[]) => Promise<MarkdownImportResult> = postBatch,
  onProgress?: (done: number, total: number) => void,
): Promise<MarkdownImportResult> {
  const filled = notes.filter((n) => n.content.trim().length > 0);
  const tooLarge = filled.filter((n) => n.content.length > MAX_BATCH_CHARS);
  const sendable = filled.filter((n) => n.content.length <= MAX_BATCH_CHARS);
  const total: MarkdownImportResult = {
    importedNotes: 0, createdLinks: 0, createdEntities: [], failedNotes: tooLarge.map((n) => n.filename),
  };

  let done = 0;
  for (const batch of toBatches(sendable)) {
    try {
      const result = await send(batch);
      total.importedNotes += result.importedNotes;
      total.createdLinks += result.createdLinks;
      total.createdEntities.push(...result.createdEntities);
      total.failedNotes.push(...result.failedNotes);
    } catch (err) {
      console.error('Markdown batch failed:', err);
      total.failedNotes.push(...batch.map((n) => n.filename));
    }
    done += batch.length;
    onProgress?.(done, sendable.length);
  }
  return total;
}
