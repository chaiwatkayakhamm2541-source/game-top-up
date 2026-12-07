/** Saves a form draft in this tab, so it survives the trip to /login and back. */
export function draftKey(name: string) {
  return `rts-draft:${name}`;
}

export function readDraft<T>(name: string): T | null {
  try {
    const raw = window.sessionStorage.getItem(draftKey(name));
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export function writeDraft(name: string, value: unknown) {
  try {
    window.sessionStorage.setItem(draftKey(name), JSON.stringify(value));
  } catch {
    // Private mode / storage full: the draft just isn't kept.
  }
}
