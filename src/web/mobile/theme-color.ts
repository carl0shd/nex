import { useSettingsStore } from "@/stores/settings.store";

function paint() {
  const color = getComputedStyle(document.documentElement).getPropertyValue("--page").trim();
  if (!color) return;
  const metas = document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]');
  metas.forEach((meta, index) => {
    if (index > 0) return meta.remove();
    meta.removeAttribute("media");
    meta.content = color;
  });
}

export function followThemeColor(): () => void {
  paint();
  return useSettingsStore.subscribe((state, previous) => {
    if (state.resolvedTheme !== previous.resolvedTheme) paint();
  });
}
