import { useEffect, useRef } from 'react';
import type {
  BaseConfig,
  MemberProfile,
  NoteFrontmatter,
  NoteSummary,
} from '@shared/types';
import { noteMatchesBase } from '@shared/baseEngine';
import { executeGoogleCalendarTwoWaySync } from '@shared/googleCalendarSync';
import { resolveMemberByRef } from '@/lib/memberUtils';
import { getVaultClient } from '@/lib/vaultClient';

interface UseGoogleCalendarAutoSyncOptions {
  bases: BaseConfig[];
  notes: NoteSummary[];
  members: MemberProfile[];
  currentUserHandle: string;
  readOnly?: boolean;
  onUpdateNoteFrontmatter: (
    noteId: string,
    patch: Partial<NoteFrontmatter>
  ) => Promise<void>;
  onCreateRecord: (
    folder: string,
    title: string,
    frontmatter: NoteFrontmatter,
    options?: { openPeek?: boolean }
  ) => Promise<NoteSummary | void>;
}

const DEBOUNCE_MS = 3000;
const PERIODIC_MS = 5 * 60 * 1000;

function computeBaseNotesFingerprint(
  baseNotes: NoteSummary[],
  dateProp: string,
  assigneeProp: string
): string {
  return baseNotes
    .map((n) => {
      const dateVal = String(n.frontmatter?.[dateProp] ?? '');
      const assigneeVal = JSON.stringify(n.frontmatter?.[assigneeProp] ?? '');
      const eventId = String(n.frontmatter?.google_event_id ?? '');
      return `${n.id}|${n.title}|${dateVal}|${assigneeVal}|${eventId}`;
    })
    .sort()
    .join('\n');
}

/**
 * Global background auto-sync hook: watches Vault notes & Bases and automatically
 * syncs any Base configured with `enabled && autoSync` without requiring the user
 * to open the Calendar view or click Sync manually.
 */
export function useGoogleCalendarAutoSync(
  opts: UseGoogleCalendarAutoSyncOptions
): void {
  const optsRef = useRef(opts);
  optsRef.current = opts;

  const inFlightRef = useRef(false);
  const lastFingerprintByBaseRef = useRef<Map<string, string>>(new Map());

  const runSyncPass = async (force = false) => {
    if (inFlightRef.current) return;
    const {
      bases,
      notes,
      members,
      currentUserHandle,
      readOnly,
      onUpdateNoteFrontmatter,
      onCreateRecord,
    } = optsRef.current;

    if (readOnly || bases.length === 0) return;
    const gcalApi = getVaultClient().googleCalendar;
    if (!gcalApi) return;

    inFlightRef.current = true;
    try {
      const status = await gcalApi.getStatus();
      if (!status.connected) return;

      const cleanHandle = (currentUserHandle || '').trim();
      const member = cleanHandle
        ? resolveMemberByRef(members, cleanHandle)
        : null;
      const currentUser = cleanHandle
        ? {
            handle: member?.handle || cleanHandle,
            aliases: member
              ? [member.id, member.name, member.handle, member.noteId || ''].filter(
                  Boolean
                )
              : [],
          }
        : undefined;

      for (const base of bases) {
        const meta = await gcalApi.getSyncMeta(base.id);
        if (!meta.enabled || !meta.autoSync || !meta.calendarId) {
          continue;
        }

        const dateProp = meta.dateProperty || base.dateProperty || 'dueDate';
        const assigneeProp = meta.assigneeProperty || 'assignee';
        const baseNotes = notes.filter((n) => noteMatchesBase(n, base));
        const fp = computeBaseNotesFingerprint(baseNotes, dateProp, assigneeProp);

        if (!force && lastFingerprintByBaseRef.current.get(base.id) === fp) {
          continue;
        }

        const effectiveSyncDirection = meta.syncDirection || 'push';
        const result = await executeGoogleCalendarTwoWaySync({
          base,
          notes: baseNotes,
          syncConfig: {
            enabled: true,
            calendarId: meta.calendarId,
            calendarName: meta.calendarName,
            dateProperty: dateProp,
            eventIdProperty: 'google_event_id',
            autoSync: true,
            syncDirection: effectiveSyncDirection,
          },
          lastSyncedAt: meta.lastSyncedAt,
          onlyMyTasks: Boolean(meta.onlyMyTasks && currentUser),
          assigneeProperty: assigneeProp,
          currentUser,
          syncDirection: effectiveSyncDirection,
          listEvents: (p) => gcalApi.listEvents(p),
          createEvent: (p) => gcalApi.createEvent(p),
          updateEvent: (p) => gcalApi.updateEvent(p),
          createNote: async (title, frontmatter) => {
            await onCreateRecord(base.sourceFolder || '', title, frontmatter, {
              openPeek: false,
            });
          },
          updateNoteFrontmatter: (noteId, patch) =>
            onUpdateNoteFrontmatter(noteId, patch),
        });

        await gcalApi.setSyncMeta(base.id, {
          lastSyncedAt: result.syncedAt,
        });

        // Update fingerprint after sync so write-backs of google_event_id don't re-trigger immediately
        const updatedNotes = optsRef.current.notes.filter((n) =>
          noteMatchesBase(n, base)
        );
        lastFingerprintByBaseRef.current.set(
          base.id,
          computeBaseNotesFingerprint(updatedNotes, dateProp, assigneeProp)
        );
      }
    } catch {
      // Background auto-sync fails silently; manual popover surfaces errors.
    } finally {
      inFlightRef.current = false;
    }
  };

  // Debounced reactive sync whenever notes or bases change
  useEffect(() => {
    if (opts.readOnly) return;
    const timer = setTimeout(() => {
      void runSyncPass(false);
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [opts.notes, opts.bases, opts.readOnly, opts.currentUserHandle]);

  // Periodic background sync every 5 minutes
  useEffect(() => {
    if (opts.readOnly) return;
    const interval = setInterval(() => {
      void runSyncPass(true);
    }, PERIODIC_MS);
    return () => clearInterval(interval);
  }, [opts.readOnly]);
}
