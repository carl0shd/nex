import { useState, type ReactNode } from "react";
import { Copy, Ellipsis, ExternalLink, Smartphone } from "lucide-react";
import { AddressBar, ChromeButton } from "@/components/browser/browser-chrome";
import { BrowserViewport, type ViewportDevice } from "@/components/browser/browser-viewport";
import { AnchoredPopover } from "@/components/primitives/anchored-popover";
import { Menu, MenuItem } from "@/components/primitives/menu";

export interface BrowserControls {
  onNavigate: (input: string) => void;
  onBack: () => void;
  onForward: () => void;
  onReload: () => void;
  onStop: () => void;
  onOpenExternal: () => void;
  onCopyUrl: () => void;
}

function PageMenu({
  onOpenExternal,
  onCopyUrl,
}: Pick<BrowserControls, "onOpenExternal" | "onCopyUrl">) {
  const [open, setOpen] = useState(false);
  const run = (action: () => void) => () => {
    setOpen(false);
    action();
  };
  return (
    <AnchoredPopover
      open={open}
      onOpenChange={setOpen}
      side="bottom"
      align="end"
      strategy="fixed"
      trigger={
        <ChromeButton label="More" pressed={open} onClick={() => setOpen((value) => !value)}>
          <Ellipsis width={14} height={14} strokeWidth={2} />
        </ChromeButton>
      }
    >
      <Menu width={210}>
        <MenuItem icon={ExternalLink} onSelect={run(onOpenExternal)}>
          Open in your browser
        </MenuItem>
        <MenuItem icon={Copy} onSelect={run(onCopyUrl)}>
          Copy address
        </MenuItem>
      </Menu>
    </AnchoredPopover>
  );
}

export function BrowserPanel({
  url,
  loading,
  canGoBack,
  canGoForward,
  device,
  onDeviceChange,
  controls,
  overlay,
  children,
}: {
  url: string;
  loading: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  device: ViewportDevice;
  onDeviceChange: (device: ViewportDevice) => void;
  controls: BrowserControls;
  overlay?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <AddressBar
        url={url}
        loading={loading}
        canGoBack={canGoBack}
        canGoForward={canGoForward}
        onNavigate={controls.onNavigate}
        onBack={controls.onBack}
        onForward={controls.onForward}
        onReload={controls.onReload}
        onStop={controls.onStop}
        trailing={
          <>
            <ChromeButton
              label="Phone viewport"
              pressed={device === "phone"}
              onClick={() => onDeviceChange(device === "phone" ? "desktop" : "phone")}
            >
              <Smartphone width={13} height={13} strokeWidth={2} />
            </ChromeButton>
            {url && (
              <PageMenu onOpenExternal={controls.onOpenExternal} onCopyUrl={controls.onCopyUrl} />
            )}
          </>
        }
      />
      <BrowserViewport device={device} overlay={overlay}>
        {children}
      </BrowserViewport>
    </div>
  );
}
