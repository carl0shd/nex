import { Extension } from "@tiptap/react";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { ultracodeRanges } from "@/lib/ultracode-word";

const ultracodeKey = new PluginKey<DecorationSet>("ultracodeWord");

function ultracodeDecorations(doc: ProseMirrorNode) {
  const decorations: Decoration[] = [];
  doc.descendants((node, pos) => {
    if (!node.isText || !node.text) return;
    for (const { from, to } of ultracodeRanges(node.text)) {
      decorations.push(Decoration.inline(pos + from, pos + to, { class: "ultracode-word" }));
    }
  });
  return DecorationSet.create(doc, decorations);
}

export const UltracodeWord = Extension.create({
  name: "ultracodeWord",
  addProseMirrorPlugins() {
    return [
      new Plugin<DecorationSet>({
        key: ultracodeKey,
        state: {
          init: (_, state) => ultracodeDecorations(state.doc),
          apply: (tr, previous) => (tr.docChanged ? ultracodeDecorations(tr.doc) : previous),
        },
        props: {
          decorations: (state) => ultracodeKey.getState(state),
        },
      }),
    ];
  },
});
