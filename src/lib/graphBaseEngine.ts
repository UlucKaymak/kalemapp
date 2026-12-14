import type { BaseConfig, BasePropertyDef, NoteSummary } from '@shared/types';
import {
  getBaseSourceFolder,
  noteMatchesBase,
  resolveRelationFolder,
  resolveRelationTargetNote,
  toStringList,
} from '@shared/baseEngine';

export type GraphBaseConnectMode =
  | 'none'
  | 'base_hub'
  | 'relations'
  | `prop:${string}`;

export type GraphBaseColorMode =
  | 'none'
  | 'base'
  | `prop:${string}`;

export interface GraphBaseRule {
  connectBy: GraphBaseConnectMode;
  colorBy: GraphBaseColorMode;
}

export type GraphBaseRulesMap = Record<string, GraphBaseRule>;

export type GraphSemanticColorKey =
  | 'slate'
  | 'brown'
  | 'terracotta'
  | 'ochre'
  | 'sage'
  | 'blue'
  | 'plum'
  | 'pink'
  | 'crimson';

export const GRAPH_COLOR_CYCLE: GraphSemanticColorKey[] = [
  'blue',
  'sage',
  'terracotta',
  'plum',
  'ochre',
  'pink',
  'crimson',
  'brown',
  'slate',
];

const VALID_COLOR_KEYS = new Set<string>(GRAPH_COLOR_CYCLE);

export function hashToSemanticColor(seed: string): GraphSemanticColorKey {
  let h = 0;
  for (let i = 0; i < seed.length; i++) {
    h = (h * 31 + seed.charCodeAt(i)) | 0;
  }
  return GRAPH_COLOR_CYCLE[Math.abs(h) % GRAPH_COLOR_CYCLE.length];
}

export function resolveOptionSemanticColor(
  prop: BasePropertyDef | undefined,
  value: string
): GraphSemanticColorKey {
  if (prop?.options) {
    const lower = value.toLowerCase();
    const matched = prop.options.find((o) => o.value.toLowerCase() === lower);
    if (matched && VALID_COLOR_KEYS.has(matched.color)) {
      return matched.color as GraphSemanticColorKey;
    }
  }
  return hashToSemanticColor(value);
}

const CONNECTABLE_TYPES = new Set([
  'relation',
  'status',
  'select',
  'multi_select',
  'priority',
  'person',
  'tags',
  'checkbox',
]);

const COLORABLE_TYPES = new Set([
  'status',
  'select',
  'multi_select',
  'priority',
  'person',
  'relation',
  'checkbox',
]);

export function getConnectableBaseProps(base: BaseConfig): BasePropertyDef[] {
  return base.properties.filter((p) => CONNECTABLE_TYPES.has(p.type));
}

export function getColorableBaseProps(base: BaseConfig): BasePropertyDef[] {
  return base.properties.filter((p) => COLORABLE_TYPES.has(p.type));
}

export function getDefaultRuleForBase(base: BaseConfig): GraphBaseRule {
  const hasRelation = base.properties.some((p) => p.type === 'relation');
  return {
    connectBy: hasRelation ? 'relations' : 'none',
    colorBy: 'none',
  };
}

/**
 * Finds the most specific Base owning a given note (deepest matching sourceFolder).
 */
export function findMostSpecificBaseForNote(
  note: NoteSummary,
  bases: BaseConfig[]
): BaseConfig | null {
  let best: BaseConfig | null = null;
  let bestLen = -1;
  for (const b of bases) {
    if (!noteMatchesBase(note, b)) continue;
    const folder = getBaseSourceFolder(b);
    const len = folder ? folder.length : 0;
    if (len > bestLen) {
      best = b;
      bestLen = len;
    }
  }
  return best;
}

