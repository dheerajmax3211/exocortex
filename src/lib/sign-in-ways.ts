export type Way = 'apple' | 'google' | 'phone';
const WAYS: Way[] = ['apple', 'google', 'phone'];

/** The ways to sign in that have been set up, from a list such as "apple,google". Email always works. */
export const waysFrom = (list: string | undefined): Way[] => WAYS.filter((w) => (list ?? '').toLowerCase().split(/[\s,]+/).includes(w));

/** "+44 7700 900123" as the sign-in service wants it, or null when the country is missing. */
export function phoneNumber(typed: string): string | null {
  const digits = typed.replace(/[\s().-]/g, '').replace(/^00/, '+');
  return /^\+[1-9]\d{6,14}$/.test(digits) ? digits : null;
}
