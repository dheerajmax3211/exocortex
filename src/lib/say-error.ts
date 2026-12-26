/** Turns a server's refusal into words a person can act on. */
export function sayError(message: unknown, otherwise: string): string {
  if (typeof message !== 'string' || !message.trim()) return otherwise;
  if (/unauthori[sz]ed/i.test(message)) return 'This works on memories in your account. Sign in first.';
  return message;
}
