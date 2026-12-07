import type { FormEvent } from "react";
import { Button } from "@/components/atoms/button";
import { CodeField } from "@/components/atoms/code-field";
import { Spinner } from "@/components/atoms/spinner";
import { StatusDot } from "@/components/atoms/status-dot";
import { GateScreen } from "@/components/mobile/gate-screen";

const CODE_LENGTH = 6;
const INSTALL_FIRST =
  "Tap Share › Add to Home Screen first, then open Nex from there to keep it one tap away.";

export function PairScreen({
  host,
  tailnet,
  installed,
  code,
  onCodeChange,
  onConnect,
  connecting,
  error,
}: {
  host: string | null;
  tailnet: boolean;
  installed: boolean;
  code: string;
  onCodeChange: (code: string) => void;
  onConnect: (code: string) => void;
  connecting: boolean;
  error: string | null;
}) {
  const ready = code.length === CODE_LENGTH && !connecting;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (ready) onConnect(code);
  };

  return (
    <GateScreen
      onSubmit={submit}
      notice={installed ? undefined : INSTALL_FIRST}
      title="Connect to your Mac"
      lead={
        host
          ? `Enter the code shown in Nex on ${host}.`
          : "Enter the code shown in Nex on your Mac."
      }
      action={
        <Button type="submit" variant="primary" size="touch" className="w-full" disabled={!ready}>
          {connecting ? <Spinner className="size-4 border-t-on-accent" /> : "Connect"}
        </Button>
      }
    >
      <CodeField
        className="mt-[30px]"
        label="Code from Nex"
        length={CODE_LENGTH}
        value={code}
        onChange={onCodeChange}
        onComplete={onConnect}
        invalid={Boolean(error)}
        disabled={connecting}
      />
      <p role="status" className="mt-3 min-h-5 text-sm text-red">
        {error}
      </p>
      {host && (
        <div className="mt-3 inline-flex h-[34px] max-w-full items-center gap-2 rounded-full bg-field px-3.5 text-sm text-ink-2">
          <StatusDot tone="green" />
          <span className="truncate" title={host}>
            {tailnet ? `${host} · through Tailscale` : host}
          </span>
        </div>
      )}
    </GateScreen>
  );
}
