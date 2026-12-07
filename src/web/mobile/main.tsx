import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";
import "../styles/globals.css";
import "./mobile.css";

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { forcePopoverPresentation } from "@/hooks/use-popover-presentation";
import { applyTheme } from "@/lib/theme";
import { useSettingsStore } from "@/stores/settings.store";
import { MobileRoot } from "./mobile-root";
import { openTaskMessage, taskHash } from "./open-task";
import { readPhoneTheme } from "./phone-theme";
import { followThemeColor } from "./theme-color";

// iOS only runs `:active` press styles once the page has a touch listener.
document.addEventListener("touchstart", () => {}, { passive: true });

const theme = readPhoneTheme();
useSettingsStore.setState({ theme, resolvedTheme: applyTheme(theme) });
followThemeColor();
forcePopoverPresentation("sheet");

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <MobileRoot />
  </StrictMode>,
);

if ("serviceWorker" in navigator) {
  void navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {});
  navigator.serviceWorker.addEventListener("message", (event: MessageEvent<unknown>) => {
    const sessionId = openTaskMessage(event.data);
    if (sessionId) location.hash = taskHash(sessionId);
  });
  navigator.serviceWorker.startMessages();
}
