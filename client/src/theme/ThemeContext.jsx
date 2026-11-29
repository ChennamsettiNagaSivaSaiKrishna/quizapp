import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { applyTheme, findTheme } from './themes.js';

const KEY = 'quiz-appearance';
const ThemeContext = createContext(null);

function initial() {
  let saved = null;
  try {
    saved = JSON.parse(localStorage.getItem(KEY) || 'null');
  } catch {
    saved = null;
  }
  const systemDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
  return { themeId: findTheme(saved?.themeId).id, dark: typeof saved?.dark === 'boolean' ? saved.dark : systemDark };
}

// Applied before React renders, so the first paint already has the right colours.
export const initialAppearance = initial();
applyTheme(initialAppearance);

export function ThemeProvider({ children }) {
  const [appearance, setAppearance] = useState(initialAppearance);

  useEffect(() => {
    applyTheme(appearance);
    try {
      localStorage.setItem(KEY, JSON.stringify(appearance));
    } catch {
      // Private mode: the choice lasts for this visit only.
    }
  }, [appearance]);

  const setTheme = useCallback((themeId) => setAppearance((now) => ({ ...now, themeId })), []);
  const setDark = useCallback((dark) => setAppearance((now) => ({ ...now, dark })), []);
  const toggleDark = useCallback(() => setAppearance((now) => ({ ...now, dark: !now.dark })), []);

  const value = useMemo(() => ({ ...appearance, setTheme, setDark, toggleDark }), [appearance, setTheme, setDark, toggleDark]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export const useTheme = () => useContext(ThemeContext);
