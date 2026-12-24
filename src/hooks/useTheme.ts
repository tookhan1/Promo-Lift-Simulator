import { useState } from 'react';

export type Theme = 'dark' | 'light';

/** index.html reads the same key before the first paint, so a saved light mode never flashes dark */
export const THEME_STORAGE_KEY = 'promo-simulator-theme';

/** Dark unless light was chosen before. The colors of both modes are in index.css */
export function useTheme(): [Theme, () => void] {
  const [theme, setTheme] = useState<Theme>(() =>
    document.documentElement.dataset.theme === 'light' ? 'light' : 'dark',
  );

  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    const root = document.documentElement;
    // Hover fades are paused for the switch, so every color changes at the same moment
    root.classList.add('switching-theme');
    root.dataset.theme = next;
    void getComputedStyle(document.body).color; // makes the browser apply the new colors now
    root.classList.remove('switching-theme');
    setTheme(next);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // Private browsing can block storage. The switch still works for this visit
    }
  };

  return [theme, toggleTheme];
}
