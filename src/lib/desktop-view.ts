/**
 * "ดูแบบเดสก์ท็อป" on phones (owner 2026-12-10): like a browser's "desktop
 * site", the page is laid out at DESKTOP_WIDTH and the phone zooms out to fit.
 * The choice is kept per device in localStorage. Changing it reloads the page,
 * and EARLY_VIEW_SCRIPT (top of <body>) sets the viewport before the first
 * paint, so there is no flash of the phone layout.
 */
export const VIEW_KEY = "rts-view-v1";
export const DESKTOP_WIDTH = 1280;
export const MOBILE_VIEWPORT = "width=device-width, initial-scale=1";
export const DESKTOP_VIEWPORT = `width=${DESKTOP_WIDTH}`;
export const DESKTOP_CLASS = "force-desktop";

export function viewportFor(desktop: boolean): string {
  return desktop ? DESKTOP_VIEWPORT : MOBILE_VIEWPORT;
}

export function readDesktopView(storage: Pick<Storage, "getItem"> | undefined): boolean {
  try {
    return storage?.getItem(VIEW_KEY) === "desktop";
  } catch {
    return false;
  }
}

export const EARLY_VIEW_SCRIPT = `try{if(localStorage.getItem(${JSON.stringify(VIEW_KEY)})==="desktop"){document.documentElement.classList.add(${JSON.stringify(DESKTOP_CLASS)});var m=document.querySelector('meta[name="viewport"]');if(m)m.setAttribute("content",${JSON.stringify(DESKTOP_VIEWPORT)})}}catch(e){}`;
