import { useEffect, useState, type ReactNode } from "react";
import { Check, Copy, Plus, Smartphone } from "lucide-react";
import type { MobileDeviceSummary, MobileStatus } from "@native/mobile/types";
import { Button } from "@/components/atoms/button";
import { DitherProgress } from "@/components/atoms/dither-progress";
import { IconButton } from "@/components/atoms/icon-button";
import { QrCode } from "@/components/atoms/qr-code";
import { Shimmer } from "@/components/atoms/shimmer";
import { StatusDot, type DotTone } from "@/components/atoms/status-dot";
import { StatusPill } from "@/components/atoms/status-pill";
import { relativeTime } from "@/lib/relative-time";

const ACTIVE_MS = 2 * 60_000;
const COPIED_MS = 1500;
const DEVICE_TICK_MS = 30_000;
const CODE_LIFETIME_MS = 60_000;
const QR_SIZE = 124;

type Reach = { tone: "green" | "orange" | "neutral"; label: string };

function reachOf(status: MobileStatus): Reach {
  if (!status.listening) return { tone: "orange", label: "Off" };
  if (status.tailscale === "checking") return { tone: "neutral", label: "Checking" };
  if (status.tailscale === "needsHttps") return { tone: "orange", label: "Needs HTTPS" };
  if (status.tailscale !== "ready") return { tone: "orange", label: "Needs Tailscale" };
  const now = Date.now();
  const active = status.devices.some(
    (device) => device.connected || now - device.lastSeenAt < ACTIVE_MS,
  );
  return active ? { tone: "green", label: "Connected" } : { tone: "green", label: "Ready" };
}

function useNow(every: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), every);
    return () => clearInterval(timer);
  }, [every]);
  return now;
}

function CopyButton({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), COPIED_MS);
    return () => clearTimeout(timer);
  }, [copied]);
  return (
    <IconButton
      aria-label={copied ? "Copied" : "Copy address"}
      title={copied ? "Copied" : "Copy address"}
      size="sm"
      className="size-[26px] shrink-0"
      onClick={() => void navigator.clipboard.writeText(value).then(() => setCopied(true))}
    >
      {copied ? (
        <Check width={13} height={13} strokeWidth={2} />
      ) : (
        <Copy width={13} height={13} strokeWidth={2} />
      )}
    </IconButton>
  );
}

function CodeTimer({ expiresAt }: { expiresAt: number }) {
  const now = useNow(1000);
  const left = Math.max(0, expiresAt - now);
  return <DitherProgress value={(left / CODE_LIFETIME_MS) * 100} className="mt-3 w-full" />;
}

function CodeSeconds({ expiresAt }: { expiresAt: number }) {
  const now = useNow(1000);
  return (
    <span className="ml-auto text-2xs text-ink-4 tabular-nums">
      new in {Math.max(0, Math.ceil((expiresAt - now) / 1000))} s
    </span>
  );
}

function PairingCode({ status }: { status: MobileStatus }) {
  if (status.locked) {
    return <span className="text-sm text-ink-2">Too many wrong codes. Try again soon.</span>;
  }
  if (!status.code) return <Shimmer className="text-sm">Making a code…</Shimmer>;
  return (
    <>
      <div className="flex items-center">
        <span className="text-xs text-ink-3">Pairing code</span>
        {status.codeExpiresAt && <CodeSeconds expiresAt={status.codeExpiresAt} />}
      </div>
      <div
        aria-label={`Pairing code ${status.code}`}
        className="mt-2 flex items-center gap-2.5 select-text"
      >
        <span className="text-3xl leading-9 font-semibold tracking-[-0.01em] text-ink tabular-nums italic">
          {status.code}
        </span>
      </div>
      {status.codeExpiresAt && <CodeTimer expiresAt={status.codeExpiresAt} />}
    </>
  );
}

function Pairing({ status }: { status: MobileStatus }) {
  const address = status.address ?? status.localAddress;
  return (
    <>
      <div className="flex gap-4 p-4">
        {status.address ? (
          <QrCode value={status.address} size={QR_SIZE} />
        ) : (
          <div
            className="flex shrink-0 items-center justify-center bg-field p-3.5 text-center text-2xs leading-4 text-ink-4 shadow-hairline"
            style={{ width: QR_SIZE, height: QR_SIZE }}
          >
            The code to scan shows once HTTPS is on
          </div>
        )}
        <div className="flex min-w-0 flex-1 flex-col justify-center">
          <PairingCode status={status} />
        </div>
      </div>
      <div className="mx-4 mb-3.5 flex h-[34px] items-center gap-2 rounded-field bg-field pr-1 pl-[11px]">
        <span title={address} className="min-w-0 flex-1 truncate text-xs text-ink-2 select-text">
          {address}
        </span>
        {!status.address && <span className="shrink-0 text-2xs text-ink-4">This Mac</span>}
        <CopyButton value={address} />
      </div>
    </>
  );
}

