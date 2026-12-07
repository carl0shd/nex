import { useState } from "react";
import { PairScreen } from "@/components/mobile/pair-screen";

const PAIR_ERRORS: Record<number, string> = {
  401: "That code didn’t match. Check Nex on your Mac and try again.",
  403: "Open Connect your phone in Nex on your Mac first.",
  429: "Too many tries. Wait a few minutes and try again.",
};
const UNREACHABLE = "Can’t reach your Mac. Make sure Nex is open.";

const isInstalled = () =>
  window.matchMedia("(display-mode: standalone)").matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

export function AppPairScreen({
  host,
  tailnet,
  onPaired,
}: {
  host: string | null;
  tailnet: boolean;
  onPaired: () => void;
}) {
  const [code, setCode] = useState("");
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const connect = async (entered: string) => {
    if (connecting) return;
    setConnecting(true);
    setError(null);
    try {
      const response = await fetch("/api/pair", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: entered }),
      });
      if (response.ok) return onPaired();
      setError(PAIR_ERRORS[response.status] ?? UNREACHABLE);
      setCode("");
    } catch {
      setError(UNREACHABLE);
    } finally {
      setConnecting(false);
    }
  };

  return (
    <PairScreen
      host={host}
      tailnet={tailnet}
      installed={isInstalled()}
      code={code}
      onCodeChange={(next) => {
        setCode(next);
        if (next) setError(null);
      }}
      onConnect={(entered) => void connect(entered)}
      connecting={connecting}
      error={error}
    />
  );
}
