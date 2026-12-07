import { mkdir, readFile, writeFile } from "fs/promises";
import { dirname } from "path";
import type { Session } from "@native/db/types";
import { sendNexCommand } from "@native/nex-mcp/broadcast";
import { stringArg } from "@native/nex-mcp/args";
import type { NexTool, NexToolResult } from "@native/nex-mcp/registry";
import { appendNote, editNote } from "@native/nex-mcp/tool-text";

const READ_LIMIT = 200_000;
const NO_NOTES: NexToolResult = { text: "This conversation has no notes file.", isError: true };

const readNotes = (session: Session) => readFile(session.notesPath, "utf8").catch(() => "");

async function writeNotes(session: Session, content: string) {
  await mkdir(dirname(session.notesPath), { recursive: true });
  await writeFile(session.notesPath, content, "utf8");
  sendNexCommand({ type: "notes-changed", sessionId: session.id });
}

const textInput = {
  type: "object" as const,
  properties: { text: { type: "string", description: "Markdown." } },
  required: ["text"],
  additionalProperties: false,
};

const notesRead: NexTool = {
  name: "notes_read",
  description:
    "Read the notes the user keeps next to this conversation in Nex (markdown). They may hold context or to-dos for you.",
  inputSchema: { type: "object", properties: {}, additionalProperties: false },
  handler: async (_input, { session }) => {
    if (!session.notesPath) return NO_NOTES;
    const notes = await readNotes(session);
    if (!notes.trim()) return { text: "The notes are empty." };
    return {
      text: notes.length > READ_LIMIT ? `${notes.slice(0, READ_LIMIT)}\n… (notes cut here)` : notes,
    };
  },
};

const notesWrite: NexTool = {
  name: "notes_write",
  description:
    "Replace the notes next to this conversation with new markdown. The user may have written there: read them first and keep what matters, or use notes_edit or notes_append.",
  inputSchema: textInput,
  handler: async (input, { session }) => {
    if (!session.notesPath) return NO_NOTES;
    const text = stringArg(input, "text");
    await writeNotes(session, text ? `${text}\n` : "");
    return { text: "Wrote the notes." };
  },
};

const notesAppend: NexTool = {
  name: "notes_append",
  description: "Add markdown at the end of the notes next to this conversation.",
  inputSchema: textInput,
  handler: async (input, { session }) => {
    if (!session.notesPath) return NO_NOTES;
    const text = stringArg(input, "text");
    if (!text) return { text: "There is nothing to add.", isError: true };
    await writeNotes(session, appendNote(await readNotes(session), text));
    return { text: "Added to the notes." };
  },
};

const notesEdit: NexTool = {
  name: "notes_edit",
  description:
    "Change one part of the notes next to this conversation, such as ticking a to-do or fixing a line, leaving the rest as the user wrote it. old_text must appear exactly once.",
  inputSchema: {
    type: "object",
    properties: { old_text: { type: "string" }, new_text: { type: "string" } },
    required: ["old_text", "new_text"],
    additionalProperties: false,
  },
  handler: async (input, { session }) => {
    if (!session.notesPath) return NO_NOTES;
    const oldText = typeof input.old_text === "string" ? input.old_text : "";
    const newText = typeof input.new_text === "string" ? input.new_text : "";
    const edit = editNote(await readNotes(session), oldText, newText);
    if ("error" in edit) return { text: edit.error, isError: true };
    await writeNotes(session, edit.text);
    return { text: "Changed the notes." };
  },
};

export const notesTools: readonly NexTool[] = [notesRead, notesWrite, notesAppend, notesEdit];
