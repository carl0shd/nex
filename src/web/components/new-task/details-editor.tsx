import { useEffect, useMemo, useRef, useState } from "react";
import {
  EditorContent,
  Extension,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  useEditor,
  type Editor,
  type NodeViewProps,
} from "@tiptap/react";
import Document from "@tiptap/extension-document";
import HardBreak from "@tiptap/extension-hard-break";
import Mention from "@tiptap/extension-mention";
import Paragraph from "@tiptap/extension-paragraph";
import Placeholder from "@tiptap/extension-placeholder";
import Text from "@tiptap/extension-text";
import { PluginKey } from "@tiptap/pm/state";
import {
  exitSuggestion,
  type SuggestionKeyDownProps,
  type SuggestionProps,
} from "@tiptap/suggestion";
import { FilePill } from "@/components/composer/inline-pill";
import { LinkPillNode, pasteLinks, TypedLinkToPill } from "@/components/composer/link-pill-node";
import { FilePicker } from "@/components/composer/pickers";
import { UltracodeWord } from "@/components/composer/ultracode-word";
import {
  filePickerEntries,
  filePickerView,
  type FileEntry,
  type WorktreeFile,
} from "@/lib/composer-pickers";
import { cn } from "@/lib/utils";

const NO_FILES: readonly WorktreeFile[] = [];
const PICKER_WIDTH = 380;
const fileKey = new PluginKey("newTaskFileMention");

function plainText(editor: Editor) {
  return editor
    .getText({
      blockSeparator: "\n",
      textSerializers: {
        fileMention: ({ node }) => `@${node.attrs.id}`,
        linkPill: ({ node }) => String(node.attrs.url),
      },
    })
    .trim();
}

function FileMentionView(props: NodeViewProps) {
  return (
    <NodeViewWrapper as="span">
      <FilePill path={String(props.node.attrs.id ?? "")} />
    </NodeViewWrapper>
  );
}

const placeholders = new WeakMap<Editor, string>();

const VARIANT = {
  details: "details-editor max-h-48 text-base leading-[22px] text-ink-3",
  prompt: "max-h-40 text-lg leading-7 text-ink",
  message: "max-h-[280px] text-md leading-[23px] text-ink",
};

type PickerState = { query: string; left: number; top: number };

type PickerEvents = {
  open: (props: SuggestionProps) => void;
  close: () => void;
  keyDown: (props: SuggestionKeyDownProps) => boolean;
  allow: () => boolean;
};

function createPickerBridge() {
  let events: PickerEvents = {
    open: () => {},
    close: () => {},
    keyDown: () => false,
    allow: () => false,
  };
  return {
    connect(next: PickerEvents) {
      events = next;
    },
    allow: () => events.allow(),
    render: () => ({
      onStart: (props: SuggestionProps) => events.open(props),
      onUpdate: (props: SuggestionProps) => events.open(props),
      onExit: () => events.close(),
      onKeyDown: (props: SuggestionKeyDownProps) => events.keyDown(props),
    }),
  };
}

