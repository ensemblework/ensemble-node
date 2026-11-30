/**
 * A screenshot gallery for design review: a crew at work (a plan, coding-agent sessions, nodes writing to
 * each other, a question waiting), a DM with a node's report, files and questions, and the home page, at
 * 1440 and 390 px in dark and light. Asserts nothing; it shows the app with fictional content.
 *
 *   NODE_WEB=http://localhost:3392 NODE_CHAT_SHOTS=/tmp/node-gallery node e2e/gallery.mjs
 *
 * NODE_GALLERY=crew,dm picks scenes; NODE_GALLERY_WIDTHS=1440 picks widths. Never points at a hosted
 * account or calls a model.
 */
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { deflateSync } from "node:zlib";
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? "playwright-core");
const WEB = process.env.NODE_WEB ?? "http://localhost:3392";
assert.ok(["localhost", "127.0.0.1"].includes(new URL(WEB).hostname), "Use an isolated local Node server.");
const shots = process.env.NODE_CHAT_SHOTS ?? "/tmp/node-gallery";
mkdirSync(shots, { recursive: true });
const scenes = (process.env.NODE_GALLERY ?? "crew,panel,states,dm,room,home,collapsed,settings,pages").split(",");
const widths = (process.env.NODE_GALLERY_WIDTHS ?? "1440,390").split(",").map(Number);
const themes = (process.env.NODE_GALLERY_THEMES ?? "dark,light").split(",");
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, headless: true, args: ["--no-sandbox"] });
const NOW = Date.now();
const at = (minutes) => new Date(NOW + minutes * 60_000).toISOString();

function png(width, height, [r, g, b]) {
  const table = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (buffer) => { let c = 0xffffffff; for (const byte of buffer) c = table[(c ^ byte) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const length = Buffer.alloc(4); length.writeUInt32BE(data.length); const body = Buffer.concat([Buffer.from(type), data]); const sum = Buffer.alloc(4); sum.writeUInt32BE(crc(body)); return Buffer.concat([length, body, sum]); };
  const header = Buffer.alloc(13); header.writeUInt32BE(width, 0); header.writeUInt32BE(height, 4); header.set([8, 2, 0, 0, 0], 8);
  const rows = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) rows.set([r, (g + Math.floor(y / 4)) % 256, (b + Math.floor(x / 3)) % 256], y * (width * 3 + 1) + 1 + x * 3);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", header), chunk("IDAT", deflateSync(rows)), chunk("IEND", Buffer.alloc(0))]);
}
const FILES = {
  "e-desk": { body: png(320, 200, [36, 52, 70]), type: "image/png" },
  "e-phone": { body: png(200, 320, [60, 40, 70]), type: "image/png" },
  "e-report": { body: Buffer.from("# Copy button\n\nAdded a copy button to every code block.\n"), type: "text/markdown; charset=utf-8" },
};

