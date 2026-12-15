/**
 * Node inside Ensemble's Nodes tab (contract v1, lib/embed.ts). A tiny stub Hub on a local port frames
 * the local Node dev server, plays the host's side of the bridge and records what Node tells it. Never
 * points at a hosted account or calls a model.
 *
 * Start the dev server with NEXT_PUBLIC_ENSEMBLE_APP set to the stub host's origin (NODE_EMBED_HOST,
 * default http://localhost:3391) and NEXT_PUBLIC_ENSEMBLE_API to the mock API's (NODE_EMBED_API, default
 * http://localhost:3399), then run this with NODE_WEB, CHROME_PATH and, when Playwright is supplied
 * externally, PLAYWRIGHT_MODULE. NODE_EMBED_SHOTS saves screenshots outside the repository.
 */
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { createServer } from "node:http";
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? "playwright-core");
const WEB = process.env.NODE_WEB ?? "http://localhost:3393";
const HOST = process.env.NODE_EMBED_HOST ?? "http://localhost:3391";
// Any other origin: Node's frame-ancestors must refuse it (not the host, not Ensemble's dev server on :3000).
const STRANGER = process.env.NODE_EMBED_STRANGER ?? "http://localhost:3389";
// The API origin the dev server was built with (NEXT_PUBLIC_ENSEMBLE_API): the mock API listens there.
const API = process.env.NODE_EMBED_API ?? "http://localhost:3399";
for (const url of [WEB, HOST, STRANGER, API]) assert.ok(["localhost", "127.0.0.1"].includes(new URL(url).hostname), "Use isolated local servers.");
assert.notEqual(new URL(STRANGER).port, "3000");
const shots = process.env.NODE_EMBED_SHOTS;
if (shots) mkdirSync(shots, { recursive: true });
const stamp = value => new Date(Date.UTC(2026, 11, 2, 12, value)).toISOString();

/**
 * The stub Hub: a rail like the Hub's folded sidebar, and Node's frame beside it at `<path>?embed=ensemble&theme=<mode>`.
 * `?path=` and `?mode=` pick its start; `?delay=` holds back `init` (ms) to show the first paint needs no `init`.
 */
