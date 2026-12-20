import { getRequest } from "@tanstack/react-start/server";
import { consumeRate, RATE_RULES, type RateAction } from "./rate-limit";
import { visitorIpHeaders } from "./runtime";

/**
 * Per-visitor-IP limit on top of the per-user one (security review 2026-12-21): guest
 * checkout makes a new user cheaply, so per-user counters alone could be multiplied.
 * IP_FACTOR x the per-user limit leaves room for many phones behind one mobile-network
 * IP. IPv6 is grouped by /64. No IP found (local dev) = not limited. Fails open like
 * allowAction.
 */
const IP_FACTOR = 4;

function visitorIp(): string {
  const request = getRequest();
  if (!request) return "";
  for (const name of visitorIpHeaders()) {
    const raw = request.headers.get(name)?.split(",")[0]?.trim() ?? "";
    if (!raw) continue;
    if (raw.includes(":")) return raw.split(":").slice(0, 4).join(":") + "::/64";
    return raw;
  }
  return "";
}

export async function allowActionFromIp(action: RateAction): Promise<boolean> {
  try {
    const ip = visitorIp();
    if (!ip) return true;
    const rule = RATE_RULES[action];
    const { getSql } = await import("./db");
    return await consumeRate(await getSql(), action, `ip:${ip}`, { max: rule.max * IP_FACTOR, windowSeconds: rule.windowSeconds });
  } catch (error) {
    console.error("[rate-limit] ip check failed, allowing", error);
    return true;
  }
}
