import { useEffect, useState } from "react";
import { Expand } from "@/components/atoms/expand";
import { NotificationsRow } from "@/components/mobile/notifications-row";
import { prefetchPushKey, pushPermission, turnOnPush } from "@/mobile/push";

const DISMISSED_KEY = "nex-mobile-push-row";

function readDismissed(): boolean {
  try {
    return localStorage.getItem(DISMISSED_KEY) === "dismissed";
  } catch {
    return false;
  }
}

function writeDismissed() {
  try {
    localStorage.setItem(DISMISSED_KEY, "dismissed");
  } catch {
    // Without storage the row comes back on the next launch.
  }
}

export function AppNotificationsRow() {
  const [open, setOpen] = useState(() => pushPermission() === "default" && !readDismissed());
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (open) void prefetchPushKey().catch(() => {});
  }, [open]);

  const turnOn = () => {
    setBusy(true);
    setFailed(false);
    turnOnPush()
      .then((permission) => setOpen(permission === "default"))
      .catch(() => setFailed(true))
      .finally(() => setBusy(false));
  };

  const dismiss = () => {
    writeDismissed();
    setOpen(false);
  };

  return (
    <Expand open={open}>
      <NotificationsRow busy={busy} failed={failed} onTurnOn={turnOn} onDismiss={dismiss} />
    </Expand>
  );
}
