import { join } from "path";
import { getNexDir } from "@native/paths";

export const chatsDir = () => join(getNexDir(), "chats");
export const chatScopeDir = (scopeId: string) => join(chatsDir(), scopeId);
export const chatDir = (scopeId: string, sessionId: string) =>
  join(chatScopeDir(scopeId), sessionId);
export const chatNotesPath = (sessionId: string) => join(getNexDir(), "notes", `${sessionId}.md`);
