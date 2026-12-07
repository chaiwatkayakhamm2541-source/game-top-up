/**
 * Where to go after signing in. Only same-site paths are allowed, so a
 * crafted /login?next=https://evil.example link can't send customers away.
 */
export function safeNext(raw: unknown): string {
  if (typeof raw !== "string") return "/";
  const next = raw.trim();
  if (!next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return "/";
  if (next.length > 300 || [...next].some((c) => c.charCodeAt(0) < 32)) return "/";
  if (next === "/login" || next.startsWith("/login?") || next.startsWith("/login/")) return "/";
  return next;
}
