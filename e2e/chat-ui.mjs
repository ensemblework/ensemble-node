/** Local, stateful browser fixture. Never points at a hosted account or calls a model. */
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? "playwright-core");
const WEB = process.env.NODE_WEB ?? "http://localhost:3392";
assert.ok(["localhost", "127.0.0.1"].includes(new URL(WEB).hostname), "Use an isolated local Node server.");
const shots = process.env.NODE_CHAT_SHOTS;
if (shots) mkdirSync(shots, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, headless: true, args: ["--no-sandbox"] });
const stamp = value => new Date(Date.UTC(2026, 9, 26, 12, value)).toISOString();
const widths = process.env.NODE_CHAT_WIDTHS?.split(",").map(Number) ?? [320, 375, 768, 1024, 1440];
assert.ok(widths.length && widths.every(width => [320, 375, 768, 1024, 1440].includes(width)), "NODE_CHAT_WIDTHS selects supported fixture widths.");

function fixture() {
  const avatar = { shape: "orb", color: "#D7B56F", eyes: "dot" };
  const nodes = [
    { id: "scout", slug: "scout", name: "Scout", role: "Research", model: "gpt-5-mini", provider: "ensemble" },
    { id: "writer", slug: "writer", name: "Writer", role: "Writing", model: "claude-sonnet-4-6", provider: "anthropic" },
    { id: "builder", slug: "builder", name: "Builder", role: "Code", model: "grok-4.7", provider: "ensemble" },
  ].map(node => ({ ...node, ownerId: "me", avatar, status: "active", charter: "", autonomy: {}, runProfileId: null, templateId: null, createdAt: stamp(0) }));
  const person = { id: "person", kind: "person", handle: "mira", accountId: "me", name: "Mira", role: "owner", responsibility: null, me: true };
  const member = node => ({ id: node.id, kind: "node", handle: node.slug, accountId: "me", lead: true, representative: true, node });
  const room = (id, title, kind, members, at) => ({ id, title, kind, members: [person, ...members], createdBy: "me", lastSeq: 0, lastMessageAt: stamp(at), pinned: [], invites: [], leadNodeIds: [nodes[0].id], readSeq: 0, unread: 0 });
  const rooms = [
    room("dm", "Scout", "dm", [member(nodes[0])], 1),
    room("crew", "Launch crew", "crew", nodes.map(member), 3),
    room("group", "Design room", "room", [member(nodes[0]), { ...person, id: "ben", accountId: "ben", name: "Ben", handle: "ben", me: false }], 2),
    room("writer-dm", "Writer", "dm", [member(nodes[1])], 0),
  ];
  const messages = {};
  const message = (roomId, seq, body, human = false) => ({ id: `${roomId}-${seq}`, roomId, seq, body, kind: "text", authorKind: human ? "human" : "node", authorAccountId: "me", authorNodeId: human ? null : "scout", data: {}, private: false, mentions: [], rootMessageId: null, clientId: null, createdAt: stamp(1) });
  for (const row of rooms) {
    messages[row.id] = Array.from({ length: row.id === "dm" ? 40 : 3 }, (_, index) => message(row.id, index + 1, `Message ${index + 1}. ${"A thoughtful update from the project. ".repeat(7)}`, index % 2 === 0));
    if (row.id === "dm") messages.dm[39].body = [
      "## Assigned tasks",
      "| Task | Owner | Status | Due date | Conversation | Notes |",
      "| --- | :---: | --- | ---: | --- | --- |",
      "| [Draft brief](/tasks/brief) | **@writer** | Ready | Tomorrow | [Launch crew](/r/crew) | Keep the project links working |",
      "| [Review](https://example.com/review) | `team` | In progress | Friday | [Design room](/r/group) | Escaped \\| pipe |",
      "",
      "```text",
      "| Not | a table |",
      "| --- | --- |",
      "```",
    ].join("\n");
    row.lastSeq = messages[row.id].length;
    row.readSeq = row.lastSeq;
    row.last = { ...messages[row.id].at(-1), createdAt: row.lastMessageAt };
  }
  messages.crew[2] = { ...messages.crew[2], kind: "run", body: "Build the landing page", data: { jobId: "job", taskId: "task", status: "succeeded" } };
  rooms[1].unread = 2;
  rooms[1].readSeq -= 2;
  const boot = { me: { id: "me", name: "Mira Chen", email: "mira@fieldnote.example", verified: true }, nodes, rooms, computers: [], credits: null, invites: [], templates: { nodes: [], crews: [] }, limits: { roomPeople: 10, nodesPerPerson: 3, crewNodes: 24, pins: 25, reactions: ["👍", "❤️", "😂", "🎉", "👀", "✅", "🙏", "🔥"], declineBlockDays: 30 },
    models: { default: "gpt-5-mini", options: [...nodes.map((node, index) => ({ provider: node.provider, model: node.model, label: index === 0 ? "GPT-5 mini" : index === 1 ? "Claude Sonnet" : "Grok 4.7", default: !index, group: index === 1 ? "keys" : "included" })), ...Array.from({ length: 6 }, (_, index) => ({ provider: "ensemble", model: `gpt-fixture-${index}`, label: `Fixture model ${index}`, group: "included" }))] } };
  return { boot, messages, message };
}

