import { noteMatchesBase } from '@shared/baseEngine';
import { resolveNoteByTarget } from '@shared/frontmatter';
import { classifyHrefKind, type LinkKind } from '@shared/linkKind';
import type {
  BaseConfig,
  BaseOption,
  BasePropertyDef,
  CanvasSummary,
  FrontmatterValue,
  MemberProfile,
  NoteSummary,
  ResolvedLocale,
  VaultTreeNode,
} from '@shared/types';

export type ButtonColorId =
  | 'terracotta'
  | 'blue'
  | 'green'
  | 'amber'
  | 'purple'
  | 'rose'
  | 'slate';

export type BasePropertyOperator =
  | 'equals'
  | 'not_equals'
  | 'contains'
  | 'is_empty'
  | 'is_not_empty'
  | 'is_true'
  | 'is_false';

export interface DeleteBaseRecordsAction {
  id: string;
  type: 'delete-base-records';
  baseIds: string[];
  propertyKey: string;
  operator: BasePropertyOperator;
  value: string;
}

export interface UpdateBasePropertyAction {
  id: string;
  type: 'update-base-property';
  baseIds: string[];
  propertyKey: string;
  operator: BasePropertyOperator;
  value: string;
  targetPropertyKey: string;
  targetValue: string;
}

export interface CreateFolderWithTemplatesAction {
  id: string;
  type: 'create-folder-with-templates';
  parentFolder: string;
  folderName: string;
  askFolderNameOnRun?: boolean;
  templateIds: string[];
  openCreatedNotes?: boolean;
}

export interface CreateNoteAction {
  id: string;
  type: 'create-note';
  title: string;
  folder: string;
  content?: string;
  openInTab?: boolean;
}

export interface CreateNoteFromTemplateAction {
  id: string;
  type: 'create-note-from-template';
  templateId: string;
  /** Use '__prev_folder__' or '{{prev.folder}}' to place the note inside the folder created by a previous step. */
  folderOverride?: string;
  /** Optional title override supporting {{prev.*}} and {{stepN.*}} variables. */
  titleOverride?: string;
  openInTab?: boolean;
}

export interface OpenBaseAction {
  id: string;
  type: 'open-base';
  baseId: string;
}

export interface OpenNoteAction {
  id: string;
  type: 'open-note';
  noteId: string;
}

export interface OpenCanvasAction {
  id: string;
  type: 'open-canvas';
  canvasId: string;
}

export interface ShowToastAction {
  id: string;
  type: 'show-toast';
  message: string;
}

export interface AskInputAction {
  id: string;
  type: 'ask-input';
  prompt: string;
  defaultValue?: string;
  outputVar?: string;
}

export interface TextBlockAction {
  id: string;
  type: 'text-block';
  text: string;
  outputVar?: string;
}

export interface SetVariableAction {
  id: string;
  type: 'set-variable';
  varName: string;
  value: string;
}

export interface GetClipboardAction {
  id: string;
  type: 'get-clipboard';
  outputVar?: string;
}

export interface CopyToClipboardAction {
  id: string;
  type: 'copy-to-clipboard';
  value: string;
}

export interface CountItemsAction {
  id: string;
  type: 'count-items';
  source: string;
  mode: 'lines' | 'words' | 'chars';
  outputVar?: string;
}

export interface GetUrlsAction {
  id: string;
  type: 'get-urls';
  source: string;
  outputVar?: string;
}

export interface CommentAction {
  id: string;
  type: 'comment';
  text: string;
}

export interface MentionMembersAction {
  id: string;
  type: 'mention-members';
  /** Target note ID or PREV_NOTE_TOKEN ('__prev_note__'). */
  targetNoteId: string;
  includeAll: boolean;
  memberHandles: string[];
  message: string;
  asTask?: boolean;
  position?: 'append' | 'prepend';
}

export interface AppendToNoteAction {
  id: string;
  type: 'append-to-note';
  targetNoteId: string;
  content: string;
  asTask?: boolean;
  position?: 'append' | 'prepend';
}

export type LogicOperator =
  | 'equals'
  | 'not_equals'
  | 'contains'
  | 'not_contains'
  | 'greater_than'
  | 'less_than'
  | 'is_empty'
  | 'is_not_empty';

export interface LogicCondition {
  id: string;
  leftValue: string;
  operator: LogicOperator;
  rightValue: string;
}

export interface IfConditionAction {
  id: string;
  type: 'if-condition';
  logicMode: 'and' | 'or';
  conditions: LogicCondition[];
  thenActions: ButtonAction[];
  elseActions: ButtonAction[];
}

export interface StopFlowAction {
  id: string;
  type: 'stop-flow';
  message?: string;
}

export type ActionLinkFilter =
  | 'unresolved'
  | 'unlinked'
  | 'all'
  | LinkKind;

export interface CollectLinksAction {
  id: string;
  type: 'collect-links';
  linkFilter: ActionLinkFilter;
  scope: 'vault' | 'bases';
  baseIds: string[];
  targetNoteId: string;
  format: 'list' | 'tasks' | 'plain';
  deduplicate?: boolean;
}

export interface CleanLinksAction {
  id: string;
  type: 'clean-links';
  linkFilter: Exclude<ActionLinkFilter, 'unlinked'>;
  scope: 'vault' | 'bases';
  baseIds: string[];
  mode: 'unlink' | 'remove';
}

export interface LinkUnlinkedMentionsAction {
  id: string;
  type: 'link-unlinked-mentions';
  scope: 'vault' | 'bases';
  baseIds: string[];
  targetNoteId?: string;
}

export interface FindNotesContainingAction {
  id: string;
  type: 'find-notes-containing';
  query: string;
  scope: 'vault' | 'bases' | 'folder';
  baseIds: string[];
  folderPath?: string;
  includeSubfolders?: boolean;
  searchIn?: 'content' | 'title_and_content';
  caseSensitive?: boolean;
  eachActions: ButtonAction[];
}

export interface FindFoldersContainingAction {
  id: string;
  type: 'find-folders-containing';
  query: string;
  matchTarget?: 'name' | 'note_content';
  parentFolder?: string;
  caseSensitive?: boolean;
  eachActions: ButtonAction[];
}

export interface FindEmptyFoldersAction {
  id: string;
  type: 'find-empty-folders';
  parentFolder?: string;
  includeNestedEmpty?: boolean;
  eachActions: ButtonAction[];
}

export interface DeleteFolderAction {
  id: string;
  type: 'delete-folder';
  folder: string;
  onlyIfEmpty?: boolean;
  recursive?: boolean;
}

export interface FindCanvasesContainingAction {
  id: string;
  type: 'find-canvases-containing';
  query: string;
  searchIn?: 'content' | 'name_and_content';
  caseSensitive?: boolean;
  eachActions: ButtonAction[];
}

export interface FindBasesContainingAction {
  id: string;
  type: 'find-bases-containing';
  query: string;
  searchIn?: 'meta' | 'records' | 'all';
  caseSensitive?: boolean;
  eachActions: ButtonAction[];
}

export const PREV_FOLDER_TOKEN = '__prev_folder__';
export const PREV_NOTE_TOKEN = '__prev_note__';
export const PREV_BASE_TOKEN = '__prev_base__';
export const PREV_CANVAS_TOKEN = '__prev_canvas__';

