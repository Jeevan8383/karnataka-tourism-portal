import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { createTranslator } from './i18n.js';

// Dark/light mode + Kannada/English language preferences.
// Both choices persist in localStorage; on a first visit the theme follows
// the device's prefers-color-scheme setting.

const THEME_KEY = 'karnataka-tourism-theme';
const LANG_KEY = 'karnataka-tourism-lang';

function initialTheme() {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch { /* storage blocked: fall through to system preference */ }
  if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches) return 'dark';
  return 'light';
}

function initialLang() {
  try {
    const saved = localStorage.getItem(LANG_KEY);
    if (saved === 'kn' || saved === 'en') return saved;
  } catch { /* storage blocked: default to English */ }
  return 'en';
}

const PreferencesContext = createContext(null);
export const usePreferences = () => useContext(PreferencesContext);

export function PreferenceProvider({ children }) {
  const [theme, setTheme] = useState(initialTheme);
  const [lang, setLang] = useState(initialLang);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
    try { localStorage.setItem(THEME_KEY, theme); } catch { /* ignore */ }
  }, [theme]);

  useEffect(() => {
    document.documentElement.lang = lang === 'kn' ? 'kn' : 'en';
    try { localStorage.setItem(LANG_KEY, lang); } catch { /* ignore */ }
  }, [lang]);

  const toggleTheme = useCallback(() => setTheme((t) => (t === 'dark' ? 'light' : 'dark')), []);
  const t = useMemo(() => createTranslator(lang), [lang]);

  const value = useMemo(
    () => ({ theme, setTheme, toggleTheme, lang, setLang, t }),
    [theme, toggleTheme, lang, t],
  );
  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>;
}
