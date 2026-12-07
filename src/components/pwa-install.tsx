import { useEffect, useState, useSyncExternalStore } from "react";
import { useLang } from "@/lib/i18n";
import { installPlatform, type InstallPlatform } from "@/lib/pwa";

/**
 * "Install the app" (owner 2026-12-07). Android / Chrome / Edge fire
 * `beforeinstallprompt`, which we keep so the button in /profile can open the
 * real install dialog. iPhone has no such dialog, so it gets the Share → Add to
 * Home Screen steps instead.
 */
type PromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

let deferred: PromptEvent | null = null;
let installed = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

function isStandalone() {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia?.("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

/** Mounted once in __root.tsx: registers public/sw.js and keeps the install prompt. */
export function PwaSetup() {
  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault(); // keep Chrome's mini-bar away; our button opens it
      deferred = e as PromptEvent;
      emit();
    };
    const onInstalled = () => {
      deferred = null;
      installed = true;
      emit();
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    // Production only: in dev a worker would only get in the way of hot reload.
    if (import.meta.env.PROD && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch((err) => console.warn("[pwa] sw", err));
    }
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);
  return null;
}

type InstallState = { platform: InstallPlatform; standalone: boolean; canPrompt: boolean; installed: boolean };

function useInstall(): InstallState | null {
  const canPrompt = useSyncExternalStore(subscribe, () => deferred !== null, () => false);
  const done = useSyncExternalStore(subscribe, () => installed, () => false);
  const [env, setEnv] = useState<{ platform: InstallPlatform; standalone: boolean } | null>(null);
  useEffect(() => {
    setEnv({ platform: installPlatform(navigator.userAgent, navigator.maxTouchPoints ?? 0), standalone: isStandalone() });
  }, []);
  return env ? { ...env, canPrompt, installed: done } : null;
}

async function openPrompt() {
  const e = deferred;
  if (!e) return;
  await e.prompt();
  const { outcome } = await e.userChoice;
  deferred = null;
  if (outcome === "accepted") installed = true;
  emit();
}

/** Card in /profile. Hidden when the site is already opened from the home screen. */
export function InstallAppCard() {
  const { tx } = useLang();
  const state = useInstall();
  const [showSteps, setShowSteps] = useState(false);
  if (!state || state.standalone) return null;

  const head = (
    <div className="pwa-head">
      <img src="/brand/app-v1-192.png" alt="" width={56} height={56} className="pwa-icon" />
      <div>
        <h2>{tx("ติดตั้งแอปไว้หน้าจอโฮม", "Add the app to your home screen")}</h2>
        <p className="muted">
          {tx("เปิดร้านได้ในแตะเดียว เต็มจอเหมือนแอป ไม่ต้องโหลดจาก Store", "One tap to open, full screen, no app store needed.")}
        </p>
      </div>
    </div>
  );

  if (state.installed)
    return (
      <section className="card profile-card pwa-card">
        {head}
        <p className="pwa-done">✓ {tx("ติดตั้งแล้ว ดูไอคอนที่หน้าจอโฮมได้เลย", "Installed. Look for the icon on your home screen.")}</p>
      </section>
    );

  if (state.canPrompt)
    return (
      <section className="card profile-card pwa-card">
        {head}
        <button type="button" className="btn btn-primary" onClick={() => void openPrompt()}>
          {tx("ติดตั้งแอป", "Install app")}
        </button>
      </section>
    );

  const ios = state.platform === "ios";
  return (
    <section className="card profile-card pwa-card">
      {head}
      {showSteps || ios ? (
        <ol className="pwa-steps">
          {ios ? (
            <>
              <li>
                <span className="pwa-n">1</span>
                <span>
                  {tx("แตะปุ่ม", "Tap")} <ShareIcon /> <b>{tx("แชร์", "Share")}</b>{" "}
                  {tx("ด้านล่างจอ (ใน Safari)", "at the bottom of Safari")}
                </span>
              </li>
              <li>
                <span className="pwa-n">2</span>
                <span>
                  {tx("เลื่อนลงแล้วเลือก", "Scroll down and choose")} <AddIcon />{" "}
                  <b>{tx("เพิ่มไปยังหน้าจอโฮม", "Add to Home Screen")}</b>
                </span>
              </li>
              <li>
                <span className="pwa-n">3</span>
                <span>
                  {tx("แตะ", "Tap")} <b>{tx("เพิ่ม", "Add")}</b> {tx("มุมขวาบน เสร็จแล้ว!", "at the top right. Done!")}
                </span>
              </li>
            </>
          ) : (
            <>
              <li>
                <span className="pwa-n">1</span>
                <span>
                  {tx("เปิดเมนู", "Open the")} <b>⋮</b> {tx("ของเบราว์เซอร์ (Chrome / Edge)", "browser menu (Chrome / Edge)")}
                </span>
              </li>
              <li>
                <span className="pwa-n">2</span>
                <span>
                  {tx("เลือก", "Choose")} <b>{tx("ติดตั้งแอป", "Install app")}</b> {tx("หรือ", "or")}{" "}
                  <b>{tx("เพิ่มลงในหน้าจอหลัก", "Add to Home screen")}</b>
                </span>
              </li>
            </>
          )}
        </ol>
      ) : (
        <button type="button" className="btn btn-primary" onClick={() => setShowSteps(true)}>
          {tx("ดูวิธีติดตั้ง", "How to install")}
        </button>
      )}
    </section>
  );
}

function ShareIcon() {
  return (
    <svg className="pwa-glyph" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 3v12M7.5 7.5 12 3l4.5 4.5M6 11H5v10h14V11h-1" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function AddIcon() {
  return (
    <svg className="pwa-glyph" viewBox="0 0 24 24" aria-hidden="true">
      <rect x="4" y="4" width="16" height="16" rx="4" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <path d="M12 8.5v7M8.5 12h7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}
