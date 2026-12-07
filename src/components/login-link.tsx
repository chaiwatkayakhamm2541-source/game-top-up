import { Link, useRouterState } from "@tanstack/react-router";
import type { ReactNode } from "react";

/**
 * Link to /login that brings the customer back to this page (or `next`)
 * after signing in, instead of dropping them on the home page.
 */
export function LoginLink({ next, className, children }: { next?: string; className?: string; children: ReactNode }) {
  const here = useRouterState({ select: (s) => s.location.href });
  const target = next ?? here;
  return (
    <Link to="/login" search={target && target !== "/" ? { next: target } : {}} className={className}>
      {children}
    </Link>
  );
}
