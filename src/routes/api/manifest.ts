import { createFileRoute } from "@tanstack/react-router";
import { buildManifest } from "@/lib/pwa";
import { DEFAULT_SETTINGS } from "@/lib/shop/types";

/** Web app manifest with the shop name from /admin → ตั้งค่าร้าน (see src/lib/pwa.ts). */
async function manifest() {
  let name = DEFAULT_SETTINGS.nameTh;
  let tagline = DEFAULT_SETTINGS.taglineTh;
  try {
    const { getShopSettings } = await import("@/lib/shop/store.server");
    const s = await getShopSettings();
    name = s.nameTh || name;
    tagline = s.taglineTh || tagline;
  } catch (error) {
    console.error("[manifest] settings unavailable, using defaults", error);
  }
  return new Response(JSON.stringify(buildManifest(name, tagline)), {
    headers: {
      "content-type": "application/manifest+json; charset=utf-8",
      "cache-control": "public, max-age=3600",
    },
  });
}

export const Route = createFileRoute("/api/manifest")({
  server: { handlers: { GET: () => manifest() } },
});
