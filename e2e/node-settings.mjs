/**
 * A node's and a crew's settings as a list (spec §8.2, §8.3), at 1280 and 390 px in dark and light, and inside a
 * stub Hub (`?embed=ensemble`, shared surfaces): the nine rows in order with what each is set to, a section
 * opened and Back (and Escape, wherever focus is) to its row, typed instructions kept across Back and saved alone,
 * closing asking before it drops them, a refused name shown where Save was pressed, the permission mode saved on
 * the node and rolled back when the save fails, pinned memories first, a pin going to its message, and the crew's
 * rows with its lead first. No page errors and no unmocked calls. Mocked API only; never a hosted account or a model.
 *
 *   NODE_WEB=http://localhost:3392 CHROME_PATH=… NODE_CHAT_SHOTS=/tmp/node-settings node e2e/node-settings.mjs
 *
 * Start the dev server with NEXT_PUBLIC_ENSEMBLE_APP=http://localhost:3391 for the embedded pass: the stub Hub is a
 * real local server at that origin (Chrome's local network checks refuse a routed page framing localhost).
 */
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { createServer } from "node:http";
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? "playwright-core");
const WEB = process.env.NODE_WEB ?? "http://localhost:3392";
const HUB = process.env.NODE_EMBED_HOST ?? "http://localhost:3391";
assert.ok(["localhost", "127.0.0.1"].includes(new URL(WEB).hostname), "Use an isolated local Node server.");
const shots = process.env.NODE_CHAT_SHOTS ?? "/tmp/node-settings";
mkdirSync(shots, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, headless: true, args: ["--no-sandbox"] });
const NOW = Date.now();
const at = (minutes) => new Date(NOW + minutes * 60_000).toISOString();

function fixture() {
  const face = (color, shape) => ({ shape, color, eyes: "dot" });
  const base = { ownerId: "me", status: "active", autonomy: {}, runProfileId: null, templateId: null, createdAt: at(-9000), provider: null, model: null, parentNodeId: null, effort: "low" };
  const scout = { ...base, id: "scout", slug: "scout", name: "Scout", role: "Researcher", avatar: face("#E07A5F", "orb"), charter: "Find sources first, then summarise.\nCite every claim." };
  const lead = { ...base, id: "lead", slug: "techlead", name: "Tech Lead", role: "Engineering lead", avatar: face("#D7B56F", "spark"), charter: "" };
  const swe = { ...base, id: "swe", slug: "swe-1", name: "swe-1", role: "Software developer", avatar: face("#7FB3D5", "square"), charter: "" };
  const docs = { ...base, id: "docs", slug: "docs", name: "Docs", role: "Technical writer", avatar: face("#81B29A", "leaf"), charter: "" };
  const nodes = [scout, lead, swe, docs];
  const me = { id: "p-me", kind: "person", handle: "mira", accountId: "me", role: "owner", name: "Mira", responsibility: null, me: true };
  const member = (node, isLead = false) => ({ id: `m-${node.id}`, kind: "node", handle: node.slug, accountId: "me", lead: isLead, representative: isLead, node });
  const room = (id, title, kind, members, extra = {}) => ({ id, title, kind, members, createdBy: "me", lastSeq: 3, readSeq: 3, unread: 0, lastMessageAt: at(-5), pinned: [], invites: [], leadNodeIds: [], last: null, ...extra });
  const rooms = [
    room("dm", "Scout", "dm", [me, member(scout, true)], { pinned: ["dm-2"], leadNodeIds: ["scout"] }),
    room("crew", "Launch crew", "crew", [me, member(swe), member(lead, true), member(docs)], { pinned: [], leadNodeIds: ["lead"], mode: "coordinated" }),
  ];
  const msg = (roomId, seq, author, body) => ({ id: `${roomId}-${seq}`, roomId, seq, body, kind: "text", authorKind: author ? "node" : "human", authorAccountId: "me", authorNodeId: author, data: {}, private: false, mentions: [], rootMessageId: null, clientId: null, createdAt: at(-30 + seq) });
  const messages = {
    dm: [msg("dm", 1, null, "Find three sources on WebGPU adoption."), msg("dm", 2, "scout", "Here are three: the Chrome status page, MDN's compatibility table and the W3C draft."), msg("dm", 3, null, "Thanks.")],
    crew: [msg("crew", 1, null, "Plan the launch."), msg("crew", 2, "lead", "On it."), msg("crew", 3, "swe", "Done.")],
  };
  for (const row of rooms) row.last = messages[row.id].at(-1);
  const memories = [
    { id: "m1", content: "Our docs use British spelling.", createdAt: at(-500), scope: "node", pinned: false, archived: false },
    { id: "m2", content: "Run coding work with GitHub Copilot.", createdAt: at(-400), scope: "owner", pinned: true, archived: false, key: "coding agent" },
    { id: "m3", content: "Deploy only on Fridays.", createdAt: at(-300), scope: "node", pinned: false, archived: true },
  ];
  const routines = [{ id: "r1", title: "Morning summary", nodeId: "scout", roomId: "dm", trigger: "schedule", runs: [], status: "active" }, { id: "r2", title: "Weekly launch check", nodeId: "lead", roomId: "crew", trigger: "schedule", runs: [], status: "active" }];
  const boot = { me: { id: "me", name: "Mira Chen", email: "mira@fieldnote.example", verified: true }, nodes, rooms, computers: [], credits: null, invites: [], templates: { nodes: [], crews: [] },
    limits: { roomPeople: 10, nodesPerPerson: 3, crewNodes: 24, pins: 25, reactions: ["👍", "❤️", "😂", "🎉", "👀", "✅", "🙏", "🔥"], declineBlockDays: 30 },
    models: { default: "gpt-5-mini", options: [{ provider: "ensemble", model: "gpt-5-mini", label: "GPT-5 mini", default: true, group: "included", role: "everyday", relativeCost: 1 }] } };
  return { boot, messages, memories, routines, calls: [] };
}

