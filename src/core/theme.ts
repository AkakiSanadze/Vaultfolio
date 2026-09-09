import { AppTheme } from './models';

const THEME_STORAGE_KEY = 'vaultfolio_theme';

export function getStoredTheme(): AppTheme {
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    if (stored === 'system' || stored === 'dark' || stored === 'light') {
      return stored;
    }
  } catch {
    // localStorage might be unavailable in restricted environments
  }
  return 'system';
}

export function getSystemResolvedTheme(): 'dark' | 'light' {
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  }
  return 'dark';
}

export function applyTheme(theme: AppTheme): void {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // ignore
  }

  const resolved = theme === 'system' ? getSystemResolvedTheme() : theme;

  document.documentElement.setAttribute('data-theme', theme);
  document.documentElement.setAttribute('data-theme-applied', resolved);

  // Update theme-color meta tag for browser chrome / mobile status bar
  const metaThemeColor = document.querySelector('meta[name="theme-color"]');
  if (metaThemeColor) {
    metaThemeColor.setAttribute('content', resolved === 'light' ? '#f4f6f9' : '#080b0f');
  }

  // Dispatch custom event for components like canvas charts that need to re-render
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('vaultfolio_theme_changed', {
        detail: { theme, resolved },
      })
    );
  }
}

export function initTheme(): void {
  const currentTheme = getStoredTheme();
  applyTheme(currentTheme);

  // Listen for OS system theme preference changes
  if (typeof window !== 'undefined' && window.matchMedia) {
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = () => {
      const activeTheme = getStoredTheme();
      if (activeTheme === 'system') {
        applyTheme('system');
      }
    };

    if (typeof mediaQuery.addEventListener === 'function') {
      mediaQuery.addEventListener('change', handler);
    } else if (typeof (mediaQuery as any).addListener === 'function') {
      (mediaQuery as any).addListener(handler);
    }
  }
}

export function cycleTheme(current: AppTheme): AppTheme {
  // system -> light -> dark -> system
  if (current === 'system') return 'light';
  if (current === 'light') return 'dark';
  return 'system';
}
