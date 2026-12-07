import type { ReactNode } from "react";
import { ChevronDown, RotateCw } from "lucide-react";
import { ClaudeBrowsingBanner } from "@/components/browser/browser-chrome";
import { IconButton } from "@/components/atoms/icon-button";
import { StatusDot, type DotTone } from "@/components/atoms/status-dot";
import { BottomSheet } from "@/components/primitives/bottom-sheet";
import { Menu, MenuItem } from "@/components/primitives/menu";
import { splitAddress, type PhoneService } from "@/lib/mobile-browser";

export function PhoneAddressBar({
  address,
  tone,
  onReload,
  onPick,
}: {
  address: string;
  tone: DotTone;
  onReload?: () => void;
  onPick?: () => void;
}) {
  const { host, rest } = splitAddress(address);
  const label = (
    <>
      <StatusDot tone={tone} />
      <span className="min-w-0 truncate" title={address}>
        <span className="text-ink">{host}</span>
        <span className="text-ink-4">{rest}</span>
      </span>
      {onPick && (
        <ChevronDown width={14} height={14} strokeWidth={2.25} className="shrink-0 text-ink-4" />
      )}
    </>
  );
  return (
    <div className="mx-3 mb-2 flex h-10 shrink-0 items-center gap-1 rounded-field bg-field pr-1 pl-3 text-sm shadow-[inset_0_0_0_1px_var(--line-chip)]">
      {onPick ? (
        <button
          type="button"
          onClick={onPick}
          className="interactive press-wide flex h-full min-w-0 flex-1 cursor-pointer items-center gap-2 text-left select-none"
        >
          {label}
        </button>
      ) : (
        <span className="flex min-w-0 flex-1 items-center gap-2">{label}</span>
      )}
      {onReload && (
        <IconButton aria-label="Reload" onClick={onReload} className="size-8">
          <RotateCw width={15} height={15} strokeWidth={2} />
        </IconButton>
      )}
    </div>
  );
}

export function ServiceSheet({
  open,
  onOpenChange,
  services,
  selected,
  onSelect,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  services: readonly PhoneService[];
  selected: string | null;
  onSelect: (key: string | null) => void;
}) {
  return (
    <BottomSheet open={open} onOpenChange={onOpenChange} title="Open">
      <Menu>
        {services.map((service) => (
          <MenuItem
            key={service.key ?? ""}
            checked={service.key === selected}
            meta={<span className="truncate">{service.address}</span>}
            onSelect={() => {
              onSelect(service.key);
              onOpenChange(false);
            }}
          >
            {service.name}
          </MenuItem>
        ))}
      </Menu>
    </BottomSheet>
  );
}

// The task's page runs on another origin, so it keeps its script and storage but may never replace Nex itself.
const TASK_PAGE_SANDBOX =
  "allow-scripts allow-same-origin allow-forms allow-modals allow-downloads allow-popups allow-popups-to-escape-sandbox";

export function BrowserFrame({ src, title }: { src: string; title: string }) {
  return (
    <iframe
      key={src}
      src={src}
      title={title}
      sandbox={TASK_PAGE_SANDBOX}
      className="enter-fade min-h-0 w-full flex-1 border-0 bg-page"
    />
  );
}

export function DrivenFrame({ image }: { image: string | null }) {
  return (
    <div className="flex min-h-0 flex-1 items-start justify-center overflow-y-auto bg-inset">
      {image && <img src={image} alt="What Claude sees on your Mac" className="w-full" />}
    </div>
  );
}

export function BrowserNote({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-4 px-6 pt-16 text-center">
      <p className="text-md text-ink-3">{children}</p>
      {action}
    </div>
  );
}

export function MobileBrowser({
  bar,
  driving,
  onTakeOver,
  children,
}: {
  bar: ReactNode;
  driving: string | null;
  onTakeOver: () => void;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col pt-1">
      {bar}
      {driving !== null && <ClaudeBrowsingBanner status={driving} onTakeOver={onTakeOver} />}
      {children}
    </div>
  );
}
