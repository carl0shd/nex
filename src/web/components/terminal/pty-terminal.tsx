import { useEffect, useRef, type Ref } from "react";
import { createPtyLink, type PtyLink } from "@/components/terminal/pty-link";
import {
  TerminalSurface,
  type TerminalHandle,
  type TerminalSize,
} from "@/components/terminal/terminal-surface";
import { takePrefill } from "@/lib/terminal-prefill";
import { useAttentionStore } from "@/stores/attention.store";

const PREFILL_DELAY_MS = 300;

export function PtyTerminal({
  terminalId,
  autoFocus,
  ref,
  className,
}: {
  terminalId: string;
  autoFocus?: boolean;
  ref?: Ref<TerminalHandle>;
  className?: string;
}) {
  const surfaceRef = useRef<TerminalHandle | null>(null);
  const linkRef = useRef<PtyLink | null>(null);
  const windowVisible = useAttentionStore((s) => s.windowVisible);
  const link = () => (linkRef.current ??= createPtyLink(terminalId, surfaceRef));

  useEffect(() => () => linkRef.current?.close(), []);

  useEffect(() => linkRef.current?.setWindowVisible(windowVisible), [windowVisible]);

  const connect = async (size: TerminalSize) => {
    await link().open(useAttentionStore.getState().windowVisible);
    await window.api.ptyEnsure(terminalId, size.cols, size.rows);
    const prefill = takePrefill(terminalId);
    if (prefill) setTimeout(() => window.api.ptyWrite(terminalId, prefill), PREFILL_DELAY_MS);
  };

  return (
    <TerminalSurface
      ref={(handle) => {
        if (handle) surfaceRef.current = handle;
        if (typeof ref === "function") ref(handle);
        else if (ref) ref.current = handle;
      }}
      autoFocus={autoFocus}
      onOpen={(size) => void connect(size)}
      onResize={({ cols, rows }) => window.api.ptyResize(terminalId, cols, rows)}
      onData={(data) => window.api.ptyWrite(terminalId, data)}
      className={className}
    />
  );
}
