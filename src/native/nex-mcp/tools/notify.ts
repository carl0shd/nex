import * as sessionRepo from "@native/db/repositories/session.repo";
import { publishSession } from "@native/chats/session-events";
import { stringArg } from "@native/nex-mcp/args";
import { sendNexCommand } from "@native/nex-mcp/broadcast";
import type { NexTool } from "@native/nex-mcp/registry";

const MESSAGE_MAX = 400;

const notify: NexTool = {
  name: "notify",
  description:
    "Tell the user something needs them, with a notification in Nex that opens this conversation. One short sentence. Use it sparingly: for a result they asked to hear about, or when you need a decision.",
  inputSchema: {
    type: "object",
    properties: { message: { type: "string" } },
    required: ["message"],
    additionalProperties: false,
  },
  handler: (input, { session, sessionId }) => {
    const message = stringArg(input, "message").slice(0, MESSAGE_MAX);
    if (!message) return { text: "The message can't be empty.", isError: true };
    sendNexCommand({ type: "notify", sessionId, message });
    const automatic = session.runTrigger === "schedule" || session.runTrigger === "interval";
    if (automatic && session.runResult !== "attention") {
      sessionRepo.update(sessionId, { runResult: "attention" });
      publishSession(sessionId);
    }
    return { text: "Notified the user." };
  },
};

export const notifyTools: readonly NexTool[] = [notify];
