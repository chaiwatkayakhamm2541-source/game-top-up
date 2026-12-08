/**
 * Zaapi live chat (owner 2026-12-08: "ติดต่อแอดมิน" bottom right, off until the
 * shop connects Zaapi). Zaapi gives an install snippet in Settings → Integrations
 * → Chat Widget → Install. Put its widget id in ZAAPI_WIDGET_ID and the
 * snippet's <script src="..."> address in ZAAPI_SCRIPT_URL (Vercel env vars),
 * then redeploy. Nothing about Zaapi is kept in git.
 */
export type ChatConfig = { widgetId: string; scriptUrl: string };

export function zaapiChat(env: Record<string, string | undefined>): ChatConfig | null {
  const widgetId = env.ZAAPI_WIDGET_ID?.trim() ?? "";
  const scriptUrl = env.ZAAPI_SCRIPT_URL?.trim() ?? "";
  if (!widgetId || !/^[\w-]{4,100}$/.test(widgetId)) return null;
  // Only an https script is loaded (the address comes from Zaapi's snippet).
  let url: URL;
  try {
    url = new URL(scriptUrl);
  } catch {
    return null;
  }
  if (url.protocol !== "https:") return null;
  return { widgetId, scriptUrl: url.toString() };
}
