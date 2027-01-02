import type {
  BaseConfig,
  BaseGoogleCalendarSyncConfig,
  GoogleCalendarEvent,
  GoogleCalendarEventInput,
  GoogleCalendarSyncResult,
  NoteFrontmatter,
  NoteSummary,
} from './types';

export const DEFAULT_GCAL_EVENT_ID_PROPERTY = 'google_event_id';
export const DEFAULT_GCAL_EVENT_UPDATED_PROPERTY = 'google_event_updated';
export const DEFAULT_GCAL_RECURRING_EVENT_ID_PROPERTY = 'google_recurring_event_id';

export interface LocalNoteCreateAction {
  title: string;
  frontmatter: NoteFrontmatter;
  body: string;
}

export interface LocalNoteUpdateAction {
  noteId: string;
  patch: Partial<NoteFrontmatter>;
}

export interface RemoteEventCreateAction {
  noteId: string;
  event: GoogleCalendarEventInput;
}

export interface RemoteEventUpdateAction {
  noteId: string;
  eventId: string;
  event: Partial<GoogleCalendarEventInput>;
}

export interface GoogleCalendarSyncPlan {
  createLocal: LocalNoteCreateAction[];
  updateLocal: LocalNoteUpdateAction[];
  createRemote: RemoteEventCreateAction[];
  updateRemote: RemoteEventUpdateAction[];
  cancelledCount: number;
}

/**
 * Shift a YYYY-MM-DD string by `deltaDays` (UTC calendar arithmetic).
 */
