import { createFileRoute } from "@tanstack/react-router";
import { siteOrigin } from "@/lib/site-origin";
import { sitemapXml } from "@/lib/seo";

/** Pages Google may list: home, every game for sale, legal pages (plan item 9, 2026-12-21). */
async function run(request: Request) {
  // The cached shop data (store.server.ts), not a fresh catalog query per crawler hit.
  const { getShopData } = await import("@/lib/shop/store.server");
  const { games } = await getShopData();
  const body = sitemapXml(
    siteOrigin() || new URL(request.url).origin,
    games.filter((g) => g.active && g.packages.length > 0).map((g) => g.id),
  );
  return new Response(body, {
    headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=3600" },
  });
}

export const Route = createFileRoute("/sitemap.xml")({
  server: { handlers: { GET: ({ request }) => run(request) } },
});
