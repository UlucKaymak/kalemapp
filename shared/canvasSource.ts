import YAML from 'yaml';
import type { CanvasData } from './types';

export type CanvasSourceFormat = 'yaml' | 'json';

function normalizeCanvasPayload(raw: Record<string, unknown>): CanvasData {
  return {
    nodes: Array.isArray(raw.nodes) ? (raw.nodes as CanvasData['nodes']) : [],
    edges: Array.isArray(raw.edges) ? (raw.edges as CanvasData['edges']) : [],
    strokes: Array.isArray(raw.strokes) ? (raw.strokes as CanvasData['strokes']) : [],
  };
}

/**
 * Serializes CanvasData into YAML or formatted JSON for source editing.
 */
export function serializeCanvasSource(
  data: CanvasData,
  format: CanvasSourceFormat
): string {
  const payload: Record<string, unknown> = {
    nodes: Array.isArray(data.nodes) ? data.nodes : [],
    edges: Array.isArray(data.edges) ? data.edges : [],
  };
  if (Array.isArray(data.strokes) && data.strokes.length > 0) {
    payload.strokes = data.strokes;
  }
  if (format === 'json') {
    return JSON.stringify(payload, null, 2);
  }
  return YAML.stringify(payload, { lineWidth: 120 });
}

/**
 * Parses and validates user-edited YAML or JSON back into CanvasData.
 */
export function parseCanvasSource(
  raw: string,
  format: CanvasSourceFormat
): { ok: true; data: CanvasData } | { ok: false; error: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return {
      ok: false,
      error: format === 'json' ? 'JSON cannot be empty' : 'YAML cannot be empty',
    };
  }
  try {
    const parsed = format === 'json' ? JSON.parse(trimmed) : YAML.parse(trimmed);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {
        ok: false,
        error:
          format === 'json'
            ? 'Root value must be a JSON object'
            : 'Root value must be a YAML mapping/object',
      };
    }
    return {
      ok: true,
      data: normalizeCanvasPayload(parsed as Record<string, unknown>),
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : format === 'json'
            ? 'Invalid JSON syntax'
            : 'Invalid YAML syntax',
    };
  }
}