export function shiftIsoDateDays(ymd: string, deltaDays: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(ymd.trim());
  if (!m) return ymd;
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + deltaDays));
  const y = dt.getUTCFullYear();
  const mo = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${mo}-${d}`;
}

/**
 * Normalize a frontmatter date value into either YYYY-MM-DD or full ISO datetime.
 */
export function normalizeCalendarDateValue(val: unknown): string | null {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  if (!trimmed) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  if (/^\d{4}-\d{2}-\d{2}T/.test(trimmed)) {
    const parsed = Date.parse(trimmed);
    return Number.isFinite(parsed) ? trimmed : trimmed.slice(0, 10);
  }
  return null;
}

function isAllDayDateString(val: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(val.trim());
}

function parseTimestampMs(iso?: string | number | null): number {
  if (typeof iso === 'number') return Number.isFinite(iso) ? iso : 0;
  if (typeof iso !== 'string' || !iso.trim()) return 0;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : 0;
}

function getEventStartSortMs(event: GoogleCalendarEvent): number {
  const start = (event.start || '').trim();
  if (!start) return Number.POSITIVE_INFINITY;
  if (event.allDay || /^\d{4}-\d{2}-\d{2}$/.test(start)) {
    const ms = Date.parse(`${start.slice(0, 10)}T00:00:00.000Z`);
    return Number.isFinite(ms) ? ms : Number.POSITIVE_INFINITY;
  }
  const ms = Date.parse(start);
  return Number.isFinite(ms) ? ms : Number.POSITIVE_INFINITY;
}

function isEventUpcomingOrToday(event: GoogleCalendarEvent, nowMs: number): boolean {
  const todayYmd = new Date(nowMs).toISOString().slice(0, 10);
  const start = (event.start || '').trim();
  if (!start) return false;
  if (event.allDay || /^\d{4}-\d{2}-\d{2}$/.test(start)) {
    return start.slice(0, 10) >= todayYmd;
  }
  const startOfTodayUtcMs = Date.parse(`${todayYmd}T00:00:00.000Z`);
  const startMs = Date.parse(start);
  if (Number.isFinite(startMs) && Number.isFinite(startOfTodayUtcMs)) {
    return startMs >= startOfTodayUtcMs;
  }
  return start.slice(0, 10) >= todayYmd;
}

function formatEventStartForFrontmatter(event: GoogleCalendarEvent): string {
  if (event.allDay) {
    return event.start.slice(0, 10);
  }
  return event.start;
}

function formatEventEndForFrontmatter(event: GoogleCalendarEvent): string | undefined {
  if (!event.end) return undefined;
  if (event.allDay) {
    // Google Calendar all-day end.date is exclusive; convert to inclusive YYYY-MM-DD.
    const inclusive = shiftIsoDateDays(event.end.slice(0, 10), -1);
    const startYmd = event.start.slice(0, 10);
    return inclusive > startYmd ? inclusive : undefined;
  }
  return event.end;
}

function buildRemoteEventInputFromNote(
  note: NoteSummary,
  dateProp: string,
  endDateProp?: string
): GoogleCalendarEventInput | null {
  const startRaw = normalizeCalendarDateValue(note.frontmatter?.[dateProp]);
  if (!startRaw) return null;

  const allDay = isAllDayDateString(startRaw);
  let endRaw = endDateProp
    ? normalizeCalendarDateValue(note.frontmatter?.[endDateProp])
    : null;

  if (allDay) {
    // Google Calendar all-day end.date is exclusive.
    const inclusiveEnd = endRaw && isAllDayDateString(endRaw) && endRaw >= startRaw
      ? endRaw
      : startRaw;
    endRaw = shiftIsoDateDays(inclusiveEnd, 1);
  } else if (!endRaw) {
    const startMs = parseTimestampMs(startRaw);
    if (startMs > 0) {
      endRaw = new Date(startMs + 60 * 60 * 1000).toISOString();
    }
  }

  return {
    summary: note.title || note.name || 'Untitled',
    start: startRaw,
    ...(endRaw ? { end: endRaw } : {}),
    allDay,
  };
}

function hasRemoteDifference(
  note: NoteSummary,
  event: GoogleCalendarEvent,
  dateProp: string,
  endDateProp?: string
): boolean {
  const noteTitle = (note.title || note.name || '').trim();
  const eventSummary = (event.summary || '').trim();
  if (noteTitle !== eventSummary) return true;

  const localStart = normalizeCalendarDateValue(note.frontmatter?.[dateProp]);
  const remoteStart = formatEventStartForFrontmatter(event);
  if (localStart !== remoteStart) return true;

  if (endDateProp) {
    const localEnd = normalizeCalendarDateValue(note.frontmatter?.[endDateProp]) ?? undefined;
    const remoteEnd = formatEventEndForFrontmatter(event);
    if (localEnd !== remoteEnd) return true;
  }

  return false;
}

export interface GoogleCalendarSyncUserFilter {
  handle: string;
  aliases?: string[];
}

function normalizeUserRefToken(raw: string): string {
  return raw
    .trim()
    .replace(/^\[\[/, '')
    .replace(/\]\]$/, '')
    .split('|')[0]
    .trim()
    .replace(/^@/, '')
    .toLowerCase();
}

export function noteMatchesAssignee(
  note: NoteSummary,
  assigneeProp: string,
  user: GoogleCalendarSyncUserFilter
): boolean {
  const raw = note.frontmatter?.[assigneeProp];
  if (raw === undefined || raw === null) return false;
  const targets = new Set(
    [user.handle, ...(user.aliases || [])]
      .map((s) => normalizeUserRefToken(s))
      .filter(Boolean)
  );
  if (targets.size === 0) return false;

  const values = Array.isArray(raw) ? raw : [raw];
  return values.some((v) => {
    if (typeof v !== 'string') return false;
    return targets.has(normalizeUserRefToken(v));
  });
}

/**
 * Compute a deterministic two-way sync plan between a Base's notes and Google Calendar events.
 */
export function computeGoogleCalendarSyncPlan(params: {
  notes: NoteSummary[];
  remoteEvents: GoogleCalendarEvent[];
  syncConfig: BaseGoogleCalendarSyncConfig;
  lastSyncedAt?: string;
  onlyMyTasks?: boolean;
  assigneeProperty?: string;
  currentUser?: GoogleCalendarSyncUserFilter;
  syncDirection?: 'push' | 'two-way';
  nowMs?: number;
}): GoogleCalendarSyncPlan {
  const {
    notes,
    remoteEvents,
    syncConfig,
    lastSyncedAt,
    onlyMyTasks = false,
    assigneeProperty = 'assignee',
    currentUser,
    syncDirection = syncConfig.syncDirection ?? 'two-way',
    nowMs = Date.now(),
  } = params;
  const dateProp = syncConfig.dateProperty || 'dueDate';
  const endDateProp = syncConfig.endDateProperty;
  const eventIdProp = syncConfig.eventIdProperty || DEFAULT_GCAL_EVENT_ID_PROPERTY;
  const lastSyncMs = parseTimestampMs(lastSyncedAt);

  const filterByUser = Boolean(onlyMyTasks && currentUser?.handle);
  const scopedNotes = filterByUser && currentUser
    ? notes.filter((n) => noteMatchesAssignee(n, assigneeProperty, currentUser))
    : notes;

  const notesByEventId = new Map<string, NoteSummary>();
  for (const note of scopedNotes) {
    const rawId = note.frontmatter?.[eventIdProp];
    if (typeof rawId === 'string' && rawId.trim()) {
      notesByEventId.set(rawId.trim(), note);
    }
  }

  const createLocal: LocalNoteCreateAction[] = [];
  const updateLocal: LocalNoteUpdateAction[] = [];
  const createRemote: RemoteEventCreateAction[] = [];
  const updateRemote: RemoteEventUpdateAction[] = [];
  let cancelledCount = 0;

  const handledNoteIds = new Set<string>();

  // For recurring series (events sharing `recurringEventId`), avoid flooding the Base
  // with every expanded occurrence across the sync window. Only pull the single earliest
  // upcoming (today or future) non-cancelled occurrence per series, and only if no
  // upcoming occurrence for that series is already tracked locally.
  const recurringSeriesWithUpcomingLocalNote = new Set<string>();
  for (const event of remoteEvents) {
    if (!event.recurringEventId || event.status === 'cancelled') continue;
    if (notesByEventId.has(event.id) && isEventUpcomingOrToday(event, nowMs)) {
      recurringSeriesWithUpcomingLocalNote.add(event.recurringEventId);
    }
  }

  const nextOccurrenceByRecurringSeries = new Map<
    string,
    { eventId: string; startMs: number }
  >();
  for (const event of remoteEvents) {
    const seriesId = event.recurringEventId;
    if (!seriesId || event.status === 'cancelled') continue;
    if (recurringSeriesWithUpcomingLocalNote.has(seriesId)) continue;
    if (notesByEventId.has(event.id)) continue;
    if (!isEventUpcomingOrToday(event, nowMs)) continue;

    const startMs = getEventStartSortMs(event);
    const existing = nextOccurrenceByRecurringSeries.get(seriesId);
    if (!existing || startMs < existing.startMs) {
      nextOccurrenceByRecurringSeries.set(seriesId, {
        eventId: event.id,
        startMs,
      });
    }
  }

  const allowedNewRecurringEventIds = new Set<string>(
    Array.from(nextOccurrenceByRecurringSeries.values()).map((v) => v.eventId)
  );

  for (const event of remoteEvents) {
    const matchedNote = notesByEventId.get(event.id);

    if (event.status === 'cancelled') {
      if (matchedNote && syncDirection === 'two-way') {
        handledNoteIds.add(matchedNote.id);
        cancelledCount += 1;
        // Non-destructive: unlink event ID and clear scheduled date so user's markdown note is preserved.
        updateLocal.push({
          noteId: matchedNote.id,
          patch: {
            [eventIdProp]: null,
            [DEFAULT_GCAL_EVENT_UPDATED_PROPERTY]: null,
            [dateProp]: null,
            ...(endDateProp ? { [endDateProp]: null } : {}),
          },
        });
      }
      continue;
    }

    if (!matchedNote) {
      if (syncDirection === 'push') {
        // Push-only mode: never pull/create new local notes from Google Calendar.
        continue;
      }
      if (
        event.recurringEventId &&
        !allowedNewRecurringEventIds.has(event.id)
      ) {
        // Recurring series: only materialize the single next upcoming occurrence.
        continue;
      }
      const startVal = formatEventStartForFrontmatter(event);
      const endVal = formatEventEndForFrontmatter(event);
      createLocal.push({
        title: (event.summary || '').trim() || 'Untitled Event',
        frontmatter: {
          [dateProp]: startVal,
          ...(endDateProp && endVal ? { [endDateProp]: endVal } : {}),
          [eventIdProp]: event.id,
          ...(event.recurringEventId
            ? { [DEFAULT_GCAL_RECURRING_EVENT_ID_PROPERTY]: event.recurringEventId }
            : {}),
          ...(event.updated ? { [DEFAULT_GCAL_EVENT_UPDATED_PROPERTY]: event.updated } : {}),
          ...(filterByUser && currentUser?.handle
            ? { [assigneeProperty]: currentUser.handle }
            : {}),
        },
        body: event.description?.trim() ? event.description.trim() : '',
      });
      continue;
    }

    handledNoteIds.add(matchedNote.id);

    if (!hasRemoteDifference(matchedNote, event, dateProp, endDateProp)) {
      continue;
    }

    const remoteUpdatedMs = parseTimestampMs(event.updated);
    const localUpdatedMs = Math.max(
      parseTimestampMs(matchedNote.frontmatter?.updated as string | undefined),
      matchedNote.updatedAt || 0
    );
    const recordedRemoteUpdatedMs = parseTimestampMs(
      matchedNote.frontmatter?.[DEFAULT_GCAL_EVENT_UPDATED_PROPERTY] as string | undefined
    );

    const remoteChangedSinceSync =
      remoteUpdatedMs > Math.max(lastSyncMs, recordedRemoteUpdatedMs);
    const localChangedSinceSync = localUpdatedMs > lastSyncMs && lastSyncMs > 0;

    if (syncDirection === 'push') {
      if (localChangedSinceSync) {
        const remoteInput = buildRemoteEventInputFromNote(matchedNote, dateProp, endDateProp);
        if (remoteInput) {
          updateRemote.push({
            noteId: matchedNote.id,
            eventId: event.id,
            event: remoteInput,
          });
        }
      }
      continue;
    }

    if (remoteChangedSinceSync && (!localChangedSinceSync || remoteUpdatedMs >= localUpdatedMs)) {
      const startVal = formatEventStartForFrontmatter(event);
      const endVal = formatEventEndForFrontmatter(event);
      updateLocal.push({
        noteId: matchedNote.id,
        patch: {
          title: (event.summary || '').trim() || matchedNote.title,
          [dateProp]: startVal,
          ...(endDateProp ? { [endDateProp]: endVal ?? null } : {}),
          ...(event.updated ? { [DEFAULT_GCAL_EVENT_UPDATED_PROPERTY]: event.updated } : {}),
        },
      });
    } else if (localChangedSinceSync) {
      const remoteInput = buildRemoteEventInputFromNote(matchedNote, dateProp, endDateProp);
      if (remoteInput) {
        updateRemote.push({
          noteId: matchedNote.id,
          eventId: event.id,
          event: remoteInput,
        });
      }
    } else if (remoteUpdatedMs >= localUpdatedMs) {
      const startVal = formatEventStartForFrontmatter(event);
      const endVal = formatEventEndForFrontmatter(event);
      updateLocal.push({
        noteId: matchedNote.id,
        patch: {
          title: (event.summary || '').trim() || matchedNote.title,
          [dateProp]: startVal,
          ...(endDateProp ? { [endDateProp]: endVal ?? null } : {}),
          ...(event.updated ? { [DEFAULT_GCAL_EVENT_UPDATED_PROPERTY]: event.updated } : {}),
        },
      });
    }
  }

  // Local notes that have a date but no Google Event ID -> push to Google Calendar
  for (const note of scopedNotes) {
    if (handledNoteIds.has(note.id)) continue;
    const existingEventId = note.frontmatter?.[eventIdProp];
    if (typeof existingEventId === 'string' && existingEventId.trim()) {
      // Has an event ID that wasn't in the fetched window (e.g. outside timeMin/timeMax); do not duplicate.
      continue;
    }
    const remoteInput = buildRemoteEventInputFromNote(note, dateProp, endDateProp);
    if (!remoteInput) continue;
    createRemote.push({
      noteId: note.id,
      event: remoteInput,
    });
  }

  return {
    createLocal,
    updateLocal,
    createRemote,
    updateRemote,
    cancelledCount,
  };
}

export interface ExecuteGoogleCalendarSyncDeps {
  base: BaseConfig;
  notes: NoteSummary[];
  syncConfig: BaseGoogleCalendarSyncConfig;
  lastSyncedAt?: string;
  onlyMyTasks?: boolean;
  assigneeProperty?: string;
  currentUser?: GoogleCalendarSyncUserFilter;
  syncDirection?: 'push' | 'two-way';
  listEvents: (params: {
    calendarId: string;
    timeMin?: string;
    timeMax?: string;
  }) => Promise<GoogleCalendarEvent[]>;
  createEvent: (params: {
    calendarId: string;
    event: GoogleCalendarEventInput;
  }) => Promise<GoogleCalendarEvent>;
  updateEvent: (params: {
    calendarId: string;
    eventId: string;
    event: Partial<GoogleCalendarEventInput>;
  }) => Promise<GoogleCalendarEvent>;
  createNote: (
    title: string,
    frontmatter: NoteFrontmatter,
    body: string
  ) => Promise<NoteSummary | void>;
  updateNoteFrontmatter: (
    noteId: string,
    patch: Partial<NoteFrontmatter>
  ) => Promise<void>;
  nowIso?: () => string;
}

/**
 * Execute a full two-way sync between a Kalemlique Base and a Google Calendar.
 */
export async function executeGoogleCalendarTwoWaySync(
  deps: ExecuteGoogleCalendarSyncDeps
): Promise<GoogleCalendarSyncResult> {
  const nowIso = deps.nowIso ? deps.nowIso() : new Date().toISOString();
  const { syncConfig } = deps;
  const eventIdProp = syncConfig.eventIdProperty || DEFAULT_GCAL_EVENT_ID_PROPERTY;

  // Fetch events in a generous rolling window (-90 days to +365 days)
  const now = Date.now();
  const timeMin = new Date(now - 90 * 24 * 60 * 60 * 1000).toISOString();
  const timeMax = new Date(now + 365 * 24 * 60 * 60 * 1000).toISOString();

  const remoteEvents = await deps.listEvents({
    calendarId: syncConfig.calendarId,
    timeMin,
    timeMax,
  });

  const plan = computeGoogleCalendarSyncPlan({
    notes: deps.notes,
    remoteEvents,
    syncConfig,
    lastSyncedAt: deps.lastSyncedAt,
    onlyMyTasks: deps.onlyMyTasks,
    assigneeProperty: deps.assigneeProperty,
    currentUser: deps.currentUser,
    syncDirection: deps.syncDirection ?? syncConfig.syncDirection,
    nowMs: parseTimestampMs(nowIso) || now,
  });

  for (const item of plan.createLocal) {
    await deps.createNote(item.title, item.frontmatter, item.body);
  }

  for (const item of plan.updateLocal) {
    await deps.updateNoteFrontmatter(item.noteId, item.patch);
  }

  for (const item of plan.createRemote) {
    const created = await deps.createEvent({
      calendarId: syncConfig.calendarId,
      event: item.event,
    });
    await deps.updateNoteFrontmatter(item.noteId, {
      [eventIdProp]: created.id,
      ...(created.updated ? { [DEFAULT_GCAL_EVENT_UPDATED_PROPERTY]: created.updated } : {}),
    });
  }

  for (const item of plan.updateRemote) {
    const updated = await deps.updateEvent({
      calendarId: syncConfig.calendarId,
      eventId: item.eventId,
      event: item.event,
    });
    if (updated.updated) {
      await deps.updateNoteFrontmatter(item.noteId, {
        [DEFAULT_GCAL_EVENT_UPDATED_PROPERTY]: updated.updated,
      });
    }
  }

  return {
    ok: true,
    pulledCreated: plan.createLocal.length,
    pulledUpdated: plan.updateLocal.length - plan.cancelledCount,
    pulledCancelled: plan.cancelledCount,
    pushedCreated: plan.createRemote.length,
    pushedUpdated: plan.updateRemote.length,
    syncedAt: nowIso,
  };
}
