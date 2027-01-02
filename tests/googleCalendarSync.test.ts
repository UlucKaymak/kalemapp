import { describe, expect, it } from 'vitest';
import {
  computeGoogleCalendarSyncPlan,
  executeGoogleCalendarTwoWaySync,
  shiftIsoDateDays,
} from '../shared/googleCalendarSync';
import {
  normalizeBaseConfig,
  parseBaseFileContent,
  serializeBaseFileContent,
} from '../shared/baseEngine';
import type {
  BaseConfig,
  BaseGoogleCalendarSyncConfig,
  GoogleCalendarEvent,
  NoteFrontmatter,
  NoteSummary,
} from '../shared/types';

function makeNote(
  id: string,
  title: string,
  frontmatter: NoteFrontmatter,
  updatedAt = 1_700_000_000_000
): NoteSummary {
  return {
    id,
    path: id,
    folder: '',
    name: title,
    title,
    frontmatter: { title, ...frontmatter },
    tags: [],
    links: [],
    headings: [],
    excerpt: '',
    wordCount: 0,
    updatedAt,
    createdAt: updatedAt,
  };
}

const baseSyncConfig: BaseGoogleCalendarSyncConfig = {
  enabled: true,
  calendarId: 'primary',
  calendarName: 'Primary',
  dateProperty: 'dueDate',
  endDateProperty: 'endDate',
  eventIdProperty: 'google_event_id',
};

