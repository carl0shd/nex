import { useEffect, useState } from "react";
import { NotesView } from "@/components/notes/notes-view";
import { cachedNotes, notesGeneration, onNotesReload, rememberNotes } from "@/lib/session-notes";

export function AppTaskNotes({
  sessionId,
  onSendToClaude,
  toolbar,
  contentClassName,
}: {
  sessionId: string;
  onSendToClaude?: (markdown: string) => void;
  toolbar?: boolean;
  contentClassName?: string;
}) {
  const [notes, setNotes] = useState<{ text: string; generation: number } | null>(() => {
    const cached = cachedNotes(sessionId);
    return cached === undefined ? null : { text: cached, generation: notesGeneration(sessionId) };
  });
  const [reads, setReads] = useState(0);

  useEffect(() => onNotesReload(sessionId, () => setReads((value) => value + 1)), [sessionId]);

  useEffect(() => {
    if (cachedNotes(sessionId) !== undefined) return;
    let cancelled = false;
    const generation = notesGeneration(sessionId);
    void window.api
      .readSessionNotes(sessionId)
      .then((text) => !cancelled && setNotes({ text, generation }));
    return () => {
      cancelled = true;
    };
  }, [sessionId, reads]);

  if (notes === null) return null;
  return (
    <NotesView
      key={notes.generation}
      defaultValue={notes.text}
      onSave={(markdown) => {
        if (notesGeneration(sessionId) !== notes.generation) return;
        rememberNotes(sessionId, markdown);
        void window.api.writeSessionNotes(sessionId, markdown);
      }}
      onSendToClaude={onSendToClaude}
      toolbar={toolbar}
      contentClassName={contentClassName}
    />
  );
}
