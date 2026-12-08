import type { ReactNode } from "react";
import { useRouterState } from "@tanstack/react-router";
import { openChat } from "@/lib/shop/chat-widget";

/**
 * Every "ติดต่อแอดมิน" in the shop opens our in-page live chat (owner 2026-12-08).
 * In /admin (no chat window there) it links to `href` (the shop's contact /
 * Facebook link) and renders nothing when there is none.
 */
export function ContactAdmin({
  className,
  href,
  message,
  children,
}: {
  className?: string;
  href?: string;
  /** Put this in the chat box when the chat opens (e.g. the order number). */
  message?: string;
  children: ReactNode;
}) {
  const path = useRouterState({ select: (s) => s.location.pathname });
  if (!path.startsWith("/admin")) {
    return (
      <button type="button" className={className} onClick={() => openChat(message)}>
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
