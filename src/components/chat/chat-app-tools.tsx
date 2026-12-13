import { useCallback, useEffect, useState } from "react";
import { adminPushKey, adminPushSubscribe, adminPushTest } from "@/lib/chat/chat-fns";
import { useLang } from "@/lib/i18n";

export const CHAT_SW = "/chat-sw.js";
export const CHAT_SCOPE = "/admin/chat";

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

function b64ToBytes(base64: string) {
  const pad = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

export function isStandalone() {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

export function isIos() {
  if (typeof navigator === "undefined") return false;
  return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

/** Register the chat app's service worker (push only, no caching). */
export async function registerChatWorker() {
  if (!("serviceWorker" in navigator)) return null;
  return navigator.serviceWorker.register(CHAT_SW, { scope: CHAT_SCOPE });
}

/** "ติดตั้งแอป" button state (Android / desktop Chrome give us an install prompt; iPhone needs Share → Add to Home Screen). */
export function useInstall() {
  const [event, setEvent] = useState<InstallEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  useEffect(() => {
    setInstalled(isStandalone());
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setEvent(e as InstallEvent);
    };
    const onInstalled = () => setInstalled(true);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);
  const install = useCallback(async () => {
    if (!event) return false;
    await event.prompt();
    const choice = await event.userChoice.catch(() => ({ outcome: "dismissed" }));
    setEvent(null);
    if (choice.outcome === "accepted") setInstalled(true);
    return choice.outcome === "accepted";
  }, [event]);
  return { canPrompt: Boolean(event), installed, install };
}

type PushState = "unsupported" | "ios-install" | "off" | "on" | "denied" | "busy";

function sameKey(current: ArrayBuffer | null | undefined, key: string): boolean {
  if (!current) return false;
  const a = new Uint8Array(current);
  const b = b64ToBytes(key);
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

/** Turn phone alerts on / off for this device and send a test. */
export function usePush() {
  const [state, setState] = useState<PushState>("busy");
  const [note, setNote] = useState("");

  const refresh = useCallback(async () => {
    if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
      setState(isIos() && !isStandalone() ? "ios-install" : "unsupported");
      return;
    }
    if (Notification.permission === "denied") return setState("denied");
    const reg = await navigator.serviceWorker.getRegistration(CHAT_SCOPE);
    const sub = await reg?.pushManager.getSubscription();
    setState(sub ? "on" : "off");
  }, []);

  useEffect(() => {
    void refresh().catch(() => setState("unsupported"));
  }, [refresh]);

  const enable = useCallback(async () => {
    setNote("");
    setState("busy");
    try {
      const { key } = await adminPushKey();
      if (!key) {
        setNote("ระบบแจ้งเตือนยังไม่พร้อม ลองใหม่อีกครั้งในอีกสักครู่");
        return refresh();
      }
      const permission = await Notification.requestPermission();
      if (permission !== "granted") return setState(permission === "denied" ? "denied" : "off");
      const reg = (await navigator.serviceWorker.getRegistration(CHAT_SCOPE)) ?? (await registerChatWorker());
      if (!reg) return setState("unsupported");
      await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      // Made with an older key (e.g. before the move to Cloudflare): start over.
      if (sub && !sameKey(sub.options.applicationServerKey, key)) {
        await sub.unsubscribe().catch(() => {});
        sub = null;
      }
      if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(key) });
      const json = sub.toJSON();
      const r = await adminPushSubscribe({ data: { endpoint: json.endpoint, p256dh: json.keys?.p256dh, auth: json.keys?.auth } });
      if (!r.ok) setNote("บันทึกเครื่องนี้ไม่สำเร็จ ลองใหม่อีกครั้ง");
      await refresh();
    } catch (error) {
      console.error(error);
      setNote("เปิดแจ้งเตือนไม่สำเร็จ ลองใหม่อีกครั้ง");
      await refresh().catch(() => setState("off"));
    }
  }, [refresh]);

  const disable = useCallback(async () => {
    setState("busy");
    const reg = await navigator.serviceWorker.getRegistration(CHAT_SCOPE);
    const sub = await reg?.pushManager.getSubscription();
    if (sub) {
      await adminPushSubscribe({ data: { endpoint: sub.endpoint, remove: true } }).catch(() => {});
      await sub.unsubscribe().catch(() => {});
    }
    await refresh();
  }, [refresh]);

  const test = useCallback(async () => {
    setNote("");
    const r = await adminPushTest();
    setNote(
      r.ok
        ? "ส่งแจ้งเตือนทดสอบแล้ว ดูที่มือถือ/เครื่องนี้"
        : r.error === "keys"
          ? "ยังไม่ได้ใส่ VAPID keys ใน Cloudflare"
          : r.error === "none"
            ? "เครื่องนี้ยังไม่ได้เปิดแจ้งเตือน"
            : "ส่งไม่สำเร็จ ลองปิดแล้วเปิดแจ้งเตือนใหม่",
    );
  }, []);

  return { state, note, enable, disable, test };
}

/** Bell button + menu used in the app's top bar. */
export function PushToggle() {
  const { tx } = useLang();
  const { state, note, enable, disable, test } = usePush();
  return (
    <div className="push-box">
      {state === "on" ? (
        <>
          <span className="push-state is-on">🔔 {tx("แจ้งเตือนเปิดอยู่", "Alerts on")}</span>
          <button type="button" className="btn btn-sm" onClick={() => void test()}>
            {tx("ทดสอบ", "Test")}
          </button>
          <button type="button" className="btn btn-sm" onClick={() => void disable()}>
            {tx("ปิด", "Turn off")}
          </button>
        </>
      ) : state === "off" ? (
        <button type="button" className="btn btn-sm btn-primary" onClick={() => void enable()}>
          🔔 {tx("เปิดแจ้งเตือนข้อความใหม่", "Turn on alerts")}
        </button>
      ) : state === "denied" ? (
        <span className="push-state">{tx("แจ้งเตือนถูกบล็อก: เปิดในตั้งค่าเบราว์เซอร์/แอป", "Alerts are blocked in the browser settings")}</span>
      ) : state === "ios-install" ? (
        <span className="push-state">{tx("iPhone: ติดตั้งแอปลงหน้าจอโฮมก่อน แล้วเปิดแจ้งเตือนในแอป", "iPhone: add the app to the home screen first")}</span>
      ) : state === "unsupported" ? (
        <span className="push-state">{tx("เบราว์เซอร์นี้ไม่รองรับแจ้งเตือน", "This browser can't show alerts")}</span>
      ) : (
        <span className="push-state">…</span>
      )}
      {note ? <small className="push-note">{note}</small> : null}
    </div>
  );
}
