import { useEffect, useState } from "react";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import type { MyProfile } from "./profile.server";
import { getMyProfile } from "./profile-fns";

const EVENT = "rts-profile-changed";
// One request per page load, shared by the header and the profile page.
let cache: { userId: string; promise: Promise<MyProfile | null> } | null = null;

/** Ask every profile on the page to reload (after a new picture or name). */
export function profileChanged() {
  cache = null;
  if (typeof window !== "undefined") window.dispatchEvent(new Event(EVENT));
}

/** The signed-in account's profile (member number, picture, 2FA); null when signed out. */
export function useMyProfile() {
  const { user } = useCurrentUserState();
  const [profile, setProfile] = useState<MyProfile | null | undefined>(undefined);
  useEffect(() => {
    if (!user || user.isDevFallback) return setProfile(null);
    let live = true;
    const load = () => {
      if (!cache || cache.userId !== user.id) cache = { userId: user.id, promise: getMyProfile().catch(() => null) };
      void cache.promise.then((p) => live && setProfile(p));
    };
    load();
    window.addEventListener(EVENT, load);
    return () => {
      live = false;
      window.removeEventListener(EVENT, load);
    };
  }, [user]);
  return profile;
}

/** Square crop, 256 px, WebP (JPEG where WebP can't be made). Runs in the browser. */
export async function resizeAvatar(file: File, size = 256): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas");
  ctx.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, size, size);
  bitmap.close();
  let url = canvas.toDataURL("image/webp", 0.85);
  if (!url.startsWith("data:image/webp")) url = canvas.toDataURL("image/jpeg", 0.85);
  return url;
}
