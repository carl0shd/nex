export type MemoryLayer = "personal" | "workspace" | "project";

export interface MemorySource {
  layer: MemoryLayer;
  name: string;
  label: string;
}

export interface MemoryRef {
  brain: string;
  path: string;
}

export interface MemoryHit extends MemoryRef {
  title: string;
  source: MemorySource;
  updatedAt: string | null;
}

export interface MemoryPage extends MemoryHit {
  body: string;
  savedIn: string | null;
  usedIn: { sessionId: string | null; title: string; at: string }[];
}

export interface MemoryScope {
  workspaceId?: string;
  projectId?: string;
}

export type MemoryState = "off" | "missing" | "installing" | "ready" | "failed";

export interface MemoryStatus {
  state: MemoryState;
  version: string | null;
  error: string | null;
  ownMemory: boolean;
  personal: { name: string; count: number; path: string } | null;
  workspaces: { workspaceId: string; name: string | null; count: number }[];
  projects: { projectId: string; name: string | null; count: number }[];
}

export interface MemorySetupState {
  step: "download" | "verify" | "install" | "personal" | "done" | "failed";
  detail: string;
}

export type MemoryEvent =
  | { id: string; sessionId: string; at: string; turn: number; kind: "recalled"; hits: MemoryHit[] }
  | { id: string; sessionId: string; at: string; turn: number; kind: "saved"; hit: MemoryHit };