export interface StepOutputValues {
  folder?: string;
  noteId?: string;
  noteTitle?: string;
  baseId?: string;
  baseName?: string;
  canvasId?: string;
  canvasName?: string;
  count?: number;
  input?: string;
  result?: string;
  matchedLinks?: string;
  matchedTitles?: string;
}

export interface PipelineContext {
  prev: StepOutputValues;
  steps: Record<number, StepOutputValues>;
  vars: Record<string, string>;
}

export function createEmptyPipelineContext(): PipelineContext {
  return { prev: {}, steps: {}, vars: {} };
}

export function recordStepOutput(
  ctx: PipelineContext,
  stepIndexOneBased: number,
  output: StepOutputValues,
  varName?: string
): void {
  const derivedResult =
    output.result !== undefined
      ? output.result
      : output.input ??
        output.matchedLinks ??
        output.noteTitle ??
        output.folder ??
        output.baseName ??
        output.canvasName ??
        (output.count !== undefined ? String(output.count) : undefined);

  const enriched: StepOutputValues =
    derivedResult !== undefined ? { ...output, result: derivedResult } : output;

  ctx.steps[stepIndexOneBased] = enriched;
  ctx.prev = {
    ...ctx.prev,
    ...Object.fromEntries(
      Object.entries(enriched).filter(([, v]) => v !== undefined && v !== '')
    ),
  };

  const cleanVar = (varName || '').trim();
  if (cleanVar && derivedResult !== undefined) {
    ctx.vars[cleanVar] = String(derivedResult);
  }
}

/**
 * Resolves {{prev.*}}, {{stepN.*}}, and {{vars.<name>}} tokens from the pipeline context.
 */
export function resolveActionParams(
  raw: string | undefined,
  ctx: PipelineContext
): string {
  if (!raw) return '';
  const withVars = raw.replace(
    /\{\{\s*vars\.([a-zA-Z0-9_-]+)\s*\}\}/g,
    (_match, varKey: string) => {
      if (Object.prototype.hasOwnProperty.call(ctx.vars, varKey)) {
        return ctx.vars[varKey] ?? '';
      }
      const lower = varKey.toLowerCase();
      const foundKey = Object.keys(ctx.vars).find(
        (k) => k.toLowerCase() === lower
      );
      return foundKey ? (ctx.vars[foundKey] ?? '') : '';
    }
  );
  return withVars.replace(
    /\{\{\s*(prev|step(\d+))\.(folder|noteId|noteTitle|baseId|baseName|canvasId|canvasName|count|input|result|matchedLinks|matchedTitles)\s*\}\}/gi,
    (_match, scope: string, stepNumStr: string | undefined, field: string) => {
      const source: StepOutputValues | undefined =
        scope.toLowerCase() === 'prev'
          ? ctx.prev
          : ctx.steps[Number(stepNumStr)];
      if (!source) return '';
      const key = Object.keys(source).find(
        (k) => k.toLowerCase() === field.toLowerCase()
      ) as keyof StepOutputValues | undefined;
      if (!key) return '';
      const val = source[key];
      return val === undefined || val === null ? '' : String(val);
    }
  );
}

export interface AvailablePipelineVar {
  token: string;
  label: string;
}

