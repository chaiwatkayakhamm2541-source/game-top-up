import { createRootRoute, HeadContent, Outlet, Scripts } from "@tanstack/react-router";
import { LanguageProvider } from "@/lib/i18n";
import { AuthProvider } from "@/lib/auth/provider";
import { LegalFooter } from "@/components/legal-footer";
import { MagicEffects } from "@/components/magic/magic-effects";
import { NotFoundPage } from "@/components/not-found";
import { PreviewHostBridge } from "@/components/preview-host-bridge";
import { PwaSetup } from "@/components/pwa-install";
import { PWA_THEME, shortAppName } from "@/lib/pwa";
import { getShopData } from "@/lib/shop/store";
import { ShopDataProvider } from "@/lib/shop/use-shop";
import { DEFAULT_SETTINGS } from "@/lib/shop/types";
import appCss from "../styles.css?url";

export const Route = createRootRoute({
  loader: () => getShopData(),
  head: ({ loaderData }) => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: loaderData?.settings.nameTh ?? DEFAULT_SETTINGS.nameTh },
      { name: "description", content: (loaderData?.settings.taglineTh ?? DEFAULT_SETTINGS.taglineTh).replaceAll("*", "") },
      { name: "theme-color", content: PWA_THEME },
      // Home-screen app (src/lib/pwa.ts). iPhone reads these instead of the manifest.
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-status-bar-style", content: "black" },
      { name: "apple-mobile-web-app-title", content: shortAppName(loaderData?.settings.nameTh ?? DEFAULT_SETTINGS.nameTh) },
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
      { rel: "manifest", href: "/api/manifest" },
      { rel: "apple-touch-icon", sizes: "180x180", href: "/brand/apple-touch-v1-180.png" },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Noto+Sans+Thai:wght@400;500;600;700;800&family=Prompt:wght@500;600;700;800&family=Space+Grotesk:wght@500;600;700&family=Chakra+Petch:wght@500;600;700&display=swap",
      },
    ],
  }),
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
        <PreviewHostBridge />
        <AuthProvider>
          <ShopDataProvider value={shop}>
            <LanguageProvider>
              <Outlet />
              <LegalFooter />
              <MagicEffects />
              <PwaSetup />
            </LanguageProvider>
          </ShopDataProvider>
        </AuthProvider>
        <Scripts />
      </body>
    </html>
  );
}
