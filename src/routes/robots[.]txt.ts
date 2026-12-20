import { createFileRoute } from "@tanstack/react-router";
import { siteOrigin } from "@/lib/site-origin";
import { robotsTxt } from "@/lib/seo";

export const Route = createFileRoute("/robots.txt")({
  server: {
    handlers: {
      GET: ({ request }) =>
        new Response(robotsTxt(siteOrigin() || new URL(request.url).origin), {
          headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=86400" },
        }),
    },
  },
});
