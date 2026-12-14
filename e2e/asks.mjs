/**
 * Local, stateful browser fixture for the owner's rule on asks (Ensemble docs/35 §8.6): every question a node or its
 * run asks shows in full in the chat where it was asked and stays there until answered, a plan step's question too;
 * a strip above the composer, folded by default, opens each in place ("1 of 3"); answered in the chat, in
 * Ensemble's Needs me or on the phone, it settles here at once, with no reload, even when this page missed the card's
 * own update (`node.needs` re-reads the open cards). At 375 and 1440 px. Never points at a hosted account or calls a
 * model. Run like e2e/chat-ui.mjs (docs/05 › Browser regression); NODE_CHAT_SHOTS saves the screenshots.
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
const NOW = Date.now();
const at = (minutes) => new Date(NOW + minutes * 60_000).toISOString();

function fixture() {
  const avatar = { shape: "orb", color: "#D7B56F", eyes: "dot" };
  // Ask mode: no question is answered quietly by a permission mode here.
  const node = (id, slug, name) => ({ id, slug, name, role: "", model: "gpt-5-mini", provider: "ensemble", ownerId: "me", avatar, status: "active", charter: "", autonomy: { permissionMode: "ask" }, runProfileId: null, templateId: null, createdAt: at(-600) });
  const nodes = [node("lead", "techlead", "Tech Lead"), node("swe", "swe-2", "swe-2"), node("docs", "docs", "Docs")];
  const me = { id: "person", kind: "person", handle: "mira", accountId: "me", name: "Mira", role: "owner", responsibility: null, me: true };
  const member = (row, lead = false) => ({ id: row.id, kind: "node", handle: row.slug, accountId: "me", lead, representative: lead, node: row });
  const room = { id: "crew", title: "Launch crew", kind: "crew", members: [me, member(nodes[0], true), member(nodes[1]), member(nodes[2])], createdBy: "me", lastSeq: 0, lastMessageAt: at(-1), pinned: [], invites: [], leadNodeIds: ["lead"], readSeq: 0, unread: 0 };
  let seq = 0;
  const msg = (id, author, kind, body, data = {}, more = {}) => ({ id, roomId: "crew", seq: (seq += 1), kind, body, authorKind: author === "me" ? "human" : "node", authorAccountId: "me", authorNodeId: author === "me" ? null : author, data, private: false, mentions: [], rootMessageId: null, clientId: null, planId: null, createdAt: at(-60 + seq), ...more });
  const step = (id, nodeId, extra) => ({ id, nodeId, handle: nodes.find((n) => n.id === nodeId)?.slug ?? nodeId, name: nodes.find((n) => n.id === nodeId)?.name ?? nodeId, brief: `Do the ${id} part.`, after: [], status: "waiting", result: null, progress: null, startedAt: null, endedAt: null, requirementIds: [], held: false, heldBy: null, outcome: "unknown", attempt: 0, attempts: [], sessionId: null, ...extra });
  const messages = [
    msg("c1", "me", "text", "Finish #322 (traces for agent runs) and post the release notes when they are ready."),
    msg("c2", "lead", "text", "On it. @swe-2 finishes #322 in a Copilot session, then @docs drafts the notes."),
    msg("plan1", "lead", "plan", "One feature, reviewed before it merges.", {
      type: "plan", version: 4, contract: 3, missionId: "plan1", kind: "plan", leadNodeId: "lead", leadHandle: "techlead", status: "running", goal: "Close #322 (traces for agent runs), reviewed",
      requirements: [{ id: "r1", text: "Finish #322 and close it", status: "in_progress", acceptance: [] }], deferred: [],
      steps: [step("s1", "swe", { kind: "build", executor: "session", brief: "Finish #322: traces for agent runs.", requirementIds: ["r1"], status: "working", attempt: 1, progress: "Running the tests" }), step("s2", "lead", { kind: "verify", executor: "self", brief: "Review the pull request.", after: ["s1"] })],
    }),
    msg("run2", "swe", "run", "Finish #322: traces for agent runs", { jobId: "j2", status: "waiting_approval", agent: "copilot-cli", plan: { id: "plan1", step: "s1" } }, { planId: "plan1" }),
    // A plan step's question: before, it showed only in the tray and the work panel, never in the chat.
    msg("q1", "swe", "approval", "GitHub Copilot wants to run a command", { type: "run_decision", status: "pending", decisionId: "dec1", jobId: "j2", runTitle: "Finish #322: traces for agent runs", event: "permission", title: "Run npm test?", command: "npm test -- --runInBand", cwd: "/work/ensemble", options: [], allowCustom: false, recommended: null, answer: null, decision: null, answeredAt: null, private: true, plan: { id: "plan1", step: "s1" } }, { private: true, planId: "plan1" }),
    msg("c3", "lead", "text", "While the tests wait: I need to check the hosting dashboard for the deploy window."),
    msg("a1", "lead", "approval", "@techlead wants to open vercel.com in the Ensemble browser on Studio Mac", { type: "computer", status: "pending", private: true, answer: null, answeredAt: null, deviceName: "Studio Mac", decisionId: "dec-browse", capability: "browse", label: "vercel.com", scope: "origin", call: "Open: https://vercel.com/ensemble/deployments", options: ["Once", "This mission", "Always for this address"] }, { private: true }),
    msg("p1", "docs", "approval", "Draft: the release notes are ready. Traces for agent runs now show every tool call with its timing.", { type: "post", status: "pending", private: true }, { private: true }),
  ];
  room.lastSeq = seq;
  room.readSeq = seq;
  room.last = messages.at(-1);
  const decisions = [
    { id: "dec1", source: "ensemble", event: "permission", toolName: "Bash", title: "Run npm test?", detail: { command: "npm test -- --runInBand", deviceName: "Studio Mac", jobId: "j2" }, cwd: "/work/ensemble", sessionId: "j2", canAnswer: true, status: "pending", requestedAt: at(-2), expiresAt: at(60) },
    { id: "dec-browse", source: "ensemble", event: "permission", toolName: "Computer tools", title: "Open vercel.com", detail: { deviceName: "Studio Mac" }, cwd: null, sessionId: null, canAnswer: true, status: "pending", requestedAt: at(-1), expiresAt: at(60) },
  ];
  const boot = { me: { id: "me", name: "Mira Chen", email: "mira@fieldnote.example", verified: true }, nodes, rooms: [room], computers: [{ id: "dev-1", name: "Studio Mac", online: true }], credits: null, invites: [], templates: { nodes: [], crews: [] }, limits: { roomPeople: 10, nodesPerPerson: 3, crewNodes: 24, pins: 25, reactions: ["👍", "❤️", "😂", "🎉", "👀", "✅", "🙏", "🔥"], declineBlockDays: 30 }, models: { default: "gpt-5-mini", options: [{ provider: "ensemble", model: "gpt-5-mini", label: "GPT-5 mini", default: true, group: "included" }] } };
  // Waiting runs as Ensemble lists them: swe-2's, whose question has its card here; and one whose question is held for the
  // plan's lead, which waits on nobody. Neither is a strip entry of its own.
  decisions.push({ id: "dec8", source: "ensemble", event: "question", toolName: "question", title: "Which branch?", detail: { jobId: "j8", heldForLead: { nodeId: "lead", turnId: "t", at: at(-1) } }, cwd: null, sessionId: "j8", canAnswer: true, status: "pending", requestedAt: at(-1), expiresAt: at(60) });
  const run = (jobId, title) => ({ id: `run-${jobId}`, nodeId: "swe", roomId: "crew", messageId: "run2", jobId, taskId: `t-${jobId}`, title, status: "waiting_approval", progress: null, summary: null, computer: "Studio Mac", createdAt: at(-1) });
  // Only in the activity feed: an older question that is not on the pages loaded (added later).
  return { boot, messages, decisions, older: [], runs: [run("j2", "Finish #322: traces for agent runs"), run("j8", "Pick the branch")], run, fail: null };
}

const answeredRun = (data) => ({ ...data, status: "answered", decision: "allow", answer: null, answeredAt: at(0), answeredBy: "owner" });

try {
  for (const width of widths) {
    const state = fixture();
    const phone = width < 768;
    const context = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, deviceScaleFactor: 2, hasTouch: phone, isMobile: phone, colorScheme: phone ? "light" : "dark", reducedMotion: "reduce" });
    await context.addInitScript(() => {
      window.__nodeEvents = [];
      window.EventSource = class extends EventTarget {
        constructor() { super(); window.__nodeEvents.push(this); setTimeout(() => this.onopen?.(new Event("open")), 0); }
        close() { window.__nodeEvents = window.__nodeEvents.filter((item) => item !== this); }
      };
    });
    const page = await context.newPage();
    const errors = [];
    const unexpected = new Set();
    const reread = [];
    page.on("pageerror", (error) => errors.push(error.message));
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
      if (path === "/api/node/activity") return json({ approvals: [...state.older, ...state.messages].filter((row) => row.kind === "approval" && row.data.status === "pending"), runs: state.runs, turns: [], computers: [], credits: null });
      if (path === "/api/node/evidence") return json({ evidence: [] });
      if (path === "/api/decisions") return json({ decisions: new URL(request.url()).searchParams.get("status") === "recent" ? [] : state.decisions });
      if (path === "/api/approvals") return json({ approvals: [] });
      if (path === "/api/devices") return json({ devices: [{ id: "dev-1", name: "Studio Mac", online: true, lastSeenAt: at(0), folders: ["ensemble"] }] });
      if (path === "/api/node/models") return json(state.boot.models);
      if (path === "/api/connectors/catalog") return json({ entries: [] });
      if (path === "/api/mcp-connections") return json({ connections: [] });
      if (path === "/api/settings") return json({ settings: { runProfiles: [], defaultRunProfileId: null, node: { askBeforeBrowsing: false } }, connectors: [] });
      if (path === "/api/documents") return json({ files: [], usage: { maxFileBytes: 25000000 } });
      if (path === "/api/node/routines") return json({ routines: [] });
      if (path === "/api/node/sessions") return json({ sessions: [] });
      if (path.endsWith("/memory")) return json({ memories: [] });
      if (/^\/api\/agent\/jobs\/[^/]+(\/events)?$/.test(path)) return json({ error: "No job" }, 404);
      if (/^\/api\/node\/rooms\/[^/]+\/requests$/.test(path)) return json({ requests: [] });
      if (/^\/api\/node\/rooms\/[^/]+\/(read|watch)$/.test(path)) return json({});
      if (/^\/api\/node\/rooms\/[^/]+\/space$/.test(path)) return json({ space: null });
      const plan = /^\/api\/node\/plans\/([^/]+)$/.exec(path);
      if (plan) { const card = state.messages.find((row) => row.id === plan[1]); return card ? json({ message: card, runs: state.messages.filter((row) => row.planId === card.id) }) : json({ error: "No plan" }, 404); }
      if (/^\/api\/node\/rooms\/[^/]+\/messages$/.test(path)) return json({ messages: state.messages });
      const one = /^\/api\/node\/messages\/([^/]+)$/.exec(path);
      if (one && request.method() === "GET") {
        reread.push(one[1]);
        const row = [...state.older, ...state.messages].find((item) => item.id === one[1]);
        return row ? json({ message: row }) : json({ error: "No message" }, 404);
      }
      const decide = /^\/api\/decisions\/([^/]+)\/decide$/.exec(path);
      if (decide && request.method() === "POST") {
        // Slow on purpose: the strip keeps the card it was answered in, sending, until Ensemble says so.
        await new Promise((resolve) => setTimeout(resolve, 1500));
        if (state.fail === decide[1]) {
          state.fail = null;
          return json({ error: "Studio Mac is offline. Try again when it is back." }, 503);
        }
        const row = state.messages.find((item) => item.data.decisionId === decide[1]);
        if (row) row.data = { ...row.data, status: "allowed", answer: request.postDataJSON().reason ?? "Once", answeredAt: at(0) };
        state.decisions = state.decisions.filter((item) => item.id !== decide[1]);
        return json({ decision: { id: decide[1], status: "decided" } });
      }
      const settle = /^\/api\/node\/approvals\/([^/]+)$/.exec(path);
      if (settle && request.method() === "POST") {
        if (state.slowSettle) {
          state.slowSettle = false;
          await new Promise((resolve) => setTimeout(resolve, 1200));
        }
        const row = [...state.older, ...state.messages].find((item) => item.id === settle[1]);
        row.data = { ...row.data, status: request.postDataJSON().decision === "approve" ? "posted" : "discarded" };
        return json({ message: row });
      }
      unexpected.add(`${request.method()} ${path}`);
      return json({ error: `Unmocked API: ${path}` }, 404);
    });
    const emit = (type, data) => page.evaluate(({ type, data }) => { for (const source of window.__nodeEvents) source.dispatchEvent(new MessageEvent(type, { data: JSON.stringify(data) })); }, { type, data });
    const shoot = async (name) => { await page.waitForTimeout(500); if (shots) await page.screenshot({ path: `${shots}/node-web-${name}-${width}.png` }); };
    const strip = page.getByRole("region", { name: "Questions for you", exact: true });
    const card = (id) => page.locator(`#m-${id}`);

    // A cold dev server compiles the page on its first visit and may reload it: let that happen before checking.
    if (width === widths[0]) {
      await page.goto(`${WEB}/r/crew`);
      await page.locator(".chat-timeline").waitFor({ timeout: 120_000 }).catch(() => undefined);
      await page.waitForLoadState("networkidle").catch(() => undefined);
      await page.waitForTimeout(4000);
    }
    await page.goto(`${WEB}/r/crew`);
    await page.locator(".chat-timeline").waitFor();
    await strip.waitFor();

    // 1. Every question is in the chat, in full, where it was asked: the plan step's too.
    for (const [id, words] of [["q1", "Run npm test?"], ["a1", "vercel.com"], ["p1", "Post this in “Launch crew” for you?"]]) {
      await card(id).waitFor().catch(async (error) => {
        if (shots) await page.screenshot({ path: `${shots}/debug-${width}.png` });
        console.log("errors:", errors, "unmocked:", [...unexpected], await page.locator("[id^=m-]").evaluateAll((els) => els.map((el) => el.id)));
        throw error;
      });
      assert.ok((await card(id).innerText()).includes(words), `${width}: ${id} shows in full in the chat`);
    }
    assert.equal(await card("q1").getByRole("button", { name: "Allow once", exact: true }).isVisible(), true, `${width}: the plan step's question is answerable in the chat`);
    assert.equal(await strip.getAttribute("data-ask-count"), "3", `${width}: the strip counts what waits`);
    const stripText = await strip.innerText();
    assert.ok(stripText.includes("Needs you") && stripText.includes("1 of 3"), `${width}: Needs you, 1 of 3`);
    assert.equal(await strip.locator(".ask-tray-body").count(), 0, `${width}: folded by default`);
    // Every inline ask card's head says so: Needs you, who asks.
    assert.ok((await card("a1").innerText()).includes("Needs you"), `${width}: the card's head says Needs you`);
    assert.equal(await page.locator("main").evaluate((el) => el.scrollWidth <= el.clientWidth + 2), true, `${width}px fits`);
    await page.locator(".chat-timeline").evaluate((el) => { el.scrollTop = el.scrollHeight; });
    await shoot("pending");

    // 2. Answer opens the same card inside the strip, so the chat keeps its place; the arrows go to the next; the chevron folds it.
    await strip.getByRole("button", { name: /^Answer:/ }).click();
    await strip.locator(".ask-tray-body").waitFor();
    assert.ok((await strip.locator(".ask-tray-body").innerText()).includes("Run npm test?"), `${width}: the oldest question opens in the strip`);
    await strip.getByRole("button", { name: "Next question", exact: true }).click();
    await page.waitForTimeout(200);
    assert.ok((await strip.locator(".ask-tray-body").innerText()).includes("vercel.com"), `${width}: the next one`);
    assert.ok((await strip.innerText()).includes("2 of 3"));
    await shoot("strip-open");
    await strip.getByRole("button", { name: "Fold the question", exact: true }).click();
    await strip.locator(".ask-tray-body").waitFor({ state: "hidden" });
    // The chat list's "3 questions for you" opens the strip, and again after it was folded.
    if (!phone) {
      for (let round = 0; round < 2; round += 1) {
        await page.getByRole("button", { name: /3 questions for you/ }).first().click();
        await strip.locator(".ask-tray-body").waitFor({ timeout: 3000 });
        await strip.getByRole("button", { name: "Fold the question", exact: true }).click();
        await strip.locator(".ask-tray-body").waitFor({ state: "hidden" });
      }
    }

    // 3. Answered inside the strip: the card stays there, sending, until Ensemble's answer comes back; then the strip goes on.
    for (let step = 0; step < 3 && !(await strip.innerText()).includes("vercel.com"); step += 1) await strip.getByRole("button", { name: "Next question", exact: true }).click();
    await strip.getByRole("button", { name: /^Answer:/ }).click();
    await strip.locator(".ask-tray-body").waitFor();
    assert.ok((await strip.locator(".ask-tray-body").innerText()).includes("vercel.com"), `${width}: the strip opens the one it names`);
    await strip.locator(".ask-tray-body").getByRole("button", { name: "Just once", exact: true }).click();
    await page.waitForTimeout(400);
    assert.ok((await strip.innerText()).includes("Sending…"), `${width}: sending, in the strip`);
    assert.ok((await strip.locator(".ask-tray-body").innerText()).includes("vercel.com"), `${width}: the card stays while its answer is on its way`);
    assert.equal(await strip.getByRole("button", { name: "Fold the question", exact: true }).isDisabled(), true, `${width}: it cannot be folded away while sending`);
    assert.equal(await strip.getByRole("button", { name: "Next question", exact: true }).isDisabled(), true, `${width}: nor left for another`);
    await shoot("strip-sending");
    await page.waitForFunction(() => document.querySelector("[data-ask-tray]")?.getAttribute("data-ask-count") === "2", null, { timeout: 5000 });
    await card("a1").locator("[data-checkpoint]").waitFor();
    assert.ok(!(await strip.locator(".ask-tray-body").innerText()).includes("vercel.com"), `${width}: then the next one`);

    // 3b. A failed answer in the strip: the card stays, with Ensemble's reason and its buttons back.
    state.fail = "dec1";
    for (let step = 0; step < 3 && !(await strip.locator(".ask-tray-body").innerText()).includes("Run npm test?"); step += 1) await strip.getByRole("button", { name: "Next question", exact: true }).click();
    await strip.locator(".ask-tray-body").getByRole("button", { name: "Allow once", exact: true }).click();
    await strip.locator(".ask-tray-body").getByText("Studio Mac is offline", { exact: false }).waitFor({ timeout: 5000 });
    assert.equal(await strip.locator(".ask-tray-body").getByRole("button", { name: "Allow once", exact: true }).isEnabled(), true, `${width}: it can be answered again`);
    assert.equal(await strip.getAttribute("data-ask-count"), "2");
    await shoot("strip-failed");
    await strip.getByRole("button", { name: "Fold the question", exact: true }).click();
    await strip.getByRole("button", { name: /^Answer:/ }).click();
    assert.ok(await strip.locator(".ask-tray-body").getByText("Studio Mac is offline", { exact: false }).isVisible(), `${width}: the reason is still there when it opens again`);
    await strip.getByRole("button", { name: "Fold the question", exact: true }).click();

    // 4. Answered in Ensemble's Needs me while this page missed the card's own update: `node.needs` naming it settles it here.
    const q1 = state.messages.find((row) => row.id === "q1");
    q1.data = answeredRun(q1.data);
    state.decisions = state.decisions.filter((row) => row.id !== "dec1");
    reread.length = 0;
    await emit("node.needs", { kind: "decision", id: "dec1" });
    await page.waitForFunction(() => document.querySelector("[data-ask-tray]")?.getAttribute("data-ask-count") === "1", null, { timeout: 5000 });
    assert.deepEqual([...new Set(reread)], ["q1"], `${width}: only the card it is about was read again`);
    await card("q1").locator("[data-checkpoint]").waitFor();
    assert.equal(await card("q1").getByRole("button", { name: "Allow once", exact: true }).count(), 0, `${width}: no buttons left on the answered card`);

    // 5. Answered in the chat while the strip shows the same card: the copy there takes no press meanwhile; then the strip goes.
    await strip.getByRole("button", { name: /^Answer:/ }).click();
    await strip.locator(".ask-tray-body").getByRole("button", { name: "Post", exact: true }).waitFor();
    state.slowSettle = true;
    await card("p1").getByRole("button", { name: "Post", exact: true }).click();
    await page.waitForFunction(() => document.querySelector(".ask-tray-body")?.hasAttribute("inert") === true, null, { timeout: 2000 });
    await strip.waitFor({ state: "detached", timeout: 5000 });
    await card("p1").locator("[data-checkpoint]").waitFor();
    await page.locator(".chat-timeline").evaluate((el) => { el.scrollTop = el.scrollHeight; });
    await shoot("answered");

    // 6. A question older than the pages loaded is in the strip all the same (from the activity feed), answered there.
    state.older.push({ ...state.messages.find((row) => row.id === "p1"), id: "o1", seq: 0, body: "Draft: the launch post for the blog.", data: { type: "post", status: "pending", private: true }, createdAt: at(-600) });
    await emit("node.needs", { kind: "approval", id: "o1" });
    await strip.waitFor({ timeout: 5000 });
    assert.equal(await card("o1").count(), 0, `${width}: not on the pages loaded`);
    await strip.getByRole("button", { name: /^Answer:/ }).click();
    await strip.locator(".ask-tray-body").getByRole("button", { name: "Post", exact: true }).click();
    await strip.waitFor({ state: "detached", timeout: 5000 });

    // 7. A run's question Needs me lists with no card here: the strip names it and answers it in place.
    state.decisions.push({ id: "dec9", source: "ensemble", event: "permission", toolName: "Bash", title: "Run the deploy script?", detail: { command: "./deploy.sh docs", jobId: "j9" }, cwd: "/work/ensemble", sessionId: "j9", canAnswer: true, status: "pending", requestedAt: at(0), expiresAt: at(60) });
    state.runs.push(state.run("j9", "Deploy the docs"));
    await emit("node.needs", { kind: "decision", id: "dec9" });
    await strip.waitFor({ timeout: 5000 });
    assert.equal(await strip.getAttribute("data-ask-count"), "1", `${width}: the held and the carded runs are no entries`);
    assert.ok((await strip.innerText()).includes("Run the deploy script?"), `${width}: the run's question is named`);
    await strip.getByRole("button", { name: /^Answer:/ }).click();
    await strip.locator(".ask-tray-body").getByText("./deploy.sh docs").waitFor();
    await shoot("run-question");
    await strip.locator(".ask-tray-body").getByRole("button", { name: /^Allow/ }).first().click();
    await strip.waitFor({ state: "detached", timeout: 5000 });

    assert.deepEqual(errors, [], `${width}: no page errors`);
    if (unexpected.size) console.log(`unmocked at ${width}: ${[...unexpected].join(", ")}`);
    await context.close();
    console.log(`asks ${width}px: ok`);
  }
} finally {
  await browser.close();
}