async function open({ width, theme }) {
  const state = fixture();
  const context = await browser.newContext({ viewport: { width, height: width < 768 ? 844 : 860 }, deviceScaleFactor: 2, hasTouch: width < 768, isMobile: width < 768, colorScheme: theme, reducedMotion: "reduce" });
  await context.addInitScript(() => { window.EventSource = class extends EventTarget { constructor() { super(); setTimeout(() => this.onopen?.(new Event("open")), 0); } close() {} }; });
  const page = await context.newPage();
  const unexpected = new Set();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const method = request.method();
    const headers = { "access-control-allow-origin": WEB, "access-control-allow-credentials": "true", "access-control-allow-methods": "GET, POST, PATCH, DELETE", "access-control-allow-headers": "content-type, accept" };
    if (method === "OPTIONS") return route.fulfill({ status: 204, headers });
    const json = (data, status = 200) => route.fulfill({ status, json: data, headers });
    const body = () => { try { return request.postDataJSON(); } catch { return null; } };
    if (path === "/api/auth/places" || path === "/api/auth/places/continue") return json({ allowed: true, places: [] });
    if (path === "/api/auth/places/release") return route.fulfill({ status: 204, headers });
    if (path === "/api/auth/me") return json({ user: state.boot.me });
    if (path === "/api/node/bootstrap") return json(state.boot);
    if (path === "/api/node/activity") return json({ approvals: [], runs: [], turns: [], computers: [], credits: null });
    if (path === "/api/node/evidence") return json({ evidence: [] });
    if (path === "/api/decisions") return json({ decisions: [] });
    if (path === "/api/approvals") return json({ approvals: [] });
    if (path === "/api/devices") return json({ devices: [] });
    if (path === "/api/node/models") return json(state.boot.models);
    if (path === "/api/settings") return json({ settings: { runProfiles: [], defaultRunProfileId: null, node: { askBeforeBrowsing: false } }, connectors: [] });
    if (path === "/api/documents") return json({ files: [], usage: { maxFileBytes: 25000000 } });
    if (path === "/api/node/routines") return json({ routines: state.routines });
    if (path === "/api/node/sessions") return json({ sessions: [] });
    if (path === "/api/connectors/catalog") return json({ entries: [] });
    if (path === "/api/mcp-connections") return json({ connections: [] });
    const memory = /^\/api\/node\/nodes\/([^/]+)\/memory$/.exec(path);
    if (memory) return json({ memories: memory[1] === "scout" ? state.memories : [] });
    const node = /^\/api\/node\/nodes\/([^/]+)$/.exec(path);
    if (node && method === "PATCH") {
      const patch = body() ?? {};
      state.calls.push({ node: node[1], body: patch });
      // A save that fails (the hub not answering), and a name another node has.
      if (patch.autonomy?.permissionMode === "unattended") return json({ error: "Ensemble did not answer. Try again." }, 500);
      if (patch.name && state.boot.nodes.some((item) => item.id !== node[1] && item.name === patch.name)) return json({ error: `You already have a node called “${patch.name}”. Pick another name.` }, 409);
      const row = state.boot.nodes.find((item) => item.id === node[1]);
      Object.assign(row, { ...patch, autonomy: { ...row.autonomy, ...(patch.autonomy ?? {}) } });
      // As the hub does: a DM is named after its node.
      if (patch.name) for (const room of state.boot.rooms) if (room.kind === "dm" && room.members.some((member) => member.node?.id === node[1])) room.title = patch.name;
      return json({ node: row });
    }
    const pins = /^\/api\/node\/rooms\/([^/]+)\/pins$/.exec(path);
    if (pins) return json({ messages: state.messages[pins[1]].filter((row) => state.boot.rooms.find((item) => item.id === pins[1]).pinned.includes(row.id)) });
    const messages = /^\/api\/node\/rooms\/([^/]+)\/messages$/.exec(path);
    if (messages) return json({ messages: state.messages[messages[1]] ?? [] });
    if (/^\/api\/node\/rooms\/[^/]+\/(read|watch)$/.test(path)) return json({});
    if (/^\/api\/node\/rooms\/[^/]+\/requests$/.test(path)) return json({ requests: [] });
    if (/^\/api\/node\/rooms\/[^/]+\/space$/.test(path)) return json({ space: null });
    unexpected.add(`${method} ${path}`);
    return json({ error: `Unmocked API: ${path}` }, 404);
  });
  const clean = (where) => {
    assert.deepEqual(errors, [], `no page errors (${where})`);
    assert.deepEqual([...unexpected], [], `no unmocked API calls (${where})`);
  };
  return { page, context, state, clean };
}

