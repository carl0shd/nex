export type MobileTailscale =
  | "checking"
  | "missing"
  | "signedOut"
  | "stopped"
  | "needsHttps"
  | "busy"
  | "failed"
  | "ready";

export interface MobileDeviceSummary {
  id: string;
  name: string;
  createdAt: number;
  lastSeenAt: number;
  connected: boolean;
}

export interface MobileStatus {
  tailscale: MobileTailscale;
  address: string | null;
  localAddress: string;
  listening: boolean;
  hostName: string | null;
  enableUrl: string | null;
  code: string | null;
  codeExpiresAt: number | null;
  locked: boolean;
  devices: MobileDeviceSummary[];
}
