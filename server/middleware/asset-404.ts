/**
 * Missing picture under a week-cached folder → short 404 that browsers must NOT keep.
 *
 * On Vercel the files in public/ are served by the CDN before the function runs, so a
 * request for /games/*, /packs/* … that reaches this server means the file is not in
 * the live deployment. Without this, the 404 page came back with the folder's
 * "cache-control: public, max-age=604800" and a phone that asked for a new picture in
 * the minute between a migration (run during the build) and the new deployment going
 * live kept the broken picture for a week (Sword of Justice, owner 2026-12-09).
 */
const CACHED_ASSET = /^\/(games|guides|packs|brand|og|chat|earth)\//;

interface AssetEvent {
  url: URL;
  req: { method: string };
}

export default function asset404(event: AssetEvent, next: () => unknown): unknown {
  const method = (event.req.method ?? "GET").toUpperCase();
  if ((method === "GET" || method === "HEAD") && CACHED_ASSET.test(event.url.pathname)) {
    return new Response("Not found", {
      status: 404,
      headers: {
        "content-type": "text/plain; charset=utf-8",
        "cache-control": "no-store, max-age=0",
        "cdn-cache-control": "no-store",
      },
    });
  }
  return next();
}