export function DetailsEditor({
  placeholder,
  label = "Details",
  variant = "details",
  autoFocus = false,
  files = NO_FILES,
  onChange,
  onSubmit,
  onFiles,
  disabled = false,
  className,
}: {
  placeholder: string;
  label?: string;
  variant?: keyof typeof VARIANT;
  autoFocus?: boolean;
  files?: readonly WorktreeFile[];
  onChange: (text: string) => void;
  onSubmit?: () => void;
  onFiles?: (files: File[]) => void;
  disabled?: boolean;
  className?: string;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const latest = useRef({ onChange, onSubmit, onFiles, files });
  useEffect(() => {
    latest.current = { onChange, onSubmit, onFiles, files };
  });
  const [picker, setPicker] = useState<PickerState | null>(null);
  const [selected, setSelected] = useState(0);
  const suggestion = useRef<SuggestionProps | null>(null);
  const [bridge] = useState(createPickerBridge);

  const view = picker ? filePickerView(files, picker.query) : null;
  const entries = view ? filePickerEntries(view) : [];
  const current = Math.min(selected, Math.max(entries.length - 1, 0));
  const shown = view && (entries.length > 0 || Boolean(picker?.query));

  const extensions = useMemo(
    () => [
      Document,
      Paragraph,
      Text,
      HardBreak.extend({
        addKeyboardShortcuts() {
          return { "Shift-Enter": () => this.editor.commands.setHardBreak() };
        },
      }),
      Placeholder.configure({ placeholder: ({ editor }) => placeholders.get(editor) ?? "" }),
      LinkPillNode,
      TypedLinkToPill,
      UltracodeWord,
      Mention.extend({
        name: "fileMention",
        addNodeView: () => ReactNodeViewRenderer(FileMentionView),
      }).configure({
        suggestion: { char: "@", pluginKey: fileKey, allow: bridge.allow, render: bridge.render },
      }),
      Extension.create({
        name: "submitOnEnter",
        addKeyboardShortcuts: () => ({
          Enter: () => {
            if (!latest.current.onSubmit) return false;
            latest.current.onSubmit();
            return true;
          },
        }),
      }),
    ],
    [bridge],
  );

  const editor = useEditor({
    autofocus: autoFocus ? "end" : false,
    extensions,
    editorProps: {
      attributes: { "aria-label": label },
      handlePaste: (view, event) => {
        const pasted = Array.from(event.clipboardData?.files ?? []);
        if (pasted.length && latest.current.onFiles) {
          latest.current.onFiles(pasted);
          return true;
        }
        return pasteLinks(view, event.clipboardData?.getData("text/plain") ?? "");
      },
      handleDrop: (_view, event) => Boolean(event.dataTransfer?.files.length),
    },
    onUpdate: ({ editor: updated }) => latest.current.onChange(plainText(updated)),
  });

  const insertFile = (entry: FileEntry) =>
    suggestion.current?.command({ id: entry.path, label: entry.path });

  const replaceQuery = (query: string) => {
    const props = suggestion.current;
    props?.editor.chain().focus().insertContentAt(props.range, `@${query}`).run();
  };

  const handleKey = (event: KeyboardEvent, exit: () => void): boolean => {
    if (event.key === "Escape") {
      exit();
      return true;
    }
    if (!view) return false;
    const count = entries.length;
    if ((event.key === "ArrowDown" || event.key === "ArrowUp") && count > 0) {
      const step = event.key === "ArrowDown" ? 1 : -1;
      setSelected((index) => (Math.min(index, count - 1) + step + count) % count);
      return true;
    }
    if (event.key === "Backspace" && view.mode === "folder") {
      const parent = view.folder.slice(0, -1);
      replaceQuery(parent.includes("/") ? parent.slice(0, parent.lastIndexOf("/") + 1) : "");
      return true;
    }
    const entry = entries[current];
    if (!entry) return false;
    if (event.key === "Tab" && entry.folder) {
      replaceQuery(entry.path);
      return true;
    }
    if (event.key === "Enter" || event.key === "Tab") {
      insertFile(entry);
      return true;
    }
    return false;
  };

  useEffect(() => {
    bridge.connect({
      allow: () => latest.current.files.length > 0,
      open(props) {
        suggestion.current = props;
        const root = rootRef.current?.getBoundingClientRect();
        const caret = props.clientRect?.();
        const left =
          root && caret
            ? Math.min(Math.max(caret.left - root.left - 14, -6), root.width - PICKER_WIDTH + 6)
            : 0;
        const top = root && caret ? caret.bottom - root.top + 6 : 0;
        if (picker?.query !== props.query) setSelected(0);
        setPicker({ query: props.query, left, top });
      },
      close() {
        suggestion.current = null;
        setPicker(null);
      },
      keyDown({ event, view: editorView }) {
        const handled = handleKey(event, () => exitSuggestion(editorView, fileKey));
        if (handled) event.stopPropagation();
        return handled;
      },
    });
  });

  useEffect(() => {
    if (editor && !editor.isDestroyed) editor.setEditable(!disabled);
  }, [editor, disabled]);

  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    placeholders.set(editor, placeholder);
    editor.view.dispatch(editor.state.tr);
  }, [editor, placeholder]);

  return (
    <div ref={rootRef} className="relative">
      <EditorContent
        editor={editor}
        className={cn(
          "composer-editor overflow-y-auto",
          VARIANT[variant],
          disabled && "opacity-60",
          className,
        )}
      />
      {picker && shown && view && (
        <div className="absolute z-30 text-left" style={{ left: picker.left, top: picker.top }}>
          <FilePicker
            view={view}
            query={picker.query}
            selected={current}
            onSelect={insertFile}
            onHover={setSelected}
          />
        </div>
      )}
    </div>
  );
}
