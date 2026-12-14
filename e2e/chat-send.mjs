/**
 * Sending a message always shows progress (local fixture, never a hosted account or a model): the message at once,
 * the node's working row at once (before the stream says anything), Stop in place of Send while it works, the reply
 * ending the wait, a refused send inline with Retry, a crew's lead and a room's shared thread, and an event stream that
 * opens itself again after an error answer, with "Reconnecting…" and Try now when it stays down.
 *
 * NODE_WEB (a local Node web server), CHROME_PATH, PLAYWRIGHT_MODULE as for e2e/chat-ui.mjs; NODE_CHAT_SHOTS saves screens;
 * NODE_CHAT_WIDTHS picks widths (1440 and 375 by default, each in dark and light).
 */
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? "playwright-core");
const WEB = process.env.NODE_WEB ?? "http://localhost:3392";
assert.ok(["localhost", "127.0.0.1"].includes(new URL(WEB).hostname), "Use an isolated local Node server.");
const shots = process.env.NODE_CHAT_SHOTS;
if (shots) mkdirSync(shots, { recursive: true });
const widths = process.env.NODE_CHAT_WIDTHS?.split(",").map(Number) ?? [1440, 375];
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, headless: true, args: ["--no-sandbox"] });
const stamp = (minute) => new Date(Date.UTC(2026, 11, 14, 12, minute)).toISOString();
const cors = { "access-control-allow-origin": WEB, "access-control-allow-credentials": "true" };

function fixture() {
  const avatar = { shape: "orb", color: "#D7B56F", eyes: "dot" };
  const nodes = [
    { id: "scout", slug: "scout", name: "Scout", role: "Research" },
    { id: "writer", slug: "writer", name: "Writer", role: "Writing" },
  ].map((node) => ({ ...node, ownerId: "me", avatar, status: "active", charter: "", autonomy: {}, model: "gpt-5-mini", provider: "ensemble", runProfileId: null, templateId: null, createdAt: stamp(0) }));
  const person = { id: "person", kind: "person", handle: "mira", accountId: "me", name: "Mira", role: "owner", responsibility: null, me: true };
  const member = (node, lead = true) => ({ id: `m-${node.id}`, kind: "node", handle: node.slug, accountId: "me", lead, representative: true, node });
  const room = (id, title, kind, members) => ({ id, title, kind, members: [person, ...members], createdBy: "me", lastSeq: 0, lastMessageAt: stamp(1), pinned: [], invites: [], leadNodeIds: [nodes[0].id], readSeq: 0, unread: 0 });
  const rooms = [
    room("dm", "Scout", "dm", [member(nodes[0])]),
    room("crew", "Launch crew", "crew", [member(nodes[0]), member(nodes[1], false)]),
    room("group", "Design room", "room", [member(nodes[0]), { ...person, id: "ben", accountId: "ben", name: "Ben", handle: "ben", me: false }]),
  ];
  const messages = {};
  const message = (roomId, seq, body, human = false, extra = {}) => ({ id: `${roomId}-${seq}`, roomId, seq, body, kind: "text", authorKind: human ? "human" : "node", authorAccountId: "me", authorNodeId: human ? null : "scout", data: {}, private: false, mentions: [], rootMessageId: null, clientId: null, createdAt: stamp(seq), ...extra });
  for (const row of rooms) {
    messages[row.id] = [message(row.id, 1, "What should we look at first?", true), message(row.id, 2, "The pricing page: it loses most visitors.")];
    row.lastSeq = 2;
    row.readSeq = 2;
    row.last = messages[row.id][1];
  }
  // Rich content in the crew (spec §6): a reply with a number table and code, then the files a node changed.
  const report = ["## Results", "| Page | Visitors | Change | Notes |", "| --- | --- | --- | --- |", ...["Pricing", "Home", "Docs", "Blog"].map((page, at) => `| ${page} | ${(1204 + at * 2311).toLocaleString("en-GB")} | ${at % 2 ? "+" : "−"}${3 + at}% | ${"A longer note about what changed on this page. ".repeat(2)} |`), "", "```ts", "export const price = { monthly: 12, yearly: 120 };", "```"].join("\n");
  messages.crew.push(message("crew", 3, report), { ...message("crew", 4, ""), kind: "files", data: { deviceId: "dev", sources: [{ fileId: "f1", path: "apps/web/pricing.tsx", folder: "website" }, { fileId: "f2", path: "apps/web/plans/yearly.tsx", folder: "website", created: true, added: 30, removed: 0 }, { fileId: "f3", path: "apps/web/old-banner.tsx", folder: "website", deleted: true }] } });
  rooms[1].lastSeq = 4;
  rooms[1].readSeq = 4;
  rooms[1].last = messages.crew[3];
  const boot = {
    me: { id: "me", name: "Mira Chen", email: "mira@fieldnote.example", verified: true },
    nodes, rooms, computers: [{ id: "dev", name: "MacBook", platform: "darwin", online: true, lastSeenAt: null }], credits: null, invites: [], templates: { nodes: [], crews: [] },
    limits: { roomPeople: 10, nodesPerPerson: 3, crewNodes: 24, pins: 25, reactions: ["👍", "❤️"], declineBlockDays: 30 },
    models: { default: "gpt-5-mini", options: [{ provider: "ensemble", model: "gpt-5-mini", label: "GPT-5 mini", default: true, group: "included" }] },
  };
  return { boot, messages, message };
}