export function getAvailableOutputVars(
  previousActions: ButtonAction[],
  locale: ResolvedLocale
): AvailablePipelineVar[] {
  const isEn = locale === 'en';
  const vars: AvailablePipelineVar[] = [];
  const seen = new Set<string>();
  const add = (token: string, label: string) => {
    if (seen.has(token)) return;
    seen.add(token);
    vars.push({ token, label });
  };

  previousActions.forEach((act, idx) => {
    const stepNum = idx + 1;
    if (act.type === 'create-folder-with-templates') {
      add('{{prev.folder}}', isEn ? 'Previous folder' : 'Önceki klasör');
      add(`{{step${stepNum}.folder}}`, isEn ? `Step ${stepNum} folder` : `${stepNum}. adım klasör`);
      add('{{prev.count}}', isEn ? 'Created count' : 'Oluşturulan sayısı');
      if (act.templateIds.length > 0) {
        add('{{prev.noteTitle}}', isEn ? 'Last note title' : 'Son not başlığı');
      }
    } else if (act.type === 'create-note') {
      add('{{prev.noteTitle}}', isEn ? 'Previous note title' : 'Önceki not başlığı');
      add('{{prev.folder}}', isEn ? 'Previous folder' : 'Önceki klasör');
      add(`{{step${stepNum}.noteTitle}}`, isEn ? `Step ${stepNum} note` : `${stepNum}. adım notu`);
    } else if (act.type === 'create-note-from-template') {
      add('{{prev.noteTitle}}', isEn ? 'Previous note title' : 'Önceki not başlığı');
      add('{{prev.folder}}', isEn ? 'Previous folder' : 'Önceki klasör');
      add(`{{step${stepNum}.noteTitle}}`, isEn ? `Step ${stepNum} note` : `${stepNum}. adım notu`);
    } else if (act.type === 'delete-base-records') {
      add('{{prev.count}}', isEn ? 'Deleted count' : 'Silinen dosya sayısı');
      add(`{{step${stepNum}.count}}`, isEn ? `Step ${stepNum} count` : `${stepNum}. adım sayısı`);
    } else if (act.type === 'update-base-property') {
      add('{{prev.count}}', isEn ? 'Updated count' : 'Güncellenen sayısı');
      add(`{{step${stepNum}.count}}`, isEn ? `Step ${stepNum} count` : `${stepNum}. adım sayısı`);
    } else if (act.type === 'open-base') {
      add('{{prev.baseName}}', isEn ? 'Previous Base name' : 'Önceki Base adı');
    } else if (act.type === 'open-note') {
      add('{{prev.noteTitle}}', isEn ? 'Previous note title' : 'Önceki not başlığı');
    } else if (act.type === 'ask-input') {
      add('{{prev.input}}', isEn ? 'Asked input' : 'Girilen değer');
      add(`{{step${stepNum}.input}}`, isEn ? `Step ${stepNum} input` : `${stepNum}. adım girişi`);
      if (act.outputVar?.trim()) {
        const v = act.outputVar.trim();
        add(`{{vars.${v}}}`, v);
      }
    } else if (act.type === 'text-block') {
      add('{{prev.result}}', isEn ? 'Text result' : 'Metin çıktısı');
      add(`{{step${stepNum}.result}}`, isEn ? `Step ${stepNum} text` : `${stepNum}. adım metni`);
      if (act.outputVar?.trim()) {
        const v = act.outputVar.trim();
        add(`{{vars.${v}}}`, v);
      }
    } else if (act.type === 'set-variable') {
      if (act.varName.trim()) {
        const v = act.varName.trim();
        add(`{{vars.${v}}}`, v);
      }
      add('{{prev.result}}', isEn ? 'Variable value' : 'Değişken değeri');
    } else if (act.type === 'get-clipboard') {
      add('{{prev.result}}', isEn ? 'Clipboard text' : 'Pano metni');
      add(`{{step${stepNum}.result}}`, isEn ? `Step ${stepNum} clipboard` : `${stepNum}. adım pano`);
      if (act.outputVar?.trim()) {
        const v = act.outputVar.trim();
        add(`{{vars.${v}}}`, v);
      }
    } else if (act.type === 'count-items') {
      add('{{prev.count}}', isEn ? 'Count' : 'Sayı');
      add(`{{step${stepNum}.count}}`, isEn ? `Step ${stepNum} count` : `${stepNum}. adım sayısı`);
      if (act.outputVar?.trim()) {
        const v = act.outputVar.trim();
        add(`{{vars.${v}}}`, v);
      }
    } else if (act.type === 'get-urls') {
      add('{{prev.result}}', isEn ? 'Extracted URLs' : 'Çıkarılan URL’ler');
      add('{{prev.count}}', isEn ? 'URL count' : 'URL sayısı');
      if (act.outputVar?.trim()) {
        const v = act.outputVar.trim();
        add(`{{vars.${v}}}`, v);
      }
    } else if (act.type === 'if-condition') {
      add('{{prev.result}}', isEn ? 'If Result' : 'Eğer Sonucu');
      add(`{{step${stepNum}.result}}`, isEn ? `Step ${stepNum} If Result` : `${stepNum}. adım Eğer Sonucu`);
    } else if (
      act.type === 'collect-links' ||
      act.type === 'clean-links' ||
      act.type === 'link-unlinked-mentions'
    ) {
      add('{{prev.count}}', isEn ? 'Matched links count' : 'Eşleşen bağlantı sayısı');
      add(`{{step${stepNum}.count}}`, isEn ? `Step ${stepNum} count` : `${stepNum}. adım sayısı`);
      if (act.type === 'collect-links') {
        add('{{prev.noteTitle}}', isEn ? 'Target note title' : 'Hedef not başlığı');
      }
    } else if (act.type === 'find-notes-containing') {
      add('{{prev.count}}', isEn ? 'Matched notes count' : 'Bulunan not sayısı');
      add(`{{step${stepNum}.count}}`, isEn ? `Step ${stepNum} count` : `${stepNum}. adım sayısı`);
      add('{{prev.noteTitle}}', isEn ? 'First matched note' : 'Bulunan ilk not');
      add('{{prev.matchedLinks}}', isEn ? 'Matched note links' : 'Bulunan not bağlantıları');
      add(
        `{{step${stepNum}.matchedLinks}}`,
        isEn ? `Step ${stepNum} note links` : `${stepNum}. adım not bağlantıları`
      );
      add('{{prev.matchedTitles}}', isEn ? 'Matched note titles' : 'Bulunan not başlıkları');
    } else if (act.type === 'find-folders-containing') {
      add('{{prev.count}}', isEn ? 'Matched folders count' : 'Bulunan klasör sayısı');
      add(`{{step${stepNum}.count}}`, isEn ? `Step ${stepNum} count` : `${stepNum}. adım sayısı`);
      add('{{prev.folder}}', isEn ? 'First matched folder' : 'Bulunan ilk klasör');
      add('{{prev.matchedLinks}}', isEn ? 'Matched folder list' : 'Bulunan klasör listesi');
      add('{{prev.matchedTitles}}', isEn ? 'Matched folder names' : 'Bulunan klasör adları');
    } else if (act.type === 'find-empty-folders') {
      add('{{prev.count}}', isEn ? 'Empty folders count' : 'Boş klasör sayısı');
      add(`{{step${stepNum}.count}}`, isEn ? `Step ${stepNum} count` : `${stepNum}. adım sayısı`);
      add('{{prev.folder}}', isEn ? 'First empty folder' : 'Bulunan ilk boş klasör');
      add('{{prev.matchedLinks}}', isEn ? 'Empty folder list' : 'Boş klasör listesi');
      add('{{prev.matchedTitles}}', isEn ? 'Empty folder names' : 'Boş klasör adları');
    } else if (act.type === 'delete-folder') {
      add('{{prev.count}}', isEn ? 'Deleted folder count' : 'Silinen klasör sayısı');
      add(`{{step${stepNum}.count}}`, isEn ? `Step ${stepNum} count` : `${stepNum}. adım sayısı`);
      add('{{prev.folder}}', isEn ? 'Deleted folder' : 'Silinen klasör');
    } else if (act.type === 'find-canvases-containing') {
      add('{{prev.count}}', isEn ? 'Matched canvases count' : 'Bulunan canvas sayısı');
      add(`{{step${stepNum}.count}}`, isEn ? `Step ${stepNum} count` : `${stepNum}. adım sayısı`);
      add('{{prev.canvasName}}', isEn ? 'First matched canvas' : 'Bulunan ilk canvas');
      add('{{prev.matchedLinks}}', isEn ? 'Matched canvas links' : 'Bulunan canvas bağlantıları');
      add('{{prev.matchedTitles}}', isEn ? 'Matched canvas names' : 'Bulunan canvas adları');
    } else if (act.type === 'find-bases-containing') {
      add('{{prev.count}}', isEn ? 'Matched bases count' : 'Bulunan base sayısı');
      add(`{{step${stepNum}.count}}`, isEn ? `Step ${stepNum} count` : `${stepNum}. adım sayısı`);
      add('{{prev.baseName}}', isEn ? 'First matched base' : 'Bulunan ilk base');
      add('{{prev.matchedLinks}}', isEn ? 'Matched base links' : 'Bulunan base bağlantıları');
      add('{{prev.matchedTitles}}', isEn ? 'Matched base names' : 'Bulunan base adları');
    } else if (act.type === 'open-canvas') {
      add('{{prev.canvasName}}', isEn ? 'Previous Canvas name' : 'Önceki Canvas adı');
    }
  });

  return vars;
}

export type ButtonAction =
  | DeleteBaseRecordsAction
  | UpdateBasePropertyAction
  | CreateFolderWithTemplatesAction
  | CreateNoteAction
  | CreateNoteFromTemplateAction
  | OpenBaseAction
  | OpenNoteAction
  | OpenCanvasAction
  | ShowToastAction
  | AskInputAction
  | TextBlockAction
  | SetVariableAction
  | GetClipboardAction
  | CopyToClipboardAction
  | CountItemsAction
  | GetUrlsAction
  | CommentAction
  | MentionMembersAction
  | AppendToNoteAction
  | IfConditionAction
  | StopFlowAction
  | CollectLinksAction
  | CleanLinksAction
  | LinkUnlinkedMentionsAction
  | FindNotesContainingAction
  | FindFoldersContainingAction
  | FindEmptyFoldersAction
  | DeleteFolderAction
  | FindCanvasesContainingAction
  | FindBasesContainingAction;

export interface ActionButtonConfig {
  id: string;
  name: string;
  description?: string;
  icon: string;
  color: ButtonColorId;
  confirmBeforeRun: boolean;
  actions: ButtonAction[];
  createdAt: number;
  updatedAt: number;
}