try {
  for (const width of widths) {
    const state = fixture();
    const context = await browser.newContext({ viewport: { width, height: 844 }, hasTouch: width < 768, isMobile: width < 768, colorScheme: width === 375 ? "light" : "dark", reducedMotion: width === 1440 ? "no-preference" : "reduce" });
    await context.addInitScript(() => {
      window.__nodeEvents = [];
      // A pressed face plays its expression on the canvas through a `node-react` event (components/node-expressions.ts).
      window.__faceReactions = [];
      window.addEventListener("node-react", event => {
        const face = event.target;
        window.__faceReactions.push({ expression: event.detail, shape: face.dataset?.nodeShape ?? null, zone: face.dataset?.workZone ?? null, face: face.matches?.("[data-node-avatar]") ?? false,
          companion: /node-companion-(profile|header|message)/.exec(face.closest?.(".node-companion")?.className ?? "")?.[1] ?? null });
      }, true);
      window.EventSource = class extends EventTarget {
        constructor() { super(); window.__nodeEvents.push(this); setTimeout(() => this.onopen?.(new Event("open")), 0); }
        close() { window.__nodeEvents = window.__nodeEvents.filter(item => item !== this); }
      };
    });
    const page = await context.newPage();
    const errors = [], unexpected = [], writes = [], watches = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.route("**/api/**", async route => {
      const request = route.request();
      const path = new URL(request.url()).pathname;
      // Read markers, room presence (lib/use-room-presence.ts) and Node's place heartbeat (active-place-gate.tsx) are
      // the app's own bookkeeping, not mutations a face or an appearance change could cause.
      if (!["GET", "OPTIONS"].includes(request.method()) && !/\/(read|watch)$/.test(path) && !path.startsWith("/api/auth/places")) writes.push(path);
      const json = async data => route.fulfill({ json: data, headers: { "access-control-allow-origin": WEB, "access-control-allow-credentials": "true" } });
      if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: { "access-control-allow-origin": WEB, "access-control-allow-credentials": "true", "access-control-allow-methods": "GET, POST, PATCH, DELETE", "access-control-allow-headers": "content-type, accept" } });
      // Node's open-places check (components/active-place-gate.tsx): this browser may open the app.
      if (path === "/api/auth/places" || path === "/api/auth/places/continue") return route.fulfill({ json: { allowed: true, places: [] }, headers: { "access-control-allow-origin": WEB, "access-control-allow-credentials": "true" } });
      if (path === "/api/auth/me") return json({ user: state.boot.me });
      if (path === "/api/node/bootstrap") return json(state.boot);
      if (path === "/api/node/evidence") return json({ evidence: [] });
      if (path === "/api/node/activity") return json({ approvals: [], runs: [], turns: [], computers: [], credits: null });
      if (path === "/api/decisions") return json({ decisions: [] });
      if (path === "/api/approvals") return json({ approvals: [] });
      if (path === "/api/devices") return json({ devices: [] });
      if (path === "/api/node/models") return json(state.boot.models);
      if (path === "/api/connectors/catalog") return json({ entries: [] });
      if (path === "/api/mcp-connections") return json({ connections: [] });
      // The owner's own Ensemble settings: the run profile a node's sessions use, and Node's browsing rule.
      if (path === "/api/settings") return json({ settings: { runProfiles: [], defaultRunProfileId: null, node: { askBeforeBrowsing: false } }, connectors: [] });
      if (path === "/api/documents") return json({ files: [], usage: { maxFileBytes: 25000000 } });
      if (path === "/api/agent/jobs/job") return json({ job: { id: "job", taskId: "task", title: "Build the landing page", kind: "code", status: "succeeded", provider: "copilot-cli", model: "gpt-6.1-sol", modelUsed: null, reasoningEffort: "high", progress: null, summary: "Updated the landing page.", error: null, turns: 1, toolCalls: 2, runId: null, deviceName: "Development laptop", yours: true, folder: "website", branch: "feature/landing", files: [], createdAt: stamp(1), startedAt: stamp(1), finishedAt: stamp(2) }, events: [] });
      if (path.endsWith("/memory")) return json({ memories: [] });
      if (path === "/api/node/routines") return json({ routines: [] });
      if (/^\/api\/node\/rooms\/[^/]+\/requests$/.test(path)) return json({ requests: [] });
      if (/^\/api\/node\/rooms\/[^/]+\/watch$/.test(path)) { watches.push(path); return json({}); }
      const node = /^\/api\/node\/nodes\/([^/]+)$/.exec(path);
      if (node && request.method() === "PATCH") {
        const saved = state.boot.nodes.find(row => row.id === node[1]);
        Object.assign(saved, request.postDataJSON());
        return json({ node: saved });
      }
      const read = /^\/api\/node\/rooms\/([^/]+)\/read$/.exec(path);
      if (read) {
        const room = state.boot.rooms.find(room => room.id === read[1]);
        assert.ok(request.postDataJSON().seq <= room.lastSeq, "a failed/local message cannot advance a server read marker");
        room.readSeq = Math.max(room.readSeq, request.postDataJSON().seq);
        room.unread = Math.max(0, room.lastSeq - room.readSeq);
        return json({});
      }
      const messages = /^\/api\/node\/rooms\/([^/]+)\/messages$/.exec(path);
      if (messages) {
        const id = messages[1];
        if (request.method() === "GET") return json({ messages: state.messages[id] });
        const body = request.postDataJSON();
        if (body.body === "Please fail this send") return route.fulfill({ status: 503, json: { error: "Fixture refused the send" }, headers: { "access-control-allow-origin": WEB, "access-control-allow-credentials": "true" } });
        await new Promise(resolve => setTimeout(resolve, 180));
        const row = state.boot.rooms.find(room => room.id === id);
        const sent = { ...state.message(id, ++row.lastSeq, body.body, true), private: body.private, clientId: body.clientId, createdAt: stamp(10) };
        state.messages[id].push(sent); row.last = sent; row.lastMessageAt = sent.createdAt;
        return json({ message: sent });
      }
      unexpected.push(path);
      return route.fulfill({ status: 404, json: { error: `Unmocked API: ${path}` } });
    });
    const emit = async (type, data) => page.evaluate(({ type, data }) => { for (const source of window.__nodeEvents) source.dispatchEvent(new MessageEvent(type, { data: JSON.stringify(data) })); }, { type, data });
    const chats = () => width < 768 ? page.getByRole("dialog", { name: "Chats", exact: true }) : page.getByRole("complementary", { name: "Chat sidebar", exact: true });
    const openChats = async () => { if (width < 768) await page.getByRole("button", { name: "Open conversations", exact: true }).click(); };
    const closeChats = async () => { if (width < 768) await chats().getByRole("button", { name: "Close", exact: true }).click(); };
    const fits = async () => assert.equal(await page.locator("main").evaluate(el => el.scrollWidth <= el.clientWidth + 2), true, `${width}px fits`);
    const searchFocus = async input => {
      const field = input.locator("xpath=ancestor-or-self::*[contains(concat(' ',normalize-space(@class),' '),' search-field ')][1]");
      await input.focus();
      await page.waitForTimeout(180);
      assert.equal(await input.evaluate(el => getComputedStyle(el).outlineStyle), "none", "search has no inner focus outline");
      assert.notEqual(await field.evaluate(el => getComputedStyle(el).borderColor), await page.evaluate(() => `rgb(${getComputedStyle(document.documentElement).getPropertyValue("--line").trim().split(/\s+/).join(", ")})`), "the outer search boundary carries focus");
    };
    // Node faces are painted on a <canvas> inside span[data-node-avatar] (components/node-avatar.tsx): what a
    // face shows is its data-* state, and its canvas must be backed at the screen's density and actually painted.
    const faceOf = face => face.evaluate(el => {
      const canvas = el.querySelector(":scope > canvas");
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      let painted = 0, rgb = [0, 0, 0];
      if (canvas?.width) {
        const data = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
        let solid = 0;
        for (let i = 0; i < data.length; i += 4) {
          if (data[i + 3] > 0) painted++;
          if (data[i + 3] > 200) { solid++; rgb = rgb.map((sum, part) => sum + data[i + part]); }
        }
        painted /= canvas.width * canvas.height;
        rgb = rgb.map(sum => Math.round(sum / Math.max(1, solid)));
      }
      return { shape: el.dataset.nodeShape, eyes: el.dataset.nodeEyes, state: el.dataset.nodeState, zone: el.dataset.workZone ?? null, resting: el.dataset.resting === "true", size: el.offsetWidth,
        sharp: Boolean(canvas) && canvas.width === Math.max(1, Math.round(el.offsetWidth * dpr)) && canvas.height === Math.max(1, Math.round(el.offsetHeight * dpr)), painted, rgb };
    });
    const assertFace = async (face, expected, what) => {
      const seen = await faceOf(face);
      assert.ok(seen.sharp, `${what}: the canvas is backed at the screen's density`);
      assert.ok(seen.painted > .05, `${what}: the face is painted (${(seen.painted * 100).toFixed(1)}% of the canvas)`);
      for (const [key, value] of Object.entries(expected)) assert.equal(seen[key], value, `${what}: ${key}`);
      return seen;
    };
    // Whether a face's canvas paints something different within `ms`: moving faces repaint, still ones never do.
    const repaints = (face, ms) => face.evaluate(async (el, ms) => {
      const canvas = el.querySelector(":scope > canvas");
      const first = canvas.toDataURL();
      await new Promise(resolve => setTimeout(resolve, ms));
      return canvas.toDataURL() !== first;
    }, ms);
    const reactions = () => page.evaluate(() => window.__faceReactions.splice(0));

    await page.goto(`${WEB}/r/dm`);
    await page.getByRole("textbox", { name: "Message Scout", exact: true }).waitFor();
    const table = page.locator("#m-dm-40").getByRole("table");
    await table.waitFor();
    assert.deepEqual(await table.getByRole("columnheader").allTextContents(), ["Task", "Owner", "Status", "Due date", "Conversation", "Notes"]);
    assert.equal(await table.getByRole("row").count(), 3);
    assert.equal(await table.getByRole("cell").count(), 12);
    assert.ok((await table.getByRole("link", { name: "Draft brief", exact: true }).getAttribute("href")).endsWith("/tasks/brief"));
    assert.equal(await table.getByRole("link", { name: "Review", exact: true }).getAttribute("rel"), "noopener noreferrer");
    assert.equal(await table.getByRole("link", { name: "Launch crew", exact: true }).getAttribute("href"), "/r/crew");
    assert.equal(await table.getByRole("cell", { name: "Escaped | pipe", exact: true }).count(), 1);
    assert.equal(await table.locator("strong").textContent(), "@writer");
    assert.equal(await table.locator("code").textContent(), "team");
    assert.equal(await table.getByRole("columnheader", { name: "Owner", exact: true }).evaluate(el => getComputedStyle(el).textAlign), "center");
    assert.equal(await table.getByRole("cell", { name: "Tomorrow", exact: true }).evaluate(el => getComputedStyle(el).textAlign), "right");
    assert.equal(await page.locator("#m-dm-40 pre code").textContent(), "| Not | a table |\n| --- | --- |");
    const tableRegion = page.locator("#m-dm-40").getByRole("region", { name: "Table", exact: true });
    assert.ok(await tableRegion.evaluate(el => el.scrollWidth > el.clientWidth + 2), "wide tables scroll inside their message");
    await tableRegion.focus();
    await page.keyboard.press("ArrowRight");
    await page.waitForFunction(() => document.querySelector('#m-dm-40 [role="region"]').scrollLeft > 0);
    await fits();
    if (shots) await page.screenshot({ path: `${shots}/markdown-${width}.png` });
    await openChats();
    await searchFocus(chats().getByRole("textbox", { name: "Filter conversations", exact: true }));
    assert.equal(await page.getByRole("complementary", { name: "Activity", exact: true }).count(), 0, "no right activity sidebar");
    assert.deepEqual(await chats().locator("[data-conversation]").evaluateAll(els => els.map(el => el.dataset.conversation)), ["crew", "group", "dm", "writer-dm"]);
    assert.equal(await chats().locator('[data-conversation="dm"]').evaluate(el => getComputedStyle(el, "::before").content), "none", "selected chats have no accent stripe");
    // A node not heard from in a while sleeps in the list; the open chat's node is awake (shell.tsx RoomRow, face 48).
    const restingFace = chats().locator('[data-conversation="writer-dm"] [data-node-avatar][data-resting="true"]');
    await restingFace.waitFor();
    await assertFace(restingFace, { state: "sleeping", zone: "sidebar", shape: "orb", size: 48 }, "a resting node in the list");
    await assertFace(chats().locator('[data-conversation="dm"] [data-node-avatar]'), { state: "idle", zone: "sidebar", resting: false, size: 48 }, "the open chat's node in the list");
    // apps/node-web/DESIGN.md › Node faces: "idle lists stay still" (no list face repaints while nothing works).
    assert.deepEqual([await repaints(restingFace, 300), await repaints(chats().locator('[data-conversation="dm"] [data-node-avatar]'), 300)], [false, false], "idle lists stay still");
    await chats().getByRole("button", { name: "Groups", exact: true }).click();
    assert.equal(await chats().locator("[data-conversation]").count(), 2);
    await chats().getByRole("button", { name: "All", exact: true }).click();
    await closeChats();
    await page.keyboard.press("Control+k");
    await searchFocus(page.getByRole("dialog", { name: "Search", exact: true }).getByRole("textbox", { name: "Search every conversation", exact: true }));
    await page.keyboard.press("Escape");
    // On a phone (< 640px) the header keeps only what matters most: search lives in its More menu.
    if (width < 640) {
      await page.locator("header").getByRole("button", { name: "More", exact: true }).click();
      await page.getByRole("menuitem", { name: "Search this conversation", exact: true }).click();
    } else await page.getByRole("button", { name: "Search this conversation", exact: true }).click();
    await searchFocus(page.getByRole("textbox", { name: "Search this conversation", exact: true }));
    await page.getByRole("button", { name: "Close search", exact: true }).click();
    await assertFace(page.locator("header [data-node-avatar]"), { shape: "orb", eyes: "dot", state: "idle" }, "the original Node face in the chat header");
    assert.equal(await page.locator("[data-node-avatar] [data-model-brand]").count(), 0, "provider marks do not replace Node identities");
    // Spec §4.1: in a DM the header names the node, so its bubbles carry no face and no name line (a crew's do: below).
    assert.ok(await page.locator("#m-dm-2 [data-message-surface]").count(), "the DM shows the node's bubbles");
    assert.equal(await page.locator('.chat-timeline [id^="m-"] :is([data-node-avatar], [data-node-glyph])').count(), 0, "a DM has no face beside its bubbles");
    const timeline = page.locator(".chat-timeline");
    await timeline.evaluate(el => { el.scrollTop = 0; });
    await page.waitForTimeout(80);
    const row = state.boot.rooms.find(room => room.id === "dm");
    const incoming = { ...state.message("dm", ++row.lastSeq, "A new reply while you read earlier messages."), createdAt: stamp(5) };
    state.messages.dm.push(incoming); row.last = incoming; row.lastMessageAt = incoming.createdAt; row.unread++;
    await emit("node.message", incoming);
    await page.locator(`#m-${incoming.id}`).waitFor();
    assert.ok(await timeline.evaluate(el => el.scrollTop < 50), "new reply does not pull a reader to the bottom");
    await page.getByRole("button", { name: /Jump to the latest/ }).click();
    await page.waitForFunction(() => { const el = document.querySelector(".chat-timeline"); return el.scrollHeight - el.clientHeight - el.scrollTop < 8; });
    await emit("node.status", { roomId: "dm", nodeId: "scout", state: "thinking" });
    await emit("node.frame", { roomId: "dm", nodeId: "scout", frame: { type: "delta", text: "A streamed reply. ".repeat(60) } });
    await page.waitForTimeout(100);
    assert.ok(await timeline.evaluate(el => el.scrollHeight - el.clientHeight - el.scrollTop < 8), "streaming stays anchored when already at the bottom");
    await emit("node.status", { roomId: "dm", nodeId: "scout", state: "idle" });
    await page.getByRole("textbox", { name: "Message Scout", exact: true }).fill("A message from the composer");
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await timeline.getByText("A message from the composer", { exact: true }).waitFor();
    await page.waitForTimeout(400);
    assert.equal(await page.locator(".chat-timeline").getByText("A message from the composer", { exact: true }).count(), 1, "pending confirmation does not duplicate the bubble");
    await page.getByRole("textbox", { name: "Message Scout", exact: true }).fill("Please fail this send");
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await timeline.getByText("Not sent: Fixture refused the send", { exact: true }).waitFor();
    await timeline.getByRole("button", { name: "Edit", exact: true }).click();
    await page.getByRole("textbox", { name: "Message Scout", exact: true }).fill("Recovered after a refused send");
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await timeline.getByText("Recovered after a refused send", { exact: true }).waitFor();

    await openChats();
    await chats().locator('[data-conversation="crew"]').click();
    await page.getByRole("heading", { name: "Launch crew", exact: true }).waitFor();
    // A run is a one-line receipt in the chat; its card, with the coding agent's real mark, opens in the work panel.
    await page.locator('.chat-timeline [data-work-receipt="crew-3"]').click();
    const runCard = page.locator(".work-panel-card");
    await runCard.locator('[data-model-brand="copilot"]').waitFor();
    if (width >= 1024) await page.locator("[data-work-panel]").getByRole("button", { name: "Close the work panel", exact: true }).click();
    else await page.keyboard.press("Escape");
    await runCard.waitFor({ state: "detached" });
    // Spec §4.1: in a crew the first bubble of a node's group carries a name line with a 16px face glyph; mine has none.
    const crewGlyph = page.locator("#m-crew-2 canvas[data-node-glyph]");
    assert.equal(await crewGlyph.count(), 1, "a crew message keeps its Node signature");
    assert.deepEqual(await crewGlyph.evaluate(el => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const data = el.getContext("2d").getImageData(0, 0, el.width, el.height).data;
      let painted = 0;
      for (let i = 3; i < data.length; i += 4) if (data[i] > 0) painted++;
      return { size: [el.offsetWidth, el.offsetHeight], sharp: el.width === Math.round(16 * dpr), painted: painted / (el.width * el.height) > .15 };
    }), { size: [16, 16], sharp: true, painted: true }, "the name line's face is a painted 16px glyph");
    assert.equal(await page.locator("#m-crew-2 .node-ink").first().textContent(), "Scout");
    assert.equal(await page.locator("#m-crew-1 [data-node-glyph]").count(), 0, "my own bubble has no face");
    assert.ok(await page.locator("header .room-avatar").count(), "a crew has a graph avatar");
    const crewDraft = page.getByRole("textbox", { name: "Message your crew", exact: true });
    const tagged = "@scout please ask @writer, not @unknown.\nKeep this draft exactly as typed.";
    await crewDraft.fill(tagged);
    assert.deepEqual(await page.locator(".mention-mirror [data-mention]").allTextContents(), ["@scout", "@writer"]);
    assert.equal(await crewDraft.inputValue(), tagged);
    assert.equal(await crewDraft.evaluate(el => el.selectionEnd), tagged.length, "native text selection is preserved");
    await crewDraft.fill("Ask @wri");
    await page.keyboard.press("Enter");
    assert.equal(await crewDraft.inputValue(), "Ask @writer ");
    assert.equal(await page.locator('.mention-mirror [data-mention="writer"]').textContent(), "@writer");
    if (shots) await page.screenshot({ path: `${shots}/mentions-${width}.png` });
    await crewDraft.fill("");
    if (width === 1440) {
      await emit("node.status", { roomId: "crew", nodeId: "scout", state: "thinking" });
      await emit("node.status", { roomId: "crew", nodeId: "builder", state: "thinking" });
      await page.locator('header .room-avatar[aria-label*="Scout working"]').waitFor();
      const builder = page.locator('header [data-graph-node="builder"]');
      const sameBuilder = await builder.elementHandle();
      const before = await builder.evaluate(el => getComputedStyle(el).transform);
      await page.locator('header .room-avatar[aria-label*="Builder working"]').waitFor({ timeout: 10000 });
      await page.waitForTimeout(150);
      const during = await builder.evaluate(el => getComputedStyle(el).transform);
      await page.waitForTimeout(600);
      const after = await builder.evaluate(el => getComputedStyle(el).transform);
      assert.ok(await sameBuilder.evaluate(el => el.isConnected), "handoffs keep the same keyed node portrait mounted");
      assert.ok(before !== during && during !== after, "the working node moves smoothly into focus instead of being replaced");
      await page.getByRole("button", { name: "Launch crew settings", exact: true }).focus();
      const focused = await page.locator("header .room-avatar").getAttribute("aria-label");
      await page.waitForTimeout(7300);
      assert.equal(await page.locator("header .room-avatar").getAttribute("aria-label"), focused, "graph rotation pauses on keyboard focus");
      await emit("node.status", { roomId: "crew", nodeId: "scout", state: "idle" });
      await emit("node.status", { roomId: "crew", nodeId: "builder", state: "idle" });
    }
    await page.getByRole("button", { name: "Launch crew", exact: true }).click();
    await page.getByRole("dialog", { name: "Crew settings", exact: true }).waitFor();
    await page.getByRole("dialog", { name: "Crew settings", exact: true }).getByRole("button", { name: "Close", exact: true }).last().click();
    await openChats();
    await chats().locator('[data-conversation="group"]').click();
    const groupText = page.getByRole("textbox", { name: "Message Design room", exact: true });
    await groupText.waitFor();
    // A room with other people: Ask my nodes keeps it to me and my nodes.
    await page.getByRole("radio", { name: "Ask my nodes", exact: true }).click();
    const privateText = page.getByRole("textbox", { name: "Ask your nodes privately", exact: true });
    await privateText.fill("A private unsent draft");
    await openChats();
    await chats().locator('[data-conversation="dm"]').click();
    await page.getByRole("textbox", { name: "Message Scout", exact: true }).waitFor();
    assert.equal(await page.locator("header").getByRole("button", { name: /^Scout's model:/ }).count(), 0, "a DM header shows no model");
    await page.getByRole("button", { name: "Scout", exact: true }).click();
    const details = page.getByRole("dialog", { name: "Node settings", exact: true });
    await details.locator('[data-settings-row="model"]').click();
    await details.getByRole("button", { name: /^Chat model:/ }).click();
    await page.getByRole("listbox", { name: "Chat model", exact: true }).waitFor();
    await searchFocus(page.getByRole("textbox", { name: "Find a model", exact: true }));
    assert.ok(await page.getByRole("listbox").locator('[data-model-brand="claude"]').count(), "the picker uses real model marks too");
    await page.keyboard.press("Escape");
    assert.equal(await details.isVisible(), true, "Escape closes the picker before the drawer");
    await details.getByRole("button", { name: "Close", exact: true }).click();
    state.boot.rooms.find(room => room.id === "group").members = state.boot.rooms.find(room => room.id === "group").members.filter(member => member.accountId !== "ben");
    await emit("node.room", { roomId: "group" });
    await openChats();
    await chats().locator('[data-conversation="group"]').click();
    await page.locator("header").getByRole("button", { name: "1 person · 1 node", exact: true }).waitFor();
    assert.equal(await privateText.inputValue(), "A private unsent draft");
    assert.equal(await page.getByRole("radio", { name: "Ask my nodes", exact: true }).getAttribute("aria-checked"), "true", "restored draft cannot become public");
    await fits();
    if (shots) await page.screenshot({ path: `${shots}/chat-${width}.png` });

    if (width >= 768) {
      const separator = page.getByRole("separator", { name: "Conversation sidebar width", exact: true });
      await separator.focus();
      await page.keyboard.press("Home");
      assert.equal(await separator.getAttribute("aria-valuenow"), "248");
      await page.keyboard.press("ArrowRight");
      assert.equal(await separator.getAttribute("aria-valuenow"), "264");
      await page.reload();
      assert.equal(await separator.getAttribute("aria-valuenow"), "264", "keyboard-resized width persists");
      if (width === 1440) {
        const box = await separator.boundingBox();
        await page.mouse.move(box.x + box.width / 2, box.y + 200);
        await page.mouse.down();
        await page.mouse.move(box.x + box.width / 2 + 96, box.y + 200, { steps: 8 });
        await page.mouse.up();
        assert.equal(await separator.getAttribute("aria-valuenow"), "360", "dragging persists once the pointer is released");
      }
      await page.getByRole("button", { name: "Collapse conversations", exact: true }).click();
      await page.reload();
      await page.locator('[data-sidebar-collapsed="true"]').waitFor();
      await page.getByRole("button", { name: "Expand conversations", exact: true }).click();
    } else {
      await page.setViewportSize({ width, height: 420 });
      await page.waitForFunction(() => document.querySelector('textarea[aria-label="Ask your nodes privately"]').getBoundingClientRect().bottom <= innerHeight);
      assert.ok((await privateText.boundingBox()).y + (await privateText.boundingBox()).height <= 420, "composer remains above keyboard-sized viewport");
      await openChats();
      assert.ok(await chats().locator(".chat-drawer").evaluate(el => el.scrollWidth <= el.clientWidth + 2), "short phone chat sheet stays in bounds");
      await page.setViewportSize({ width: 768, height: 844 });
      await page.getByRole("dialog", { name: "Chats", exact: true }).waitFor({ state: "hidden" });
      await page.setViewportSize({ width, height: 844 });
    }
    await page.goto(`${WEB}/n/scout`);
    const settings = page.getByRole("dialog", { name: "Node settings", exact: true });
    await settings.locator('[data-settings-row="profile"]').click();
    const appearance = settings.getByRole("group", { name: "Appearance", exact: true });
    const drawerBody = settings.locator("[data-drawer-body]");
    const drawerHeader = settings.locator("[data-drawer-header]");
    const handleField = settings.getByRole("textbox", { name: "Handle", exact: true });
    await handleField.focus();
    assert.equal(await handleField.evaluate(element => getComputedStyle(element).outlineStyle), "none", "handle focus is on its compound boundary, not the inner input");
    assert.equal(await handleField.evaluate(element => getComputedStyle(element).boxShadow), "none");
    let expectedDrawerWidth = 460;
    const headerTop = (await drawerHeader.boundingBox()).y;
    await drawerBody.evaluate(element => { element.scrollTop = 500; });
    assert.equal((await drawerHeader.boundingBox()).y, headerTop, "the settings header stays outside the scrolling content");
    // The redesigned drawer header is a 53px bar (components/ui.tsx Drawer): it starts at the panel's top edge, spans
    // the panel and the scrolling body starts exactly under it, so nothing scrolls into a gap above or below it.
    const [panelBox, headerBox, bodyBox] = [await settings.locator("[data-drawer-panel]").boundingBox(), await drawerHeader.boundingBox(), await drawerBody.boundingBox()];
    assert.ok(Math.abs(headerBox.y - panelBox.y) <= 1 && panelBox.width - headerBox.width <= 2 && Math.abs(bodyBox.y - (headerBox.y + headerBox.height)) <= 1 && headerBox.height >= 44, "the header covers the top edge without a gap");
    assert.ok(!await drawerHeader.evaluate(element => getComputedStyle(element).backgroundColor.includes("rgba")), "the header is opaque");
    if (width >= 768) {
      const handle = settings.getByRole("separator", { name: "Settings panel width", exact: true });
      await handle.focus();
      await page.keyboard.press("ArrowLeft");
      assert.equal(await handle.getAttribute("aria-valuenow"), "476");
      expectedDrawerWidth = 476;
      if (width === 1440) {
        const edge = await handle.boundingBox();
        await page.mouse.move(edge.x + edge.width / 2, edge.y + 160);
        await page.mouse.down();
        await page.mouse.move(edge.x + edge.width / 2 - 60, edge.y + 160, { steps: 6 });
        await page.mouse.up();
        expectedDrawerWidth = 536;
        assert.equal(await handle.getAttribute("aria-valuenow"), String(expectedDrawerWidth), "the settings drawer resizes by dragging");
      }
    }
    // The picker's live preview (AppearancePicker): shape and eyes are its data-* state, the colour is in its paint.
    const preview = appearance.locator("[data-appearance-picker] > [aria-hidden] [data-node-avatar]");
    const gold = await assertFace(preview, { shape: "orb", eyes: "dot" }, "the saved look in the preview");
    assert.ok(gold.rgb[0] > gold.rgb[2] + 40, "the preview paints the saved gold");
    await appearance.getByRole("button", { name: "hex", exact: true }).click();
    await appearance.getByRole("button", { name: "sleepy eyes", exact: true }).click();
    await appearance.getByRole("button", { name: "Lavender", exact: true }).click();
    await page.waitForFunction(() => document.querySelector("[data-appearance-picker] > [aria-hidden] [data-node-avatar]")?.dataset.nodeEyes === "sleepy");
    const lavender = await assertFace(preview, { shape: "hex", eyes: "sleepy" }, "the chosen look in the preview");
    assert.ok(lavender.rgb[2] > lavender.rgb[0] && lavender.rgb[2] > lavender.rgb[1], "the preview paints the chosen lavender");
    await settings.getByRole("button", { name: "Save", exact: true }).click();
    await page.getByText("Saved.", { exact: true }).waitFor();
    assert.deepEqual(state.boot.nodes[0].avatar, { shape: "hex", eyes: "sleepy", color: "#B39DDB" });
    await page.reload();
    await page.getByRole("button", { name: "Scout's settings", exact: true }).click();
    await settings.locator('[data-settings-row="profile"]').click();
    await appearance.waitFor();
    if (width >= 768) assert.equal(await settings.getByRole("separator", { name: "Settings panel width", exact: true }).getAttribute("aria-valuenow"), String(expectedDrawerWidth), "drawer width persists");
    assert.equal(await appearance.getByRole("button", { name: "hex", exact: true }).getAttribute("aria-pressed"), "true");
    assert.equal(await appearance.getByRole("button", { name: "sleepy eyes", exact: true }).getAttribute("aria-pressed"), "true");
    await reactions();
    await settings.getByRole("button", { name: "Back from Profile", exact: true }).click();
    if (width === 1440) {
      const hello = settings.getByRole("button", { name: "Say hello to Scout", exact: true });
      await assertFace(hello.locator("[data-node-avatar]"), { shape: "hex", eyes: "sleepy", size: 72 }, "the open profile's face");
      // Back to the list mounts the profile's face again: it greets once, then waits for a press.
      await page.waitForFunction(() => window.__faceReactions.some(row => row.companion === "profile" && row.expression === "hello"), null, { timeout: 3000 });
      await page.waitForFunction(() => !document.querySelector(".node-companion-profile")?.dataset.expression, null, { timeout: 2000 });
      await reactions();
      await hello.click();
      assert.equal(await hello.getAttribute("data-expression"), "delight", "a click gets a small response");
      assert.deepEqual(await reactions(), [{ expression: "delight", shape: "hex", zone: null, face: true, companion: "profile" }], "the click plays on the profile's own face");
      await page.waitForFunction(() => !document.querySelector(".node-companion-profile")?.dataset.expression, null, { timeout: 2000 });
    }
    await settings.getByRole("button", { name: "Close", exact: true }).click();
    if (width === 1440) {
      await page.goto(`${WEB}/r/dm`);
      await page.getByRole("textbox", { name: "Message Scout", exact: true }).waitFor();
      // A DM's bubbles carry no face now (spec §4.1): the face a press reacts on is the working line's (§4.3, face 28).
      const live = page.locator('.chat-timeline [data-live-row="thinking"]');
      const actor = live.getByRole("button", { name: "Say hello to Scout", exact: true });
      const workFace = actor.locator("[data-node-avatar]");
      const listFace = chats().locator('[data-conversation="dm"] [data-node-avatar]');
      const headerFace = page.locator("header [data-node-avatar]");
      const busyFaces = () => page.locator("[data-node-avatar]").evaluateAll(faces => faces.filter(face => ["thinking", "working"].includes(face.dataset.nodeState)).map(face => `${face.closest("[data-conversation]")?.dataset.conversation ?? "chat"}:${face.dataset.workZone}:${face.dataset.nodeState}`).sort());
      // The working cue (lib/working-motion.ts): every `step` ms, which working faces moved in that step and the next. A face
      // that stops paints one still frame and nothing after, so a handoff never counts two at once; one per step is the rule.
      const workCue = (ms, step = 200) => page.locator("[data-node-avatar]").evaluateAll(async (faces, [ms, step]) => {
        const busy = faces.filter(face => ["thinking", "working"].includes(face.dataset.nodeState));
        const names = busy.map(face => `${face.closest("[data-conversation]")?.dataset.conversation ?? "line"}:${face.dataset.workZone}`);
        const shot = () => busy.map(face => face.querySelector(":scope > canvas").toDataURL());
        const changed = [];
        let last = shot();
        for (let at = 0; at < ms; at += step) {
          await new Promise(resolve => setTimeout(resolve, step));
          const now = shot();
          changed.push(now.map((url, index) => url !== last[index]));
          last = now;
        }
        return changed.slice(0, -1).map((row, at) => names.filter((_, index) => row[index] && changed[at + 1][index]));
      }, [ms, step]);
      const oneAtATime = (cue, what) => assert.ok(cue.length > 3 && cue.every(moving => moving.length === 1), `${what}: only one working face moves at a time (${JSON.stringify(cue)})`);
      const noCosmeticWrites = writes.length;
      for (const shape of ["orb", "square", "spark", "hex", "leaf", "compass", "pebble", "bloom", "gumdrop"]) {
        state.boot.nodes[0].avatar = { shape, color: "#B39DDB", eyes: "dot" };
        await emit("node.room", { roomId: "dm" });
        await page.waitForFunction(shape => document.querySelector("header [data-node-avatar]")?.dataset.nodeShape === shape, shape);
        await emit("node.status", { roomId: "dm", nodeId: "scout", state: "thinking" });
        await workFace.waitFor();
        await page.waitForFunction(() => document.querySelector('.chat-timeline [data-live-row] [data-node-avatar]')?.dataset.nodeState === "working");
        // Scout works: its chat list rows think (its DM, and the crew and room it leads), the working line works.
        assert.deepEqual(await busyFaces(), ["chat:chat:working", "crew:sidebar:thinking", "dm:sidebar:thinking", "group:sidebar:thinking"], "only the sidebar and the chat show the work");
        await assertFace(headerFace, { shape, state: "idle" }, "the top bar stays still while working");
        await assertFace(workFace, { shape, state: "working", zone: "chat", size: 28 }, `${shape} in the working line`);
        await assertFace(listFace, { shape, state: "thinking", zone: "sidebar" }, `${shape} in the chat list`);
        // apps/node-web/DESIGN.md › Node faces: only one working face moves at a time; the one the cue is on visibly moves.
        await page.waitForTimeout(300);
        oneAtATime(await workCue(1400), `${shape} has visible working movement`);
        if (shots) await page.screenshot({ path: `${shots}/working-${shape}.png` });
        // A press plays on the canvas (the face's own node-react), never by moving or spinning the face itself.
        const box = await workFace.boundingBox();
        await reactions();
        await actor.click();
        assert.equal(await actor.getAttribute("data-expression"), "delight", `${shape} reacts when pressed`);
        assert.deepEqual((await reactions()).filter(row => row.companion === "message"), [{ expression: "delight", shape, zone: "chat", face: true, companion: "message" }], `${shape} plays the press on its own face`);
        await page.waitForTimeout(220);
        assert.deepEqual(await workFace.boundingBox(), box, `${shape} keeps its place while it reacts`);
        assert.deepEqual(await actor.evaluate(button => [getComputedStyle(button).transform, getComputedStyle(button.querySelector("[data-node-avatar]")).transform]), ["none", "none"], `${shape} reacts without spinning`);
        if (shots) await page.screenshot({ path: `${shots}/happy-${shape}.png` });
        await page.waitForFunction(() => !document.querySelector('.chat-timeline [data-live-row] .node-companion')?.dataset.expression, null, { timeout: 1500 });
        assert.equal(await workFace.getAttribute("data-node-shape"), shape, "the face returns to its saved shape");
        await emit("node.status", { roomId: "dm", nodeId: "scout", state: "idle" });
        await live.waitFor({ state: "detached" });
      }
      // Each press plays the next expression in turn (CLICK_EXPRESSIONS), replacing the one before.
      await emit("node.status", { roomId: "dm", nodeId: "scout", state: "thinking" });
      await workFace.waitFor();
      await reactions();
      for (const expression of ["delight", "twinkle", "wink", "double-blink"]) {
        await actor.click();
        assert.equal(await actor.getAttribute("data-expression"), expression);
      }
      assert.deepEqual((await reactions()).filter(row => row.companion === "message").map(row => row.expression), ["delight", "twinkle", "wink", "double-blink"], "each press plays on the face");
      assert.deepEqual(writes.slice(noCosmeticWrites), [], "working and click expressions never call a mutation");
      // docs/05 › Working motion: with working faces in both places, the cue alternates between the chat list and the chat
      // after 4.5–7.5 s. 9.6 s always holds a handoff, and every step still has exactly one moving face.
      await page.waitForFunction(() => !document.querySelector('.chat-timeline [data-live-row] .node-companion')?.dataset.expression, null, { timeout: 1500 });
      await page.waitForTimeout(800);
      const cue = await workCue(9600);
      oneAtATime(cue, "the cue over 9.6 s");
      const places = cue.map(moving => moving[0].split(":")[1]);
      assert.ok(places.includes("sidebar") && places.includes("chat"), `the working cue alternates between the chat list and the chat (${places.join(" ")})`);
      // A working face off the cue is still, yet a press still plays on it, and it is still again once the press ends.
      // 14 steps of 150 ms, the press at step 4; a list face moving through every step means the cue stayed in the list.
      // A handoff can only touch the first or last step (the settle frame), so the checks leave both edges out.
      let pressed = null;
      for (let tries = 0; tries < 10 && !pressed?.cueInList; tries++) pressed = await page.evaluate(async () => {
        const faces = [...document.querySelectorAll("[data-node-avatar]")].filter(face => ["thinking", "working"].includes(face.dataset.nodeState));
        const line = document.querySelector('.chat-timeline [data-live-row] [data-node-avatar]');
        const shot = () => faces.map(face => face.querySelector(":scope > canvas").toDataURL());
        const steps = [];
        let last = shot();
        for (let at = 0; at < 14; at++) {
          if (at === 4) line.closest("button").click();
          await new Promise(resolve => setTimeout(resolve, 150));
          const now = shot();
          steps.push(now.map((url, index) => url !== last[index]));
          last = now;
        }
        return { line: steps.map(step => step[faces.indexOf(line)]), cueInList: faces.some((face, index) => face !== line && steps.every(step => step[index])) };
      });
      assert.ok(pressed?.cueInList, "the cue stayed in the chat list for a whole press");
      assert.deepEqual([pressed.line.slice(1, 4), pressed.line.slice(5, 7), pressed.line.slice(11, 13)], [[false, false, false], [true, true], [false, false]], `a still working face plays a press, then is still again (${pressed.line.map(Number).join("")})`);
      // The working line has no second moving mark (spec §4.3); the list's "Working…" keeps Ensemble's still knot.
      assert.equal(await page.locator(".agent-activity-mark [data-live]").count(), 0, "no activity mark moves beside the working face");
      assert.equal(await chats().locator('[data-conversation="dm"] .agent-activity-mark svg[data-rest]').count(), 1, "the list row keeps its still mark");
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.waitForTimeout(100);
      assert.deepEqual([await repaints(listFace, 300), await repaints(workFace, 300), await repaints(headerFace, 300)], [false, false, false], "system reduced motion stills every face");
      await reactions();
      await actor.click();
      assert.equal(await actor.getAttribute("data-expression"), null, "a press plays nothing under reduced motion");
      assert.deepEqual(await reactions(), [], "no expression reaches the face under reduced motion");
      await page.emulateMedia({ reducedMotion: "no-preference" });
      await page.waitForFunction(() => document.querySelector('.chat-timeline [data-live-row] [data-node-avatar]')?.dataset.nodeState === "working");
      await page.waitForTimeout(300);
      oneAtATime(await workCue(1400), "a working face moves again once motion is allowed");
      await emit("node.status", { roomId: "dm", nodeId: "scout", state: "idle" });
      await live.waitFor({ state: "detached" });
      await page.waitForTimeout(1200);
      await page.getByRole("button", { name: "Scout", exact: true }).click();
      // Thinking is one of the nine settings rows (fcfc528); its section holds the choice.
      await settings.locator('[data-settings-row="thinking"]').click();
      const thinking = settings.getByRole("radiogroup", { name: "Thinking", exact: true });
      await thinking.getByRole("radio", { name: "Medium", exact: true }).click();
      const note = page.locator(".node-toast").filter({ hasText: "Thinking saved." });
      await note.waitFor();
      await page.waitForTimeout(650);
      await note.hover();
      await note.locator(".toast-drain").evaluate(el => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const bar = await note.locator(".toast-drain").evaluate(el => getComputedStyle(el).transform);
      await page.waitForTimeout(3300);
      assert.ok(await note.isVisible(), "hover pauses the three-second notification timer");
      assert.equal(await note.locator(".toast-drain").evaluate(el => getComputedStyle(el).transform), bar, "the countdown bar pauses with its timer");
      if (shots) await page.screenshot({ path: `${shots}/notification-paused.png` });
      await page.mouse.move(10, 10);
      await note.waitFor({ state: "detached", timeout: 4500 });
      await thinking.getByRole("radio", { name: "High", exact: true }).click();
      await note.waitFor();
      assert.equal(await note.getByRole("button", { name: /notification timer/ }).count(), 0, "notifications have no pause button");
      await page.mouse.move(10, 10);
      await note.waitFor({ state: "detached", timeout: 4500 });
      await settings.getByRole("button", { name: "Close", exact: true }).click();
    }
    await openChats();
    assert.equal(await chats().getByRole("link", { name: "Routines", exact: true }).count(), 0, "workspace links stay out of the chat list");
    await chats().getByRole("button", { name: "Workspace menu", exact: true }).click();
    assert.equal(await chats().getByRole("link", { name: "Activity", exact: true }).count(), 0, "Activity is removed from navigation");
    assert.equal(await chats().getByRole("combobox", { name: "Sidebar width", exact: true }).count(), 0, "resizing has no menu setting");
    await chats().getByRole("link", { name: "Appearance", exact: true }).click();
    const preferences = page.getByRole("region", { name: "Appearance", exact: true });
    await preferences.waitFor();
    const beforeAppearance = writes.length;
    await preferences.getByRole("button", { name: "Light", exact: true }).click();
    await page.waitForFunction(() => document.documentElement.dataset.theme === "light");
    await preferences.getByRole("button", { name: "Graphite", exact: true }).click();
    await preferences.getByRole("button", { name: "Tide", exact: true }).click();
    await preferences.getByRole("button", { name: "Constellation", exact: true }).click();
    await preferences.getByRole("switch", { name: "Quiet mode", exact: true }).click();
    if (shots) await page.screenshot({ path: `${shots}/appearance-${width}.png` });
    await page.reload();
    await preferences.waitFor();
    assert.deepEqual(await page.evaluate(() => {
      const { mode, theme, palette, accent, doodle, motion } = document.documentElement.dataset;
      return { mode, theme, palette, accent, doodle, motion };
    }), { mode: "light", theme: "light", palette: "graphite", accent: "tide", doodle: "constellation", motion: "off" });
    await preferences.getByRole("button", { name: "Dark", exact: true }).click();
    await page.waitForFunction(() => document.documentElement.dataset.theme === "dark");
    if (width === 1440) {
      const otherTab = await context.newPage();
      await otherTab.goto(`${WEB}/health`);
      await otherTab.evaluate(() => {
        const key = "node.appearance.v1";
        const saved = JSON.parse(localStorage.getItem(key));
        localStorage.setItem(key, JSON.stringify({ ...saved, mode: "light" }));
      });
      await page.waitForFunction(() => document.documentElement.dataset.theme === "light");
      await otherTab.close();
      await preferences.getByRole("button", { name: "System", exact: true }).click();
      await page.emulateMedia({ colorScheme: "light" });
      await page.waitForFunction(() => document.documentElement.dataset.theme === "light");
      await page.emulateMedia({ colorScheme: "dark" });
      await page.waitForFunction(() => document.documentElement.dataset.theme === "dark");
    }
    await fits();
    assert.deepEqual(writes.slice(beforeAppearance), [], "appearance does not write to the API");
    await page.goto(`${WEB}/r/dm`);
    await page.getByRole("textbox", { name: "Message Scout", exact: true }).waitFor();
    assert.ok((await page.locator(".chat-wallpaper").evaluate(el => getComputedStyle(el, "::before").maskImage)).includes("constellation.svg"), "the chosen doodle paints the conversation");
    // Quiet mode (Motion off): faces are painted once and stay still; they greet nobody and do not react to typing.
    const quietHeader = page.locator("header [data-node-avatar]");
    await assertFace(quietHeader, { state: "idle" }, "the header's face in quiet mode");
    assert.equal(await repaints(quietHeader, 300), false, "quiet mode keeps expressions still");
    assert.equal(await page.locator("header .node-companion").getAttribute("data-expression"), null, "quiet mode plays no greeting");
    await page.getByRole("textbox", { name: "Message Scout", exact: true }).fill("A quiet draft");
    assert.equal(await page.getByRole("textbox", { name: "Message Scout", exact: true }).evaluate(el => getComputedStyle(el).outlineStyle), "none", "the composer owns the focus outline, not an inner square");
    // Since the redesign (e4eacb6) the rounded composer shows focus as its own 1px outer ring (box-shadow), not an outline.
    const composerShadow = () => page.locator(".chat-composer").evaluate(async el => { await new Promise(resolve => setTimeout(resolve, 220)); return getComputedStyle(el).boxShadow; });
    const focusedRing = await composerShadow();
    assert.equal(await repaints(quietHeader, 300), false, "quiet mode also disables typing reactions");
    await page.getByRole("textbox", { name: "Message Scout", exact: true }).evaluate(el => el.blur());
    const restingRing = await composerShadow();
    assert.ok(focusedRing !== restingRing && /0px 0px 0px 1px/.test(focusedRing) && !/inset/.test(focusedRing), `keyboard focus stays clearly visible on the rounded composer (${focusedRing} / ${restingRing})`);
    await emit("node.status", { roomId: "dm", nodeId: "scout", state: "thinking" });
    const quietWork = page.locator('.chat-timeline [data-live-row="thinking"] [data-node-avatar]');
    await quietWork.waitFor();
    await assertFace(quietWork, { zone: "chat", size: 28 }, "the working line's face in quiet mode");
    assert.deepEqual([await repaints(quietWork, 300), await repaints(quietHeader, 300)], [false, false], "quiet mode does not animate working nodes");
    await emit("node.status", { roomId: "dm", nodeId: "scout", state: "idle" });
    await quietWork.waitFor({ state: "detached" });
    if (shots) await page.screenshot({ path: `${shots}/quiet-chat-${width}.png` });
    await fits();
    await page.goto(`${WEB}/connections`);
    await searchFocus(page.getByRole("textbox", { name: "Find an app", exact: true }));
    await page.goto(`${WEB}/activity`);
    await page.waitForURL("**/chat");
    await page.getByRole("heading", { name: "What are we working on?", exact: true }).waitFor();
    const homeBox = page.getByRole("textbox", { name: /^Ask (Scout|Writer|Builder)$/ });
    await page.getByRole("button", { name: "Explore an idea", exact: true }).click();
    assert.equal(await homeBox.inputValue(), "I'd like to explore an idea: ");
    assert.equal(await homeBox.evaluate(element => element === document.activeElement), true, "starter prepares a draft without sending");
    await fits();
    for (const mode of ["dark", "light"]) {
      await page.evaluate(mode => { document.documentElement.dataset.theme = mode; }, mode);
      await page.waitForTimeout(250);
      if (shots) await page.screenshot({ path: `${shots}/home-${mode}-${width}.png` });
    }
    assert.deepEqual(errors, [], "no client errors");
    assert.deepEqual(unexpected, [], "only the intended API reads/writes");
    assert.ok(watches.includes("/api/node/rooms/dm/watch"), "the open chat reports its presence");
    console.log(`Node chat UX: ${width}px passed`);
    await context.close();
  }
} finally { await browser.close(); }
