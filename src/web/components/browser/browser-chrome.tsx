import { useEffect, useState, type ReactNode } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  Ellipsis,
  Globe,
  Hand,
  Lock,
  Maximize2,
  MousePointer2,
  Plus,
  RotateCw,
  Smartphone,
  X,
} from "lucide-react";
import { IconButton } from "@/components/atoms/icon-button";
import { Button } from "@/components/atoms/button";
import { ClaudeTile } from "@/components/atoms/agent-tile";
import { DitherField } from "@/components/atoms/dither-field";
import { Shimmer } from "@/components/atoms/shimmer";
import { AnchoredPopover } from "@/components/primitives/anchored-popover";
import { BrowserMenu, type BrowserMenuProps } from "@/components/browser/browser-menu";
import { splitUrl } from "@/components/browser/address";
import { DITHER_COLUMN_START_PX, DITHER_COLUMN_STEP_PX, DITHER_OFFSETS } from "@/lib/dither";
import { cn } from "@/lib/utils";

const DITHER_FIELD_END_PX = DITHER_COLUMN_START_PX + DITHER_OFFSETS.length * DITHER_COLUMN_STEP_PX;

export interface BrowserTab {
  id: string;
  title: string;
}

export function ChromeButton({
  label,
  pressed = false,
  disabled = false,
  onClick,
  children,
}: {
  label: string;
  pressed?: boolean;
  disabled?: boolean;
  onClick?: () => void;
  children: ReactNode;
}) {
  return (
    <IconButton
      size="sm"
      aria-label={label}
      title={label}
      pressed={pressed}
      disabled={disabled}
      onClick={onClick}
      className="disabled:pointer-events-none disabled:opacity-40"
    >
      {children}
    </IconButton>
  );
}

export function BrowserTabs({
  tabs,
  active,
  onSelect,
  onClose,
  onNew,
  phone,
  onTogglePhone,
  onFullScreen,
  menu,
}: {
  tabs: readonly BrowserTab[];
  active: string;
  onSelect?: (id: string) => void;
  onClose?: (id: string) => void;
  onNew?: () => void;
  phone: boolean;
  onTogglePhone?: () => void;
  onFullScreen?: () => void;
  menu: BrowserMenuProps;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  return (
    <div className="flex h-[42px] shrink-0 items-center gap-1 px-2">
      {tabs.map((tab) => {
        const selected = tab.id === active;
        return (
          <div
            key={tab.id}
            className={cn(
              "flex h-[30px] max-w-[220px] items-center gap-2 rounded-control pr-1.5 pl-2.5 text-xs",
              selected ? "bg-elevated text-ink shadow-tab" : "text-ink-3",
            )}
          >
            <button
              type="button"
              onClick={() => onSelect?.(tab.id)}
              className="interactive press-wide flex min-w-0 cursor-pointer items-center gap-2 select-none hover:text-ink"
            >
              <span className="size-3.5 shrink-0 rounded-[4px] bg-ink" />
              <span className="truncate">{tab.title}</span>
            </button>
            <button
              type="button"
              aria-label={`Close ${tab.title}`}
              onClick={() => onClose?.(tab.id)}
              className="interactive press flex size-5 cursor-pointer items-center justify-center rounded-[5px] text-ink-4 select-none hover:bg-hover hover:text-ink-2"
            >
              <X width={11} height={11} strokeWidth={2.25} />
            </button>
          </div>
        );
      })}
      <ChromeButton label="New tab" onClick={onNew}>
        <Plus width={13} height={13} strokeWidth={2.25} />
      </ChromeButton>
      <span className="ml-auto flex items-center gap-0.5">
        <ChromeButton label="Phone viewport" pressed={phone} onClick={onTogglePhone}>
          <Smartphone width={13} height={13} strokeWidth={2} />
        </ChromeButton>
        <AnchoredPopover
          open={menuOpen}
          onOpenChange={setMenuOpen}
          side="bottom"
          align="end"
          trigger={
            <ChromeButton
              label="More"
              pressed={menuOpen}
              onClick={() => setMenuOpen((open) => !open)}
            >
              <Ellipsis width={14} height={14} strokeWidth={2} />
            </ChromeButton>
          }
        >
          <BrowserMenu {...menu} />
        </AnchoredPopover>
        <ChromeButton label="Full screen" onClick={onFullScreen}>
          <Maximize2 width={13} height={13} strokeWidth={2} />
        </ChromeButton>
      </span>
    </div>
  );
}

export function AddressBar({
  url,
  onNavigate,
  onBack,
  onForward,
  onReload,
  onStop,
  canGoBack = true,
  canGoForward = true,
  loading = false,
  picking = false,
  onTogglePicker,
  onScreenshot,
  trailing,
}: {
  url: string;
  onNavigate?: (url: string) => void;
  onBack?: () => void;
  onForward?: () => void;
  onReload?: () => void;
  onStop?: () => void;
  canGoBack?: boolean;
  canGoForward?: boolean;
  loading?: boolean;
  picking?: boolean;
  onTogglePicker?: () => void;
  onScreenshot?: () => void;
  trailing?: ReactNode;
}) {
  const [draft, setDraft] = useState<string | null>(url ? null : "");
  const [shownUrl, setShownUrl] = useState(url);
  if (url !== shownUrl) {
    setShownUrl(url);
    setDraft(url ? null : "");
  }
  const { host, rest, secure } = splitUrl(url);
  const editing = draft !== null;
  return (
    <div className="flex h-10 shrink-0 items-center gap-1 px-2">
      <ChromeButton label="Back" disabled={!canGoBack} onClick={onBack}>
        <ArrowLeft width={13} height={13} strokeWidth={2} />
      </ChromeButton>
      <ChromeButton label="Forward" disabled={!canGoForward} onClick={onForward}>
        <ArrowRight width={13} height={13} strokeWidth={2} />
      </ChromeButton>
      {loading && onStop ? (
        <ChromeButton label="Stop" onClick={onStop}>
          <X width={13} height={13} strokeWidth={2} />
        </ChromeButton>
      ) : (
        <ChromeButton label="Reload" disabled={!url} onClick={onReload}>
          <RotateCw width={13} height={13} strokeWidth={2} />
        </ChromeButton>
      )}
      <label className="interactive flex h-[30px] min-w-0 flex-1 cursor-text items-center gap-2 rounded-control bg-field px-3 text-2xs shadow-[inset_0_0_0_1px_var(--line-chip)] focus-within:shadow-focus">
        {secure ? (
          <Lock width={11} height={11} strokeWidth={2} className="shrink-0 text-ink-4" />
        ) : (
          <Globe width={11} height={11} strokeWidth={2} className="shrink-0 text-ink-4" />
        )}
        {editing ? (
          <input
            autoFocus={Boolean(url)}
            aria-label="Address"
            placeholder="Search or type an address"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onFocus={(event) => event.target.select()}
            onBlur={() => url && setDraft(null)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && draft.trim()) {
                onNavigate?.(draft);
                if (url) setDraft(null);
              }
              if (event.key === "Escape" && url) setDraft(null);
            }}
            className="min-w-0 flex-1 bg-transparent text-ink outline-none select-text placeholder:text-ink-4"
          />
        ) : (
          <button
            type="button"
            onClick={() => setDraft(url)}
            className="min-w-0 flex-1 cursor-text truncate text-left"
          >
            <span className="text-ink">{host}</span>
            <span className="text-ink-4">{rest}</span>
          </button>
        )}
      </label>
      {onTogglePicker && (
        <ChromeButton label="Pick an element" pressed={picking} onClick={onTogglePicker}>
          <MousePointer2 width={13} height={13} strokeWidth={2} />
        </ChromeButton>
      )}
      {onScreenshot && (
        <ChromeButton label="Screenshot" onClick={onScreenshot}>
          <Camera width={13} height={13} strokeWidth={2} />
        </ChromeButton>
      )}
      {trailing}
    </div>
  );
}

