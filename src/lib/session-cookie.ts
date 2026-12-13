/** Better Auth session cookie names (dev vs HTTPS `__Secure-` prefix). */
export const SESSION_COOKIE_NAMES = [
  "better-auth.session_token",
  "__Secure-better-auth.session_token",
] as const;

export function hasStaffSessionCookie(cookies: {
  get(name: string): { value: string } | undefined;
}): boolean {
  return SESSION_COOKIE_NAMES.some((name) => Boolean(cookies.get(name)?.value));
}
