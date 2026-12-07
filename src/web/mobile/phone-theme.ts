import type { ThemePreference } from "@/lib/theme";

const KEY = "nex-phone-theme";
const CHOICES: readonly ThemePreference[] = ["system", "dark", "light"];

export function readPhoneTheme(): ThemePreference {
  try {
    const stored = localStorage.getItem(KEY);
    return CHOICES.find((choice) => choice === stored) ?? "system";
  } catch {
    return "system";
  }
}

export function writePhoneTheme(theme: ThemePreference): void {
  try {
    localStorage.setItem(KEY, theme);
  } catch {
    /* private mode keeps the theme for this visit only */
  }
}
