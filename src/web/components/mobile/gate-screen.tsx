import type { FormEvent, ReactNode } from "react";
import { NexLogo } from "@/components/atoms/nex-logo";

export function GateScreen({
  notice,
  title,
  lead,
  children,
  action,
  onSubmit,
}: {
  notice?: ReactNode;
  title: string;
  lead: string;
  children?: ReactNode;
  action: ReactNode;
  onSubmit?: (event: FormEvent) => void;
}) {
  const Root = onSubmit ? "form" : "div";
  return (
    <Root
      onSubmit={onSubmit}
      className="flex h-full flex-col items-center overflow-y-auto px-7 pt-(--safe-top) text-center"
    >
      {notice && (
        <p className="mt-6 w-full rounded-menu bg-field px-4 py-3 text-sm text-ink-2">{notice}</p>
      )}
      <NexLogo height={64} className={notice ? "mt-10" : "mt-[70px]"} />
      <h1 className="mt-[22px] text-2xl font-semibold tracking-[-0.02em] text-ink">{title}</h1>
      <p className="mt-2 text-md text-ink-3">{lead}</p>
      {children}
      <div className="mt-auto w-full pt-8 pb-[max(24px,calc(var(--safe-bottom)+12px))]">
        {action}
      </div>
    </Root>
  );
}
