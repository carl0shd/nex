import { Globe, RotateCw, TriangleAlert } from "lucide-react";
import { Button } from "@/components/atoms/button";
import { splitUrl } from "@/components/browser/address";

export interface BrowserShortcut {
  label: string;
  url: string;
}

export function BrowserStart({
  shortcuts,
  onOpen,
}: {
  shortcuts: readonly BrowserShortcut[];
  onOpen: (url: string) => void;
}) {
  return (
    <div className="enter-step flex h-full flex-col items-center justify-center gap-1.5 px-6 text-center">
      <Globe width={22} height={22} strokeWidth={1.75} className="mb-1.5 text-ink-4" />
      <span className="text-sm text-ink-3">Open a page</span>
      <span className="text-xs text-ink-4">
        {shortcuts.length > 0
          ? "Type an address above, or open one of this task’s."
          : "Type an address or a search above."}
      </span>
      {shortcuts.length > 0 && (
        <span className="mt-2.5 flex max-w-full flex-wrap justify-center gap-1.5">
          {shortcuts.map((shortcut) => (
            <Button
              key={shortcut.url}
              size="xs"
              title={shortcut.url}
              onClick={() => onOpen(shortcut.url)}
              className="max-w-[240px]"
            >
              <span className="truncate">{shortcut.label}</span>
            </Button>
          ))}
        </span>
      )}
    </div>
  );
}

export function BrowserError({
  url,
  description,
  onRetry,
}: {
  url: string;
  description: string;
  onRetry: () => void;
}) {
  return (
    <div className="enter-step absolute inset-0 z-10 flex flex-col items-center justify-center gap-1.5 bg-canvas px-6 text-center">
      <TriangleAlert width={22} height={22} strokeWidth={1.75} className="mb-1.5 text-orange" />
      <span className="max-w-full truncate text-sm text-ink-2">
        Couldn’t open {splitUrl(url).host}
      </span>
      <span className="font-mono text-2xs text-ink-4">{description}</span>
      <Button size="sm" className="mt-2.5" onClick={onRetry}>
        <RotateCw width={12} height={12} strokeWidth={2} />
        Try again
      </Button>
    </div>
  );
}