describe('googleCalendarSync', () => {
  it('shifts ISO YYYY-MM-DD dates accurately across month boundaries', () => {
    expect(shiftIsoDateDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(shiftIsoDateDays('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('pulls new remote events and pushes new local notes', () => {
    const notes: NoteSummary[] = [
      makeNote('Tasks/LocalTask.md', 'Local Task', { dueDate: '2026-12-20' }),
    ];

    const remoteEvents: GoogleCalendarEvent[] = [
      {
        id: 'evt-1',
        calendarId: 'primary',
        summary: 'Team Standup',
        description: 'Daily sync',
        start: '2026-12-15',
        end: '2026-12-17', // exclusive -> inclusive 2026-12-16
        allDay: true,
        updated: '2026-12-15T08:00:00Z',
        status: 'confirmed',
      },
    ];

    const plan = computeGoogleCalendarSyncPlan({
      notes,
      remoteEvents,
      syncConfig: baseSyncConfig,
    });

    expect(plan.createLocal).toHaveLength(1);
    expect(plan.createLocal[0]).toMatchObject({
      title: 'Team Standup',
      body: 'Daily sync',
      frontmatter: {
        dueDate: '2026-12-15',
        endDate: '2026-12-16',
        google_event_id: 'evt-1',
      },
    });

    expect(plan.createRemote).toHaveLength(1);
    expect(plan.createRemote[0]).toMatchObject({
      noteId: 'Tasks/LocalTask.md',
      event: {
        summary: 'Local Task',
        start: '2026-12-20',
        end: '2026-12-21',
        allDay: true,
      },
    });
  });

  it('updates local note when remote event is newer than lastSyncedAt', () => {
    const notes: NoteSummary[] = [
      makeNote(
        'Tasks/Meeting.md',
        'Old Title',
        {
          dueDate: '2026-12-15',
          google_event_id: 'evt-2',
          google_event_updated: '2026-12-10T10:00:00Z',
        },
        Date.parse('2026-12-10T10:00:00Z')
      ),
    ];

    const remoteEvents: GoogleCalendarEvent[] = [
      {
        id: 'evt-2',
        calendarId: 'primary',
        summary: 'Renamed Meeting',
        start: '2026-12-16T14:00:00Z',
        end: '2026-12-16T15:00:00Z',
        allDay: false,
        updated: '2026-12-14T12:00:00Z',
        status: 'confirmed',
      },
    ];

    const plan = computeGoogleCalendarSyncPlan({
      notes,
      remoteEvents,
      syncConfig: baseSyncConfig,
      lastSyncedAt: '2026-12-11T00:00:00Z',
    });

    expect(plan.updateLocal).toHaveLength(1);
    expect(plan.updateLocal[0]).toEqual({
      noteId: 'Tasks/Meeting.md',
      patch: {
        title: 'Renamed Meeting',
        dueDate: '2026-12-16T14:00:00Z',
        endDate: '2026-12-16T15:00:00Z',
        google_event_updated: '2026-12-14T12:00:00Z',
      },
    });
    expect(plan.updateRemote).toHaveLength(0);
  });

  it('updates remote event when local note is newer than lastSyncedAt', () => {
    const notes: NoteSummary[] = [
      makeNote(
        'Tasks/Review.md',
        'Updated Local Title',
        {
          dueDate: '2026-12-18',
          google_event_id: 'evt-3',
          google_event_updated: '2026-12-10T10:00:00Z',
        },
        Date.parse('2026-12-14T15:00:00Z')
      ),
    ];

    const remoteEvents: GoogleCalendarEvent[] = [
      {
        id: 'evt-3',
        calendarId: 'primary',
        summary: 'Old Remote Title',
        start: '2026-12-17',
        end: '2026-12-18',
        allDay: true,
        updated: '2026-12-10T10:00:00Z',
        status: 'confirmed',
      },
    ];

    const plan = computeGoogleCalendarSyncPlan({
      notes,
      remoteEvents,
      syncConfig: baseSyncConfig,
      lastSyncedAt: '2026-12-11T00:00:00Z',
    });

    expect(plan.updateRemote).toHaveLength(1);
    expect(plan.updateRemote[0]).toMatchObject({
      noteId: 'Tasks/Review.md',
      eventId: 'evt-3',
      event: {
        summary: 'Updated Local Title',
        start: '2026-12-18',
        end: '2026-12-19',
        allDay: true,
      },
    });
    expect(plan.updateLocal).toHaveLength(0);
  });

  it('handles cancelled remote events non-destructively by unlinking and clearing date', () => {
    const notes: NoteSummary[] = [
      makeNote('Tasks/Cancelled.md', 'Cancelled Event', {
        dueDate: '2026-12-19',
        google_event_id: 'evt-cancel',
      }),
    ];

    const remoteEvents: GoogleCalendarEvent[] = [
      {
        id: 'evt-cancel',
        calendarId: 'primary',
        summary: 'Cancelled Event',
        start: '2026-12-19',
        allDay: true,
        status: 'cancelled',
      },
    ];

    const plan = computeGoogleCalendarSyncPlan({
      notes,
      remoteEvents,
      syncConfig: baseSyncConfig,
    });

    expect(plan.cancelledCount).toBe(1);
    expect(plan.updateLocal).toEqual([
      {
        noteId: 'Tasks/Cancelled.md',
        patch: {
          google_event_id: null,
          google_event_updated: null,
          dueDate: null,
          endDate: null,
        },
      },
    ]);
  });

  it('executes two-way sync end-to-end and writes back created event IDs', async () => {
    const createdLocal: Array<{ title: string; frontmatter: NoteFrontmatter }> = [];
    const frontmatterPatches: Array<{ noteId: string; patch: Partial<NoteFrontmatter> }> = [];

    const base: BaseConfig = {
      id: 'Tasks.base',
      name: 'Tasks',
      icon: 'ms:database',
      properties: [{ key: 'dueDate', label: 'Due Date', type: 'date' }],
      views: [{ id: 'cal', name: 'Calendar', type: 'calendar', filters: [], sorts: [], hiddenProperties: [], calculations: {} }],
      googleCalendarSync: baseSyncConfig,
    };

    const result = await executeGoogleCalendarTwoWaySync({
      base,
      notes: [makeNote('Tasks/One.md', 'One', { dueDate: '2026-12-22' })],
      syncConfig: baseSyncConfig,
      listEvents: async () => [
        {
          id: 'remote-new',
          calendarId: 'primary',
          summary: 'Remote Event',
          start: '2026-12-23',
          allDay: true,
          updated: '2026-12-15T10:00:00Z',
          status: 'confirmed',
        },
      ],
      createEvent: async ({ event }) => ({
        id: 'created-evt-99',
        calendarId: 'primary',
        summary: event.summary,
        start: event.start,
        allDay: Boolean(event.allDay),
        updated: '2026-12-15T10:05:00Z',
      }),
      updateEvent: async () => {
        throw new Error('should not update');
      },
      createNote: async (title, frontmatter) => {
        createdLocal.push({ title, frontmatter });
      },
      updateNoteFrontmatter: async (noteId, patch) => {
        frontmatterPatches.push({ noteId, patch });
      },
      nowIso: () => '2026-12-15T10:05:00Z',
    });

    expect(result).toEqual({
      ok: true,
      pulledCreated: 1,
      pulledUpdated: 0,
      pulledCancelled: 0,
      pushedCreated: 1,
      pushedUpdated: 0,
      syncedAt: '2026-12-15T10:05:00Z',
    });
    expect(createdLocal).toHaveLength(1);
    expect(frontmatterPatches).toEqual([
      {
        noteId: 'Tasks/One.md',
        patch: {
          google_event_id: 'created-evt-99',
          google_event_updated: '2026-12-15T10:05:00Z',
        },
      },
    ]);
  });

  it('preserves googleCalendarSync config in .base YAML serialization and normalization', () => {
    const original: BaseConfig = {
      id: 'Projeler.base',
      filePath: 'Projeler.base',
      sourceFolder: 'Projeler',
      name: 'Projeler',
      icon: 'ms:database',
      properties: [{ key: 'dueDate', label: 'Tarih', type: 'date' }],
      views: [{ id: 'v1', name: 'Takvim', type: 'calendar', filters: [], sorts: [], hiddenProperties: [], calculations: {} }],
      googleCalendarSync: {
        enabled: true,
        calendarId: 'team@group.calendar.google.com',
        calendarName: 'Takım Takvimi',
        dateProperty: 'dueDate',
        eventIdProperty: 'google_event_id',
        autoSync: true,
      },
    };

    const yaml = serializeBaseFileContent(original);
    const parsed = parseBaseFileContent(yaml);
    const normalized = normalizeBaseConfig(parsed, 'Projeler.base', 'Projeler', original.properties);

    expect(normalized.googleCalendarSync).toEqual(original.googleCalendarSync);
  });

  it('filters by currentUser assignee when onlyMyTasks is enabled and auto-assigns pulled events', () => {
    const notes: NoteSummary[] = [
      makeNote('Tasks/OsmanTask.md', 'Osman Task', {
        dueDate: '2026-12-20',
        assignee: '[[@osman]]',
      }),
      makeNote('Tasks/MyTask.md', 'My Task', {
        dueDate: '2026-12-21',
        assignee: '@uluc',
      }),
      makeNote('Tasks/Unassigned.md', 'Unassigned Task', {
        dueDate: '2026-12-22',
      }),
    ];

    const remoteEvents: GoogleCalendarEvent[] = [
      {
        id: 'evt-my-new',
        calendarId: 'primary',
        summary: 'My Calendar Event',
        start: '2026-12-24',
        allDay: true,
        status: 'confirmed',
      },
    ];

    const plan = computeGoogleCalendarSyncPlan({
      notes,
      remoteEvents,
      syncConfig: baseSyncConfig,
      onlyMyTasks: true,
      assigneeProperty: 'assignee',
      currentUser: { handle: 'uluc', aliases: ['Uluc Kaymak'] },
    });

    expect(plan.createRemote).toHaveLength(1);
    expect(plan.createRemote[0].noteId).toBe('Tasks/MyTask.md');

    expect(plan.createLocal).toHaveLength(1);
    expect(plan.createLocal[0].frontmatter).toMatchObject({
      dueDate: '2026-12-24',
      google_event_id: 'evt-my-new',
      assignee: 'uluc',
    });
  });

  it('push-only mode never pulls or creates local notes from Google Calendar', () => {
    const notes: NoteSummary[] = [
      makeNote('Tasks/LocalOnly.md', 'Local Only', { dueDate: '2026-12-25' }),
    ];

    const remoteEvents: GoogleCalendarEvent[] = [
      {
        id: 'evt-personal-dentist',
        calendarId: 'primary',
        summary: 'Dentist Appointment',
        start: '2026-12-26',
        allDay: true,
        status: 'confirmed',
      },
    ];

    const plan = computeGoogleCalendarSyncPlan({
      notes,
      remoteEvents,
      syncConfig: baseSyncConfig,
      syncDirection: 'push',
    });

    expect(plan.createLocal).toHaveLength(0);
    expect(plan.updateLocal).toHaveLength(0);
    expect(plan.createRemote).toHaveLength(1);
    expect(plan.createRemote[0].noteId).toBe('Tasks/LocalOnly.md');
  });

  it('pulls only the single earliest upcoming occurrence for a recurring event series', () => {
    const nowMs = Date.parse('2027-02-28T09:00:00Z');
    const remoteEvents: GoogleCalendarEvent[] = [
      {
        id: 'master-1_20270221T100000Z',
        recurringEventId: 'master-1',
        calendarId: 'primary',
        summary: 'InEv Toplantı',
        start: '2027-02-21T10:00:00Z', // past
        end: '2027-02-21T11:00:00Z',
        allDay: false,
        status: 'confirmed',
      },
      {
        id: 'master-1_20270314T100000Z',
        recurringEventId: 'master-1',
        calendarId: 'primary',
        summary: 'InEv Toplantı',
        start: '2027-03-14T10:00:00Z', // future (+2 weeks)
        end: '2027-03-14T11:00:00Z',
        allDay: false,
        status: 'confirmed',
      },
      {
        id: 'master-1_20270228T100000Z',
        recurringEventId: 'master-1',
        calendarId: 'primary',
        summary: 'InEv Toplantı',
        start: '2027-02-28T10:00:00Z', // today (earliest upcoming)
        end: '2027-02-28T11:00:00Z',
        allDay: false,
        status: 'confirmed',
      },
      {
        id: 'master-1_20270307T100000Z',
        recurringEventId: 'master-1',
        calendarId: 'primary',
        summary: 'InEv Toplantı',
        start: '2027-03-07T10:00:00Z', // next week
        end: '2027-03-07T11:00:00Z',
        allDay: false,
        status: 'confirmed',
      },
      {
        id: 'single-evt-1',
        calendarId: 'primary',
        summary: 'One-off Design Review',
        start: '2027-03-05',
        allDay: true,
        status: 'confirmed',
      },
    ];

    const plan = computeGoogleCalendarSyncPlan({
      notes: [],
      remoteEvents,
      syncConfig: baseSyncConfig,
      nowMs,
    });

    expect(plan.createLocal).toHaveLength(2);
    expect(plan.createLocal[0]).toMatchObject({
      title: 'InEv Toplantı',
      frontmatter: {
        dueDate: '2027-02-28T10:00:00Z',
        google_event_id: 'master-1_20270228T100000Z',
        google_recurring_event_id: 'master-1',
      },
    });
    expect(plan.createLocal[1]).toMatchObject({
      title: 'One-off Design Review',
      frontmatter: {
        dueDate: '2027-03-05',
        google_event_id: 'single-evt-1',
      },
    });
  });

  it('does not create another recurring occurrence while an upcoming one is already tracked, then advances once it passes', () => {
    const remoteEvents: GoogleCalendarEvent[] = [
      {
        id: 'master-1_20270228',
        recurringEventId: 'master-1',
        calendarId: 'primary',
        summary: 'InEv Toplantı',
        start: '2027-02-28',
        allDay: true,
        status: 'confirmed',
      },
      {
        id: 'master-1_20270307',
        recurringEventId: 'master-1',
        calendarId: 'primary',
        summary: 'InEv Toplantı',
        start: '2027-03-07',
        allDay: true,
        status: 'confirmed',
      },
      {
        id: 'master-1_20270314',
        recurringEventId: 'master-1',
        calendarId: 'primary',
        summary: 'InEv Toplantı',
        start: '2027-03-14',
        allDay: true,
        status: 'confirmed',
      },
    ];

    const existingNotes: NoteSummary[] = [
      makeNote('Tasks/InEv-Feb28.md', 'InEv Toplantı', {
        dueDate: '2027-02-28',
        google_event_id: 'master-1_20270228',
      }),
    ];

    // On Feb 28: Feb 28 occurrence is still today/upcoming -> do NOT pull Mar 7 yet.
    const sameDayPlan = computeGoogleCalendarSyncPlan({
      notes: existingNotes,
      remoteEvents,
      syncConfig: baseSyncConfig,
      nowMs: Date.parse('2027-02-28T12:00:00Z'),
    });
    expect(sameDayPlan.createLocal).toHaveLength(0);

    // On Mar 1: Feb 28 is now in the past -> pull only Mar 7 (not Mar 14).
    const nextDayPlan = computeGoogleCalendarSyncPlan({
      notes: existingNotes,
      remoteEvents,
      syncConfig: baseSyncConfig,
      nowMs: Date.parse('2027-03-01T08:00:00Z'),
    });
    expect(nextDayPlan.createLocal).toHaveLength(1);
    expect(nextDayPlan.createLocal[0].frontmatter).toMatchObject({
      dueDate: '2027-03-07',
      google_event_id: 'master-1_20270307',
      google_recurring_event_id: 'master-1',
    });
  });

  it('skips cancelled earliest occurrence of a recurring series and picks the next active one', () => {
    const remoteEvents: GoogleCalendarEvent[] = [
      {
        id: 'master-2_20270301',
        recurringEventId: 'master-2',
        calendarId: 'primary',
        summary: 'Weekly Sync',
        start: '2027-03-01',
        allDay: true,
        status: 'cancelled',
      },
      {
        id: 'master-2_20270308',
        recurringEventId: 'master-2',
        calendarId: 'primary',
        summary: 'Weekly Sync',
        start: '2027-03-08',
        allDay: true,
        status: 'confirmed',
      },
      {
        id: 'master-2_20270315',
        recurringEventId: 'master-2',
        calendarId: 'primary',
        summary: 'Weekly Sync',
        start: '2027-03-15',
        allDay: true,
        status: 'confirmed',
      },
    ];

    const plan = computeGoogleCalendarSyncPlan({
      notes: [],
      remoteEvents,
      syncConfig: baseSyncConfig,
      nowMs: Date.parse('2027-03-01T08:00:00Z'),
    });

    expect(plan.createLocal).toHaveLength(1);
    expect(plan.createLocal[0].frontmatter).toMatchObject({
      dueDate: '2027-03-08',
      google_event_id: 'master-2_20270308',
      google_recurring_event_id: 'master-2',
    });
  });
});
