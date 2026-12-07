import { broadcast } from "@native/ipc/broadcast";
import { IPC } from "@native/ipc/channels";
import type { NexCommand } from "@native/nex-mcp/types";

export function sendNexCommand(command: NexCommand): void {
  broadcast(IPC.NEX_COMMAND, command);
}
