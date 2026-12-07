import { interpretSlipOk, readSlipOkEnv, unavailableCheck, type SlipCheck, type SlipOkEnvProblem } from "./slipok";

// SLIPOK_API_URL is only for tests against a fake server.
const BASE = process.env.SLIPOK_API_URL?.trim() || "https://api.slipok.com/api/line/apikey";

/** SLIPOK_BRANCH_ID and SLIPOK_API_KEY live only in Vercel env vars, never in git or the database. */
function credentials() {
  const r = readSlipOkEnv(process.env.SLIPOK_BRANCH_ID, process.env.SLIPOK_API_KEY);
  return r.ok ? { branch: r.branch, key: r.key } : null;
}

export function slipOkConfigured() {
  return credentials() != null;
}

/**
 * Ask SlipOK to check a slip image against the bank. Returns null when SlipOK is
 * not set up, so the shop falls back to reading the amount + admin check.
 * `log: true` makes SlipOK remember the slip so the same slip is refused next time.
 */
export async function verifySlipWithSlipOk(
  bytes: Buffer,
  price: number,
  promptPayId: string,
): Promise<SlipCheck | null> {
  const creds = credentials();
  if (!creds) return null;
  const form = new FormData();
  const type = bytes[0] === 0x89 ? "image/png" : bytes[0] === 0x52 ? "image/webp" : "image/jpeg";
  const ext = type.split("/")[1];
  form.append("files", new Blob([new Uint8Array(bytes)], { type }), `slip.${ext}`);
  form.append("amount", String(price));
  form.append("log", "true");
  try {
    const res = await fetch(`${BASE}/${creds.branch}`, {
      method: "POST",
      headers: { "x-authorization": creds.key },
      body: form,
      signal: AbortSignal.timeout(15_000),
    });
    const body = await res.json().catch(() => null);
    return interpretSlipOk(body, price, promptPayId);
  } catch (error) {
    console.error("[slipok] request failed", error);
    return unavailableCheck("SlipOK request failed");
  }
}

export type SlipOkStatus =
  | { configured: false; problem: SlipOkEnvProblem[] }
  | { configured: true; ok: true; quota: number | null; overQuota: number | null }
  | { configured: true; ok: false; code: number | null; message: string };

/** For /admin: is SlipOK set up, and how many checks are left this package. */
export async function slipOkStatus(): Promise<SlipOkStatus> {
  const env = readSlipOkEnv(process.env.SLIPOK_BRANCH_ID, process.env.SLIPOK_API_KEY);
  if (!env.ok) return { configured: false, problem: env.problems };
  const creds = { branch: env.branch, key: env.key };
  try {
    const res = await fetch(`${BASE}/${creds.branch}/quota`, {
      headers: { "x-authorization": creds.key },
      signal: AbortSignal.timeout(10_000),
    });
    const body = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    const data = (body?.data ?? {}) as Record<string, unknown>;
    if (body?.success === true) {
      const n = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : null);
      return { configured: true, ok: true, quota: n(data.quota), overQuota: n(data.overQuota) };
    }
    return {
      configured: true,
      ok: false,
      code: Number(body?.code) || null,
      message: typeof body?.message === "string" ? body.message : `HTTP ${res.status}`,
    };
  } catch {
    return { configured: true, ok: false, code: null, message: "network" };
  }
}
