"use client";

import { useEffect, useRef } from "react";
import { nodeFetch } from "./api";
import { ENSEMBLE_API } from "./config";
import { pageSeen, useHostVisible } from "./embed-client";
import { roomPresence, watchPath } from "./room-presence";

/**
 * One watch (`POST /api/node/rooms/:id/watch`), never in the way: it does not wait for anything, and an
 * error or an older Ensemble's 404 changes nothing on screen. `keepalive` lets a close sent as the page
 * goes away still arrive. Opening carries this window's Node place, like every request, so a window that
 * lost the place is refused. Closing does not: on pagehide the gate releases the place at the same
 * moment, and the close must still count.
 */
async function sendWatch(roomId: string, open: boolean): Promise<number | null> {
  const init: RequestInit = { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ open }), keepalive: true };
  try {
    const response = open ? await nodeFetch(watchPath(roomId), init) : await fetch(`${ENSEMBLE_API}${watchPath(roomId)}`, { ...init, credentials: "include" });
    return response.status;
  } catch {
    return null;
  }
}

/**
 * Tells Ensemble while this chat is open in front of you (rules in `room-presence.ts`), so a node's
 * question here waits in the chat for a minute before it also goes to Needs me. Called once by the open
 * room view. `roomId`: null until the room is known. `shown`: the conversation is on the page, not the
 * room's Board or the file editor in its place (`conversationInView`). `place`: this window holds Node's
 * one place (`usePlaceAccess`); only that window reports, standalone or inside Ensemble's Nodes tab.
 */
export function useRoomPresence(roomId: string | null, shown: boolean, place: boolean) {
  // Inside Ensemble the frame stays "visible" while the Hub hides the Nodes tab: `pageSeen` reads both.
  const hostVisible = useHostVisible();
  const presence = useRef<ReturnType<typeof roomPresence> | null>(null);

  useEffect(() => {
    const current = roomPresence(sendWatch, { every: (run, ms) => setInterval(run, ms), clear: (handle) => clearInterval(handle) });
    presence.current = current;
    const seen = () => current.update({ seen: pageSeen() });
    // A close, a reload or a navigation away, or the page going into the browser's cache (pageshow brings it back).
    const gone = () => current.update({ seen: false });
    document.addEventListener("visibilitychange", seen);
    window.addEventListener("pageshow", seen);
    window.addEventListener("pagehide", gone);
    return () => {
      document.removeEventListener("visibilitychange", seen);
      window.removeEventListener("pageshow", seen);
      window.removeEventListener("pagehide", gone);
      presence.current = null;
      current.stop();
    };
  }, []);

  useEffect(() => {
    presence.current?.update({ roomId, shown, place, seen: pageSeen() });
  }, [roomId, shown, place, hostVisible]);
}
