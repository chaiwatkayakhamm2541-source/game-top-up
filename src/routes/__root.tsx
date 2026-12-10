import { createRootRoute, HeadContent, Outlet, Scripts } from "@tanstack/react-router";
import { LanguageProvider } from "@/lib/i18n";
import { AuthProvider } from "@/lib/auth/provider";
import { LegalFooter } from "@/components/legal-footer";
import { MagicEffects } from "@/components/magic/magic-effects";
import { NotFoundPage } from "@/components/not-found";
import { PreviewHostBridge } from "@/components/preview-host-bridge";
import { DesktopViewDock } from "@/components/desktop-view";
import { EARLY_VIEW_SCRIPT, MOBILE_VIEWPORT } from "@/lib/desktop-view";
import { getShopData } from "@/lib/shop/store";
import { ShopDataProvider } from "@/lib/shop/use-shop";
import { DEFAULT_SETTINGS } from "@/lib/shop/types";
import appCss from "../styles.css?url";

export const Route = createRootRoute({
  loader: () => getShopData(),
  head: ({ loaderData, matches }) => {
    // The admin chat app (/admin/chat) is its own installable app with its own
    // manifest, icon and title, so the shop's ones are left out there.
    const chatApp = matches.some((m) => (m.routeId as string) === "/admin_/chat");
    return {
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: MOBILE_VIEWPORT },
      ...(chatApp ? [] : [{ title: loaderData?.settings.nameTh ?? DEFAULT_SETTINGS.nameTh }]),
      { name: "description", content: (loaderData?.settings.taglineTh ?? DEFAULT_SETTINGS.taglineTh).replaceAll("*", "") },
      ...(chatApp ? [] : [{ name: "theme-color", content: "#0a0f2c" }]),
      // Link-share card (LINE, Facebook, Discord): public/brand/og-v1.png, 1200x630 (owner's logo).
      { property: "og:type", content: "website" },
      { property: "og:site_name", content: loaderData?.settings.nameTh ?? DEFAULT_SETTINGS.nameTh },
      { property: "og:title", content: loaderData?.settings.nameTh ?? DEFAULT_SETTINGS.nameTh },
      {
        property: "og:description",
        content: (loaderData?.settings.taglineTh ?? DEFAULT_SETTINGS.taglineTh).replaceAll("*", ""),
      },
      { property: "og:image", content: `${loaderData?.siteOrigin ?? ""}/brand/og-v1.png` },
      { property: "og:image:width", content: "1200" },
      { property: "og:image:height", content: "630" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:image", content: `${loaderData?.siteOrigin ?? ""}/brand/og-v1.png` },
    ],
    links: [
      { rel: "icon", type: "image/png", href: "/brand/icon-v1-64.png" },
      { rel: "stylesheet", href: appCss },
      ...(chatApp
        ? []
        : [
            { rel: "manifest", href: "/__grok/manifest.webmanifest" },
            { rel: "apple-touch-icon", href: "/brand/icon-v1-180.png" },
          ]),
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Noto+Sans+Thai:wght@400;500;600;700;800&family=Prompt:wght@500;600;700;800&family=Space+Grotesk:wght@500;600;700&family=Chakra+Petch:wght@500;600;700&display=swap",
      },
    ],
    };
  },
  component: RootComponent,
  notFoundComponent: () => <NotFoundPage />,
});

function RootComponent() {
  const shop = Route.useLoaderData();
  return (
    <html lang="th" suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body>
        {/* "ดูแบบเดสก์ท็อป" saved on this phone: widen the viewport before the first paint. */}
        <script dangerouslySetInnerHTML={{ __html: EARLY_VIEW_SCRIPT }} />
        {/* Drifting star background (styles.css "Background stars drift again"). */}
        <div className="starfield" aria-hidden="true">
          <i className="sf-far" />
          <i className="sf-near" />
        </div>
        <PreviewHostBridge />
        <AuthProvider>
          <ShopDataProvider value={shop}>
            <LanguageProvider>
              <Outlet />
              <LegalFooter />
              <MagicEffects />
              <DesktopViewDock />
            </LanguageProvider>
          </ShopDataProvider>
        </AuthProvider>
        <Scripts />
      </body>
    </html>
  );
}