export const BUTTON_COLOR_OPTIONS: {
  id: ButtonColorId;
  labelTr: string;
  labelEn: string;
  hex: string;
}[] = [
  { id: 'terracotta', labelTr: 'Terracotta', labelEn: 'Terracotta', hex: '#D97757' },
  { id: 'blue', labelTr: 'Mavi', labelEn: 'Blue', hex: '#3B82F6' },
  { id: 'green', labelTr: 'Yeşil', labelEn: 'Green', hex: '#10B981' },
  { id: 'amber', labelTr: 'Kehribar', labelEn: 'Amber', hex: '#F59E0B' },
  { id: 'purple', labelTr: 'Mor', labelEn: 'Purple', hex: '#8B5CF6' },
  { id: 'rose', labelTr: 'Gül', labelEn: 'Rose', hex: '#F43F5E' },
  { id: 'slate', labelTr: 'Gri', labelEn: 'Slate', hex: '#64748B' },
];

export function getButtonColorHex(color?: ButtonColorId): string {
  return (
    BUTTON_COLOR_OPTIONS.find((c) => c.id === color)?.hex ??
    BUTTON_COLOR_OPTIONS[0].hex
  );
}

export function createActionId(prefix = 'act'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random()
    .toString(36)
    .slice(2, 7)}`;
}

export function createDefaultAction(
  type: ButtonAction['type']
): ButtonAction {
  switch (type) {
    case 'delete-base-records':
      return {
        id: createActionId('del'),
        type: 'delete-base-records',
        baseIds: [],
        propertyKey: 'status',
        operator: 'equals',
        value: '',
      };
    case 'update-base-property':
      return {
        id: createActionId('upd'),
        type: 'update-base-property',
        baseIds: [],
        propertyKey: 'status',
        operator: 'equals',
        value: '',
        targetPropertyKey: 'status',
        targetValue: '',
      };
    case 'create-folder-with-templates':
      return {
        id: createActionId('fld'),
        type: 'create-folder-with-templates',
        parentFolder: '',
        folderName: 'Yeni Klasör {{date}}',
        askFolderNameOnRun: false,
        templateIds: [],
        openCreatedNotes: true,
      };
    case 'create-note':
      return {
        id: createActionId('not'),
        type: 'create-note',
        title: 'Yeni Not {{date}}',
        folder: '',
        content: '',
        openInTab: true,
      };
    case 'create-note-from-template':
      return {
        id: createActionId('tpl'),
        type: 'create-note-from-template',
        templateId: '',
        folderOverride: '',
        openInTab: true,
      };
    case 'open-base':
      return {
        id: createActionId('opb'),
        type: 'open-base',
        baseId: '',
      };
    case 'open-note':
      return {
        id: createActionId('opn'),
        type: 'open-note',
        noteId: '',
      };
    case 'open-canvas':
      return {
        id: createActionId('opc'),
        type: 'open-canvas',
        canvasId: '',
      };
    case 'show-toast':
      return {
        id: createActionId('msg'),
        type: 'show-toast',
        message: 'İşlem tamamlandı!',
      };
    case 'ask-input':
      return {
        id: createActionId('ask'),
        type: 'ask-input',
        prompt: 'Değer girin:',
        defaultValue: '',
        outputVar: '',
      };
    case 'text-block':
      return {
        id: createActionId('txt'),
        type: 'text-block',
        text: '',
        outputVar: '',
      };
    case 'set-variable':
      return {
        id: createActionId('var'),
        type: 'set-variable',
        varName: 'param',
        value: '{{prev.result}}',
      };
    case 'get-clipboard':
      return {
        id: createActionId('gcp'),
        type: 'get-clipboard',
        outputVar: '',
      };
    case 'copy-to-clipboard':
      return {
        id: createActionId('ccp'),
        type: 'copy-to-clipboard',
        value: '{{prev.result}}',
      };
    case 'count-items':
      return {
        id: createActionId('cnt'),
        type: 'count-items',
        source: '{{prev.result}}',
        mode: 'lines',
        outputVar: '',
      };
    case 'get-urls':
      return {
        id: createActionId('url'),
        type: 'get-urls',
        source: '{{prev.result}}',
        outputVar: '',
      };
    case 'comment':
      return {
        id: createActionId('cmt'),
        type: 'comment',
        text: '',
      };
    case 'mention-members':
      return {
        id: createActionId('mnt'),
        type: 'mention-members',
        targetNoteId: '',
        includeAll: true,
        memberHandles: [],
        message: 'Lütfen kontrol edin',
        asTask: true,
        position: 'append',
      };
    case 'append-to-note':
      return {
        id: createActionId('app'),
        type: 'append-to-note',
        targetNoteId: '',
        content: '',
        asTask: false,
        position: 'append',
      };
    case 'if-condition':
      return {
        id: createActionId('if'),
        type: 'if-condition',
        logicMode: 'and',
        conditions: [
          {
            id: createActionId('cnd'),
            leftValue: '{{prev.count}}',
            operator: 'greater_than',
            rightValue: '0',
          },
        ],
        thenActions: [],
        elseActions: [],
      };
    case 'stop-flow':
      return {
        id: createActionId('stp'),
        type: 'stop-flow',
        message: 'Akış durduruldu.',
      };
    case 'collect-links':
      return {
        id: createActionId('clk'),
        type: 'collect-links',
        linkFilter: 'unresolved',
        scope: 'vault',
        baseIds: [],
        targetNoteId: '',
        format: 'list',
        deduplicate: true,
      };
    case 'clean-links':
      return {
        id: createActionId('cln'),
        type: 'clean-links',
        linkFilter: 'unresolved',
        scope: 'vault',
        baseIds: [],
        mode: 'unlink',
      };
    case 'link-unlinked-mentions':
      return {
        id: createActionId('lnk'),
        type: 'link-unlinked-mentions',
        scope: 'vault',
        baseIds: [],
        targetNoteId: '',
      };
    case 'find-notes-containing':
      return {
        id: createActionId('fnd'),
        type: 'find-notes-containing',
        query: '',
        scope: 'vault',
        baseIds: [],
        folderPath: '',
        includeSubfolders: true,
        searchIn: 'content',
        caseSensitive: false,
        eachActions: [],
      };
    case 'find-folders-containing':
      return {
        id: createActionId('fnf'),
        type: 'find-folders-containing',
        query: '',
        matchTarget: 'name',
        parentFolder: '',
        caseSensitive: false,
        eachActions: [],
      };
    case 'find-empty-folders':
      return {
        id: createActionId('fef'),
        type: 'find-empty-folders',
        parentFolder: '',
        includeNestedEmpty: false,
        eachActions: [],
      };
    case 'delete-folder':
      return {
        id: createActionId('delf'),
        type: 'delete-folder',
        folder: '',
        onlyIfEmpty: true,
        recursive: false,
      };
    case 'find-canvases-containing':
      return {
        id: createActionId('fnc'),
        type: 'find-canvases-containing',
        query: '',
        searchIn: 'content',
        caseSensitive: false,
        eachActions: [],
      };
    case 'find-bases-containing':
      return {
        id: createActionId('fnb'),
        type: 'find-bases-containing',
        query: '',
        searchIn: 'all',
        caseSensitive: false,
        eachActions: [],
      };
  }
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function resolveFolderNameTemplate(
  rawPattern: string,
  now: Date = new Date()
): string {
  const yyyy = String(now.getFullYear());
  const mm = pad2(now.getMonth() + 1);
  const dd = pad2(now.getDate());
  const hh = pad2(now.getHours());
  const min = pad2(now.getMinutes());
  const dateStr = `${yyyy}-${mm}-${dd}`;
  const timeStr = `${hh}-${min}`;

  const resolved = (rawPattern || '')
    .replace(/\{\{\s*date\s*\}\}/gi, dateStr)
    .replace(/\{\{\s*time\s*\}\}/gi, timeStr)
    .replace(/\{\{\s*yyyy-mm\s*\}\}/gi, `${yyyy}-${mm}`)
    .replace(/\{\{\s*yyyy\s*\}\}/gi, yyyy)
    .replace(/\{\{\s*mm\s*\}\}/gi, mm)
    .replace(/\{\{\s*dd\s*\}\}/gi, dd)
    .replace(/[<>:"\\|?*\x00-\x1f]/g, '-')
    .replace(/\/+/g, '/')
    .replace(/^\/+|\/+$/g, '')
    .trim();

  return resolved || `Folder ${dateStr}`;
}

function normalizeFrontmatterValues(val: FrontmatterValue | undefined): string[] {
  if (val === undefined || val === null) return [];
  if (Array.isArray(val)) {
    return val
      .map((v) => String(v ?? '').trim())
      .filter((v) => v.length > 0);
  }
  if (typeof val === 'boolean') {
    return [val ? 'true' : 'false'];
  }
  const str = String(val).trim();
  return str.length > 0 ? [str] : [];
}

export function noteMatchesPropertyRule(
  note: Pick<NoteSummary, 'frontmatter'>,
  propertyKey: string,
  operator: BasePropertyOperator,
  value: string
): boolean {
  const key = propertyKey.trim();
  if (!key) return false;
  const raw = note.frontmatter?.[key];
  const values = normalizeFrontmatterValues(raw);
  const needle = String(value ?? '').trim().toLowerCase();

  switch (operator) {
    case 'is_empty':
      return values.length === 0;
    case 'is_not_empty':
      return values.length > 0;
    case 'is_true':
      return raw === true || values.some((v) => v.toLowerCase() === 'true');
    case 'is_false':
      return raw === false || values.some((v) => v.toLowerCase() === 'false');
    case 'equals':
      if (!needle) return values.length === 0;
      return values.some((v) => v.toLowerCase() === needle);
    case 'not_equals':
      if (!needle) return values.length > 0;
      return !values.some((v) => v.toLowerCase() === needle);
    case 'contains':
      if (!needle) return false;
      return values.some((v) => v.toLowerCase().includes(needle));
    default:
      return false;
  }
}

export function findMatchingNotesInBases(
  bases: BaseConfig[],
  notes: NoteSummary[],
  baseIds: string[],
  propertyKey: string,
  operator: BasePropertyOperator,
  value: string
): NoteSummary[] {
  if (!baseIds.length || !propertyKey.trim()) return [];
  const selectedBases = bases.filter((b) => baseIds.includes(b.id));
  if (!selectedBases.length) return [];

  const seen = new Set<string>();
  const matched: NoteSummary[] = [];
  for (const note of notes) {
    if (seen.has(note.id)) continue;
    const inAnyBase = selectedBases.some((base) => noteMatchesBase(note, base));
    if (!inAnyBase) continue;
    if (noteMatchesPropertyRule(note, propertyKey, operator, value)) {
      seen.add(note.id);
      matched.push(note);
    }
  }
  return matched;
}

export function collectPropertiesFromBases(
  bases: BaseConfig[],
  baseIds: string[]
): BasePropertyDef[] {
  const selected =
    baseIds.length > 0 ? bases.filter((b) => baseIds.includes(b.id)) : bases;
  const map = new Map<string, BasePropertyDef>();
  for (const base of selected) {
    for (const prop of base.properties || []) {
      const existing = map.get(prop.key);
      if (!existing) {
        map.set(prop.key, {
          ...prop,
          options: prop.options ? [...prop.options] : undefined,
        });
      } else if (prop.options?.length) {
        const optMap = new Map<string, BaseOption>();
        for (const o of existing.options || []) optMap.set(o.value, o);
        for (const o of prop.options) {
          if (!optMap.has(o.value)) optMap.set(o.value, o);
        }
        existing.options = Array.from(optMap.values());
      }
    }
  }
  return Array.from(map.values());
}

const STORAGE_PREFIX = 'kalem_action_buttons_v1';

function getStorageKey(vaultKey?: string): string {
  const clean = (vaultKey || 'default').trim() || 'default';
  return `${STORAGE_PREFIX}:${clean}`;
}

export function sanitizeActionButton(
  raw: Partial<ActionButtonConfig>,
  locale: ResolvedLocale = 'tr'
): ActionButtonConfig {
  const now = Date.now();
  const validColors = new Set(BUTTON_COLOR_OPTIONS.map((c) => c.id));
  const color: ButtonColorId =
    raw.color && validColors.has(raw.color) ? raw.color : 'terracotta';
  const actions = Array.isArray(raw.actions)
    ? raw.actions.filter(
        (a): a is ButtonAction =>
          Boolean(a && typeof a === 'object' && typeof a.type === 'string')
      )
    : [];

  return {
    id:
      typeof raw.id === 'string' && raw.id.trim()
        ? raw.id.trim()
        : createActionId('btn'),
    name:
      typeof raw.name === 'string' && raw.name.trim()
        ? raw.name.trim()
        : locale === 'en'
          ? 'Untitled Button'
          : 'İsimsiz Buton',
    description:
      typeof raw.description === 'string' ? raw.description.trim() : undefined,
    icon:
      typeof raw.icon === 'string' && raw.icon.trim()
        ? raw.icon.trim()
        : 'play_circle',
    color,
    confirmBeforeRun:
      typeof raw.confirmBeforeRun === 'boolean' ? raw.confirmBeforeRun : true,
    actions,
    createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : now,
    updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : now,
  };
}

export function loadActionButtons(
  vaultKey?: string,
  locale: ResolvedLocale = 'tr'
): ActionButtonConfig[] {
  try {
    const raw = localStorage.getItem(getStorageKey(vaultKey));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((item) => sanitizeActionButton(item, locale));
  } catch {
    return [];
  }
}

export function saveActionButtons(
  buttons: ActionButtonConfig[],
  vaultKey?: string
): void {
  try {
    localStorage.setItem(getStorageKey(vaultKey), JSON.stringify(buttons));
  } catch {
    // ignore storage quota errors
  }
}

export function getActionSummaryLabel(
  action: ButtonAction,
  locale: ResolvedLocale
): string {
  const isEn = locale === 'en';
  switch (action.type) {
    case 'delete-base-records':
      return isEn
        ? `Delete from ${action.baseIds.length || 0} base(s)`
        : `${action.baseIds.length || 0} base'den dosya sil`;
    case 'update-base-property':
      return isEn
        ? `Update ${action.baseIds.length || 0} base(s)`
        : `${action.baseIds.length || 0} base'de özellik güncelle`;
    case 'create-folder-with-templates':
      return isEn
        ? `New folder + ${action.templateIds.length} template(s)`
        : `Yeni klasör + ${action.templateIds.length} template`;
    case 'create-note':
      return isEn ? 'Create blank note' : 'Boş not oluştur';
    case 'create-note-from-template':
      return isEn ? 'Create note from template' : "Template'ten not oluştur";
    case 'open-base':
      return isEn ? 'Open Base' : 'Base aç';
    case 'open-note':
      return isEn ? 'Open Note' : 'Not aç';
    case 'open-canvas':
      return isEn ? 'Open Canvas' : 'Canvas aç';
    case 'show-toast':
      return isEn ? 'Show notification' : 'Bildirim göster';
    case 'ask-input':
      return isEn ? 'Ask for input' : 'Değer sor';
    case 'text-block':
      return isEn ? 'Text' : 'Metin';
    case 'set-variable':
      return action.varName.trim()
        ? isEn
          ? `Set "${action.varName.trim()}"`
          : `"${action.varName.trim()}" parametresi ata`
        : isEn
          ? 'Set Variable'
          : 'Parametre Ata';
    case 'get-clipboard':
      return isEn ? 'Get clipboard' : 'Panodan al';
    case 'copy-to-clipboard':
      return isEn ? 'Copy to clipboard' : 'Panoya kopyala';
    case 'count-items':
      return isEn ? 'Count items' : 'Öğeleri say';
    case 'get-urls':
      return isEn ? 'Get URLs from text' : "Metinden URL'leri çıkar";
    case 'comment':
      return isEn ? 'Comment' : 'Açıklama';
    case 'mention-members':
      return action.includeAll
        ? isEn
          ? 'Mention @all members'
          : 'Tüm üyeleri mentionla (@all)'
        : isEn
          ? `Mention ${action.memberHandles.length} member(s)`
          : `${action.memberHandles.length} üyeyi mentionla`;
    case 'append-to-note':
      return isEn ? 'Append to note' : 'Nota içerik ekle';
    case 'if-condition':
      return action.logicMode === 'or'
        ? isEn
          ? `If (${action.conditions.length} OR)`
          : `Eğer (${action.conditions.length} VEYA)`
        : isEn
          ? `If (${action.conditions.length} AND)`
          : `Eğer (${action.conditions.length} VE)`;
    case 'stop-flow':
      return isEn ? 'Stop shortcut' : 'Akışı durdur';
    case 'collect-links':
      return isEn
        ? `Collect ${action.linkFilter} links`
        : `${action.linkFilter} bağlantıları topla`;
    case 'clean-links':
      return isEn
        ? `${action.mode === 'remove' ? 'Remove' : 'Unlink'} ${action.linkFilter} links`
        : `${action.linkFilter} bağlantıları ${action.mode === 'remove' ? 'sil' : 'kaldır'}`;
    case 'link-unlinked-mentions':
      return isEn
        ? 'Link unlinked mentions'
        : 'Unlinked bahisleri bağla';
    case 'find-notes-containing':
      return action.query.trim()
        ? isEn
          ? `Notes containing "${action.query.trim()}"`
          : `"${action.query.trim()}" içeren notları bul`
        : isEn
          ? 'Notes that contain...'
          : 'İçeren notları bul...';
    case 'find-folders-containing':
      return action.query.trim()
        ? isEn
          ? `Folders containing "${action.query.trim()}"`
          : `"${action.query.trim()}" içeren klasörleri bul`
        : isEn
          ? 'Folders that contain...'
          : 'İçeren klasörleri bul...';
    case 'find-empty-folders':
      return action.parentFolder?.trim()
        ? isEn
          ? `Empty folders in "${action.parentFolder.trim()}"`
          : `"${action.parentFolder.trim()}" içindeki boş klasörleri bul`
        : isEn
          ? 'Find empty folders'
          : 'Boş klasörleri bul';
    case 'delete-folder':
      return action.folder === PREV_FOLDER_TOKEN
        ? isEn
          ? 'Delete previous folder'
          : 'Önceki klasörü sil'
        : action.folder.trim()
          ? isEn
            ? `Delete folder "${action.folder.trim()}"`
            : `"${action.folder.trim()}" klasörünü sil`
          : isEn
            ? 'Delete folder'
            : 'Klasör sil';
    case 'find-canvases-containing':
      return action.query.trim()
        ? isEn
          ? `Canvases containing "${action.query.trim()}"`
          : `"${action.query.trim()}" içeren canvas'ları bul`
        : isEn
          ? 'Canvases that contain...'
          : "İçeren canvas'ları bul...";
    case 'find-bases-containing':
      return action.query.trim()
        ? isEn
          ? `Bases containing "${action.query.trim()}"`
          : `"${action.query.trim()}" içeren base'leri bul`
        : isEn
          ? 'Bases that contain...'
          : "İçeren base'leri bul...";
  }
}

