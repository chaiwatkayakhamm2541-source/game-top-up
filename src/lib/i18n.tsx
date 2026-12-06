import { useShop } from "@/lib/shop/use-shop";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

export type Lang = "th" | "en";

const KEY = "shop-lang";

type LangValue = {
  lang: Lang;
  setLang: (lang: Lang) => void;
  tx: (th: string, en: string) => string;
};

const LangContext = createContext<LangValue | null>(null);

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>("th");
  const [ready, setReady] = useState(false);
  const { settings } = useShop();

  useEffect(() => {
    const saved = localStorage.getItem(KEY);
    if (saved === "en" || saved === "th") setLangState(saved);
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    document.documentElement.lang = lang === "en" ? "en" : "th";
    localStorage.setItem(KEY, lang);
    const meta = document.querySelector('meta[name="description"]');
    if (meta) {
      meta.setAttribute(
        "content",
        lang === "en" ? settings.taglineEn : settings.taglineTh,
      );
    }
  }, [lang, ready, settings]);

  const value: LangValue = {
    lang,
    setLang: setLangState,
    tx: (th, en) => (lang === "en" ? en : th),
  };

  return <LangContext.Provider value={value}>{children}</LangContext.Provider>;
}

export function useLang() {
  const value = useContext(LangContext);
  if (!value) throw new Error("useLang must be used inside LanguageProvider");
  return value;
}

export function usePageTitle(th: string, en: string) {
  const { lang } = useLang();
  useEffect(() => {
    document.title = lang === "en" ? en : th;
  }, [lang, th, en]);
}
