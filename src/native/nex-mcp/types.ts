export type NexView = "agent" | "changes" | "files" | "browser" | "shell" | "notes";

export type NexCommand =
  | { type: "show"; sessionId: string; view: NexView }
  | { type: "open-file"; sessionId: string; path: string; line?: number; diff?: boolean }
  | { type: "open-task"; sessionId: string }
  | { type: "notify"; sessionId: string; message: string }
  | { type: "notes-changed"; sessionId: string };
