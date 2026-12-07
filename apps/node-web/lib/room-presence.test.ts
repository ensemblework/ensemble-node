import assert from "node:assert/strict";
import test from "node:test";
import { conversationInView, roomPresence, WATCH_EVERY_MS, watchedRoom, watchPath, type WatchSend } from "./room-presence";

/** A presence with a recorded send (each answering `status`) and timers run by hand. */
function setup(status: number | null = 200) {
  const sent: string[] = [];
  const answer = { status };
  const send: WatchSend = (roomId, open) => {
    sent.push(`${roomId}:${open ? "open" : "close"}`);
    return Promise.resolve(answer.status);
  };
  const timers = new Map<number, { run: () => void; ms: number }>();
  let next = 1;
  const presence = roomPresence(send, {
    every: (run, ms) => {
      timers.set(next, { run, ms });
      return next++;
    },
    clear: (handle) => void timers.delete(handle),
  });
  const tick = () => {
    for (const timer of [...timers.values()]) timer.run();
  };
  const settle = () => new Promise((resolve) => setImmediate(resolve));
  return { presence, sent, timers, tick, settle, answer };
}

test("the watch address names the room", () => {
  assert.equal(watchPath("room 1/x"), "/api/node/rooms/room%201%2Fx/watch");
});

test("a room is watched only while it is open, seen and this window holds Node's place", () => {
  const none = new Set<string>();
  assert.equal(watchedRoom({ roomId: "a", seen: true, shown: true, place: true }, none), "a");
  assert.equal(watchedRoom({ roomId: null, seen: true, shown: true, place: true }, none), null);
  assert.equal(watchedRoom({ roomId: "a", seen: false, shown: true, place: true }, none), null, "hidden, or the Hub hides the Nodes tab");
  assert.equal(watchedRoom({ roomId: "a", seen: true, shown: true, place: false }, none), null, "another window holds Node");
  assert.equal(watchedRoom({ roomId: "a", seen: true, shown: false, place: true }, none), null, "the Board or the file editor hides the conversation");
  assert.equal(watchedRoom({ roomId: "a", seen: true, shown: true, place: true }, new Set(["a"])), null, "Ensemble did not know to watch it");
});

test("open at once and every 15 seconds; hidden closes, visible again opens at once", () => {
  const { presence, sent, timers, tick } = setup();
  presence.update({ roomId: "a", seen: true, shown: true, place: true });
  assert.deepEqual(sent, ["a:open"]);
  assert.equal(timers.size, 1);
  assert.equal([...timers.values()][0]!.ms, WATCH_EVERY_MS);
  tick();
  tick();
  assert.deepEqual(sent, ["a:open", "a:open", "a:open"]);
  presence.update({ roomId: "a", seen: true, shown: true, place: true });
  assert.equal(sent.length, 3, "nothing changed: nothing more is sent");

  presence.update({ seen: false });
  assert.deepEqual(sent.slice(3), ["a:close"]);
  assert.equal(timers.size, 0, "a hidden page sends nothing on a timer");
  tick();
  assert.equal(sent.length, 4);

  presence.update({ seen: true });
  assert.deepEqual(sent.slice(4), ["a:open"]);
  assert.equal(presence.watching(), "a");
});

test("the conversation is in view unless the room's Board shows in its place or the file editor hides it", () => {
  assert.equal(conversationInView({ board: false, editorHidesChat: false }), true, "the chat, or the chat beside the editor");
  assert.equal(conversationInView({ board: true, editorHidesChat: false }), false, "the room's Board");
  assert.equal(conversationInView({ board: false, editorHidesChat: true }), false, "the full editor, or a screen too narrow for both");
});

test("the Board or the file editor closes the chat; the conversation back opens it at once", () => {
  const { presence, sent, timers, tick } = setup();
  presence.update({ roomId: "a", seen: true, shown: true, place: true });
  presence.update({ shown: false });
  assert.deepEqual(sent, ["a:open", "a:close"], "the card is not on the page");
  assert.equal(timers.size, 0);
  tick();
  presence.update({ seen: false });
  presence.update({ seen: true });
  assert.deepEqual(sent, ["a:open", "a:close"], "hidden and seen again with the conversation still away: nothing");
  presence.update({ shown: true });
  assert.deepEqual(sent, ["a:open", "a:close", "a:open"]);
  assert.equal(timers.size, 1);
  assert.equal(presence.watching(), "a");
});

test("another room closes the first and opens the next; unmount closes", () => {
  const { presence, sent, timers } = setup();
  presence.update({ roomId: "a", seen: true, shown: true, place: true });
  presence.update({ roomId: "b" });
  assert.deepEqual(sent, ["a:open", "a:close", "b:open"]);
  assert.equal(timers.size, 1);
  presence.stop();
  assert.deepEqual(sent.slice(3), ["b:close"]);
  assert.equal(timers.size, 0);
  assert.equal(presence.watching(), null);
});

test("nothing is sent before the room is known, the page is seen, the conversation shows or the place is held", () => {
  const { presence, sent } = setup();
  presence.update({ roomId: null, seen: true, shown: true, place: true });
  presence.update({ roomId: "a", seen: false, shown: true, place: true });
  presence.update({ seen: true, place: false });
  presence.update({ place: true, shown: false });
  presence.stop();
  assert.deepEqual(sent, []);
});

test("losing Node's place stops quietly; the window that took it reports its own presence", () => {
  const { presence, sent, timers } = setup();
  presence.update({ roomId: "a", seen: true, shown: true, place: true });
  presence.update({ place: false });
  assert.deepEqual(sent, ["a:open"], "no close that could undo the other window's mark on the same room");
  assert.equal(timers.size, 0);
  presence.stop();
  assert.deepEqual(sent, ["a:open"]);
  presence.update({ roomId: "a", place: true });
  assert.deepEqual(sent, ["a:open"], "stopped: an update after unmount starts nothing");
});

test("Use here again opens at once", () => {
  const { presence, sent } = setup();
  presence.update({ roomId: "a", seen: true, shown: true, place: false });
  presence.update({ place: true });
  assert.deepEqual(sent, ["a:open"]);
});

test("a 404 (an older Ensemble, or not my room) stops asking for that room, and sends no close", async () => {
  const { presence, sent, timers, tick, settle, answer } = setup(404);
  presence.update({ roomId: "a", seen: true, shown: true, place: true });
  await settle();
  assert.equal(timers.size, 0);
  assert.equal(presence.watching(), null);
  tick();
  presence.update({ seen: false });
  presence.update({ seen: true });
  assert.deepEqual(sent, ["a:open"]);
  answer.status = 200;
  presence.update({ roomId: "b" });
  assert.deepEqual(sent, ["a:open", "b:open"], "another room is still asked");
});

test("errors are ignored: the next beat tries again", async () => {
  const { presence, sent, timers, tick, settle } = setup(null);
  presence.update({ roomId: "a", seen: true, shown: true, place: true });
  await settle();
  assert.equal(timers.size, 1);
  tick();
  await settle();
  assert.deepEqual(sent, ["a:open", "a:open"]);
  assert.equal(presence.watching(), "a");
});
