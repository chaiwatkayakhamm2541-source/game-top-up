/**
 * Guest checkout rules shared by browser and server (plan item 3, 2026-12-21;
 * tightened after the security review the same day).
 *
 * A guest lives GUEST_TTL_HOURS after its creation or its latest order (sliding, so an
 * order is always followable that long), then counts as signed out, so on a shared phone
 * or internet-café PC the next person can't see or change the previous guest's orders. Guest orders are never moved into an account (moving them let a
 * crafted email-confirmation link or the next user of a shared device take them).
 */
export const GUEST_TTL_HOURS = 6;


export function guestExpired(createdAt: string | Date | null | undefined, now = Date.now()): boolean {
  if (!createdAt) return true;
  const at = new Date(createdAt).getTime();
  return !Number.isFinite(at) || now - at > GUEST_TTL_HOURS * 3600_000;
}