/** A stub Hub: Node framed beside a rail, answering hello with init and shared surfaces (lib/embed.ts). */
function hubPage(mode) {
  mode = mode === "light" ? "light" : "dark";
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>html,body{margin:0;height:100%}body{display:flex;background:${mode === "dark" ? "#141414" : "#fff"}}nav{width:56px;flex:none;background:${mode === "dark" ? "#1b1b1b" : "#fafafa"}}iframe{flex:1;border:0;height:100%}@media (max-width:640px){nav{display:none}}</style></head>
<body><nav></nav><iframe id="node" title="Ensemble Node" src="${WEB}/r/dm?embed=ensemble&theme=${mode}"></iframe><script>
const frame = document.getElementById("node");
addEventListener("message", event => {
  const message = event.data;
  if (event.origin !== ${JSON.stringify(WEB)} || !message || message.source !== "ensemble-node") return;
  if (message.type === "hello") frame.contentWindow.postMessage({ source: "ensemble-hub", v: 1, type: "init", mode: ${JSON.stringify(mode)}, sharedSurfaces: true }, ${JSON.stringify(WEB)});
});
</script></body></html>`;
}

const settle = async (page) => { await page.waitForLoadState("networkidle").catch(() => {}); await page.waitForTimeout(500); };
const rowsOf = (dialog) => dialog.locator("[data-settings-row]").evaluateAll((rows) => rows.map((row) => row.getAttribute("data-settings-row")));
const valueOf = (dialog, id) => dialog.locator(`[data-settings-row="${id}"] > span`).nth(2).innerText();
const until = async (check, what) => { for (let i = 0; i < 50; i += 1) { if (await check()) return; await new Promise((resolve) => setTimeout(resolve, 100)); } assert.fail(what); };

const passes = (process.env.NODE_SETTINGS_PASSES ?? "standalone,embedded").split(",");
let hub = null;
try {
  for (const theme of passes.includes("standalone") ? ["dark", "light"] : []) for (const width of [1280, 390]) {
    const { page, context, state, clean } = await open({ width, theme });
    const shot = async (name, target = page) => { await settle(page); await target.screenshot({ path: `${shots}/${name}-${width}-${theme}.png` }); };

    // A node's settings: nine rows, in order, each with what it is set to now.
    await page.goto(`${WEB}/r/dm?settings=1`);
    const settings = page.getByRole("dialog", { name: "Node settings", exact: true });
    await settings.locator('[data-settings-row="memory"]').waitFor();
    await until(async () => (await valueOf(settings, "memory")) === "2", "the memory count");
    assert.deepEqual(await rowsOf(settings), ["profile", "instructions", "model", "thinking", "permissions", "routines", "captures", "memory", "pins"]);
    assert.equal(await valueOf(settings, "profile"), "@scout · Researcher");
    assert.equal(await valueOf(settings, "instructions"), "Find sources first, then summarise.");
    assert.equal(await valueOf(settings, "model"), "GPT-5 mini · Included");
    assert.equal(await valueOf(settings, "thinking"), "Low · fast");
    assert.equal(await valueOf(settings, "permissions"), "Review only");
    assert.equal(await valueOf(settings, "routines"), "1");
    assert.equal(await valueOf(settings, "captures"), "None");
    assert.equal(await valueOf(settings, "pins"), "1");
    for (const label of ["Pause", "Export chat", "Delete node"]) await settings.getByRole("button", { name: label, exact: true }).waitFor();
    assert.equal(await settings.getByRole("tab").count(), 0, "no tabs");
    await shot("node-list", settings.locator("[data-drawer-panel]"));

    // Permissions: the mode is saved on the node, so every surface reads the same; Back returns to its row.
    await settings.locator('[data-settings-row="permissions"]').click();
    const modes = settings.getByRole("radiogroup", { name: "Permission mode" });
    await modes.waitFor();
    await shot("node-permissions", settings.locator("[data-drawer-panel]"));
    await modes.getByRole("radio", { name: /Ask permissions/ }).check();
    await until(() => state.calls.some((call) => call.body.autonomy?.permissionMode === "ask"), "the mode is sent to the node");
    // A save that fails puts the mode back: the radio, the row and this browser's copy.
    // click, not check: the failed save can put the radio back before check() looks.
    await modes.getByRole("radio", { name: /Run unattended/ }).click();
    await page.getByText("Ensemble did not answer. Try again.").first().waitFor();
    await until(async () => await modes.getByRole("radio", { name: /Ask permissions/ }).isChecked(), "the radio goes back");
    assert.equal(await page.evaluate(() => localStorage.getItem("node.permission-mode.v1:scout")), "ask", "this browser's copy goes back");
    await settings.getByRole("button", { name: "Back from Permissions" }).click();
    await until(async () => (await valueOf(settings, "permissions")) === "Ask permissions", "the row says the saved mode");
    assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("data-settings-row")), "permissions", "Back returns to the row");

    // Escape goes back to the list first, then closes.
    await settings.locator('[data-settings-row="model"]').click();
    await settings.getByRole("button", { name: /^Chat model:/ }).waitFor();
    await shot("node-model", settings.locator("[data-drawer-panel]"));
    await page.keyboard.press("Escape");
    await settings.locator('[data-settings-row="model"]').waitFor();
    assert.ok(await settings.isVisible(), "Escape in a section goes back, the drawer stays");

    // Memory: pinned first.
    await settings.locator('[data-settings-row="memory"]').click();
    const memoryList = settings.locator("[data-memories]");
    await memoryList.getByText("Run coding work with GitHub Copilot.").waitFor();
    assert.match(await memoryList.locator("li").first().innerText(), /GitHub Copilot/, "the pinned memory leads");
    await shot("node-memory", settings.locator("[data-drawer-panel]"));
    await settings.getByRole("button", { name: "Back from Memory" }).click();

    // Instructions: typed, then Escape with focus outside the field goes Back and keeps them, marked on the row.
    await settings.locator('[data-settings-row="instructions"]').click();
    const instructions = settings.getByRole("textbox", { name: "Instructions", exact: true });
    await instructions.fill("Check every source twice.\nCite every claim.");
    await settings.getByText("Private guidelines for this node").click();
    await page.keyboard.press("Escape");
    await settings.locator('[data-settings-row="instructions"]').waitFor();
    assert.equal(await valueOf(settings, "instructions"), "Unsaved");
    // Closing asks first; No keeps the drawer and the draft.
    let asked = null;
    page.once("dialog", (dialog) => { asked = dialog.message(); void dialog.dismiss(); });
    await page.keyboard.press("Escape");
    await until(() => asked !== null, "closing asks about unsaved instructions");
    assert.match(asked, /unsaved changes to Scout's instructions/);
    assert.ok(await settings.isVisible(), "the drawer stays");
    // Profile: a name another node has is refused where Save was pressed.
    await settings.locator('[data-settings-row="profile"]').click();
    await settings.getByRole("textbox", { name: "Handle", exact: true }).waitFor();
    await shot("node-profile", settings.locator("[data-drawer-panel]"));
    // The Name field's label wraps its input, so its accessible name carries the value: find it by its label text.
    const nameField = settings.locator("label", { has: page.locator("span", { hasText: /^Name$/ }) }).locator("input");
    await nameField.fill("Docs");
    await settings.getByRole("button", { name: "Save", exact: true }).click();
    await settings.getByText("You already have a node called “Docs”. Pick another name.").waitFor();
    // A rename renames the DM after the node: the panel stays where it is and the unsaved instructions stay.
    await nameField.fill("Scout Two");
    await settings.getByRole("button", { name: "Save", exact: true }).click();
    await until(() => state.boot.rooms.find((room) => room.id === "dm").title === "Scout Two", "renamed");
    await page.locator("header").getByText("Scout Two").first().waitFor({ state: "attached" });
    assert.ok(await settings.getByRole("button", { name: "Back from Profile" }).isVisible(), "still in Profile after the DM is renamed");
    await settings.getByRole("button", { name: "Back from Profile" }).click();
    assert.equal(await valueOf(settings, "profile"), "@scout · Researcher", "the saved profile is not unsaved");
    assert.equal(await valueOf(settings, "instructions"), "Unsaved", "the instructions draft survived the rename");
    await settings.locator('[data-settings-row="instructions"]').click();
    assert.equal(await instructions.inputValue(), "Check every source twice.\nCite every claim.", "the draft is kept");
    const before = state.calls.length;
    await settings.getByRole("button", { name: "Save", exact: true }).click();
    await until(() => state.calls.length > before, "instructions saved");
    assert.deepEqual(state.calls.at(-1).body, { charter: "Check every source twice.\nCite every claim." }, "Instructions saves only the instructions");
    await settings.getByRole("button", { name: "Back from Instructions" }).click();
    await until(async () => (await valueOf(settings, "instructions")) === "Check every source twice.", "the row reads the saved first line");

    // Pinned messages: one goes to its message in the chat.
    await settings.locator('[data-settings-row="pins"]').click();
    await settings.locator("[data-pins]").getByText("Here are three").waitFor();
    await shot("node-pins", settings.locator("[data-drawer-panel]"));
    await settings.locator("[data-pins]").getByRole("button", { name: /Here are three/ }).click();
    await settings.waitFor({ state: "hidden" });

    // A crew: Name, Members, Group answers; Routines, Pinned messages; Export chat and Delete crew.
    await page.goto(`${WEB}/r/crew?settings=1`);
    const crew = page.getByRole("dialog", { name: "Crew settings", exact: true });
    await crew.locator('[data-settings-row="pins"]').waitFor();
    await until(async () => (await valueOf(crew, "routines")) === "1", "the crew's routines");
    assert.deepEqual(await rowsOf(crew), ["name", "members", "mode", "routines", "pins"]);
    assert.equal(await valueOf(crew, "members"), "3 nodes");
    assert.equal(await valueOf(crew, "mode"), "Coordinated");
    for (const label of ["Export chat", "Delete crew"]) await crew.getByRole("button", { name: label, exact: true }).waitFor();
    await shot("crew-list", crew.locator("[data-drawer-panel]"));
    await crew.locator('[data-settings-row="members"]').click();
    const members = crew.getByRole("list", { name: "Members" });
    await members.waitFor();
    assert.match(await members.locator("li").first().innerText(), /Tech Lead[\s\S]*Lead/, "the lead comes first");
    await shot("crew-members", crew.locator("[data-drawer-panel]"));
    await crew.getByRole("button", { name: "Back from Members" }).click();
    await crew.locator('[data-settings-row="mode"]').click();
    await crew.getByRole("radiogroup", { name: "Group answers" }).waitFor();
    await shot("crew-mode", crew.locator("[data-drawer-panel]"));

    clean(`${width} ${theme}`);
    await context.close();
  }

  // Inside Ensemble (shared surfaces): Routines are the Hub's, so the list has eight rows.
  hub = passes.includes("embedded") ? createServer((request, response) => {
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    response.end(hubPage(new URL(request.url, HUB).searchParams.get("mode")));
  }) : null;
  if (hub) await new Promise((resolve) => hub.listen(Number(new URL(HUB).port), "localhost", resolve));
  for (const [width, theme] of hub ? [[1280, "light"], [390, "dark"]] : []) {
    const { page, context, clean } = await open({ width, theme });
    await page.goto(`${HUB}/?mode=${theme}`);
    const node = page.frameLocator("#node");
    await node.getByRole("button", { name: "Scout's settings" }).first().click({ timeout: 20_000 }).catch(async (error) => {
      await page.screenshot({ path: `${shots}/embedded-failed-${width}-${theme}.png` });
      throw error;
    });
    const settings = node.getByRole("dialog", { name: "Node settings", exact: true });
    await settings.locator('[data-settings-row="pins"]').waitFor();
    await page.waitForTimeout(400);
    assert.deepEqual(await rowsOf(settings), ["profile", "instructions", "model", "thinking", "permissions", "captures", "memory", "pins"]);
    await settle(page);
    await page.screenshot({ path: `${shots}/embedded-node-list-${width}-${theme}.png` });
    clean(`embedded ${width} ${theme}`);
    await context.close();
  }
} finally {
  hub?.close();
  await browser.close();
}
console.log(`node settings: nine rows, sections, Back and Escape, drafts and their saves, permission mode saved and rolled back, memory, pins, crew rows and embedded all pass (${shots})`);