export interface GeneratedBaseHubNode {
  id: string;
  label: string;
  kind: 'base_hub' | 'prop_hub';
  baseId: string;
  baseName: string;
  baseIcon?: string;
  propLabel?: string;
  colorKey: GraphSemanticColorKey;
  anchorNoteId?: string;
}

export interface GeneratedBaseEdge {
  source: string;
  target: string;
  kind: 'relation' | 'base_group';
}

export interface NoteGraphColorMeta {
  colorKey: GraphSemanticColorKey;
  legendLabel: string;
  baseId: string;
}

export interface GraphBaseAugmentation {
  hubNodes: GeneratedBaseHubNode[];
  edges: GeneratedBaseEdge[];
  nodeColors: Map<string, NoteGraphColorMeta>;
  legendItems: { label: string; colorKey: GraphSemanticColorKey }[];
}

function extractPropValues(
  note: NoteSummary,
  prop: BasePropertyDef,
  isEn: boolean
): string[] {
  if (prop.type === 'tags') {
    return (note.tags || [])
      .map((t) => String(t).replace(/^#/, '').trim())
      .filter(Boolean);
  }
  if (prop.type === 'checkbox') {
    return [
      note.frontmatter[prop.key]
        ? isEn
          ? 'Checked'
          : 'İşaretli'
        : isEn
          ? 'Unchecked'
          : 'İşaretsiz',
    ];
  }
  const raw = note.frontmatter[prop.key];
  if (raw === undefined || raw === null || raw === '') return [];
  if (
    prop.type === 'multi_select' ||
    prop.type === 'relation' ||
    prop.type === 'person' ||
    Array.isArray(raw)
  ) {
    return toStringList(raw);
  }
  const str = String(raw).trim();
  return str ? [str] : [];
}

/**
 * Computes additional Base hub/property nodes, relation/group edges, and per-note
 * semantic color assignments from the user's per-Base Graph settings.
 */
export function buildGraphBaseAugmentation(
  notes: NoteSummary[],
  bases: BaseConfig[],
  rules: GraphBaseRulesMap,
  isEn = false
): GraphBaseAugmentation {
  const hubMap = new Map<string, GeneratedBaseHubNode>();
  const edges: GeneratedBaseEdge[] = [];
  const edgeSeen = new Set<string>();
  const nodeColors = new Map<string, NoteGraphColorMeta>();
  const legendMap = new Map<string, GraphSemanticColorKey>();

  const pushEdge = (
    source: string,
    target: string,
    kind: 'relation' | 'base_group'
  ) => {
    if (!source || !target || source === target) return;
    const key =
      kind === 'base_group'
        ? `${source}->${target}|${kind}`
        : `${source}->${target}|${kind}`;
    if (edgeSeen.has(key)) return;
    edgeSeen.add(key);
    edges.push({ source, target, kind });
  };

  const baseColorById = new Map<string, GraphSemanticColorKey>();
  bases.forEach((b, idx) => {
    baseColorById.set(b.id, GRAPH_COLOR_CYCLE[idx % GRAPH_COLOR_CYCLE.length]);
  });

  // Group notes by their most-specific owning Base
  const notesByBase = new Map<string, NoteSummary[]>();
  for (const n of notes) {
    const owner = findMostSpecificBaseForNote(n, bases);
    if (!owner) continue;
    const list = notesByBase.get(owner.id) || [];
    list.push(n);
    notesByBase.set(owner.id, list);
  }

  for (const base of bases) {
    const baseNotes = notesByBase.get(base.id) || [];
    if (baseNotes.length === 0) continue;

    const rule = rules[base.id] ?? getDefaultRuleForBase(base);
    const baseColor = baseColorById.get(base.id) || 'blue';

    // -------- 1. CONNECTIONS --------
    if (rule.connectBy === 'base_hub') {
      const hubId = `basehub:${base.id}`;
      if (!hubMap.has(hubId)) {
        hubMap.set(hubId, {
          id: hubId,
          label: base.name,
          kind: 'base_hub',
          baseId: base.id,
          baseName: base.name,
          baseIcon: base.icon,
          colorKey: baseColor,
          anchorNoteId: baseNotes[0]?.id,
        });
      }
      for (const rec of baseNotes) {
        pushEdge(rec.id, hubId, 'base_group');
      }
    } else if (rule.connectBy === 'relations') {
      const relProps = base.properties.filter((p) => p.type === 'relation');
      for (const relProp of relProps) {
        const targetFolder = resolveRelationFolder(relProp.relationTarget, bases);
        for (const rec of baseNotes) {
          const refs = toStringList(rec.frontmatter[relProp.key]);
          for (const ref of refs) {
            const target = resolveRelationTargetNote(ref, notes, targetFolder);
            if (target && target.id !== rec.id) {
              pushEdge(rec.id, target.id, 'relation');
            }
          }
        }
      }
    } else if (rule.connectBy.startsWith('prop:')) {
      const propKey = rule.connectBy.slice('prop:'.length);
      const prop = base.properties.find((p) => p.key === propKey);
      if (prop) {
        if (prop.type === 'relation') {
          const targetFolder = resolveRelationFolder(prop.relationTarget, bases);
          for (const rec of baseNotes) {
            const refs = toStringList(rec.frontmatter[prop.key]);
            for (const ref of refs) {
              const target = resolveRelationTargetNote(ref, notes, targetFolder);
              if (target && target.id !== rec.id) {
                pushEdge(rec.id, target.id, 'relation');
              }
            }
          }
        } else {
          for (const rec of baseNotes) {
            const vals = extractPropValues(rec, prop, isEn);
            for (const val of vals) {
              const hubId = `prophub:${base.id}:${prop.key}:${val.toLowerCase()}`;
              if (!hubMap.has(hubId)) {
                const colorKey: GraphSemanticColorKey =
                  prop.type === 'checkbox'
                    ? rec.frontmatter[prop.key]
                      ? 'sage'
                      : 'slate'
                    : resolveOptionSemanticColor(prop, val);
                hubMap.set(hubId, {
                  id: hubId,
                  label: prop.type === 'tags' ? `#${val}` : val,
                  kind: 'prop_hub',
                  baseId: base.id,
                  baseName: base.name,
                  propLabel: prop.label,
                  colorKey,
                  anchorNoteId: rec.id,
                });
              }
              pushEdge(rec.id, hubId, 'base_group');
            }
          }
        }
      }
    }

    // -------- 2. COLORING --------
    if (rule.colorBy === 'base') {
      legendMap.set(base.name, baseColor);
      for (const rec of baseNotes) {
        nodeColors.set(rec.id, {
          colorKey: baseColor,
          legendLabel: base.name,
          baseId: base.id,
        });
      }
    } else if (rule.colorBy.startsWith('prop:')) {
      const propKey = rule.colorBy.slice('prop:'.length);
      const prop = base.properties.find((p) => p.key === propKey);
      if (prop) {
        for (const rec of baseNotes) {
          const vals = extractPropValues(rec, prop, isEn);
          if (vals.length === 0) continue;
          const primaryVal = vals[0];
          const colorKey: GraphSemanticColorKey =
            prop.type === 'checkbox'
              ? rec.frontmatter[prop.key]
                ? 'sage'
                : 'slate'
              : resolveOptionSemanticColor(prop, primaryVal);
          nodeColors.set(rec.id, {
            colorKey,
            legendLabel: primaryVal,
            baseId: base.id,
          });
          if (!legendMap.has(primaryVal)) {
            legendMap.set(primaryVal, colorKey);
          }
        }
      }
    }
  }

  const legendItems = Array.from(legendMap.entries()).map(([label, colorKey]) => ({
    label,
    colorKey,
  }));

  return {
    hubNodes: Array.from(hubMap.values()),
    edges,
    nodeColors,
    legendItems,
  };
}
