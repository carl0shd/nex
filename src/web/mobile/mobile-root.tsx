import { useEffect } from "react";
import { AppPairScreen } from "@/components/mobile/app-pair-screen";
import { UnreachableScreen } from "@/components/mobile/unreachable-screen";
import { useSystemTheme } from "@/hooks/use-system-theme";
import { useBootStore } from "./boot";
import { MobileApp } from "./mobile-app";

export function MobileRoot() {
  useSystemTheme();
  const boot = useBootStore((s) => s.boot);
  const checking = useBootStore((s) => s.checking);
  const check = useBootStore((s) => s.check);

  useEffect(() => void check(), [check]);

  switch (boot.kind) {
    case "checking":
      return null;
    case "pair":
      return (
        <AppPairScreen host={boot.host} tailnet={boot.tailnet} onPaired={() => location.reload()} />
      );
    case "unreachable":
      return <UnreachableScreen checking={checking} onRetry={() => void check()} />;
    case "app":
      return <MobileApp />;
  }
}