function Device({
  device,
  now,
  onDisconnect,
}: {
  device: MobileDeviceSummary;
  now: number;
  onDisconnect: () => void;
}) {
  const active = device.connected || now - device.lastSeenAt < ACTIVE_MS;
  return (
    <div className="flex items-start gap-2.5">
      <StatusDot tone={active ? "green" : "idle"} className="mt-[9px]" />
      <div className="min-w-0 flex-1">
        <div
          title={device.name}
          className="truncate text-lg leading-[26px] font-semibold tracking-[-0.01em] text-ink"
        >
          {device.name}
        </div>
        <div className="text-xs text-ink-3">
          {active ? "Active now" : `Active ${relativeTime(device.lastSeenAt, now)}`}
        </div>
      </div>
      <Button variant="destructive" size="xs" onClick={onDisconnect} className="mt-1">
        Disconnect
      </Button>
    </div>
  );
}

function Connected({
  devices,
  onAddAnother,
  onDisconnect,
}: {
  devices: MobileDeviceSummary[];
  onAddAnother: () => void;
  onDisconnect: (id: string) => void;
}) {
  const now = useNow(DEVICE_TICK_MS);
  return (
    <div className="flex flex-col gap-3.5 px-4 pt-4 pb-3.5">
      {devices.map((device) => (
        <Device
          key={device.id}
          device={device}
          now={now}
          onDisconnect={() => onDisconnect(device.id)}
        />
      ))}
      <Button size="sm" onClick={onAddAnother} className="self-start">
        <Plus width={13} height={13} strokeWidth={2.2} />
        Add another phone
      </Button>
    </div>
  );
}

function TailscaleRow({
  status,
  onOpenEnableUrl,
}: {
  status: MobileStatus;
  onOpenEnableUrl: (url: string) => void;
}) {
  const row = (tone: DotTone, title: ReactNode, detail?: ReactNode, action?: ReactNode) => (
    <div className="flex items-center gap-2.5 px-4 py-3">
      <StatusDot tone={tone} />
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm text-ink">{title}</div>
        {detail && <div className="text-xs leading-[17px] text-ink-4">{detail}</div>}
      </div>
      {action}
    </div>
  );
  if (!status.listening) return row("red", "Nex couldn’t start the phone connection");
  switch (status.tailscale) {
    case "checking":
      return row("idle", <Shimmer>Checking Tailscale…</Shimmer>);
    case "ready":
      return row(
        "green",
        <>
          Tailscale · <span title={status.hostName ?? undefined}>{status.hostName}</span>
        </>,
        "Requires Tailscale on your phone, signed in to the same account.",
      );
    case "needsHttps": {
      const url = status.enableUrl;
      return row(
        "orange",
        "Turn on HTTPS in Tailscale",
        "Until then your phone can’t reach this Mac.",
        url && (
          <Button size="sm" onClick={() => onOpenEnableUrl(url)}>
            Open
          </Button>
        ),
      );
    }
    case "busy":
      return row("orange", "Another site uses this Mac’s Tailscale address");
    case "failed":
      return row("red", "Nex couldn’t set up Tailscale");
    case "signedOut":
      return row("orange", "Sign in to Tailscale on this Mac");
    case "stopped":
      return row("orange", "Turn on Tailscale on this Mac");
    default:
      return row(
        "idle",
        "Nex connects through Tailscale",
        "Requires Tailscale on this Mac and on your phone.",
      );
  }
}

export function ConnectPhoneDialog({
  status,
  onOpenEnableUrl,
  onDisconnect,
}: {
  status: MobileStatus | null;
  onOpenEnableUrl: (url: string) => void;
  onDisconnect: (id: string) => void;
}) {
  const [adding, setAdding] = useState(false);
  const reach = status ? reachOf(status) : null;
  const paired = Boolean(status && status.devices.length > 0);
  return (
    <div
      role="dialog"
      aria-label="Mobile companion"
      className="enter-pop w-[400px] overflow-hidden rounded-panel bg-glass shadow-modal backdrop-blur-[28px] backdrop-saturate-[110%]"
      style={{ transformOrigin: "top right" }}
    >
      <div className="flex items-center gap-2 px-4 pt-3.5">
        <Smartphone width={15} height={15} strokeWidth={2} className="shrink-0 text-ink-3" />
        <span className="text-sm font-medium text-ink">Mobile companion</span>
        {reach && (
          <StatusPill tone={reach.tone} className="ml-auto">
            {reach.label}
          </StatusPill>
        )}
      </div>

      {status ? (
        <>
          {paired && !adding ? (
            <Connected
              devices={status.devices}
              onAddAnother={() => setAdding(true)}
              onDisconnect={onDisconnect}
            />
          ) : (
            <Pairing status={status} />
          )}
          <div className="border-t border-line">
            <TailscaleRow status={status} onOpenEnableUrl={onOpenEnableUrl} />
          </div>
        </>
      ) : (
        <div className="px-4 py-8">
          <Shimmer className="text-sm">Getting ready…</Shimmer>
        </div>
      )}
    </div>
  );
}