export interface ExtractedTypedLink {
  raw: string;
  target: string;
  label: string;
  isWikilink: boolean;
  kind: LinkKind | 'unresolved';
}

function isWikilinkResolved(
  target: string,
  notes: Pick<NoteSummary, 'id' | 'name' | 'title'>[],
  bases: Pick<BaseConfig, 'id' | 'name'>[] = [],
  canvases: Pick<CanvasSummary, 'id' | 'name' | 'path'>[] = []
): boolean {
  const clean = target.trim();
  if (!clean) return false;
  if (resolveNoteByTarget(notes, clean)) return true;
  const lower = clean.toLowerCase();
  if (bases.some((b) => b.id.toLowerCase() === lower || b.name.toLowerCase() === lower)) {
    return true;
  }
  if (
    canvases.some(
      (c) =>
        c.id.toLowerCase() === lower ||
        c.name.toLowerCase() === lower ||
        c.path.toLowerCase() === lower
    )
  ) {
    return true;
  }
  return false;
}

function wikilinkMatchesFilter(
  target: string,
  filter: Exclude<ActionLinkFilter, 'unlinked'>,
  notes: Pick<NoteSummary, 'id' | 'name' | 'title'>[],
  bases: Pick<BaseConfig, 'id' | 'name'>[] = [],
  canvases: Pick<CanvasSummary, 'id' | 'name' | 'path'>[] = []
): { matches: boolean; kind: LinkKind | 'unresolved' } {
  const resolved = isWikilinkResolved(target, notes, bases, canvases);
  const kind: LinkKind | 'unresolved' = !resolved
    ? 'unresolved'
    : target.trim().toLowerCase().endsWith('.base')
      ? 'base'
      : target.includes('#')
        ? 'toc'
        : 'page';

  if (filter === 'all') return { matches: true, kind };
  if (filter === 'unresolved') return { matches: !resolved, kind };
  return { matches: resolved && kind === filter, kind };
}

