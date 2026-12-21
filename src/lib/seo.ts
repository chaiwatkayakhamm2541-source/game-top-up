/** robots.txt + sitemap.xml text (pure, tested in seo.test.ts). */

const xmlEscape = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Private pages (accounts, orders, admin) are kept out of search results. */
export const PRIVATE_PATHS = ["/admin", "/api/", "/order/", "/orders", "/topup/", "/profile", "/cart", "/wallet", "/login", "/reset-password", "/preview/"];

export function robotsTxt(origin: string): string {
  const lines = ["User-agent: *", "Allow: /", ...PRIVATE_PATHS.map((p) => `Disallow: ${p}`)];
  if (origin) lines.push("", `Sitemap: ${origin}/sitemap.xml`);
  return `${lines.join("\n")}\n`;
}

export function sitemapXml(origin: string, gameIds: string[]): string {
  const paths = ["/", ...gameIds.filter((id) => /^[a-z0-9-]{1,64}$/.test(id)).map((id) => `/game/${id}`), "/privacy", "/terms"];
  const urls = paths.map((p) => `  <url><loc>${xmlEscape(origin + p)}</loc></url>`).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}
