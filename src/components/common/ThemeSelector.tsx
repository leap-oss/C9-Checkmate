"use client";

import { useEffect, useState } from "react";
import { Monitor, Moon, Sun } from "lucide-react";

type Theme = "system" | "light" | "dark";
export function ThemeSelector() {
  const [theme, setTheme] = useState<Theme>("system");
  useEffect(() => {
    try {
      const saved = localStorage.getItem("checkmate-theme");
      if (saved === "light" || saved === "dark") setTheme(saved);
    } catch { /* System preference works without storage. */ }
  }, []);
  function changeTheme(value: Theme) {
    setTheme(value);
    document.documentElement.dataset.theme = value;
    try { localStorage.setItem("checkmate-theme", value); } catch { /* Optional persistence. */ }
  }
  const Icon = theme === "system" ? Monitor : theme === "light" ? Sun : Moon;
  const nextTheme: Theme = theme === "system" ? "light" : theme === "light" ? "dark" : "system";
  return <button type="button" aria-label={`Theme: ${theme}. Switch to ${nextTheme}`} title={`Theme: ${theme} · Switch to ${nextTheme}`} onClick={() => changeTheme(nextTheme)} className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-line bg-surface-2 text-ink">
    <Icon aria-hidden="true" className="h-4 w-4" />
  </button>;
}
