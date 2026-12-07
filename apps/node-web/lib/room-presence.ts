/**
 * Room presence: while a chat is open in front of you, Node tells Ensemble you are in it
 * (`POST /api/node/rooms/:id/watch {open}`), so a question a node asks there waits in the chat for a
 * minute before it also goes to Needs me and the bell. Ensemble forgets the room 40 seconds after the
 * last `open: true`, so a window says it again every 15 seconds, and says `open: false` when you stop
 * looking (the page is hidden or closed, the room's Board or the file editor takes the conversation's
 * place, another chat opens, the view goes away). The rules are here, pure and tested; the browser side
 * is `use-room-presence.ts`.
 */

export const WATCH_EVERY_MS = 15_000;

export const watchPath = (roomId: string): string => `/api/node/rooms/${encodeURIComponent(roomId)}/watch`;

/**
 * What decides it: the open room (null: none), whether someone can see the page (`pageSeen`: inside
 * Ensemble, also whether the Hub shows the Nodes tab), whether the conversation itself is on the page
 * (`conversationInView`), and whether this window holds Node's one place.
 */
export type PresenceInput = { roomId: string | null; seen: boolean; shown: boolean; place: boolean };

/**
 * Whether the conversation, with its cards, is on the page: not while the room's Board shows in its
 * place, nor while the file editor hides it (full editor, or a screen too narrow for both).
 */
export const conversationInView = ({ board, editorHidesChat }: { board: boolean; editorHidesChat: boolean }): boolean => !board && !editorHidesChat;

/** Sends one watch and resolves with the answer's status, or null when no answer came. Never rejects. */
export type WatchSend = (roomId: string, open: boolean) => Promise<number | null>;

export type PresenceTimers<H> = { every: (run: () => void, ms: number) => H; clear: (handle: H) => void };

/** The room this window reports, or null. A room Ensemble did not know to watch (`unknown`) is not asked again. */
export function watchedRoom(input: PresenceInput, unknown: ReadonlySet<string>): string | null {
  return input.roomId && input.seen && input.shown && input.place && !unknown.has(input.roomId) ? input.roomId : null;
}

/**
 * One open room view's presence. `update` takes what changed; `stop` ends it for good (the view unmounts).
 *
 * - Watching starts with `open: true` at once and repeats every 15 seconds.
 * - It stops with `open: false` when the page is hidden, the Board or the file editor hides the
 *   conversation, the room changes or the view goes away; it opens again at once when they are back.
 * - Losing Node's place stops it without `open: false`: the window that took the place reports its own
 *   presence, and a close from here could undo its mark when it shows the same room.
 * - A 404 (an Ensemble without this route, or a room I am not a person in) stops it for that room.
 */
export function roomPresence<H>(send: WatchSend, timers: PresenceTimers<H>) {
  let input: PresenceInput = { roomId: null, seen: false, shown: false, place: false };
  let watching: string | null = null;
  let timer: { handle: H } | null = null;
  let stopped = false;
  const unknown = new Set<string>();

  const stopTimer = () => {
    if (timer) timers.clear(timer.handle);
    timer = null;
  };
  const beat = (roomId: string) => {
    void send(roomId, true).then((status) => {
      if (status !== 404) return;
      unknown.add(roomId);
      if (watching === roomId) {
        stopTimer();
        watching = null;
      }
    });
  };
  const apply = () => {
    const room = watchedRoom(input, unknown);
    if (room === watching) return;
    stopTimer();
    if (watching && input.place) void send(watching, false);
    watching = room;
    if (!room) return;
    beat(room);
    timer = { handle: timers.every(() => beat(room), WATCH_EVERY_MS) };
  };

  return {
    update(next: Partial<PresenceInput>) {
      if (stopped) return;
      input = { ...input, ...next };
      apply();
    },
    stop() {
      input = { ...input, roomId: null };
      apply();
      stopped = true;
    },
    /** The room reported as watched now, or null. */
    watching: () => watching,
  };
}
