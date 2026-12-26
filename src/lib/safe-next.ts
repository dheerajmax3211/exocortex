/** Where to go after signing in. Only a page of this site: anything else could be a trap in a link. */
export function safeNext(next: string | null): string {
  return next && /^\/(?![/\\])[^\\\s]*$/.test(next) ? next : '/memories';
}
