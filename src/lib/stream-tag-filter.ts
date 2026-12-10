/**
 * Helpers for stripping `<think>...</think>` reasoning blocks and `<|DSML|...>`
 * tool-call markup from LLM responses, including across streaming chunk boundaries.
 */

export function stripReasoningAndDSML(text: string): string {
  return text
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/<think>[\s\S]*$/gi, '')
    .replace(/<\s*\|\s*DSML\s*\|\s*calls\s*>[\s\S]*?<\s*\/\s*\|\s*DSML\s*\|\s*calls\s*>/gi, '')
    .replace(/<\s*\|\s*DSML\s*\|\s*invoke\b[\s\S]*?<\s*\/\s*\|\s*DSML\s*\|\s*invoke\s*>/gi, '')
    .replace(/<\s*\/?\s*\|\s*DSML\s*\|[\s\S]*?>/gi, '')
    .replace(/<\s*\/?\s*\|\s*DSML\s*\|[\s\S]*$/gi, '');
}

function isPotentialTagPrefix(tail: string): boolean {
  if (/^<\s*t(?:\s*h(?:\s*i(?:\s*n(?:\s*k)?)?)?)?\s*$/i.test(tail)) {
    return true;
  }
  if (/^<\s*(?:\/\s*)?(?:\|\s*(?:D(?:\s*S(?:\s*M(?:\s*L(?:\s*\|?)?)?)?)?)?)?\s*$/i.test(tail)) {
    return true;
  }
  return false;
}

function retainTrailingTagOverlap(buf: string, maxKeep = 64): string {
  const lastLt = buf.lastIndexOf('<');
  if (lastLt !== -1 && buf.length - lastLt <= maxKeep) {
    return buf.slice(lastLt);
  }
  return buf.length > maxKeep ? buf.slice(-maxKeep) : buf;
}

/**
 * Stateful streaming filter that strips `<think>...</think>` and `<|DSML|...>`
 * blocks across arbitrary chunk boundaries before emitting SSE delta frames.
 */
export class StreamingTagFilter {
  private buffer = '';
  private inThink = false;
  private inDsmlCalls = false;
  private inDsmlInvoke = false;

  push(chunk: string): string {
    this.buffer += chunk;
    return this.drain(false);
  }

  flush(): string {
    return this.drain(true);
  }

  private drain(isEnd: boolean): string {
    let out = '';

    while (this.buffer.length > 0) {
      if (this.inThink) {
        const endMatch = this.buffer.match(/<\/think>/i);
        if (endMatch && endMatch.index !== undefined) {
          this.buffer = this.buffer.slice(endMatch.index + endMatch[0].length);
          this.inThink = false;
          continue;
        }
        if (isEnd) {
          this.buffer = '';
          this.inThink = false;
        } else {
          this.buffer = retainTrailingTagOverlap(this.buffer, 16);
        }
        break;
      }

      if (this.inDsmlCalls) {
        const endMatch = this.buffer.match(/<\s*\/\s*\|\s*DSML\s*\|\s*calls\s*>/i);
        if (endMatch && endMatch.index !== undefined) {
          this.buffer = this.buffer.slice(endMatch.index + endMatch[0].length);
          this.inDsmlCalls = false;
          continue;
        }
        if (isEnd) {
          this.buffer = '';
          this.inDsmlCalls = false;
        } else {
          this.buffer = retainTrailingTagOverlap(this.buffer, 48);
        }
        break;
      }

      if (this.inDsmlInvoke) {
        const endMatch = this.buffer.match(/<\s*\/\s*\|\s*DSML\s*\|\s*invoke\s*>/i);
        if (endMatch && endMatch.index !== undefined) {
          this.buffer = this.buffer.slice(endMatch.index + endMatch[0].length);
          this.inDsmlInvoke = false;
          continue;
        }
        if (isEnd) {
          this.buffer = '';
          this.inDsmlInvoke = false;
        } else {
          this.buffer = retainTrailingTagOverlap(this.buffer, 48);
        }
        break;
      }

      // Check for <think> or <|DSML| (or stray </|DSML|) start
      const thinkMatch = this.buffer.match(/<think>/i);
      const dsmlMatch = this.buffer.match(/<\s*\/?\s*\|\s*DSML\s*\|/i);

      const thinkIdx = thinkMatch?.index ?? -1;
      const dsmlIdx = dsmlMatch?.index ?? -1;

      if (thinkIdx !== -1 && (dsmlIdx === -1 || thinkIdx < dsmlIdx)) {
        out += this.buffer.slice(0, thinkIdx);
        this.buffer = this.buffer.slice(thinkIdx + thinkMatch![0].length);
        this.inThink = true;
        continue;
      }

      if (dsmlIdx !== -1) {
        out += this.buffer.slice(0, dsmlIdx);
        // Advance buffer past emitted prefix BEFORE potentially breaking on incomplete tag
        this.buffer = this.buffer.slice(dsmlIdx);

        const callsOpen = this.buffer.match(/^<\s*\|\s*DSML\s*\|\s*calls\s*>/i);
        if (callsOpen) {
          this.buffer = this.buffer.slice(callsOpen[0].length);
          this.inDsmlCalls = true;
          continue;
        }

        const singleTagEnd = this.buffer.indexOf('>');
        if (singleTagEnd !== -1) {
          const tag = this.buffer.slice(0, singleTagEnd + 1);
          const isInvokeOpen =
            /^<\s*\|\s*DSML\s*\|\s*invoke\b/i.test(tag) && !/\/\s*>$/.test(tag);
          this.buffer = this.buffer.slice(singleTagEnd + 1);
          if (isInvokeOpen) {
            this.inDsmlInvoke = true;
          }
          continue;
        }

        if (isEnd) {
          this.buffer = '';
        }
        break;
      }

      // Hold back a trailing `<` prefix in case `<think>` or `< | DSML |` spans chunks
      if (!isEnd) {
        const lastLt = this.buffer.lastIndexOf('<');
        if (lastLt !== -1 && this.buffer.length - lastLt <= 40) {
          const tail = this.buffer.slice(lastLt);
          if (isPotentialTagPrefix(tail)) {
            out += this.buffer.slice(0, lastLt);
            this.buffer = tail;
            break;
          }
        }
      }

      out += this.buffer;
      this.buffer = '';
    }

    return out;
  }
}