function hostPage(origin) {
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Stub Hub</title>
<style>html,body{margin:0;height:100%}body{display:flex;font-family:system-ui;background:var(--bg)}body[data-mode=dark]{--bg:#141414;--rail:#1b1b1b;--dot:#2d2d2d}body[data-mode=light]{--bg:#fff;--rail:#fafafa;--dot:#e5e5e5}
nav{width:56px;flex:none;background:var(--rail);box-shadow:1px 0 0 var(--dot);display:flex;flex-direction:column;align-items:center;gap:14px;padding-top:14px}nav span{width:28px;height:28px;border-radius:8px;background:var(--dot)}
iframe{flex:1;border:0;min-width:0;height:100%;display:block}@media (max-width:640px){nav{display:none}}</style></head>
<body><nav aria-label="Stub Hub"><span></span><span></span><span></span><span></span></nav><iframe id="node" title="Ensemble Node"></iframe>
<script>
const params = new URLSearchParams(location.search);
const NODE = ${JSON.stringify(WEB)};
window.__guest = [];
window.__mode = params.get("mode") === "light" ? "light" : "dark";
document.body.dataset.mode = window.__mode;
const frame = document.getElementById("node");
frame.src = NODE + (params.get("path") || "/chat") + "?embed=ensemble&theme=" + window.__mode;
window.__initSent = 0;
const delay = Number(params.get("delay") || 0);
addEventListener("message", event => {
  if (event.origin !== NODE || event.source !== frame.contentWindow) return;
  const message = event.data;
  if (!message || message.source !== "ensemble-node" || message.v !== 1) return;
  window.__guest.push(message);
  if (message.type === "hello") setTimeout(() => {
    window.__initSent += 1;
    frame.contentWindow.postMessage({ source: "ensemble-hub", v: 1, type: "init", mode: window.__mode }, NODE);
  }, delay);
});
window.hub = (type, payload) => {
  if (type === "theme") document.body.dataset.mode = window.__mode = payload.mode;
  frame.contentWindow.postMessage({ source: "ensemble-hub", v: 1, type, ...payload }, NODE);
};
</script></body></html>`;
}

const servers = [];
for (const origin of [HOST, STRANGER]) {
  const server = createServer((request, response) => {
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    response.end(hostPage(origin));
  });
  await new Promise(resolve => server.listen(Number(new URL(origin).port), "localhost", resolve));
  servers.push(server);
}

function fixture() {
  const avatar = (color, shape = "orb") => ({ shape, color, eyes: "dot" });
  const nodes = [
    { id: "scout", slug: "scout", name: "Scout", role: "Research", avatar: avatar("#D7B56F") },
    { id: "builder", slug: "builder", name: "Builder", role: "Code", avatar: avatar("#7FB3D5", "square") },
  ].map(node => ({ ...node, ownerId: "me", model: "gpt-5-mini", provider: "ensemble", status: "active", charter: "", autonomy: { permissionMode: "ask" }, runProfileId: null, templateId: null, createdAt: stamp(0) }));
  const person = { id: "person", kind: "person", handle: "mira", accountId: "me", name: "Mira", role: "owner", responsibility: null, me: true };
  const member = node => ({ id: node.id, kind: "node", handle: node.slug, accountId: "me", lead: true, representative: true, node });
  const room = (id, title, kind, members, at) => ({ id, title, kind, members: [person, ...members], createdBy: "me", lastSeq: 0, lastMessageAt: stamp(at), pinned: [], invites: [], leadNodeIds: [nodes[0].id], readSeq: 0, unread: 0 });
  const rooms = [room("dm", "Scout", "dm", [member(nodes[0])], 3), room("crew", "Launch crew", "crew", nodes.map(member), 2)];
  const message = (roomId, seq, body, extra = {}) => ({ id: `${roomId}-${seq}`, roomId, seq, body, kind: "text", authorKind: "node", authorAccountId: "me", authorNodeId: "scout", data: {}, private: false, mentions: [], rootMessageId: null, clientId: null, createdAt: stamp(seq), ...extra });
  const messages = {
    dm: [
      message("dm", 1, "Here is the brief for the launch.", { authorKind: "human", authorNodeId: null, data: { files: [{ id: "f-brief", name: "brief.pdf", kind: "pdf", size: 240_000 }] } }),
      message("dm", 2, "I read it. The first step is [Draft brief](/tasks/brief); the review notes are at [Review](https://example.com/review)."),
    ],
    crew: [message("crew", 1, "Builder is on the landing page.")],
  };
  for (const row of rooms) {
    row.lastSeq = messages[row.id].length;
    row.readSeq = row.lastSeq;
    row.last = messages[row.id].at(-1);
  }
  rooms[1].unread = 1;
  rooms[1].readSeq -= 1;
  const boot = { me: { id: "me", name: "Mira Chen", email: "mira@fieldnote.example", verified: true }, nodes, rooms, computers: [], credits: { used: 1200, limit: 20000 }, invites: [], templates: { nodes: [], crews: [] },
    limits: { roomPeople: 10, nodesPerPerson: 3, crewNodes: 24, pins: 25, reactions: ["👍"], declineBlockDays: 30 },
    models: { default: "gpt-5-mini", options: [{ provider: "ensemble", model: "gpt-5-mini", label: "GPT-5 mini", default: true, group: "included" }] } };
  // Node is live in one place: the first window to ask holds it until another takes it with Use here.
  return { boot, messages, places: { holder: null }, signedOut: false, placeCalls: [], reads: [], released: [], watches: [] };
}

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, headless: true, args: ["--no-sandbox"] });
const failures = [];
try {
  const state = fixture();
  const unexpected = [];
  // The mock API, answered from Node's API origin by a real local server rather than Playwright routes: once a route is set,
  // Playwright holds every request, and one a page sends as it goes away (the release on pagehide) would never leave.
  const answer = ({ method, path, headers, body }) => {
    if (state.signedOut) return [401, { error: "Sign in to Ensemble first." }];
    if (path === "/api/auth/me") return [200, { user: state.boot.me }];
    if (path === "/api/auth/places" || path === "/api/auth/places/continue") {
      state.placeCalls.push({ id: body.id, replace: body.replace ?? null });
      if (path.endsWith("/continue") || !state.places.holder || state.places.holder === body.id) {
        state.places.holder = body.id;
        return [200, { allowed: true, places: [] }];
      }
      return [200, { allowed: false, code: "PLACE_LIMIT", places: [{ windowId: state.places.holder, surface: "node", label: "Chrome on Mac", lastSeen: stamp(5) }] }];
    }
    if (path === "/api/auth/places/release") {
      state.released.push(body.id);
      if (state.places.holder === body.id) state.places.holder = null;
      return [204, null];
    }
    // Room presence (`POST /api/node/rooms/:id/watch {open, client}`), recorded with the place it carried before that
    // check and the window's client id, which tells the windows apart (a close carries no place).
    const watch = /^\/api\/node\/rooms\/([^/]+)\/watch$/.exec(path);
    if (watch && method === "POST") state.watches.push({ room: watch[1], open: body.open === true, place: headers["x-ensemble-place"] ?? null, client: body.client ?? null });
    // Every other Node request is checked against the one live place, as Ensemble's API does.
    const place = headers["x-ensemble-place"];
    if (place && place !== state.places.holder) return [409, { error: "Choose an open place to continue here.", code: "PLACE_REPLACED", places: [] }];
    if (path === "/api/node/bootstrap") return [200, state.boot];
    if (path === "/api/node/activity") return [200, { approvals: [], runs: [], turns: [], computers: [], credits: null }];
    // Agents' questions for Needs me and the chat's asks: none apart from the card's own (it waits on the owner: "Ask permissions").
    if (path === "/api/decisions") return [200, { decisions: [] }];
    if (path === "/api/node/evidence") return [200, { evidence: [] }];
    if (path === "/api/devices") return [200, { devices: [] }];
    if (path === "/api/settings") return [200, { settings: { runProfiles: [], defaultRunProfileId: null, node: { askBeforeBrowsing: false, needsInEnsemble: true } }, connectors: [] }];
    if (path === "/api/documents") return [200, { files: [], usage: { maxFileBytes: 25_000_000 } }];
    if (path === "/api/node/routines") return [200, { routines: [] }];
    const read = /^\/api\/node\/rooms\/([^/]+)\/read$/.exec(path);
    if (read) { state.reads.push({ room: read[1], seq: body.seq }); return [200, {}]; }
    if (watch && method === "POST") return [200, { watching: body.open === true }];
    const one = /^\/api\/node\/messages\/([^/]+)$/.exec(path);
    if (one && method === "GET") {
      const found = Object.values(state.messages).flat().find(row => row.id === one[1]);
      return found ? [200, { message: found }] : [404, { error: "That message is not available." }];
    }
    if (/^\/api\/node\/rooms\/[^/]+\/requests$/.test(path)) return [200, { requests: [] }];
    const messages = /^\/api\/node\/rooms\/([^/]+)\/messages$/.exec(path);
    if (messages && method === "GET") return [200, { messages: state.messages[messages[1]] ?? [] }];
    unexpected.push(path);
    return [404, { error: `Unmocked API: ${path}` }];
  };
  const api = createServer((request, response) => {
    const cors = { "access-control-allow-origin": WEB, "access-control-allow-credentials": "true", vary: "Origin" };
    let raw = "";
    request.on("data", chunk => { raw += chunk; });
    request.on("end", () => {
      if (request.method === "OPTIONS") {
        response.writeHead(204, { ...cors, "access-control-allow-methods": "GET, POST, PATCH, DELETE", "access-control-allow-headers": "content-type, accept, x-ensemble-place, x-ensemble-place-account, x-ensemble-place-surface" }).end();
        return;
      }
      let body = {};
      try { body = raw ? JSON.parse(raw) : {}; } catch { body = {}; }
      const [status, data] = answer({ method: request.method, path: new URL(request.url, API).pathname, headers: request.headers, body });
      if (data === null) response.writeHead(status, cors).end();
      else response.writeHead(status, { ...cors, "content-type": "application/json" }).end(JSON.stringify(data));
    });
  });
  await new Promise(resolve => api.listen(Number(new URL(API).port), "localhost", resolve));
  servers.push(api);
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, colorScheme: "light", reducedMotion: "reduce" });
  await context.addInitScript(() => {
    window.__nodeEvents = [];
    window.EventSource = class extends EventTarget {
      constructor() { super(); window.__nodeEvents.push(this); setTimeout(() => this.onopen?.(new Event("open")), 0); }
      close() { window.__nodeEvents = window.__nodeEvents.filter(item => item !== this); }
    };
  });

  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  const node = () => page.frameLocator("#node");
  const guest = () => page.evaluate(() => window.__guest);
  const waitFor = async (predicate, what) => {
    await page.waitForFunction(predicate, null, { timeout: 15_000 }).catch(async () => {
      throw new Error(`${what}: Node said ${JSON.stringify(await guest())}`);
    });
  };
  const lastOfType = async type => (await guest()).filter(message => message.type === type).at(-1);
  // After colour transitions and the menu's entrance settle.
  const shot = async name => { if (shots) { await page.waitForTimeout(400); await page.screenshot({ path: `${shots}/${name}.png` }); } };

  const frameOf = target => target.frames().find(frame => frame.parentFrame());
  // A window going away (a navigation, a close) releases its place on pagehide, within a moment.
  const freedWithin = async (id, ms) => {
    for (let waited = 0; waited < ms && state.places.holder === id; waited += 100) await page.waitForTimeout(100);
    return state.places.holder !== id;
  };
  const closeWindow = async target => {
    const id = state.places.holder;
    await target.goto("about:blank");
    assert.ok(await freedWithin(id, 3000), "the place is released when its window goes away");
    await target.close();
  };
  // Room presence as "dm:open", "crew:close", from a point on (`state.watches.length` before a step).
  const watchesSince = mark => state.watches.slice(mark).map(row => `${row.room}:${row.open ? "open" : "close"}`);
  const watchedSince = async (mark, wanted, what) => {
    for (let wait = 0; wait < 80 && !wanted.every(item => watchesSince(mark).includes(item)); wait += 1) await page.waitForTimeout(100);
    assert.ok(wanted.every(item => watchesSince(mark).includes(item)), `${what}: ${JSON.stringify(watchesSince(mark))}`);
  };
  const emit = async (type, data) => frameOf(page).evaluate(({ type, data }) => { for (const source of window.__nodeEvents) source.dispatchEvent(new MessageEvent(type, { data: JSON.stringify(data) })); }, { type, data });

  // The first paint already has the Hub's mode from the address (`theme=dark`, the device prefers light), before `init`.
  await page.goto(`${HOST}/?path=/r/dm&mode=dark&delay=2500`);
  await node().getByRole("textbox", { name: "Message Scout", exact: true }).waitFor();
  assert.equal(await page.evaluate(() => window.__initSent), 0, "init has not come yet");
  assert.equal(await node().locator("html").getAttribute("data-theme"), "dark", "no flash of the device's light mode");
  assert.equal(await frameOf(page).evaluate(() => location.search), "", "the frame's address loses embed and theme");
  // The handshake: hello with where Node is, init from the Hub, then where Node is again.
  await waitFor(() => window.__guest.some(message => message.type === "navigated"), "navigated after init");
  const said = await guest();
  assert.deepEqual(said[0], { source: "ensemble-node", v: 1, type: "hello", path: "/r/dm" }, "hello names Node's path without the embed flag");
  assert.equal(said.findIndex(message => message.type === "navigated") > said.findIndex(message => message.type === "hello"), true);
  await waitFor(() => window.__guest.some(message => message.type === "navigated" && message.title === "Scout"), "the chat's title");
  await waitFor(() => window.__guest.some(message => message.type === "attention"), "attention");
  assert.deepEqual(await lastOfType("attention"), { source: "ensemble-node", v: 1, type: "attention", needsYou: 0, working: 0, unread: 1 });
  // The open chat says you are in it, with the frame's place, so a question here waits in the chat first.
  await watchedSince(0, ["dm:open"], "presence for the open chat");
  assert.equal(state.watches.find(row => row.room === "dm" && row.open)?.place, state.places.holder, "presence carries the live place");

  // The theme follows the Hub, and is never saved as this browser's choice.
  const theme = () => node().locator("html").getAttribute("data-theme");
  assert.equal(await theme(), "dark", "init's mode, though the device prefers light");
  assert.equal(await node().locator("html").getAttribute("data-embed"), "ensemble");

  // Embedded chrome: no Node mark or account in the list, its own menu with Open in a new window.
  await shot("embedded-chat-dark-1280");
  const sidebar = node().getByRole("complementary", { name: "Chat sidebar", exact: true });
  assert.equal(await sidebar.locator('img[src*="woven"]').evaluateAll(images => images.filter(image => image.getClientRects().length > 0).length), 0, "no brand mark beside Chats");
  assert.equal(await sidebar.getByText("Mira Chen", { exact: true }).count(), 0, "the account is Ensemble's");
  await sidebar.getByRole("button", { name: "Node settings menu", exact: true }).click();
  const menu = sidebar.getByRole("navigation", { name: "Workspace", exact: true });
  assert.equal(await menu.getByText("mira@fieldnote.example", { exact: true }).count(), 0, "no account header");
  await menu.getByRole("button", { name: "Open in a new window", exact: true }).waitFor();
  assert.equal(await menu.getByRole("link", { name: "Open in a new window" }).count(), 0, "a button: no middle click or Open in new tab can skip the hand-off");
  await shot("embedded-menu-dark-1280");
  await page.keyboard.press("Escape");
  await node().locator(".chat-timeline").click({ position: { x: 20, y: 400 } });

  await page.evaluate(() => window.hub("theme", { mode: "light" }));
  await node().locator('html[data-theme="light"]').waitFor({ state: "attached" });
  const saved = await node().locator("html").evaluate(() => localStorage.getItem("node.appearance.v1"));
  assert.ok(saved === null || JSON.parse(saved).mode !== "light", "the Hub's mode is not written into node.appearance.v1");
  // A reload inside the frame paints the current mode (light), not the one in the first address (dark), before init.
  const initsBefore = await page.evaluate(() => window.__initSent);
  const navigatedBefore = (await guest()).filter(message => message.type === "navigated").length;
  await frameOf(page).evaluate(() => location.reload());
  await node().getByRole("textbox", { name: "Message Scout", exact: true }).waitFor();
  assert.equal(await page.evaluate(() => window.__initSent), initsBefore, "init has not come yet");
  assert.equal(await node().locator("html").getAttribute("data-theme"), "light", "the reload keeps the current mode");
  await page.waitForFunction(count => window.__guest.filter(message => message.type === "navigated").length > count, navigatedBefore, { timeout: 15_000 });
  assert.equal(state.places.holder !== null, true, "a reload of the live frame keeps the place");
  await shot("embedded-chat-light-1280");

  // Links into Ensemble switch the Hub there; a third-party link keeps its new tab.
  const timeline = node().locator(".chat-timeline");
  const opened = async () => (await guest()).filter(message => message.type === "open").map(message => message.path);
  assert.equal(await timeline.getByRole("link", { name: /brief\.pdf/ }).locator("[data-link-mark]").getAttribute("data-link-mark"), "hub", "the file chip shows an in-app mark, not a new-tab one");
  assert.equal(await timeline.locator('[data-link-mark="tab"]').count(), 0);
  await timeline.getByRole("link", { name: /brief\.pdf/ }).click();
  await waitFor(() => window.__guest.some(message => message.type === "open" && message.path === "/files/f-brief"), "open for a file chip");
  await timeline.getByRole("link", { name: "Draft brief", exact: true }).click();
  await waitFor(() => window.__guest.some(message => message.type === "open" && message.path === "/tasks/brief"), "open for a task link");
  assert.deepEqual(await opened(), ["/files/f-brief", "/tasks/brief"], "one open per click");
  assert.equal(context.pages().length, 1, "no new tab for links into Ensemble");
  const review = timeline.getByRole("link", { name: "Review", exact: true });
  assert.equal(await review.getAttribute("target"), "_blank");
  assert.equal(await review.evaluate(anchor => { const event = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }); anchor.addEventListener("click", e => e.preventDefault(), { once: true }); anchor.dispatchEvent(event); return true; }), true);
  assert.deepEqual(await opened(), ["/files/f-brief", "/tasks/brief"], "a third-party link is not routed into the Hub");

  // navigated mirrors Node's routes, and the Hub can move Node.
  const beforeCrew = state.watches.length;
  await sidebar.locator('[data-conversation="crew"]').click();
  await waitFor(() => window.__guest.some(message => message.type === "navigated" && message.path === "/r/crew" && message.title === "Launch crew"), "navigated to the crew");
  await watchedSince(beforeCrew, ["dm:close", "crew:open"], "another chat closes the first and opens the next");
  // The Hub's navigate replaces Node's history entry: the Hub has already added one for the move.
  const frameHistory = () => frameOf(page).evaluate(() => history.length);
  const historyBefore = await frameHistory();
  await page.evaluate(() => window.hub("navigate", { path: "/r/crew?probe=1" }));
  await waitFor(() => window.__guest.at(-1)?.type === "navigated" && window.__guest.at(-1)?.path === "/r/crew?probe=1", "a query-only move is mirrored");
  assert.equal(await frameHistory(), historyBefore, "no second history entry for the Hub's navigate");
  // While the Hub hides the tab, a navigate still applies.
  const beforeSettings = state.watches.length;
  await page.evaluate(() => { window.hub("visible", { visible: false }); window.hub("navigate", { path: "/settings" }); });
  await node().getByRole("heading", { name: "Settings", exact: true }).waitFor();
  assert.equal(await frameHistory(), historyBefore, "still no second history entry");
  await page.evaluate(() => window.hub("visible", { visible: true }));
  await waitFor(() => window.__guest.some(message => message.type === "navigated" && message.path === "/settings" && message.title === "Settings"), "navigated to Settings");
  await watchedSince(beforeSettings, ["crew:close"], "hidden in the Hub, the chat is closed");
  await page.waitForTimeout(500);
  assert.deepEqual(watchesSince(beforeSettings), ["crew:close"], "once, and nothing opens on a page without a chat");
  await page.evaluate(() => window.hub("navigate", { path: "/login" }));
  await page.waitForTimeout(300);
  assert.equal(new URL(page.frames().find(frame => frame.parentFrame())?.url() ?? WEB).pathname, "/settings", "the Hub cannot send Node to a sign-in page");
  // Settings inside Ensemble: Node's own settings only.
  const settings = node().getByRole("main");
  for (const gone of ["Sign out", "Credits", "In Ensemble", "mira@fieldnote.example"]) assert.equal(await settings.getByText(gone, { exact: true }).count(), 0, `${gone} is Ensemble's`);
  await settings.getByText("Light or dark follows Ensemble.", { exact: true }).waitFor();
  await settings.getByRole("switch", { name: "Show my nodes' requests in Ensemble" }).waitFor();
  await shot("embedded-settings-light-1280");

  // Back to the chat with a draft, then another window takes the place.
  await page.evaluate(() => window.hub("navigate", { path: "/r/dm" }));
  const composer = node().getByRole("textbox", { name: "Message Scout", exact: true });
  await composer.fill("A draft that must survive");
  const standalone = await context.newPage();
  await standalone.goto(`${WEB}/r/dm`);
  const standaloneScreen = standalone.getByRole("dialog", { name: "Ensemble Node is open in another window" });
  await standaloneScreen.waitFor();
  await standaloneScreen.getByText("Your nodes keep working there while you switch.", { exact: true }).waitFor();
  assert.equal(await standalone.getByText(/three/i).count(), 0, "no three-places copy");
  assert.deepEqual(await standaloneScreen.getByRole("button").allTextContents(), ["Use here", "Go to Today"]);
  if (shots) { await standalone.waitForTimeout(400); await standalone.screenshot({ path: `${shots}/use-here-standalone-1280.png` }); }
  assert.equal(state.watches.filter(row => row.place && row.place !== state.places.holder).length, 0, "a waiting window reports no presence");
  const beforeUseHere = state.watches.length;
  const frameClient = state.watches.filter(row => row.open && row.place === state.places.holder).at(-1)?.client;
  assert.ok(frameClient, "the frame reports with its own client");
  await standaloneScreen.getByRole("button", { name: "Use here", exact: true }).click();
  await standalone.getByRole("textbox", { name: "Message Scout", exact: true }).waitFor();

  // The frame hears it from its next heartbeat and shows the same screen, the app inert behind it.
  const frameScreen = node().getByRole("dialog", { name: "Ensemble Node is open in another window" });
  await frameScreen.waitFor({ timeout: 15_000 });
  // Presence moves with the place: the new window opens the chat, and the frame that lost it closes its own mark at once.
  await watchedSince(beforeUseHere, ["dm:open"], "the window that took the place reports presence");
  const frameClosed = () => state.watches.slice(beforeUseHere).some(row => row.room === "dm" && !row.open && row.client === frameClient);
  for (let wait = 0; wait < 30 && !frameClosed(); wait += 1) await page.waitForTimeout(100);
  const afterUseHere = state.watches.slice(beforeUseHere);
  assert.ok(afterUseHere.some(row => row.open && row.place === state.places.holder && row.client !== frameClient), "the new window reports with a client of its own");
  assert.deepEqual(afterUseHere.filter(row => !row.open && row.client === frameClient).map(row => ({ room: row.room, place: row.place })), [{ room: "dm", place: null }], `the frame that lost the place closes its own mark once, without the place: ${JSON.stringify(afterUseHere)}`);
  assert.equal(await node().locator("[inert]").count() > 0, true, "the app stays mounted and inert");
  await shot("use-here-embedded-light-1280");
  await frameScreen.getByRole("button", { name: "Go to Today", exact: true }).click();
  await waitFor(() => window.__guest.some(message => message.type === "open" && message.path === "/today"), "Go to Today opens Today in the Hub");

  // The live window reloads: its place is free for a moment, and the waiting frame's timer must not take it.
  const frameCalls = () => state.placeCalls.filter(call => call.id !== state.places.holder).length;
  const quietBefore = frameCalls();
  await standalone.reload();
  await standalone.getByRole("textbox", { name: "Message Scout", exact: true }).waitFor();
  await standalone.waitForTimeout(11_000);
  assert.equal(await standalone.getByRole("dialog", { name: "Ensemble Node is open in another window" }).count(), 0, "a reload keeps the place");
  assert.equal(frameCalls(), quietBefore, "the waiting frame asked nothing on its timer");
  await frameScreen.waitFor();

  // The live tab navigates away: its place is free at once, and a new standalone window opens straight in.
  const leaving = state.places.holder;
  const beforeLeaving = state.watches.length;
  const leavingClient = state.watches.filter(row => row.open && row.place === leaving).at(-1)?.client;
  await standalone.goto("about:blank");
  assert.ok(await freedWithin(leaving, 3000), "a navigation away releases the place");
  await watchedSince(beforeLeaving, ["dm:close"], "a page going away closes its chat, with a request that outlives it");
  assert.ok(state.watches.slice(beforeLeaving).some(row => !row.open && row.client === leavingClient), "the close is that window's own");
  const fresh = await context.newPage();
  await fresh.goto(`${WEB}/r/dm`);
  await fresh.getByRole("textbox", { name: "Message Scout", exact: true }).waitFor({ timeout: 8000 });
  assert.equal(await fresh.getByRole("dialog", { name: "Ensemble Node is open in another window" }).count(), 0, "the new window gets the place");
  await standalone.close();

  // The live window closes; the Hub shows its Nodes tab again: the frame takes the free place, its draft back.
  await closeWindow(fresh);
  const beforeRejoin = state.watches.length;
  await page.evaluate(() => { window.hub("visible", { visible: false }); window.hub("visible", { visible: true }); });
  await composer.waitFor();
  assert.equal(await composer.inputValue(), "A draft that must survive", "the draft comes back");
  assert.equal(state.placeCalls.at(-1)?.replace, null, "a plain join, not a takeover");
  await watchedSince(beforeRejoin, ["dm:open"], "the frame that took the free place opens its chat");

  // Hidden in the Hub, a new message is not marked read, and the chat is closed; shown again, it is read and opened.
  const beforeHidden = state.watches.length;
  await page.evaluate(() => window.hub("visible", { visible: false }));
  await watchedSince(beforeHidden, ["dm:close"], "hidden in the Hub closes the chat");
  const dm = state.boot.rooms.find(room => room.id === "dm");
  const incoming = { ...state.messages.dm[1], id: "dm-3", seq: 3, body: "One more thing.", createdAt: stamp(9) };
  state.messages.dm.push(incoming); dm.lastSeq = 3; dm.last = incoming; dm.unread = 1;
  const readsBefore = state.reads.filter(read => read.room === "dm" && read.seq >= 3).length;
  await emit("node.message", incoming);
  await timeline.getByText("One more thing.", { exact: true }).waitFor();
  await page.waitForTimeout(1500);
  assert.equal(state.reads.filter(read => read.room === "dm" && read.seq >= 3).length, readsBefore, "not read while the Hub hides the Nodes tab");
  const beforeShown = state.watches.length;
  await page.evaluate(() => window.hub("visible", { visible: true }));
  for (let wait = 0; wait < 30 && !state.reads.some(read => read.room === "dm" && read.seq >= 3); wait += 1) await page.waitForTimeout(100);
  assert.ok(state.reads.some(read => read.room === "dm" && read.seq >= 3), "read once the Nodes tab is shown");
  await watchedSince(beforeShown, ["dm:open"], "shown again, the chat opens at once");

  // A blocked window: the frame keeps its place and says nothing beyond what the browser shows.
  const holderBefore = state.places.holder;
  await frameOf(page).evaluate(() => { window.__open = window.open; window.open = () => null; });
  await sidebar.getByRole("button", { name: "Node settings menu", exact: true }).click();
  await menu.getByRole("button", { name: "Open in a new window", exact: true }).click();
  await page.waitForTimeout(1500);
  assert.equal(await frameScreen.count(), 0, "no hand-off without a window");
  assert.equal(state.places.holder, holderBefore);
  await composer.waitFor();
  await frameOf(page).evaluate(() => { window.open = window.__open; });

  // A question asked here, then answered elsewhere (Needs me, a phone) while the frame waits for Node's place.
  const ask = { ...state.messages.dm[1], id: "dm-4", seq: 4, kind: "approval", body: "", createdAt: stamp(10), data: { type: "computer", status: "pending", decisionId: "decision-1", label: "launch-site", deviceName: "Laptop", call: "npm test", options: ["Once"] } };
  state.messages.dm.push(ask); dm.lastSeq = 4; dm.last = ask;
  await emit("node.message", ask);
  const questions = node().getByRole("region", { name: "Questions for you", exact: true });
  await questions.waitFor();

  // Open in a new window: the frame gives the place to the new window, which opens straight in.
  await sidebar.getByRole("button", { name: "Node settings menu", exact: true }).click();
  const [popup] = await Promise.all([context.waitForEvent("page"), menu.getByRole("button", { name: "Open in a new window", exact: true }).click()]);
  await popup.getByRole("textbox", { name: "Message Scout", exact: true }).waitFor();
  assert.equal(new URL(popup.url()).search, "", "the standalone address carries neither embed nor theme");
  assert.equal(new URL(popup.url()).pathname, "/r/dm");
  assert.equal(await popup.getByRole("dialog", { name: "Ensemble Node is open in another window" }).count(), 0, "the new window has the place");
  await frameScreen.waitFor();
  await closeWindow(popup);
  await page.evaluate(() => { window.hub("visible", { visible: false }); window.hub("visible", { visible: true }); });
  await page.waitForTimeout(1500);
  await frameScreen.waitFor();
  assert.equal(state.places.holder, null, "a frame that handed Node on waits for Use here, even with the place free");
  state.messages.dm[state.messages.dm.length - 1] = { ...ask, data: { ...ask.data, status: "allowed", answer: "Once", answeredAt: stamp(11) } };
  await frameScreen.getByRole("button", { name: "Use here", exact: true }).click();
  await composer.waitFor();
  // Its stream opens again and catches up: the card answered meanwhile does not stay pending here.
  await questions.waitFor({ state: "detached", timeout: 10_000 });

  // A phone-width Hub.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => window.hub("theme", { mode: "dark" }));
  await node().locator('html[data-theme="dark"]').waitFor({ state: "attached" });
  await page.evaluate(() => window.hub("navigate", { path: "/chat" }));
  await waitFor(() => window.__guest.at(-1)?.type === "navigated" && window.__guest.at(-1)?.path === "/chat", "navigated home");
  await node().getByRole("button", { name: "Menu", exact: true }).waitFor();
  assert.equal(await node().locator('main img[src*="woven"], .md\\:hidden img[src*="woven"]').evaluateAll(images => images.filter(image => image.getClientRects().length > 0).length), 0, "no Node wordmark in the phone bar");
  assert.equal(await node().locator("body").evaluate(body => body.scrollWidth <= body.clientWidth + 2), true, "390 px fits");
  await shot("embedded-home-dark-390");
  await page.evaluate(() => window.hub("navigate", { path: "/r/dm" }));
  await composer.waitFor();
  await shot("embedded-chat-dark-390");
  await page.setViewportSize({ width: 1280, height: 800 });

  // Signed out inside Ensemble: a quiet note, the Hub told, never the sign-in page in the frame, no more heartbeats.
  state.signedOut = true;
  let unauthorised = 0;
  const countPlaces = request => { if (new URL(request.url()).pathname === "/api/auth/places") unauthorised += 1; };
  page.on("request", countPlaces);
  await node().getByRole("alertdialog", { name: "Sign in to Ensemble" }).waitFor({ timeout: 15_000 });
  await waitFor(() => window.__guest.some(message => message.type === "signed-out"), "signed-out");
  assert.notEqual(new URL(frameOf(page)?.url() ?? WEB).pathname, "/login");
  // Once a heartbeat has met the 401 (other requests may meet it first), no further heartbeat goes out.
  for (let wait = 0; wait < 120 && unauthorised < 1; wait += 1) await page.waitForTimeout(100);
  assert.ok(unauthorised >= 1, "a heartbeat met the 401");
  await page.waitForTimeout(500);
  const afterSignOut = unauthorised;
  await page.waitForTimeout(11_000);
  assert.equal(unauthorised, afterSignOut, "the gate stops its heartbeats after a 401");
  page.off("request", countPlaces);
  await shot("embedded-signed-out-1280");
  state.signedOut = false;

  // Nothing else may frame Node.
  const stranger = await context.newPage();
  const refused = [];
  stranger.on("console", message => { if (/frame-ancestors|Refused to frame/i.test(message.text())) refused.push(message.text()); });
  await stranger.goto(`${STRANGER}/?path=/chat`);
  await stranger.waitForTimeout(2500);
  assert.deepEqual(await stranger.evaluate(() => window.__guest), [], "no hello from a refused frame");
  const strangerFrame = stranger.frames().find(frame => frame.parentFrame());
  assert.ok(strangerFrame?.url().startsWith("chrome-error:") || refused.length > 0, `framing from ${STRANGER} is refused (${strangerFrame?.url()})`);
  await stranger.close();

  const response = await page.request.get(`${WEB}/chat`);
  assert.equal(response.headers()["x-frame-options"], undefined, "X-Frame-Options is gone");
  assert.equal(response.headers()["content-security-policy"], `frame-ancestors 'self' ${HOST} http://localhost:3000`);
  assert.equal(response.headers()["x-content-type-options"], "nosniff", "the other headers stay");

  assert.deepEqual(state.watches.filter(row => !/^[A-Za-z0-9_-]{1,64}$/.test(row.client ?? "")), [], "every watch names its window's client");
  assert.deepEqual(unexpected.filter(path => !path.startsWith("/api/node/rooms/")), [], "every request mocked");
  assert.deepEqual(errors, []);
  console.log("embed: handshake, open, navigated, theme, chrome, one live place, room presence, signed out, framing and headers all pass");
} catch (error) {
  failures.push(error);
  console.error(error);
} finally {
  await browser.close();
  for (const server of servers) server.close();
}
if (failures.length) process.exit(1);