const BANNER_DITHER_SHARE = 0.5;

function useWidth() {
  const [width, setWidth] = useState(0);
  const [node, setNode] = useState<HTMLElement | null>(null);
  useEffect(() => {
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(node);
    return () => observer.disconnect();
  }, [node]);
  return [width, setNode] as const;
}

export function ClaudeBrowsingBanner({
  status,
  onTakeOver,
}: {
  status: string;
  onTakeOver?: () => void;
}) {
  const [width, measure] = useWidth();
  const fieldWidth = Math.max(DITHER_FIELD_END_PX, width * BANNER_DITHER_SHARE);
  const step = (fieldWidth - DITHER_COLUMN_START_PX) / DITHER_OFFSETS.length;
  return (
    <div
      ref={measure}
      role="status"
      className="enter-toast relative isolate mx-2 mb-1.5 flex h-8 shrink-0 items-center gap-2 overflow-hidden rounded-field bg-surface-raised pr-1 pl-1.5 shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--green)_30%,transparent)]"
    >
      <div aria-hidden className="absolute inset-y-0 left-0" style={{ width: fieldWidth }}>
        <DitherField column={0} family="green" step={step} className="-scale-x-100" />
      </div>
      <ClaudeTile size={18} className="relative" />
      <span className="relative flex min-w-0 items-center gap-2 rounded-[5px] bg-surface-raised/88 px-1">
        <span className="text-xs font-medium whitespace-nowrap text-ink">Claude is driving</span>
        <Shimmer className="truncate text-xs">{status}</Shimmer>
      </span>
      <Button variant="quiet" size="xs" onClick={onTakeOver} className="relative ml-auto shrink-0">
        <Hand width={12} height={12} strokeWidth={2} />
        Take over
      </Button>
    </div>
  );
}