function fixture() {
  const face = (color, shape) => ({ shape, color, eyes: "dot" });
  const base = { ownerId: "me", status: "active", charter: "", autonomy: {}, runProfileId: null, templateId: null, createdAt: at(-9000), provider: "ensemble", model: "gpt-5-mini", parentNodeId: null };
  const lead = { ...base, id: "lead", slug: "techlead", name: "Tech Lead", role: "Engineering lead", avatar: face("#D7B56F", "spark") };
  const swe1 = { ...base, id: "swe1", slug: "swe-1", name: "swe-1", role: "Software developer", avatar: face("#7FB3D5", "square") };
  const swe2 = { ...base, id: "swe2", slug: "swe-2", name: "swe-2", role: "Software developer", avatar: face("#B39DDB", "hex") };
  const docs = { ...base, id: "docs", slug: "docs", name: "Docs", role: "Technical writer", avatar: face("#81B29A", "leaf") };
  const scout = { ...base, id: "scout", slug: "scout", name: "Scout", role: "Researcher", avatar: face("#E07A5F", "orb") };
  const nodes = [lead, swe1, swe2, docs, scout];
  const me = { id: "p-me", kind: "person", handle: "mira", accountId: "me", role: "owner", name: "Mira", responsibility: null, me: true };
  const ben = { id: "p-ben", kind: "person", handle: "ben", accountId: "ben", role: "member", name: "Ben Okafor", responsibility: "Design", me: false };
  const member = (node, isLead = false) => ({ id: `m-${node.id}`, kind: "node", handle: node.slug, accountId: "me", lead: isLead, representative: isLead, node });
  const room = (id, title, kind, members, minutes, extra = {}) => ({ id, title, kind, members, createdBy: "me", lastSeq: 0, readSeq: 0, unread: 0, lastMessageAt: at(minutes), pinned: [], invites: [], leadNodeIds: ["lead"], last: null, ...extra });
  const rooms = [
    room("crew", "Launch crew", "crew", [me, member(lead, true), member(swe1), member(swe2), member(docs)], -1),
    room("dm-scout", "Scout", "dm", [me, member(scout, true)], -4),
    room("dm-lead", "Tech Lead", "dm", [me, member(lead, true)], -12),
    room("room", "Design review", "room", [me, ben, member(lead, true)], -40, { unread: 3 }),
    room("dm-docs", "Docs", "dm", [me, member(docs, true)], -300),
    room("dm-swe1", "swe-1", "dm", [me, member(swe1, true)], -2000),
  ];
  let seq = 0;
  const msg = (roomId, id, author, kind, body, data = {}, more = {}) => ({ id, roomId, seq: (seq += 1), kind, body, authorKind: author === "me" ? "human" : "node", authorAccountId: "me", authorNodeId: author === "me" ? null : author, data, private: false, mentions: [], rootMessageId: null, clientId: null, planId: null, createdAt: at(-60 + seq), ...more });
  const step = (id, nodeId, extra) => ({ id, nodeId, handle: nodes.find((n) => n.id === nodeId)?.slug ?? nodeId, name: nodes.find((n) => n.id === nodeId)?.name ?? nodeId, brief: `Do the ${id} part.`, after: [], status: "waiting", result: null, progress: null, startedAt: null, endedAt: null, requirementIds: [], held: false, heldBy: null, outcome: "unknown", attempt: 0, attempts: [], sessionId: null, ...extra });
  const session = (id, nodeId, agentId, agent, status) => ({ id, nodeId, status, agent, agentId, model: "gpt-6.1-sol", computer: "Studio Mac", folder: "ensemble", queue: [] });
  const DIFF = ["```diff", "@@ -12,7 +12,12 @@ export function CodeBlock({ code, lang }) {", "-  return <pre>{code}</pre>;", "+  const [copied, setCopied] = useState(false);", "+  return (", "+    <figure>", "+      <CopyButton text={code} onCopied={() => setCopied(true)} />", "+      <pre>{code}</pre>", "+    </figure>", "+  );", " }", "```"].join("\n");
  const messages = {
    crew: [
      msg("crew", "c1", "me", "text", "Ship the code-block copy button, and finish #322 (traces for agent runs). Use Copilot sessions, and review both PRs before they merge."),
      msg("crew", "c2", "lead", "text", "On it. @swe-1 builds the copy button and @swe-2 finishes #322, each in its own Copilot session. I review both pull requests, then @docs checks the docs."),
      msg("crew", "plan1", "lead", "plan", "Two features, each reviewed before it merges.", {
        type: "plan", version: 4, contract: 3, missionId: "plan1", kind: "plan", leadNodeId: "lead", leadHandle: "techlead", status: "running", goal: "Ship the code-block copy button and close #322 (traces for agent runs), each reviewed",
        requirements: [{ id: "r1", text: "Code blocks get a copy button with a short tick", status: "in_progress", acceptance: [] }, { id: "r2", text: "Finish #322 and close it", status: "in_progress", acceptance: [] }], deferred: [],
        steps: [
          step("s1", "swe1", { kind: "build", executor: "session", brief: "Build the copy button for code blocks.", requirementIds: ["r1"], status: "working", attempt: 1, progress: "Editing components/chat/code-block.tsx", run: { agent: "copilot-cli", model: "gpt-6.1-sol", effort: "xhigh", context: "long_context" } }),
          step("s2", "swe2", { kind: "build", executor: "session", brief: "Finish #322: traces for agent runs.", requirementIds: ["r2"], status: "working", attempt: 1, progress: "Running the tests", run: { agent: "copilot-cli", model: "gpt-6.1-sol", effort: "xhigh", context: "long_context" } }),
          step("s3", "lead", { kind: "verify", executor: "self", brief: "Review both pull requests.", after: ["s1", "s2"] }),
          step("s4", "docs", { kind: "write", executor: "self", brief: "Check the docs cover both changes.", after: ["s3"] }),
        ],
      }),
      msg("crew", "run1", "swe1", "run", "Build the copy button for code blocks", { jobId: "j1", status: "running", agent: "copilot-cli", session: session("sess1", "swe1", "copilot-cli", "GitHub Copilot", "working"), plan: { id: "plan1", step: "s1" } }, { planId: "plan1" }),
      msg("crew", "run2", "swe2", "run", "Finish #322: traces for agent runs", { jobId: "j2", status: "waiting_approval", agent: "copilot-cli", session: session("sess2", "swe2", "copilot-cli", "GitHub Copilot", "working"), plan: { id: "plan1", step: "s2" } }, { planId: "plan1" }),
      msg("crew", "c3", "swe1", "text", "@swe-2, the trace drawer needs the job id. I left it on `RunCard` as `data.jobId`, so you can read it there."),
      msg("crew", "c4", "swe2", "text", "Thanks @swe-1. Here is the change to the code block, so we don't both edit it:\n\n" + DIFF),
      msg("crew", "c5", "swe2", "text", "Opened the pull request: https://github.com/ensemblework/ensemble/pull/335 and linked it to #322."),
      msg("crew", "q1", "swe2", "approval", "GitHub Copilot wants to run a command", { type: "run_decision", status: "pending", decisionId: "dec1", jobId: "j2", runTitle: "Finish #322: traces for agent runs", event: "permission", title: "Run npm test?", command: "npm test -- --runInBand", cwd: "/work/ensemble", options: [], allowCustom: false, recommended: null, answer: null, decision: null, answeredAt: null, private: true }, { private: true }),
      msg("crew", "c8", "me", "text", "Keep the tick short, about a second.", { replyTo: { id: "c3", seq: 6, authorKind: "node", handle: "swe-1", excerpt: "@swe-2, the trace drawer needs the job id. I left it on RunCard as data.jobId." } }),
      msg("crew", "c7", "docs", "text", "I let the Design review room know the copy button is on its way.", { tools: [{ id: "t1", name: "node_post", state: "done", summary: "Posted in “Design review”.", href: null }] }),
      msg("crew", "c6", "lead", "text", "Both sessions are running. I'll review as soon as each pull request is green:\n\n- **Copy button**: @swe-1, about 10 minutes\n- **#322 traces**: @swe-2, waiting for you to allow `npm test`"),
    ],
    "dm-scout": [
      msg("dm-scout", "d1", "me", "text", "Find three good sources on running small language models on phones, with screenshots."),
      msg("dm-scout", "d2", "scout", "text", "Here are three primary sources. I checked each link tonight and all three load.\n\n| Source | Model | On device |\n| --- | --- | ---: |\n| Phi-3 Technical Report | phi-3-mini, 3.8B | 12 tok/s |\n| Apple Foundation Models | ~3B | 30 tok/s |\n| Gemini Nano (ML Kit) | Nano v3 | 940 tok/s |\n\n1. **Phi-3** runs fully offline on an iPhone 14 once quantized to 4 bits.\n2. **Apple's on-device model** answers in about 0.6 ms per prompt token.\n3. **Gemini Nano** summarizes and rewrites through ML Kit's GenAI APIs."),
      msg("dm-scout", "d3", "scout", "text", "Screenshots of the two pages that matter, and my notes.", { media: [{ evidenceId: "e-desk", kind: "screenshot", name: "phi3-report.png", mime: "image/png", width: 1280, height: 800, caption: "Phi-3 report" }, { evidenceId: "e-phone", kind: "screenshot", name: "ml-kit.png", mime: "image/png", width: 800, height: 1280 }, { evidenceId: "e-report", kind: "report", name: "sources.md", mime: "text/markdown" }] }),
      msg("dm-scout", "d4", "me", "text", "Great. Can you also check the Llama 3.2 1B numbers?"),
      msg("dm-scout", "d5", "me", "text", "And keep it short."),
      msg("dm-scout", "a1", "scout", "approval", "@scout wants to open huggingface.co in the Ensemble browser on Studio Mac", { type: "computer", status: "pending", private: true, answer: null, answeredAt: null, deviceName: "Studio Mac", decisionId: "dec-browse", capability: "browse", label: "huggingface.co", scope: "origin", call: "Open: https://huggingface.co/meta-llama/Llama-3.2-1B", options: ["Once", "This mission", "Always for this address"] }, { private: true }),
    ],
    "dm-lead": [msg("dm-lead", "l1", "lead", "text", "Morning! Two pull requests are waiting for review in Launch crew.")],
    room: [
      msg("room", "r1", "me", "text", "Ben, can you look at the new chat layout?", {}, {}),
      { ...msg("room", "r2", "me", "text", "Sure — the bubbles read much better. One thing: the plan should not push the conversation away."), authorAccountId: "ben" },
      msg("room", "r3", "lead", "text", "Agreed, @ben. The plan now lives in the chat list under this room, and the chat keeps one line for it."),
      msg("room", "r4", "me", "text", "@techlead draft a reply to Ben, but don't send it yet.", {}, { private: true }),
      msg("room", "r5", "lead", "text", "Drafted. It waits for you in My crew.", {}, { private: true }),
    ],
    "dm-docs": [msg("dm-docs", "o1", "docs", "text", "The docs for the copy button are drafted.")],
    "dm-swe1": [msg("dm-swe1", "w1", "swe1", "text", "Ready when you are.")],
  };
  for (const row of rooms) {
    row.lastSeq = messages[row.id].length;
    row.readSeq = row.id === "room" ? row.lastSeq - 3 : row.lastSeq;
    row.last = messages[row.id].filter((item) => !item.planId).at(-1);
  }
  const jobs = {
    j1: { id: "j1", taskId: "t1", title: "Build the copy button for code blocks", kind: "code", status: "running", provider: "copilot-cli", model: "gpt-6.1-sol", modelUsed: null, reasoningEffort: "xhigh", progress: "Editing components/chat/code-block.tsx", summary: null, error: null, turns: 1, toolCalls: 6, runId: null, deviceName: "Studio Mac", yours: true, folder: "ensemble", branch: "live-test/copy-button", files: [], createdAt: at(-20), startedAt: at(-19), finishedAt: null },
    j2: { id: "j2", taskId: "t2", title: "Finish #322: traces for agent runs", kind: "code", status: "waiting_approval", provider: "copilot-cli", model: "gpt-6.1-sol", modelUsed: null, reasoningEffort: "xhigh", progress: "Running the tests", summary: null, error: null, turns: 1, toolCalls: 11, runId: "run-j2", deviceName: "Studio Mac", yours: true, folder: "ensemble", branch: "live-test/issue-322-traces", files: [], createdAt: at(-20), startedAt: at(-19), finishedAt: null },
  };
  const runs = [
    { id: "run-1", nodeId: "swe1", roomId: "crew", messageId: "run1", jobId: "j1", taskId: "t1", title: jobs.j1.title, status: "running", progress: jobs.j1.progress, summary: null, computer: "Studio Mac", createdAt: at(-20) },
    { id: "run-2", nodeId: "swe2", roomId: "crew", messageId: "run2", jobId: "j2", taskId: "t2", title: jobs.j2.title, status: "waiting_approval", progress: jobs.j2.progress, summary: null, computer: "Studio Mac", createdAt: at(-20) },
  ];
  const runStep = (index, title, status, toolCalls, output = null) => ({ index, title, status, output, toolCalls, reasoning: null, model: "gpt-6.1-sol", tokensIn: 1200, tokensOut: 300, startedAt: at(-18 + index), endedAt: status === "running" ? null : at(-17 + index), error: null });
  const steps = {
    "run-j2": [
      runStep(0, "Read the trace drawer", "done", [{ name: "read_file", args: JSON.stringify({ path: "components/chat/trace-view.tsx" }), ok: true, ms: 40 }, { name: "grep", args: JSON.stringify({ pattern: "jobId" }), ok: true, ms: 120, output: "components/chat/run-card.tsx:247" }]),
      runStep(1, "Add the job id to the drawer", "done", [{ name: "apply_patch", args: JSON.stringify({ path: "components/chat/trace-view.tsx" }), ok: true, ms: 90, output: "+ const jobId = message.data.jobId;" }]),
      runStep(2, "Run the tests", "needs_approval", [{ name: "bash", args: JSON.stringify({ command: "npm test -- --runInBand" }), ok: undefined }]),
    ],
  };
  const decisions = [{ id: "dec1", source: "copilot", event: "permission", toolName: "Bash", title: "Run npm test?", detail: { command: "npm test -- --runInBand", deviceName: "Studio Mac" }, cwd: "/work/ensemble", sessionId: "j2", canAnswer: true, status: "pending", requestedAt: at(-2), expiresAt: at(60) }];
  const approvals = [messages.crew.find((row) => row.id === "q1"), messages["dm-scout"].find((row) => row.id === "a1")];
  const boot = { me: { id: "me", name: "Mira Chen", email: "mira@fieldnote.example", verified: true }, nodes, rooms, computers: [{ id: "dev-1", name: "Studio Mac", online: true }], credits: null, invites: [], templates: { nodes: [], crews: [] }, limits: { roomPeople: 10, nodesPerPerson: 3, crewNodes: 24, pins: 25, reactions: ["👍", "❤️", "😂", "🎉", "👀", "✅", "🙏", "🔥"], declineBlockDays: 30 }, models: { default: "gpt-5-mini", options: [{ provider: "ensemble", model: "gpt-5-mini", label: "GPT-5 mini", default: true, group: "included" }] } };
  return { boot, messages, jobs, runs, decisions, approvals, steps };
}

