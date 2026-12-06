import { createRootRoute, HeadContent, Outlet, Scripts } from "@tanstack/react-router";
import { LanguageProvider } from "@/lib/i18n";
import { AuthProvider } from "@/lib/auth/provider";
import { LegalFooter } from "@/components/legal-footer";
import { PreviewHostBridge } from "@/components/preview-host-bridge";
import { PageBackdrop } from "@/components/page-backdrop";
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
      { name: "description", content: loaderData?.settings.taglineTh ?? DEFAULT_SETTINGS.taglineTh },
      { name: "theme-color", content: "#1a1c20" },
    ],
    links: [
      { rel: "icon", type: "image/webp", href: "/logo.webp" },
      { rel: "stylesheet", href: appCss },
      { rel: "manifest", href: "/__grok/manifest.webmanifest" },
      { rel: "apple-touch-icon", href: "/__grok/icon-180.png" },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Noto+Sans+Thai:wght@400;500;600;700;800&family=Prompt:wght@500;600;700&display=swap",
      },
    ],
  }),
  component: RootComponent,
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
            <PageBackdrop />
            <LanguageProvider>
              <Outlet />
              <LegalFooter />
            </LanguageProvider>
          </ShopDataProvider>
        </AuthProvider>
        <Scripts />
      </body>
    </html>
  );
}