try {
  for (const width of widths) {
    for (const scheme of ["dark", "light"]) {
      const state = fixture();
      const context = await browser.newContext({ viewport: { width, height: width < 768 ? 812 : 900 }, hasTouch: width < 768, isMobile: width < 768, colorScheme: scheme, reducedMotion: "reduce" });
      // A stand-in event stream the test drives; `readyState` and `onerror` act out the browser's own.
      await context.addInitScript(() => {
        window.__nodeEvents = [];
        window.__opened = 0;
        // Like the API's stream: connecting, then open, with a ping every 20 s.
        window.EventSource = class extends EventTarget {
          constructor() {
            super();
            this.readyState = 0;
            window.__nodeEvents.push(this);
            window.__opened += 1;
            setTimeout(() => { if (this.readyState === 0) { this.readyState = 1; this.onopen?.(new Event("open")); } }, 0);
            this.pinger = setInterval(() => this.dispatchEvent(new MessageEvent("ping", { data: "{}" })), 20_000);
          }
          close() { this.readyState = 2; clearInterval(this.pinger); window.__nodeEvents = window.__nodeEvents.filter((item) => item !== this); }
        };
      });
      await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: WEB });
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      const sends = [];
      const patches = [];
      const order = [];
      let signedIn = true;
      await page.route("**/api/**", async (route) => {
        const request = route.request();
        const path = new URL(request.url()).pathname;
        const json = (data, status = 200) => route.fulfill({ status, json: data, headers: cors });
        if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: { ...cors, "access-control-allow-methods": "GET, POST, PATCH, DELETE", "access-control-allow-headers": "content-type, accept" } });
        if (path === "/api/auth/places" || path === "/api/auth/places/continue") return json({ allowed: true, places: [] });
        if (path === "/api/auth/me") return signedIn ? json({ user: state.boot.me }) : json({ error: "Sign in first." }, 401);
        if (path === "/api/node/bootstrap") return json(state.boot);
        if (path === "/api/node/activity") return json({ approvals: [], runs: [], turns: [], computers: [], credits: null });
        if (path === "/api/decisions") return json({ decisions: [] });
        if (path === "/api/approvals") return json({ approvals: [] });
        if (path === "/api/devices") return json({ devices: [] });
        if (path === "/api/node/models") return json(state.boot.models);
        if (path === "/api/node/evidence") return json({ evidence: [] });
        if (path === "/api/connectors/catalog") return json({ entries: [] });
        if (path === "/api/mcp-connections") return json({ connections: [] });
        if (path === "/api/settings") return json({ settings: { runProfiles: [], defaultRunProfileId: null, node: { askBeforeBrowsing: false } }, connectors: [] });
        if (path === "/api/documents") return json({ files: [], usage: { maxFileBytes: 25000000 } });
        if (path === "/api/node/routines") return json({ routines: [] });
        if (path.endsWith("/memory")) return json({ memories: [] });
        if (/^\/api\/node\/rooms\/[^/]+\/(requests)$/.test(path)) return json({ requests: [] });
        const nodePatch = /^\/api\/node\/nodes\/([^/]+)$/.exec(path);
        if (nodePatch && request.method() === "PATCH") {
          const saved = state.boot.nodes.find((row) => row.id === nodePatch[1]);
          patches.push(request.postDataJSON());
          Object.assign(saved, request.postDataJSON());
          return json({ node: saved });
        }
        if (/^\/api\/node\/rooms\/[^/]+\/stop$/.test(path)) return (order.push("stop"), json({ stopped: 1 }));
        const read = /^\/api\/node\/rooms\/([^/]+)\/read$/.exec(path);
        if (read) return json({});
        const messages = /^\/api\/node\/rooms\/([^/]+)\/messages$/.exec(path);
        if (messages) {
          const id = messages[1];
          if (request.method() === "GET") return json({ messages: state.messages[id] ?? [] });
          const body = request.postDataJSON();
          sends.push(body);
          if (body.body === "Please fail this send") return json({ error: "Fixture refused the send" }, 503);
          await new Promise((resolve) => setTimeout(resolve, 400));
          const row = state.boot.rooms.find((room) => room.id === id);
          const sent = { ...state.message(id, ++row.lastSeq, body.body, true), private: body.private, clientId: body.clientId };
          state.messages[id].push(sent); row.last = sent; row.lastMessageAt = sent.createdAt;
          order.push("stored");
          return json({ message: sent }, 201);
        }
        return json({ error: `Unmocked API: ${path}` }, 404);
      });
      const emit = (type, data) => page.evaluate(({ type, data }) => { for (const source of window.__nodeEvents) source.dispatchEvent(new MessageEvent(type, { data: JSON.stringify(data) })); }, { type, data });
      const reply = async (roomId, body, extra = {}) => {
        const row = state.boot.rooms.find((room) => room.id === roomId);
        const message = state.message(roomId, ++row.lastSeq, body, false, extra);
        state.messages[roomId].push(message); row.last = message; row.lastMessageAt = message.createdAt;
        await emit("node.message", message);
        return message;
      };
      const shot = async (name) => { if (shots) await page.screenshot({ path: `${shots}/${name}-${width}-${scheme}.png` }); };
      const timeline = page.locator(".chat-timeline");
      const working = timeline.locator("[data-live-row]");
      const gone = () => page.waitForFunction(() => !document.querySelector(".chat-timeline [data-live-row]"));

      // A DM: the message and its node's working row show at once; the POST is still on its way.
      await page.goto(`${WEB}/r/dm`);
      const box = page.getByRole("textbox", { name: "Message Scout", exact: true });
      await box.waitFor();
      await timeline.getByText("The pricing page: it loses most visitors.").waitFor();
      await box.fill("Compare it with last month");
      await page.getByRole("button", { name: "Send", exact: true }).click();
      await timeline.getByText("Compare it with last month", { exact: true }).waitFor();
      assert.equal(await working.count(), 1, "the node shows working the moment the message goes");
      assert.equal(await working.getAttribute("data-live-row"), "thinking");
      assert.equal(await working.locator("[data-activity-words]").textContent(), "Thinking…", "the activity line says what the node does");
      assert.equal(await working.getByText("Scout", { exact: true }).count(), 0, "a DM's header names its node: no name line");
      assert.equal(await working.locator("[data-node-avatar]").count(), 1, "the node's face, working");
      assert.equal(await page.getByRole("button", { name: "Stop", exact: true }).count(), 1, "Send becomes Stop while the node works");
      await shot("sent-working");
      // The stream's own thinking and words take over the same row; the reply ends it.
      await emit("node.status", { roomId: "dm", nodeId: "scout", state: "thinking" });
      await emit("node.frame", { roomId: "dm", nodeId: "scout", frame: { type: "tool", call: { id: "c1", name: "read_file", state: "ok", summary: "apps/web/pricing.tsx" } } });
      await working.locator("[data-activity-words]", { hasText: "Reading pricing.tsx…" }).waitFor();
      assert.equal(await working.locator("[data-steps-row]").getByText("Read a file").count(), 1, "a folded steps row once a step arrives");
      await shot("activity");
      await emit("node.frame", { roomId: "dm", nodeId: "scout", frame: { type: "delta", text: "Last month the page kept" } });
      await working.getByText("Last month the page kept").waitFor();
      assert.equal(await working.count(), 1, "one working row, never two");
      await shot("streaming");
      await reply("dm", "Last month the page kept 31% of visitors; this month 24%.");
      // The reply carries its own steps: the live row goes once it is posted, before the turn ends.
      await gone();
      await emit("node.status", { roomId: "dm", nodeId: "scout", state: "idle" });
      await timeline.getByText("this month 24%").waitFor();
      await gone();

      // The ⋯ on a message: Escape closes it and gives focus back to ⋯ (spec §4.6).
      const replyRow = timeline.locator(".chat-message").filter({ hasText: "this month 24%" });
      const more = replyRow.getByRole("button", { name: "More actions", exact: true });
      await more.focus();
      await more.click();
      await replyRow.getByRole("button", { name: "Fewer actions" }).waitFor();
      await page.keyboard.press("Escape");
      await replyRow.getByRole("button", { name: "Fewer actions" }).waitFor({ state: "detached" });
      await page.waitForFunction(() => document.activeElement?.getAttribute("aria-label") === "More actions");

      // While it waits on my answer, what it wrote so far stays, with the amber line under it.
      await emit("node.status", { roomId: "dm", nodeId: "scout", state: "thinking" });
      await emit("node.frame", { roomId: "dm", nodeId: "scout", frame: { type: "delta", text: "I need to open one page first" } });
      await emit("node.status", { roomId: "dm", nodeId: "scout", state: "waiting", cardId: "card-x" });
      const waitingRow = timeline.locator('[data-live-row="waiting"]');
      await waitingRow.getByText("I need to open one page first").waitFor();
      await waitingRow.locator("[data-waiting-words]").waitFor();
      await shot("waiting");
      await emit("node.status", { roomId: "dm", nodeId: "scout", state: "idle" });
      await gone();

      // A turn that failed after my message: Retry sends that message again, once.
      await box.fill("Check the yearly plan");
      const stored = page.waitForResponse((response) => response.url().endsWith("/api/node/rooms/dm/messages") && response.request().method() === "POST");
      await page.getByRole("button", { name: "Send", exact: true }).click();
      await stored;
      const failRow = state.boot.rooms.find((room) => room.id === "dm");
      const failure = { ...state.message("dm", ++failRow.lastSeq, "Scout couldn't finish: the model did not answer."), kind: "error", private: true };
      state.messages.dm.push(failure);
      await emit("node.message", failure);
      await gone();
      const failed = timeline.locator("[data-turn-failed]").last();
      await failed.getByRole("button", { name: "Retry" }).waitFor();
      await shot("failed-turn");
      const before = sends.length;
      await failed.getByRole("button", { name: "Retry" }).click();
      await working.waitFor();
      assert.equal(sends.length, before + 1);
      assert.equal(sends.at(-1).body, "Check the yearly plan", "the message before the failure, sent again");
      assert.notEqual(sends.at(-1).clientId, sends.at(-2).clientId, "as a new message");
      await failed.getByRole("button", { name: "Retry" }).waitFor({ state: "detached" });
      await reply("dm", "Second try: 31% then 24%.");
      await gone();
      assert.equal(await page.getByRole("button", { name: "Send", exact: true }).count(), 1, "Send is back once the node is done");

      // The chip left of Send: the node's model, thinking and permissions in one popover above the composer (spec §7).
      const chip = page.locator("[data-model-chip]");
      await chip.click();
      const popover = page.getByRole("dialog", { name: "Scout's model and permissions" });
      await popover.getByRole("radio", { name: "Medium", exact: true }).waitFor();
      assert.ok((await popover.boundingBox()).y + (await popover.boundingBox()).height <= (await chip.boundingBox()).y + 1, "it opens above the composer");
      await page.waitForTimeout(250);
      await shot("model-chip");
      await popover.getByRole("radio", { name: "Medium", exact: true }).click();
      await page.waitForFunction(() => document.querySelector("[data-model-chip]")?.getAttribute("title")?.includes("Medium"));
      assert.deepEqual(patches.at(-1), { effort: "medium" }, "thinking saves at once");
      await page.keyboard.press("Escape");

      // A refused send shows inline with Retry, and no working row; Retry sends it again and the node shows working.
      await box.fill("Please fail this send");
      await page.getByRole("button", { name: "Send", exact: true }).click();
      await timeline.getByText("Not sent: Fixture refused the send", { exact: true }).waitFor();
      await gone();
      await shot("refused");
      await page.route("**/api/node/rooms/dm/messages", async (route) => {
        if (route.request().method() !== "POST") return route.fallback();
        const body = route.request().postDataJSON();
        const row = state.boot.rooms.find((room) => room.id === "dm");
        const sent = { ...state.message("dm", ++row.lastSeq, body.body, true), clientId: body.clientId };
        state.messages.dm.push(sent);
        return route.fulfill({ status: 201, json: { message: sent }, headers: cors });
      });
      await timeline.getByRole("button", { name: "Retry", exact: true }).click();
      await working.waitFor();
      await page.unroute("**/api/node/rooms/dm/messages");
      // Ensemble's own line about the room (a stop, a brake) ends the wait too.
      await reply("dm", "Nodes paused here: too many node messages in a row.", { authorKind: "system", authorNodeId: null, kind: "status" });
      await gone();

      // A reply the stream missed: the room is read again and the wait ends (here: the stream says nothing at all).
      await box.fill("Anything else?");
      const posted = page.waitForResponse((response) => response.url().endsWith("/api/node/rooms/dm/messages") && response.request().method() === "POST");
      await page.getByRole("button", { name: "Send", exact: true }).click();
      await working.waitFor();
      await posted;
      const row = state.boot.rooms.find((room) => room.id === "dm");
      state.messages.dm.push(state.message("dm", ++row.lastSeq, "Nothing else for now."));
      // Once, the page finds it by itself (it reads the room again 12 s after sending); elsewhere a reopened stream catches up.
      if (width === widths[0] && scheme === "dark") await timeline.getByText("Nothing else for now.").waitFor({ timeout: 16_000 });
      else await page.evaluate(() => window.dispatchEvent(new CustomEvent("node:stream-check", { detail: { force: true } })));
      await timeline.getByText("Nothing else for now.").waitFor();
      await gone();

      // Stop while it waits: the work stops and the row goes. Pressed while the message is still on its way, the stop
      // waits for it to be stored (a stop before that finds nothing running and the node would go on).
      await box.fill("Start the audit");
      order.length = 0;
      await page.getByRole("button", { name: "Send", exact: true }).click();
      await working.waitFor();
      await page.getByRole("button", { name: "Stop", exact: true }).first().click();
      await gone();
      assert.deepEqual(order, ["stored", "stop"], "the stop goes once the message is stored");

      // A crew: its lead shows working; naming another node shows that one.
      await page.goto(`${WEB}/r/crew`);
      const crewBox = page.getByRole("textbox", { name: "Message your crew", exact: true });
      await crewBox.waitFor();
      // Rich content (spec §6): the table in its frame with its toolbar, code with Copy, the files card.
      const table = timeline.locator("[data-rich-table]");
      await table.waitFor();
      assert.deepEqual(await table.getByRole("columnheader").allTextContents(), ["Page", "Visitors", "Change", "Notes"]);
      assert.equal(await table.getByRole("cell", { name: "1,204", exact: true }).evaluate((el) => getComputedStyle(el).textAlign), "right", "numbers read right-aligned");
      assert.ok(await table.getByRole("button", { name: "Download CSV" }).isVisible());
      // Copy: a menu that Escape closes (focus back on Copy), arrow keys move in, and that copies the table as CSV.
      const copyTable = table.getByRole("button", { name: "Copy", exact: true });
      await copyTable.click();
      await table.getByRole("menuitem", { name: "Copy as CSV" }).waitFor();
      await page.keyboard.press("Escape");
      await table.getByRole("menu").waitFor({ state: "detached" });
      assert.equal(await copyTable.evaluate((el) => el === document.activeElement), true, "Escape gives focus back to Copy");
      await copyTable.click();
      await table.getByRole("menuitem", { name: "Copy as Markdown" }).waitFor();
      await page.keyboard.press("ArrowDown");
      await page.keyboard.press("Enter");
      await table.getByRole("button", { name: "Copied" }).waitFor();
      const copied = await page.evaluate(() => navigator.clipboard.readText());
      assert.ok(copied.startsWith("Page,Visitors,Change,Notes\r\nPricing,"), "the table as CSV");
      await copyTable.click();
      await page.mouse.click(5, 5);
      await table.getByRole("menu").waitFor({ state: "detached" });
      assert.equal(await timeline.locator('[data-language="ts"]').getByRole("button", { name: "Copy code" }).count(), 1);
      const changed = timeline.locator("[data-file-changes]");
      assert.equal(await changed.getByText("3 files changed").count(), 1);
      assert.equal(await changed.getByRole("button", { name: /^Open / }).count(), 3);
      assert.equal(await changed.getByText("Deleted", { exact: true }).count(), 1);
      assert.equal(await changed.getByText("New", { exact: true }).count(), 1, "a file the node created says so");
      assert.equal(await changed.getByText("on MacBook").count(), 1, "the computer it changed them on");
      assert.equal(await changed.getByRole("button", { name: "Open yearly.tsx in apps/web/plans, new, 30 lines added, 0 removed" }).getAttribute("title"), "apps/web/plans/yearly.tsx", "the full path on hover");
      if (width < 768) assert.ok(await table.getByRole("region", { name: "Table" }).evaluate((el) => el.scrollWidth > el.clientWidth + 2), "a wide table scrolls sideways on a phone");
      await table.scrollIntoViewIfNeeded();
      await shot("rich-table");
      await changed.scrollIntoViewIfNeeded();
      await shot("file-changes");
      await table.getByRole("button", { name: "Full screen" }).click();
      const full = page.getByRole("dialog", { name: "Table" });
      await full.getByRole("columnheader", { name: "Notes" }).waitFor();
      await shot("table-full-screen");
      await full.getByRole("button", { name: "Close" }).click();
      await full.waitFor({ state: "hidden" });
      await crewBox.fill("Plan the launch");
      await page.getByRole("button", { name: "Send", exact: true }).click();
      await working.getByText("Scout", { exact: true }).waitFor();
      await reply("crew", "Here is the plan.");
      await gone();
      await crewBox.fill("@writer draft the post");
      await page.getByRole("button", { name: "Send", exact: true }).click();
      await working.getByText("Writer", { exact: true }).waitFor();
      await reply("crew", "Drafted.", { authorNodeId: "writer" });
      await gone();

      // A room's shared thread: nobody of mine is sure to answer, so nothing pretends to work.
      await page.goto(`${WEB}/r/group`);
      const roomBox = page.getByRole("textbox", { name: "Message Design room", exact: true });
      await roomBox.waitFor();
      await roomBox.fill("Morning all");
      await page.getByRole("button", { name: "Send", exact: true }).click();
      await timeline.getByText("Morning all", { exact: true }).waitFor();
      await page.waitForTimeout(300);
      assert.equal(await working.count(), 0, "no working row for a message no node of mine will answer");
      // Asking my nodes privately: my lead answers in My crew, and shows working there at once.
      await page.getByRole("radio", { name: "Ask my nodes", exact: true }).click();
      await page.getByRole("textbox").filter({ hasText: "" }).last().fill("What's left for us?");
      await page.getByRole("button", { name: "Send", exact: true }).click();
      await working.getByText("Scout", { exact: true }).waitFor();
      await shot("room-private-working");
      await reply("group", "Two tasks are left.", { private: true });
      await gone();

      // The stream: an error answer closes it (a 502 while the API restarts) and the page opens it again by itself.
      await page.goto(`${WEB}/r/dm`);
      await box.waitFor();
      const opened = await page.evaluate(() => window.__opened);
      await page.evaluate(() => { const source = window.__nodeEvents.at(-1); source.readyState = 2; source.onerror?.(new Event("error")); });
      await page.waitForFunction((before) => window.__opened > before && window.__nodeEvents.length === 1, opened, { timeout: 5000 });
      // A stream the browser keeps failing to reach says so after a few seconds, also while a node works; Try now opens it again.
      await emit("node.status", { roomId: "dm", nodeId: "scout", state: "thinking" });
      await working.waitFor();
      await page.evaluate(() => { const source = window.__nodeEvents.at(-1); source.readyState = 0; source.onerror?.(new Event("error")); });
      const down = page.locator("[data-stream-down]");
      await down.waitFor({ timeout: 8000 });
      await working.locator("[data-activity-words]", { hasText: "Reconnecting…" }).waitFor();
      assert.ok(await down.getByText("Connection lost. Reconnecting…").isVisible());
      await shot("reconnecting");
      await down.getByRole("button", { name: "Try now", exact: true }).click();
      await down.waitFor({ state: "detached" });
      // Who is thinking, as a new stream says when it opens: what this window missed shows.
      await emit("node.statuses", { statuses: [{ roomId: "dm", nodeId: "scout", state: "thinking", private: false }] });
      await working.waitFor();
      await emit("node.statuses", { statuses: [] });
      await gone();
      // Signed out meanwhile: the page says so and stops trying, instead of reconnecting for ever.
      signedIn = false;
      await page.evaluate(() => { const source = window.__nodeEvents.at(-1); source.readyState = 2; source.onerror?.(new Event("error")); });
      await page.getByText("You're signed out, so new replies can't arrive.").waitFor();
      await shot("signed-out");
      signedIn = true;

      assert.equal(await page.locator("main").evaluate((el) => el.scrollWidth <= el.clientWidth + 2), true, `${width}px fits`);
      assert.deepEqual(errors, [], "no page errors");
      assert.ok(sends.every((body) => !("expect" in body)), "the node expected is never sent to the server");
      await context.close();
      console.log(`ok ${width} ${scheme}`);
    }
  }
} finally {
  await browser.close();
}