export function extractMatchingLinksFromMarkdown(
  markdown: string,
  notes: Pick<NoteSummary, 'id' | 'name' | 'title'>[],
  filter: Exclude<ActionLinkFilter, 'unlinked'>,
  options?: {
    bases?: Pick<BaseConfig, 'id' | 'name'>[];
    canvases?: Pick<CanvasSummary, 'id' | 'name' | 'path'>[];
  }
): ExtractedTypedLink[] {
  const bases = options?.bases || [];
  const canvases = options?.canvases || [];
  const results: ExtractedTypedLink[] = [];
  const lines = markdown.split(/\r?\n/);
  let inCodeFence = false;

  for (const line of lines) {
    if (line.trim().startsWith('```')) {
      inCodeFence = !inCodeFence;
      continue;
    }
    if (inCodeFence) continue;
    const stripped = line.replace(/`[^`]+`/g, '');

    // Wikilinks [[target]] or [[target|alias]] (skip ![[embed]])
    const wikiRe = /(?<!!)\[\[([^[\]]+)\]\]/g;
    let m: RegExpExecArray | null;
    while ((m = wikiRe.exec(stripped)) !== null) {
      const inner = m[1];
      const [rawTarget, rawAlias] = inner.split('|');
      const target = (rawTarget || '').trim();
      const label = (rawAlias || target).trim();
      const { matches, kind } = wikilinkMatchesFilter(
        target,
        filter,
        notes,
        bases,
        canvases
      );
      if (matches) {
        results.push({
          raw: m[0],
          target,
          label,
          isWikilink: true,
          kind,
        });
      }
    }

    // Standard Markdown links [label](href) (skip ![img](src))
    if (filter !== 'unresolved') {
      const mdRe = /(?<!!)\[([^\]]+)\]\(([^)]+)\)/g;
      while ((m = mdRe.exec(stripped)) !== null) {
        const label = m[1].trim();
        const href = m[2].trim();
        const kind = classifyHrefKind(href);
        if (filter === 'all' || filter === kind) {
          results.push({
            raw: m[0],
            target: href,
            label,
            isWikilink: false,
            kind,
          });
        }
      }
    }
  }

  return results;
}

export function cleanLinksInMarkdown(
  markdown: string,
  notes: Pick<NoteSummary, 'id' | 'name' | 'title'>[],
  filter: Exclude<ActionLinkFilter, 'unlinked'>,
  mode: 'unlink' | 'remove',
  options?: {
    bases?: Pick<BaseConfig, 'id' | 'name'>[];
    canvases?: Pick<CanvasSummary, 'id' | 'name' | 'path'>[];
  }
): { content: string; count: number } {
  const bases = options?.bases || [];
  const canvases = options?.canvases || [];
  const eol = markdown.includes('\r\n') ? '\r\n' : '\n';
  const lines = markdown.split(/\r?\n/);
  let inCodeFence = false;
  let count = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.trim().startsWith('```')) {
      inCodeFence = !inCodeFence;
      continue;
    }
    if (inCodeFence) continue;

    // Protect inline code spans
    const parts = line.split(/(`[^`]+`)/g);
    for (let p = 0; p < parts.length; p++) {
      if (p % 2 === 1) continue;
      let seg = parts[p];

      seg = seg.replace(/(?<!!)\[\[([^[\]]+)\]\]/g, (full, inner: string) => {
        const [rawTarget, rawAlias] = inner.split('|');
        const target = (rawTarget || '').trim();
        const label = (rawAlias || target).trim();
        const { matches } = wikilinkMatchesFilter(
          target,
          filter,
          notes,
          bases,
          canvases
        );
        if (!matches) return full;
        count += 1;
        return mode === 'unlink' ? label : '';
      });

      if (filter !== 'unresolved') {
        seg = seg.replace(/(?<!!)\[([^\]]+)\]\(([^)]+)\)/g, (full, label: string, href: string) => {
          const kind = classifyHrefKind(href.trim());
          if (filter !== 'all' && filter !== kind) return full;
          count += 1;
          return mode === 'unlink' ? label : '';
        });
      }

      if (mode === 'remove') {
        seg = seg.replace(/ {2,}/g, ' ');
      }
      parts[p] = seg;
    }
    lines[i] = parts.join('');
  }

  return { content: lines.join(eol), count };
}

export function evaluateLogicCondition(
  cond: LogicCondition,
  ctx: PipelineContext
): boolean {
  const left = resolveActionParams(cond.leftValue, ctx).trim();
  const right = resolveActionParams(cond.rightValue, ctx).trim();
  const leftLower = left.toLowerCase();
  const rightLower = right.toLowerCase();

  switch (cond.operator) {
    case 'is_empty':
      return left.length === 0;
    case 'is_not_empty':
      return left.length > 0;
    case 'equals':
      return leftLower === rightLower;
    case 'not_equals':
      return leftLower !== rightLower;
    case 'contains':
      return rightLower.length > 0 && leftLower.includes(rightLower);
    case 'not_contains':
      return rightLower.length === 0 || !leftLower.includes(rightLower);
    case 'greater_than': {
      const ln = Number(left);
      const rn = Number(right);
      if (Number.isFinite(ln) && Number.isFinite(rn) && left !== '' && right !== '') {
        return ln > rn;
      }
      return left > right;
    }
    case 'less_than': {
      const ln = Number(left);
      const rn = Number(right);
      if (Number.isFinite(ln) && Number.isFinite(rn) && left !== '' && right !== '') {
        return ln < rn;
      }
      return left < right;
    }
    default:
      return false;
  }
}

export function evaluateLogicGroup(
  logicMode: 'and' | 'or',
  conditions: LogicCondition[],
  ctx: PipelineContext
): boolean {
  if (!conditions.length) return true;
  if (logicMode === 'or') {
    return conditions.some((c) => evaluateLogicCondition(c, ctx));
  }
  return conditions.every((c) => evaluateLogicCondition(c, ctx));
}

export function formatMemberMentions(
  members: Pick<MemberProfile, 'handle' | 'name' | 'status'>[],
  includeAll: boolean,
  selectedHandles: string[]
): string {
  const active = members.filter((m) => m.status !== 'archived');
  const targets = includeAll
    ? active
    : active.filter((m) => selectedHandles.includes(m.handle));
  if (targets.length === 0) {
    return includeAll ? '@all' : selectedHandles.map((h) => `@${h}`).join(' ');
  }
  return targets
    .map((m) => `@[${m.name || m.handle}](member:${m.handle})`)
    .join(' ');
}

export function noteContentMatchesQuery(
  note: Pick<NoteSummary, 'title'>,
  content: string,
  query: string,
  options?: {
    searchIn?: 'content' | 'title_and_content';
    caseSensitive?: boolean;
  }
): boolean {
  const needle = query.trim();
  if (!needle) return false;
  const caseSensitive = Boolean(options?.caseSensitive);
  const searchIn = options?.searchIn ?? 'content';
  const haystack =
    searchIn === 'title_and_content'
      ? `${note.title || ''}\n${content || ''}`
      : content || '';
  if (caseSensitive) {
    return haystack.includes(needle);
  }
  return haystack.toLowerCase().includes(needle.toLowerCase());
}

export function formatMatchedNotesOutput(
  matched: Pick<NoteSummary, 'id' | 'title' | 'folder'>[]
): StepOutputValues {
  const first = matched[0];
  return {
    count: matched.length,
    noteId: first?.id,
    noteTitle: first?.title,
    folder: first?.folder,
    matchedLinks: matched.map((n) => `- [[${n.title}]]`).join('\n'),
    matchedTitles: matched.map((n) => n.title).join(', '),
  };
}

export function noteMatchesFolderScope(
  noteFolder: string,
  targetFolder: string,
  includeSubfolders = true
): boolean {
  const normalizedNote = (noteFolder || '').replace(/^\/+|\/+$/g, '');
  const normalizedTarget = (targetFolder || '').replace(/^\/+|\/+$/g, '');
  if (!normalizedTarget) {
    return includeSubfolders ? true : normalizedNote === '';
  }
  if (normalizedNote === normalizedTarget) return true;
  return includeSubfolders && normalizedNote.startsWith(`${normalizedTarget}/`);
}

export function folderMatchesQuery(
  folderPath: string,
  query: string,
  caseSensitive = false
): boolean {
  const needle = query.trim();
  if (!needle) return false;
  const hay = folderPath || '';
  return caseSensitive
    ? hay.includes(needle)
    : hay.toLowerCase().includes(needle.toLowerCase());
}

export function formatMatchedFoldersOutput(folders: string[]): StepOutputValues {
  return {
    count: folders.length,
    folder: folders[0],
    matchedLinks: folders.map((f) => `- ${f}`).join('\n'),
    matchedTitles: folders.join(', '),
  };
}

export function canvasDataMatchesQuery(
  canvas: Pick<CanvasSummary, 'name'>,
  data: {
    nodes?: Array<{
      text?: string;
      label?: string;
      file?: string;
      url?: string;
      caption?: string;
    }>;
  } | null | undefined,
  query: string,
  options?: {
    searchIn?: 'content' | 'name_and_content';
    caseSensitive?: boolean;
  }
): boolean {
  const needle = query.trim();
  if (!needle) return false;
  const caseSensitive = Boolean(options?.caseSensitive);
  const searchIn = options?.searchIn ?? 'content';
  const matchStr = (val: string | undefined) => {
    if (!val) return false;
    return caseSensitive
      ? val.includes(needle)
      : val.toLowerCase().includes(needle.toLowerCase());
  };

  if (searchIn === 'name_and_content' && matchStr(canvas.name)) {
    return true;
  }

  for (const node of data?.nodes || []) {
    if (
      matchStr(node.text) ||
      matchStr(node.label) ||
      matchStr(node.file) ||
      matchStr(node.url) ||
      matchStr(node.caption)
    ) {
      return true;
    }
  }
  return false;
}

export function formatMatchedCanvasesOutput(
  matched: Pick<CanvasSummary, 'id' | 'name' | 'folder'>[]
): StepOutputValues {
  const first = matched[0];
  return {
    count: matched.length,
    canvasId: first?.id,
    canvasName: first?.name,
    folder: first?.folder,
    matchedLinks: matched.map((c) => `- [[${c.name}.canvas]]`).join('\n'),
    matchedTitles: matched.map((c) => c.name).join(', '),
  };
}

export function baseMetaMatchesQuery(
  base: Pick<BaseConfig, 'name' | 'description' | 'sourceFolder' | 'properties'>,
  query: string,
  caseSensitive = false
): boolean {
  const needle = query.trim();
  if (!needle) return false;
  const matchStr = (val: string | undefined) => {
    if (!val) return false;
    return caseSensitive
      ? val.includes(needle)
      : val.toLowerCase().includes(needle.toLowerCase());
  };
  if (
    matchStr(base.name) ||
    matchStr(base.description) ||
    matchStr(base.sourceFolder)
  ) {
    return true;
  }
  for (const prop of base.properties || []) {
    if (matchStr(prop.key) || matchStr(prop.label)) return true;
    for (const opt of prop.options || []) {
      if (matchStr(opt.value)) return true;
    }
  }
  return false;
}

export function formatMatchedBasesOutput(
  matched: Pick<BaseConfig, 'id' | 'name'>[]
): StepOutputValues {
  const first = matched[0];
  return {
    count: matched.length,
    baseId: first?.id,
    baseName: first?.name,
    matchedLinks: matched.map((b) => `- [[${b.name}.base]]`).join('\n'),
    matchedTitles: matched.map((b) => b.name).join(', '),
  };
}

export function countItemsInText(
  text: string,
  mode: 'lines' | 'words' | 'chars' = 'lines'
): number {
  const trimmed = (text || '').trim();
  if (!trimmed) return 0;
  if (mode === 'chars') return text.length;
  if (mode === 'words') return trimmed.split(/\s+/).filter(Boolean).length;
  return trimmed
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean).length;
}

export function extractUrlsFromText(text: string): string[] {
  if (!text) return [];
  const matches = text.match(/https?:\/\/[^\s<>"')\]`]+/gi) || [];
  return Array.from(
    new Set(matches.map((u) => u.replace(/[.,;:!?]+$/, '')).filter(Boolean))
  );
}

