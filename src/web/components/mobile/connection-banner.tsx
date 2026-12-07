import { Shimmer } from "@/components/atoms/shimmer";
import { StatusDot } from "@/components/atoms/status-dot";
import { Expand } from "@/components/atoms/expand";
import { useConnectionStore } from "@/mobile/connection";

export function ConnectionBanner() {
  const status = useConnectionStore((s) => s.status);
  return (
    <Expand open={status !== "online"}>
      <div
        role="status"
        className="mx-3 mt-1 flex h-9 items-center gap-2 rounded-full bg-field px-3.5 text-sm text-ink-2"
      >
        {status === "offline" ? (
          <>
            <StatusDot tone="red" />
            Can’t reach your Mac
          </>
        ) : (
          <>
            <StatusDot tone="orange" />
            <Shimmer>Reconnecting…</Shimmer>
          </>
        )}
      </div>
    </Expand>
  );
}
