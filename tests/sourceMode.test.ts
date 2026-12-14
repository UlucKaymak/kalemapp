import { describe, expect, it } from 'vitest';
import {
  normalizeBaseConfig,
  parseBaseYamlStrict,
  serializeBaseFileContent,
} from '@shared/baseEngine';
import {
  parseCanvasSource,
  serializeCanvasSource,
} from '@shared/canvasSource';
import type { BaseConfig, CanvasData } from '@shared/types';

describe('Base YAML strict source editing', () => {
  it('round-trips a BaseConfig through YAML serialization and strict parsing', () => {
    const base: BaseConfig = {
      id: 'Tasks.base',
      filePath: 'Tasks.base',
      name: 'Tasks',
      icon: 'ms:database',
      sourceFolder: 'Tasks',
      properties: [
        { key: 'status', name: 'Status', type: 'status' },
        { key: 'priority', name: 'Priority', type: 'select' },
      ],
      views: [
        { id: 'view-table', name: 'Table', type: 'table', filters: [] },
      ],
    };

    const yaml = serializeBaseFileContent(base);
    const parsed = parseBaseYamlStrict(yaml);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const normalized = normalizeBaseConfig(
      parsed.value,
      base.id,
      base.name,
      base.properties,
      { filePath: base.filePath, defaultSourceFolder: base.sourceFolder }
    );
    expect(normalized.name).toBe('Tasks');
    expect(normalized.properties).toHaveLength(2);
    expect(normalized.views).toHaveLength(1);
  });

  it('rejects empty, non-object, or syntactically invalid YAML', () => {
    expect(parseBaseYamlStrict('   ').ok).toBe(false);
    expect(parseBaseYamlStrict('- just\n- a\n- list').ok).toBe(false);
    expect(parseBaseYamlStrict('name: [unclosed').ok).toBe(false);
  });
});

describe('Canvas YAML/JSON source editing', () => {
  const sampleCanvas: CanvasData = {
    nodes: [
      {
        id: 'n1',
        type: 'text',
        x: 10,
        y: 20,
        width: 240,
        height: 120,
        text: 'Hello Canvas',
      },
    ],
    edges: [
      {
        id: 'e1',
        fromNode: 'n1',
        toNode: 'n1',
      },
    ],
    strokes: [],
  };

  it('round-trips CanvasData through YAML and JSON formats', () => {
    const yaml = serializeCanvasSource(sampleCanvas, 'yaml');
    const parsedYaml = parseCanvasSource(yaml, 'yaml');
    expect(parsedYaml.ok).toBe(true);
    if (parsedYaml.ok) {
      expect(parsedYaml.data.nodes).toHaveLength(1);
      expect(parsedYaml.data.nodes[0].text).toBe('Hello Canvas');
      expect(parsedYaml.data.edges).toHaveLength(1);
      expect(parsedYaml.data.strokes).toEqual([]);
    }

    const json = serializeCanvasSource(sampleCanvas, 'json');
    const parsedJson = parseCanvasSource(json, 'json');
    expect(parsedJson.ok).toBe(true);
    if (parsedJson.ok) {
      expect(parsedJson.data.nodes).toHaveLength(1);
      expect(parsedJson.data.edges).toHaveLength(1);
    }
  });

  it('rejects invalid or non-object Canvas YAML/JSON payloads', () => {
    expect(parseCanvasSource('', 'yaml').ok).toBe(false);
    expect(parseCanvasSource('[1, 2, 3]', 'json').ok).toBe(false);
    expect(parseCanvasSource('{"nodes": [}', 'json').ok).toBe(false);
    expect(parseCanvasSource('nodes: [unclosed', 'yaml').ok).toBe(false);
  });
});