async function open(width, theme) {
  const state = fixture();
  const context = await browser.newContext({ viewport: { width, height: width < 768 ? 844 : 900 }, deviceScaleFactor: 2, hasTouch: width < 768, isMobile: width < 768, colorScheme: theme, reducedMotion: "reduce" });
  await context.addInitScript(() => { window.EventSource = class extends EventTarget { constructor() { super(); setTimeout(() => this.onopen?.(new Event("open")), 0); } close() {} }; });
  const page = await context.newPage();
  const unexpected = new Set();
  page.on("pageerror", (error) => console.log(`pageerror ${width} ${theme}: ${error.message}`));
  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const headers = { "access-control-allow-origin": WEB, "access-control-allow-credentials": "true", "access-control-allow-methods": "GET, POST, PATCH, DELETE", "access-control-allow-headers": "content-type, accept" };
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    const json = (data, status = 200) => route.fulfill({ status, json: data, headers });
    if (path === "/api/auth/places" || path === "/api/auth/places/continue") return json({ allowed: true, places: [] });
    if (path === "/api/auth/places/release") return route.fulfill({ status: 204, headers });
    if (path === "/api/auth/me") return json({ user: state.boot.me });
    if (path === "/api/node/bootstrap") return json(state.boot);
    if (path === "/api/node/activity") return json({ approvals: state.approvals, runs: state.runs, turns: [], computers: [], credits: null });
    if (path === "/api/node/evidence") return json({ evidence: [] });
    if (path === "/api/decisions") return json({ decisions: state.decisions });
    if (path === "/api/approvals") return json({ approvals: [] });
    if (path === "/api/devices") return json({ devices: [{ id: "dev-1", name: "Studio Mac", online: true, lastSeenAt: at(0), folders: ["ensemble"] }] });
    if (path === "/api/node/models") return json(state.boot.models);
    if (path === "/api/connectors/catalog") return json({ entries: [] });
    if (path === "/api/mcp-connections") return json({ connections: [] });
    if (path === "/api/settings") return json({ settings: { runProfiles: [], defaultRunProfileId: null, node: { askBeforeBrowsing: false } }, connectors: [] });
    if (path === "/api/documents") return json({ files: [], usage: { maxFileBytes: 25000000 } });
    if (path === "/api/node/routines") return json({ routines: [] });
    if (path === "/api/node/sessions") return json({ sessions: [] });
    if (/^\/api\/node\/sessions\/[^/]+$/.test(path)) return json({ session: null }, 404);
    if (path.endsWith("/memory")) return json({ memories: [] });
    const file = /^\/api\/node\/evidence\/([^/]+)/.exec(path) ?? /\/files\/([^/]+)/.exec(path);
    if (file && FILES[file[1]]) return route.fulfill({ body: FILES[file[1]].body, headers: { ...headers, "content-type": FILES[file[1]].type } });
    const run = /^\/api\/runs\/([^/]+)$/.exec(path);
    if (run) return json({ run: { steps: state.steps[run[1]] ?? [] } });
    const job = /^\/api\/agent\/jobs\/([^/]+)(\/events)?$/.exec(path);
    if (job) return json(job[2] ? { events: [] } : { job: state.jobs[job[1]] ?? null, events: [] }, state.jobs[job[1]] ? 200 : 404);
    if (/^\/api\/node\/rooms\/[^/]+\/requests$/.test(path)) return json({ requests: [] });
    if (/^\/api\/node\/rooms\/[^/]+\/read$/.test(path)) return json({});
    if (/^\/api\/node\/rooms\/[^/]+\/space$/.test(path)) return json({ space: null });
    const plan = /^\/api\/node\/plans\/([^/]+)$/.exec(path);
    if (plan) { const card = state.messages.crew.find((row) => row.id === plan[1]); return card ? json({ message: card, runs: state.messages.crew.filter((row) => row.planId === card.id) }) : json({ error: "No plan" }, 404); }
    const messages = /^\/api\/node\/rooms\/([^/]+)\/messages$/.exec(path);
    if (messages) return json({ messages: state.messages[messages[1]] ?? [] });
    unexpected.add(`${request.method()} ${path}`);
    return json({ error: `Unmocked API: ${path}` }, 404);
  });
  return { page, context, unexpected };
}

