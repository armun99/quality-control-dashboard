import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

export type Theme = "light" | "dark" | "legendary";

/** Themes with animated full-bleed backgrounds + translucent chrome. */
export const IMMERSIVE_THEMES = new Set<Theme>(["legendary"]);

export function isImmersiveTheme(theme: Theme): boolean {
  return IMMERSIVE_THEMES.has(theme);
}

export const THEME_OPTIONS: { value: Theme; label: string }[] = [
  { value: "light", label: "Light mode" },
  { value: "dark", label: "Dark mode" },
  { value: "legendary", label: "Galaxy mode" },
];

const STORAGE_KEY = "taraz-theme";

export function applyTheme(theme: Theme) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.classList.remove("dark", "legendary", "neon-night", "immersive");
  if (theme === "dark") {
    root.classList.add("dark");
  } else if (theme === "legendary") {
    root.classList.add("dark", "legendary", "immersive");
  }
  root.style.colorScheme = theme === "light" ? "light" : "dark";
  root.dataset.theme = theme;
}

function isTheme(value: string | null): value is Theme {
  return value === "light" || value === "dark" || value === "legendary";
}

function migrateThemeId(value: string | null): Theme | null {
  if (!value) return null;
  if (value === "neon-night") return "dark";
  if (isTheme(value)) return value;
  return null;
}

function readInitial(): Theme {
  if (typeof window === "undefined") return "light";
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    const migrated = migrateThemeId(saved);
    if (migrated) {
      if (saved !== migrated) {
        try {
          window.localStorage.setItem(STORAGE_KEY, migrated);
        } catch {
          /* ignore */
        }
      }
      return migrated;
    }
  } catch {
    /* ignore */
  }
  const root = document.documentElement;
  if (root.classList.contains("legendary") || root.dataset.theme === "legendary") {
    return "legendary";
  }
  if (root.classList.contains("dark")) return "dark";
  if (window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches) {
    return "dark";
  }
  return "light";
}

type ThemeContextValue = {
  theme: Theme;
  setTheme: (next: Theme) => void;
  toggleTheme: () => void;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<Theme>(() => readInitial());

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  const setTheme = useCallback((next: Theme) => {
    setThemeState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      /* ignore */
    }
  }, []);

  const toggleTheme = useCallback(() => {
    const order: Theme[] = ["light", "dark", "legendary"];
    const idx = order.indexOf(theme);
    setTheme(order[(idx + 1) % order.length]!);
  }, [theme, setTheme]);

  const value = useMemo(
    () => ({ theme, setTheme, toggleTheme }),
    [theme, setTheme, toggleTheme],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error("useTheme must be used within ThemeProvider");
  }
  return ctx;
}
