import { useEffect, useState } from "react";
import { NotesView } from "@/components/notes/notes-view";
import { cachedNotes, onNotesReload, rememberNotes } from "@/lib/session-notes";

export function AppTaskNotes({
  sessionId,
  onSendToClaude,
}: {
  sessionId: string;
  onSendToClaude?: (markdown: string) => void;
}) {
  const [notes, setNotes] = useState<{ text: string; read: number } | null>(() => {
    const cached = cachedNotes(sessionId);
    return cached === undefined ? null : { text: cached, read: 0 };
  });
  const [reads, setReads] = useState(0);

  useEffect(() => onNotesReload(sessionId, () => setReads((value) => value + 1)), [sessionId]);

  useEffect(() => {
    if (cachedNotes(sessionId) !== undefined) return;
    let cancelled = false;
    void window.api
      .readSessionNotes(sessionId)
      .then((text) => !cancelled && setNotes({ text, read: reads }));
    return () => {
      cancelled = true;
    };
  }, [sessionId, reads]);

  if (notes === null) return null;
  return (
    <NotesView
      key={notes.read}
      defaultValue={notes.text}
      onSave={(markdown) => {
        rememberNotes(sessionId, markdown);
        void window.api.writeSessionNotes(sessionId, markdown);
      }}
      onSendToClaude={onSendToClaude}
    />
  );
}
