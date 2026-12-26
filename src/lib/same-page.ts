/** The website says "/ask", the phone app says "/ask/". Both are the Ask page. */
export function samePage(pathname: string | null, path: string): boolean {
  return pathname?.replace(/\/+$/, '') === path;
}