async function settle(page) {
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(700);
}

try {
  for (const theme of themes) for (const width of widths) {
    const { page, context, unexpected } = await open(width, theme);
    const shoot = async (name) => { await settle(page); await page.screenshot({ path: `${shots}/${name}-${width}-${theme}.png` }); };
    if (scenes.includes("crew")) {
      await page.goto(`${WEB}/r/crew`);
      await page.locator(".chat-timeline").waitFor();
      await page.locator(".chat-timeline").evaluate((el) => { el.scrollTop = el.scrollHeight; });
      await shoot("crew");
      if (width >= 768) {
        await page.locator(".chat-timeline").evaluate((el) => { el.scrollTop = 0; });
        await shoot("crew-top");
      }
    }
    if (scenes.includes("panel")) {
      await page.goto(`${WEB}/r/crew`);
      await page.locator(".chat-timeline").waitFor();
      await page.locator("[data-work-receipt]").first().click();
      await shoot("panel-plan");
      if (width >= 1024) {
        await page.locator("[data-work-row]", { hasText: "swe-2" }).first().click();
        await page.locator("[data-work-panel]").getByRole("button").filter({ hasText: "tool calls" }).first().click().catch(() => {});
        await page.waitForTimeout(500);
        await shoot("panel-session");
        await page.getByRole("button", { name: "All work here" }).click();
      } else {
        await page.keyboard.press("Escape");
        await page.getByRole("button", { name: /^Work here/ }).click();
      }
      await shoot("panel-overview");
      if (width < 1024) await page.keyboard.press("Escape");
    }
    if (scenes.includes("states")) {
      // A reply to a node's message, and a message jumped to from search (its surface warms for a moment).
      await page.goto(`${WEB}/r/crew#m-c3`);
      await page.locator(".chat-timeline").waitFor();
      await page.waitForTimeout(300);
      await page.screenshot({ path: `${shots}/jump-${width}-${theme}.png` });
      await page.locator("#m-c8").scrollIntoViewIfNeeded();
      await shoot("reply");
      // A private message in a room with other people (My crew), and the composer set to "Ask my nodes".
      await page.goto(`${WEB}/r/room`);
      await page.locator(".chat-timeline").waitFor();
      await page.getByRole("tab", { name: /My crew/ }).click();
      await page.getByRole("radio", { name: "Ask my nodes" }).click().catch(() => {});
      await shoot("private");
    }
    if (scenes.includes("dm")) {
      await page.goto(`${WEB}/r/dm-scout`);
      await page.locator(".chat-timeline").waitFor();
      await shoot("dm");
      await page.locator(".chat-timeline").evaluate((el) => { el.scrollTop = 0; });
      await shoot("dm-top");
    }
    if (scenes.includes("room")) {
      await page.goto(`${WEB}/r/room`);
      await page.locator(".chat-timeline").waitFor();
      await shoot("room");
    }
    if (scenes.includes("home")) {
      await page.goto(`${WEB}/chat`);
      await shoot("home");
    }
    if (scenes.includes("collapsed") && width >= 768) {
      await page.goto(`${WEB}/r/crew`);
      await page.getByRole("button", { name: "Collapse conversations" }).click();
      await shoot("collapsed");
      await page.getByRole("button", { name: "Expand conversations" }).click();
    }
    if (scenes.includes("settings")) {
      await page.goto(`${WEB}/r/dm-scout`);
      await page.locator(".chat-timeline").waitFor();
      await page.getByRole("button", { name: "Scout's settings" }).first().click();
      await shoot("settings");
    }
    if (scenes.includes("pages")) {
      for (const [name, path] of [["page-new", "/new"], ["page-settings", "/settings"], ["page-sessions", "/sessions"], ["page-routines", "/routines"], ["page-connections", "/connections"]]) {
        await page.goto(`${WEB}${path}`);
        await shoot(name);
      }
    }
    if (unexpected.size) console.log(`unmocked (${width} ${theme}): ${[...unexpected].join(", ")}`);
    await context.close();
  }
} finally {
  await browser.close();
}
console.log(`Gallery in ${shots}`);