function normalizeFolderPath(folderPath: string): string {
  return (folderPath || '').trim().replace(/^\/+|\/+$/g, '');
}

export function getParentFolderPath(folderPath: string): string {
  const clean = normalizeFolderPath(folderPath);
  const idx = clean.lastIndexOf('/');
  return idx >= 0 ? clean.slice(0, idx) : '';
}

function findFolderNodeInTree(
  nodes: VaultTreeNode[],
  targetPath: string
): VaultTreeNode | null {
  for (const node of nodes) {
    if (node.type === 'folder') {
      if (normalizeFolderPath(node.path) === targetPath) {
        return node;
      }
      if (node.children?.length) {
        const found = findFolderNodeInTree(node.children, targetPath);
        if (found) return found;
      }
    }
  }
  return null;
}

export function isFolderEmptyInTree(
  tree: VaultTreeNode[],
  folderPath: string
): boolean {
  const clean = normalizeFolderPath(folderPath);
  if (!clean) return false;
  const node = findFolderNodeInTree(tree, clean);
  if (!node) return false;
  return !node.children || node.children.length === 0;
}

/**
 * Finds empty folders in the vault tree (post-order, deepest first).
 * When `includeNestedEmpty` is true, folders that only contain empty subfolders
 * are also included. Hidden folders (starting with `.`) are always skipped.
 */
