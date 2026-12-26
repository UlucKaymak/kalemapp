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
   * Optional callbacks notified whenever the ProseMirror widget decoration
   * mounted directly below the mandatory leading H1 creates or destroys its
   * own DOM element (used as a React createPortal target for PropertiesBar).
   *
   * Each WidgetViewDesc owns a freshly created DOM element so multiple
   * EditorView instances (e.g. React StrictMode double-mount or editor
   * recreation) never fight over a shared DOM node.
   */
  onPropertiesSlotMount?: (el: HTMLElement) => void;
  onPropertiesSlotUnmount?: (el: HTMLElement) => void;
}

export const leadingTitleH1PluginKey = new PluginKey('leadingTitleH1');

/**
 * Enforces that child 0 of the ProseMirror document is always an H1 heading
 * (`level: 1`) and optionally mounts a per-view properties slot widget
 * decoration immediately after the leading H1.
 */
export const LeadingTitleH1Extension = Extension.create<LeadingTitleH1Options>({
  name: 'leadingTitleH1',

  addOptions() {
    return {
      onPropertiesSlotMount: undefined,
      onPropertiesSlotUnmount: undefined,
    };
  },

  addProseMirrorPlugins() {
    const onMount = this.options.onPropertiesSlotMount;
    const onUnmount = this.options.onPropertiesSlotUnmount;

    const createSlotElement = () => {
      const el = document.createElement('div');
      el.contentEditable = 'false';
      el.setAttribute('data-properties-slot', 'true');
      el.setAttribute('data-ink-anchor', 'note:properties');
      el.className = 'terracota-properties-slot select-none';
      onMount?.(el);
      return el;
    };

    const destroySlotElement = (dom: globalThis.Node) => {
      if (dom instanceof HTMLElement) {
        onUnmount?.(dom);
      }
    };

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
            if (!onMount) return null;
            const firstChild = state.doc.firstChild;
            if (!firstChild) return null;
            const pos = firstChild.nodeSize;
            return DecorationSet.create(state.doc, [
              Decoration.widget(pos, createSlotElement, {
                side: -1,
                ignoreSelection: true,
                key: 'properties-bar-slot',
                stopEvent: () => true,
                destroy: destroySlotElement,
              }),
            ]);
          },
        },
      }),
    ];
  },
});
