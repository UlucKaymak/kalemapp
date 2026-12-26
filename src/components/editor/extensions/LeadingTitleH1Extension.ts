import { Extension, Node } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

/**
 * Custom top-level Document node that requires every page to start with a
 * heading node followed by one or more body blocks (`heading block+`).
 * Paired with `LeadingTitleH1Extension` which guarantees the leading heading
 * always stays `level: 1` (the page title H1).
 */
export const LeadingTitleDocument = Node.create({
  name: 'doc',
  topNode: true,
  content: 'heading block+',
});

export interface LeadingTitleH1Options {
  /**
   * Optional DOM element mounted directly below the mandatory leading H1
   * via a ProseMirror widget decoration (used for React createPortal of PropertiesBar).
   */
  propertiesSlotEl?: HTMLElement | null;
}

export const leadingTitleH1PluginKey = new PluginKey('leadingTitleH1');

/**
 * Enforces that child 0 of the ProseMirror document is always an H1 heading
 * (`level: 1`) and optionally mounts a stable `propertiesSlotEl` widget
 * decoration immediately after the leading H1.
 */
export const LeadingTitleH1Extension = Extension.create<LeadingTitleH1Options>({
  name: 'leadingTitleH1',

  addOptions() {
    return {
      propertiesSlotEl: null,
    };
  },

  addProseMirrorPlugins() {
    const slotEl = this.options.propertiesSlotEl ?? null;

    return [
      new Plugin({
        key: leadingTitleH1PluginKey,
        appendTransaction(_transactions, _oldState, newState) {
          const { doc, schema } = newState;
          const headingType = schema.nodes.heading;
          if (!headingType) return null;

          const firstChild = doc.firstChild;
          if (!firstChild) {
            const tr = newState.tr.insert(0, headingType.create({ level: 1 }));
            tr.setMeta('addToHistory', false);
            return tr;
          }

          if (firstChild.type.name !== 'heading') {
            const tr = newState.tr.insert(0, headingType.create({ level: 1 }));
            tr.setMeta('addToHistory', false);
            return tr;
          }

          if (Number(firstChild.attrs?.level) !== 1) {
            const tr = newState.tr.setNodeMarkup(0, headingType, {
              ...firstChild.attrs,
              level: 1,
            });
            tr.setMeta('addToHistory', false);
            return tr;
          }

          return null;
        },
        props: {
          decorations(state) {
            if (!slotEl) return null;
            const firstChild = state.doc.firstChild;
            if (!firstChild) return null;
            const pos = firstChild.nodeSize;
            return DecorationSet.create(state.doc, [
              Decoration.widget(pos, () => slotEl, {
                side: -1,
                ignoreSelection: true,
                key: 'properties-bar-slot',
                stopEvent: () => true,
              }),
            ]);
          },
        },
      }),
    ];
  },
});
