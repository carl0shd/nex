import { useEffect, useState } from "react";
import type { MobileStatus } from "@native/mobile/types";
import { ConnectPhoneDialog } from "@/components/phone/connect-phone-dialog";
import { notifyCompact } from "@/lib/notify";

const EXPIRY_SLACK_MS = 250;

export function AppPhonePanel() {
  const [status, setStatus] = useState<MobileStatus | null>(null);

  useEffect(() => {
    let live = true;
    const show = (next: MobileStatus | undefined) => {
      if (live && next) setStatus(next);
    };
    const refetch = () => void window.api.getMobileStatus().then(show);
    const unsubscribe = window.api.onMobileChanged(refetch);
    void window.api.openMobilePairing().then(show);
    return () => {
      live = false;
      unsubscribe();
      void window.api.closeMobilePairing();
    };
  }, []);

  const expiresAt = status?.codeExpiresAt ?? null;
  useEffect(() => {
    if (expiresAt === null) return;
    let live = true;
    const timer = setTimeout(
      () =>
        void window.api.getMobileStatus().then((next) => {
          if (live) setStatus(next);
        }),
      Math.max(expiresAt - Date.now(), 0) + EXPIRY_SLACK_MS,
    );
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [expiresAt]);

  const disconnect = async (id: string) => {
    const name = status?.devices.find((device) => device.id === id)?.name ?? "Phone";
    try {
      setStatus(await window.api.removeMobileDevice(id));
      notifyCompact({ tone: "neutral", title: `${name} disconnected` });
    } catch {
      notifyCompact({ tone: "red", title: `Couldn’t disconnect ${name}` });
    }
  };

  return (
    <ConnectPhoneDialog
      status={status}
      onOpenEnableUrl={(url) => void window.api.openExternalUrl(url)}
      onDisconnect={(id) => void disconnect(id)}
    />
  );
}