export function findEmptyFoldersInTree(
  tree: VaultTreeNode[],
  options?: {
    parentFolder?: string;
    includeNestedEmpty?: boolean;
  }
): string[] {
  const parentFilter = normalizeFolderPath(options?.parentFolder || '');
  const includeNested = Boolean(options?.includeNestedEmpty);
  const results: string[] = [];

  const visit = (nodes: VaultTreeNode[]): boolean => {
    let allSubfoldersEmpty = true;
    for (const node of nodes) {
      if (node.type !== 'folder') {
        allSubfoldersEmpty = false;
        continue;
      }
      if (node.name.startsWith('.')) {
        allSubfoldersEmpty = false;
        continue;
      }
      const children = node.children || [];
      const strictlyEmpty = children.length === 0;
      const childrenAreEmpty = strictlyEmpty ? true : visit(children);
      const isEffectivelyEmpty = includeNested ? childrenAreEmpty : strictlyEmpty;

      if (!isEffectivelyEmpty) {
        allSubfoldersEmpty = false;
      }

      if (isEffectivelyEmpty) {
        const nodePath = normalizeFolderPath(node.path);
        const matchesParent =
          !parentFilter || noteMatchesFolderScope(nodePath, parentFilter, true);
        if (matchesParent) {
          results.push(nodePath);
        }
      }
    }
    return allSubfoldersEmpty;
  };

  visit(tree);
  return results;
}
