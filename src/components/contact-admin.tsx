import type { ReactNode } from "react";
import { useRouterState } from "@tanstack/react-router";
import { useShop } from "@/lib/shop/use-shop";
import { OPEN_CHAT_EVENT } from "@/lib/shop/chat-widget";

/**
 * Every "ติดต่อแอดมิน" in the shop (owner 2026-12-08: customers type in the chat on
 * the site, admins answer in Zaapi). With Zaapi connected it opens the in-page
 * chat; without it, it links to `href` (the shop's contact / Facebook link).
 * Renders nothing when there is neither.
 */
export function ContactAdmin({
  className,
  href,
  children,
}: {
  className?: string;
  href?: string;
  children: ReactNode;
}) {
  const { chat, settings } = useShop();
  const path = useRouterState({ select: (s) => s.location.pathname });
  // Messenger with the shop's page wins (owner 2026-12-08); opens the Messenger app on phones.
  if (settings.messengerUrl) {
    return (
      <a className={className} href={settings.messengerUrl} target="_blank" rel="noopener noreferrer">
        {children}
      </a>
    );
  }
  // The chat (ContactWidget) isn't mounted in /admin, so link there.
  if (chat && !path.startsWith("/admin")) {
    return (
      <button type="button" className={className} onClick={() => window.dispatchEvent(new Event(OPEN_CHAT_EVENT))}>
        {children}
      </button>
    );
  }
  if (!href) return null;
  return (
    <a className={className} href={href} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  );
}
