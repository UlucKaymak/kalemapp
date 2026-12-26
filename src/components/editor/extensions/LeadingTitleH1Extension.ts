import { Extension, Node } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

/**
 * Top-level Document node that accepts any `block+` so ProseMirror and
 * `y-prosemirror` NEVER silently discard leading non-heading blocks (such as
 * `kalem-base` tables/galleries) from legacy Markdown or Teamspace Yjs docs.
 * Paired with `LeadingTitleH1Extension` which non-destructively ensures the
 * leading block is an H1 page title (`level: 1`) followed by body blocks.
 */
export const LeadingTitleDocument = Node.create({
  name: 'doc',
  topNode: true,
  content: 'block+',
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
  /**
   * Optional guard returning whether `appendTransaction` is allowed to enforce
   * the leading H1 right now. Used in Teamspace Yjs collaboration mode to wait
   * until initial `yjs:sync` / `yjs:seed-needed` has completed so we never
   * mutate an unsynced Y.Doc.
   */
  canEnforceLeadingH1?: () => boolean;
  /**
   * Optional fallback page title text to seed into the prepended leading H1
   * when opening a legacy document (e.g. a Teamspace Yjs doc created before
   * leading H1s existed) whose first child is not a heading.
   */
  getFallbackTitle?: () => string;
}

export const leadingTitleH1PluginKey = new PluginKey('leadingTitleH1');

/**
 * Enforces that child 0 of the ProseMirror document is always an H1 heading
 * (`level: 1`) without destroying existing leading blocks, ensures at least
 * one body block follows the H1, and optionally mounts a per-view properties
 * slot widget decoration immediately after the leading H1.
 */
export const LeadingTitleH1Extension = Extension.create<LeadingTitleH1Options>({
  name: 'leadingTitleH1',

  addOptions() {
    return {
      onPropertiesSlotMount: undefined,
      onPropertiesSlotUnmount: undefined,
      canEnforceLeadingH1: undefined,
      getFallbackTitle: undefined,
    };
  },

  addProseMirrorPlugins() {
    const onMount = this.options.onPropertiesSlotMount;
    const onUnmount = this.options.onPropertiesSlotUnmount;
    const canEnforce = this.options.canEnforceLeadingH1;
    const getFallbackTitle = this.options.getFallbackTitle;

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
          if (canEnforce && !canEnforce()) return null;

          const { doc, schema } = newState;
          const headingType = schema.nodes.heading;
          const paragraphType = schema.nodes.paragraph;
          if (!headingType) return null;

          const makeTitleHeading = () => {
            const rawTitle = (getFallbackTitle?.() || '').trim();
            return rawTitle
              ? headingType.create({ level: 1 }, schema.text(rawTitle))
              : headingType.create({ level: 1 });
          };

          const firstChild = doc.firstChild;
          if (!firstChild) {
            const tr = newState.tr.insert(0, makeTitleHeading());
            if (paragraphType) {
              tr.insert(tr.doc.content.size, paragraphType.create());
            }
            tr.setMeta('addToHistory', false);
            return tr;
          }

          if (firstChild.type.name !== 'heading') {
            const tr = newState.tr.insert(0, makeTitleHeading());
            tr.setMeta('addToHistory', false);
            return tr;
          }

          let tr = null;
          if (Number(firstChild.attrs?.level) !== 1) {
            tr = newState.tr.setNodeMarkup(0, headingType, {
              ...firstChild.attrs,
              level: 1,
            });
          }

          // Always keep at least one body block below the leading H1 + PropertiesBar
          if (doc.childCount === 1 && paragraphType) {
            tr = (tr ?? newState.tr).insert(
              (tr ?? newState.tr).doc.content.size,
              paragraphType.create()
            );
          }

          if (tr) {
            tr.setMeta('addToHistory', false);
          }
          return tr;
        },
        props: {
          decorations(state) {
            if (!onMount) return null;
            const firstChild = state.doc.firstChild;
            if (!firstChild) return null;
            const pos = firstChild.type.name === 'heading' ? firstChild.nodeSize : 0;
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
