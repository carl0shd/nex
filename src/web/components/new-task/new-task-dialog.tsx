import { useHotkey } from "@tanstack/react-hotkeys";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Button } from "@/components/atoms/button";
import { AttachmentTray, type Attachment } from "@/components/composer/attachments";
import { DropOverlay } from "@/components/composer/drop-overlay";
import { DetailsEditor } from "@/components/new-task/details-editor";
import { TaskFieldPills, TaskFieldPillsMeasure } from "@/components/new-task/task-field-pills";
import { Overlay } from "@/components/primitives/overlay";
import { useFileDrop } from "@/hooks/use-file-drop";
import {
  TASK_PICKERS,
  useTaskFields,
  type NewTaskDraft,
  type TaskFieldOptions,
} from "@/hooks/use-task-fields";
import { fileAttachment, releaseAttachment } from "@/lib/attachments";
import { cn } from "@/lib/utils";
import { hotkeyLabel } from "@/lib/shortcut";

const DIALOG_PADDING_X = 40;
const LABEL_ROUNDING_PX = 1;
const ACTION_ROOM = 24;
const MIN_WIDTH = 820;
const MAX_WIDTH = 1040;
const START_HOTKEY = "Mod+Enter";

export function StartButton({
  ready,
  starting = false,
  onClick,
  className,
}: {
  ready: boolean;
  starting?: boolean;
  onClick?: () => void;
  className?: string;
}) {
  return (
    <Button
      variant="primary"
      kbd={hotkeyLabel(START_HOTKEY)}
      disabled={!ready || starting}
      aria-busy={starting}
      onClick={onClick}
      className={cn("min-w-[118px]", className)}
    >
      {starting ? "Starting…" : "Start"}
    </Button>
  );
}

export function NewTaskDialog({
  starting = false,
  onStart,
  onClose,
  ...options
}: TaskFieldOptions & {
  starting?: boolean;
  onStart?: (draft: NewTaskDraft) => void;
  onClose?: () => void;
}) {
  const fields = useTaskFields(options);
  const { open, pills } = fields;
  const [message, setMessage] = useState("");
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const attach = (files: File[]) =>
    setAttachments((previous) => [...previous, ...files.map(fileAttachment)]);
  const { dragging, dropHandlers } = useFileDrop(attach);
  const dialogRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState<number>();
  const [animatesWidth, setAnimatesWidth] = useState(false);
  const pickerOpenAtPress = useRef(false);

  // A picker closes on pointerdown, before the scrim's click lands, so remember it was open.
  useEffect(() => {
    const onPointerDown = () => {
      pickerOpenAtPress.current = open !== null;
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => document.removeEventListener("pointerdown", onPointerDown, true);
  }, [open]);

  const hasContent = message.length > 0 || attachments.length > 0 || Boolean(fields.resume);
  const canStart = hasContent && fields.ready && !starting;

  const start = () => {
    if (canStart) onStart?.(fields.draft(message, attachments));
  };

  const attachmentsRef = useRef(attachments);
  useEffect(() => {
    attachmentsRef.current = attachments;
  });
  useEffect(() => () => attachmentsRef.current.forEach(releaseAttachment), []);

  useHotkey("Escape", () => onClose?.(), { target: dialogRef, enabled: !open && !starting });
  useHotkey(START_HOTKEY, start, { target: dialogRef, ignoreInputs: false });

  const pillsKey = [
    fields.project ?? fields.workspace,
    fields.agent.agent,
    fields.savedAgent,
    fields.sessions.length > 0 && pills.session.label,
    ...TASK_PICKERS.map((picker) => pills[picker].label),
  ].join("|");

  // Each pill eases its own width over the same 200ms as the dialog, so the row fits every frame.
  useLayoutEffect(() => {
    const row = measureRef.current;
    if (!row) return;
    const rounding = row.childElementCount * LABEL_ROUNDING_PX;
    setWidth(
      Math.min(
        Math.max(row.offsetWidth + rounding + ACTION_ROOM + DIALOG_PADDING_X, MIN_WIDTH),
        MAX_WIDTH,
      ),
    );
  }, [pillsKey]);

  useEffect(() => {
    const frame = requestAnimationFrame(() => setAnimatesWidth(true));
    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <Overlay
      offset={198}
      onClose={() => {
        if (!pickerOpenAtPress.current && !starting) onClose?.();
      }}
    >
      <div
        role="dialog"
        aria-label="New"
        ref={dialogRef}
        {...dropHandlers}
        className={cn(
          "enter-pop relative flex h-fit w-[820px] max-w-[calc(100vw-64px)] flex-col rounded-sheet bg-surface-raised px-5 pt-[18px] pb-3.5 shadow-modal",
          animatesWidth && "transition-[width] duration-200 ease-out-strong",
        )}
        style={{ width, transformOrigin: "top center" }}
      >
        <div className="-mx-2.5">
          <AttachmentTray
            attachments={attachments}
            onRemove={(id) =>
              setAttachments((previous) => {
                previous.filter((item) => item.id === id).forEach(releaseAttachment);
                return previous.filter((item) => item.id !== id);
              })
            }
          />
        </div>
        <div className="relative mt-1">
          <DetailsEditor
            autoFocus
            variant="message"
            label="Message"
            placeholder="What should Claude do?"
            files={fields.files}
            disabled={starting}
            onChange={setMessage}
            onFiles={attach}
            className={cn(
              "[--editor-min-height:90px]",
              !message && "text-xl leading-7 font-semibold tracking-[-0.02em]",
            )}
          />
          {!hasContent && (
            <span
              aria-hidden
              className="pointer-events-none absolute top-[34px] left-0 text-sm text-ink-5 select-none"
            >
              Describe it in your own words. Type @ to add a file, or paste a screenshot or link.
            </span>
          )}
        </div>
        <div
          ref={measureRef}
          aria-hidden
          className="pointer-events-none invisible absolute top-0 left-0 flex w-max items-center gap-1.5"
        >
          <TaskFieldPillsMeasure fields={fields} />
          <StartButton ready={false} />
        </div>
        <div className="-mx-5 mt-3.5 h-px bg-line-soft" />
        <div className="flex min-w-0 items-center gap-1.5 pt-3">
          <TaskFieldPills fields={fields} disabled={starting} />
          <StartButton ready={canStart} starting={starting} onClick={start} className="ml-auto" />
        </div>
        {dragging && <DropOverlay images={dragging.images} files={dragging.files} />}
      </div>
    </Overlay>
  );
}
