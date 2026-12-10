"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Download, FolderOpen, Pause, Play, SquareTerminal, Trash2 } from "lucide-react";
import { browserModeMemory, nodePermissionMode, PERMISSION_MODES, permissionModePatch, type PermissionMode } from "@/lib/agent-permission";
import { api, ApiError } from "@/lib/api";
import { CLI_COMMAND, ENSEMBLE_LINKS } from "@/lib/config";
import { liveDevices } from "@/lib/ensemble";
import { evidenceItems } from "@/lib/evidence";
import { handleProblem, refusedField } from "@/lib/crew";
import { keys, useBootstrap, useDevices, useNodeCaptures, useOwnerSettings } from "@/lib/hooks";
import { runProfileFor, runProfileLine } from "@/lib/owner-settings";
import { toast, toastError } from "@/lib/toast";
import { useSharedSurfaces } from "@/lib/embed-client";
import type { Avatar, NodeFull } from "@/lib/types";
import { ModelPicker } from "./model-picker";
import { HandleInput } from "./handle-input";
import { AppearancePicker, nodeTint } from "./node-avatar";
import { NodeCompanion } from "./node-companion";
import { NodeMemories } from "./node-memory";
import { EvidenceGallery } from "./chat/evidence";
import { NodeRoutines } from "./routines";
import { Button, External, Field, Input, Notice, Pill, Segmented, Spinner, Switch, Textarea } from "./ui";

function Section({ title, hint, children }: { title: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <section className="space-y-3.5">
      <div>
        <h3 className="text-[14px] font-semibold">{title}</h3>
        {hint ? <p className="mt-0.5 text-xs leading-5 text-muted">{hint}</p> : null}
      </div>
      {children}
    </section>
  );
}

function Choice({ name, checked, onChange, title, hint }: { name: string; checked: boolean; onChange: () => void; title: string; hint: string }) {
  return (
    <label className="flex items-start gap-2 text-sm">
      <input type="radio" name={name} checked={checked} onChange={onChange} className="mt-1 accent-[rgb(var(--accent))]" />
      <span>
        <strong>{title}</strong><span className="text-muted">: {hint}</span>
      </span>
    </label>
  );
}

/** The node's own screenshots and videos on my computers, newest first; held ones wait on their card. */
function NodeCaptures({ node }: { node: NodeFull }) {
  const captures = useNodeCaptures(node.id);
  const [all, setAll] = useState(false);
  const items = useMemo(() => evidenceItems(captures.data), [captures.data]);
  if (captures.isLoading) return <Spinner />;
  if (captures.error) return <p className="text-sm text-danger">{captures.error.message}</p>;
  if (!items.length) return <p className="text-sm text-muted">Nothing yet.</p>;
  const shown = all ? items : items.slice(0, 9);
  return (
    <div className="space-y-2">
      <EvidenceGallery items={shown} label={`${node.name}'s captures`} />
      {items.length > shown.length ? (
        <button type="button" onClick={() => setAll(true)} className="text-xs link-quiet">
          Show all {items.length}
        </button>
      ) : null}
    </div>
  );
}

/** Which run profile the node's agent sessions use when a message names none, and what that profile runs. */
function AgentSessions({ node }: { node: NodeFull }) {
  const settings = useOwnerSettings();
  if (!settings.data) return null;
  const profile = runProfileFor(settings.data, node.runProfileId);
  return (
    <p className="flex items-start gap-2 rounded-xl border border-line bg-bg px-3 py-2 text-xs text-muted" data-run-profile={profile.id}>
      <SquareTerminal size={14} className="mt-0.5 shrink-0 text-muted" aria-hidden />
      <span className="min-w-0">
        Agent sessions use: <span className="font-medium text-ink">{profile.name}</span> ({runProfileLine(profile)}), unless your message names another agent or model.{" "}
        <External href={ENSEMBLE_LINKS.runProfiles} icon className="whitespace-nowrap link-quiet">
          Run profiles
        </External>
      </span>
    </p>
  );
}

/** The node's settings, one part at a time (the pane stays short enough to read). */
const TABS = [
  { id: "profile", label: "Profile" },
  { id: "model", label: "Model" },
  { id: "permissions", label: "Permissions" },
  { id: "routines", label: "Routines" },
  { id: "captures", label: "Captures" },
  { id: "memory", label: "Memory" },
] as const;

/** Helpers a node may have working at once: 4 unless its owner changes it; 0 is no limit. */
const HELPER_COUNTS = [1, 2, 4, 6, 8, 12, 16];

/**
 * Everything about one node, in one place: name and handle, look, role, the chat model it thinks
 * with, its instructions, what it may do, its routines, what it captured on my computers, its memory,
 * pausing it, exporting its chat and deleting it.
 */
export function NodeSettings({ node, onExport }: { node: NodeFull; onExport?: () => void }) {
  const embedded = useSharedSurfaces();
  const client = useQueryClient();
  const [tab, setTab] = useState<(typeof TABS)[number]["id"]>("profile");
  const router = useRouter();
  const [name, setName] = useState(node.name);
  const [slug, setSlug] = useState(node.slug);
  const [role, setRole] = useState(node.role);
  const [charter, setCharter] = useState(node.charter);
  const [avatar, setAvatar] = useState<Avatar>(node.avatar);
  const [error, setError] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<{ name?: string; slug?: string }>({});
  const [busy, setBusy] = useState<string | null>(null);
  const devices = useDevices();
  const boot = useBootstrap();
  const sharedRooms = node.autonomy?.sharedRooms ?? "ask";
  const computerFiles = node.autonomy?.computerFiles === true;
  const computerWork = node.autonomy?.computerWork ?? "auto";
  const createNodes = node.autonomy?.createNodes ?? "ask";
  const helpers = typeof node.autonomy?.helpers === "number" ? node.autonomy.helpers : 4;
  const [permissionMode, setPermissionMode] = useState<PermissionMode>(() => nodePermissionMode(node, browserModeMemory()));
  useEffect(() => {
    setPermissionMode(nodePermissionMode(node, browserModeMemory()));
  }, [node]);
  const helperCounts = [...new Set([...HELPER_COUNTS, ...(helpers > 0 ? [helpers] : [])])].sort((a, b) => a - b);
  const paused = node.status === "paused";
  const folders = liveDevices(devices.data ?? []).flatMap((device) => device.folders.map((folder) => `${folder} (${device.name})`));
  const handle = slug.trim();
  const otherHandles = useMemo(() => new Set((boot.data?.nodes ?? []).filter((row) => row.id !== node.id).map((row) => row.slug)), [boot.data?.nodes, node.id]);
  const slugProblem = handle !== node.slug ? handleProblem(handle, otherHandles) : null;
  const dirty = name.trim() !== node.name || handle !== node.slug || role.trim() !== node.role || charter !== node.charter || JSON.stringify(avatar) !== JSON.stringify(node.avatar);
  useEffect(() => setFieldError({}), [name, slug]);

  const refresh = () => client.invalidateQueries({ queryKey: keys.bootstrap });

  const save = async () => {
    setError(null);
    if (slugProblem) return setFieldError({ slug: slugProblem });
    setBusy("save");
    try {
      await api(`/api/node/nodes/${node.id}`, {
        method: "PATCH",
        body: { name: name.trim(), role: role.trim(), charter, avatar, ...(handle !== node.slug ? { slug: handle } : {}) },
      });
      await refresh();
      toast("Saved.", "ok");
    } catch (failure) {
      const field = failure instanceof ApiError ? refusedField(failure.status, failure.message) : null;
      if (field) setFieldError({ [field]: (failure as Error).message });
      else setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setBusy(null);
    }
  };

  /** The model and what the node may do save as soon as they change. */
  const change = async (body: Record<string, unknown>, done: string) => {
    try {
      await api(`/api/node/nodes/${node.id}`, { method: "PATCH", body });
      await refresh();
      toast(done, "ok");
    } catch (failure) {
      toastError(failure);
    }
  };

  const togglePause = async () => {
    setBusy("pause");
    await change({ status: paused ? "active" : "paused" }, paused ? `${node.name} is back.` : `${node.name} is paused and stopped what it was doing.`);
    setBusy(null);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col items-center gap-3 rounded-[20px] bg-ink/[.035] px-4 pb-4 pt-5 text-center" style={nodeTint(avatar)}>
        <NodeCompanion node={node} avatar={avatar} size={80} profile />
        <div className="min-w-0 max-w-full">
          <div className="node-ink truncate text-lg font-semibold tracking-[-0.01em]">{node.name}</div>
          <div className="truncate text-[13px] text-faint">@{node.slug}{node.role ? ` · ${node.role}` : ""}</div>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <Pill tone={paused ? "warn" : "ok"}>{paused ? "Paused" : "Active"}</Pill>
          <Button size="sm" tone={paused ? "primary" : "ghost"} busy={busy === "pause"} onClick={() => void togglePause()}>
            {paused ? <Play size={13} /> : <Pause size={13} />} {paused ? `Resume ${node.name}` : "Pause"}
          </Button>
          {onExport ? <Button size="sm" tone="ghost" onClick={onExport}><Download size={13} /> Export chat</Button> : null}
        </div>
        <p className="max-w-sm text-xs leading-5 text-faint">{paused ? "Paused: it is not doing anything. A message from you, here or anywhere you mention it, wakes it again." : "Pause stops everything it is doing, including its work on your computer, and it tells you what it stopped."}</p>
      </div>
      {error ? <Notice tone="error">{error}</Notice> : null}

      <div className="scroll-thin sticky -top-4 z-10 -mx-4 overflow-x-auto bg-sidebar px-4 py-2 [mask-image:linear-gradient(to_right,#000_calc(100%-28px),transparent)]" role="tablist" aria-label={`${node.name}'s settings`}>
        <div className="flex w-max gap-1">
          {TABS.filter((row) => !embedded || row.id !== "routines").map((row) => (
            <button key={row.id} type="button" role="tab" aria-selected={tab === row.id} onClick={() => setTab(row.id)}
              className={`h-8 rounded-full px-2.5 text-[12.5px] transition-colors duration-100 ${tab === row.id ? "bg-raised font-medium text-ink" : "text-muted hover:bg-raised/60 hover:text-ink"}`}>
              {row.label}
            </button>
          ))}
        </div>
      </div>

      {tab === "profile" ? <Section title="Name and look">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Name" error={fieldError.name}>
            <Input value={name} onChange={(event) => setName(event.target.value)} maxLength={60} />
          </Field>
          <Field label="Handle" error={fieldError.slug ?? slugProblem} hint="How you @mention it.">
            <HandleInput value={slug} onValue={setSlug} invalid={Boolean(fieldError.slug ?? slugProblem)} aria-label="Handle" />
          </Field>
        </div>
        <Field label="Role">
          <Input value={role} onChange={(event) => setRole(event.target.value)} maxLength={40} />
        </Field>
        <Field label="Appearance" group>
          <AppearancePicker value={avatar} onChange={setAvatar} preview={false} />
        </Field>
        <Field label="Instructions" hint="Private guidelines for this node: how it works, what it should care about.">
          <Textarea value={charter} onChange={(event) => setCharter(event.target.value)} rows={7} maxLength={8000} />
        </Field>
        <Button onClick={() => void save()} busy={busy === "save"} disabled={!dirty || !name.trim() || !role.trim() || Boolean(slugProblem)}>
          Save
        </Button>
      </Section>

      : null}

      {tab === "model" ? <Section title="Model" hint="The model this node thinks and talks with. The coding agents it runs on your computer use their own models, from your run profile unless you name one.">
        <ModelPicker value={{ provider: node.provider, model: node.model }} onChange={(next) => void change({ provider: next.provider, model: next.model }, "Model saved.")} />
        <Field label="Thinking" group hint="Low answers fastest and is enough for most of what a node does: the hard work runs in your coding agents. Models without a thinking setting ignore it.">
          <Segmented
            label="Thinking"
            value={node.effort ?? "low"}
            onChange={(effort) => void change({ effort }, "Thinking saved.")}
            options={[{ id: "low", label: "Low · fast" }, { id: "medium", label: "Medium" }, { id: "high", label: "High" }]}
          />
        </Field>
        <Field label="Agent permissions" group hint="How this node treats a tool call and a decision. Review only is the default, including for a node that has never chosen.">
          <div className="flex flex-col gap-2" role="radiogroup" aria-label="Agent permissions">
            {PERMISSION_MODES.map((option) => (
              <Choice
                key={option.id}
                name={`permission-mode-${node.id}`}
                checked={permissionMode === option.id}
                onChange={() => {
                  setPermissionMode(option.id);
                  const patch = permissionModePatch(node.id, option.id, browserModeMemory());
                  void change({ autonomy: { ...node.autonomy, ...patch.autonomy } }, "Agent permissions saved.");
                }}
                title={option.title}
                hint={option.hint}
              />
            ))}
          </div>
        </Field>
        <AgentSessions node={node} />
      </Section>

      : null}

      {tab === "permissions" ? <Section title="Permissions" hint="These save as soon as you change them.">
        <Field label="Work on your computer" group>
          <div className="flex flex-col gap-2">
            <Choice name={`work-${node.id}`} checked={computerWork === "auto"} onChange={() => void change({ autonomy: { computerWork: "auto" } }, "Saved: it starts work when you ask.")} title="When I ask" hint="it runs your coding agents (Claude Code, Codex, Copilot…) on your computer right away, and you can stop it any time." />
            <Choice name={`work-${node.id}`} checked={computerWork === "ask"} onChange={() => void change({ autonomy: { computerWork: "ask" } }, "Saved: it asks you before starting work.")} title="Ask me first" hint="each new piece of work waits for your approval card." />
          </div>
          <p className="mt-1 text-xs text-muted">Requests from other people in a room always wait for you.</p>
        </Field>
        <Switch
          label="Read files on my computer"
          hint="Read-only, in shared folders and private chats only."
          checked={computerFiles}
          onChange={(next) => void change({ autonomy: { computerFiles: next } }, next ? `${node.name} may read your shared folders now.` : `${node.name} no longer reads files on your computer.`)}
          info={
            <>
              Off by default. When on, {node.name} may look at files on your paired computer: read-only, and only inside the folders that computer shares with Ensemble, in chats with just you. It never reads keys, secrets or <code className="rounded bg-raised px-1">.git</code>. The computer must allow it: run <code className="rounded bg-raised px-1">{CLI_COMMAND} browse on</code> there.
            </>
          }
        />
        {computerFiles ? (
          <p className="flex items-start gap-2 rounded-xl border border-line bg-bg px-3 py-2 text-xs text-muted">
            <FolderOpen size={14} className="mt-0.5 shrink-0 text-muted" />
            <span>
              {folders.length ? `Shared now: ${folders.join(", ")}.` : devices.isLoading ? "Looking for your computers…" : "No paired computer shares a folder yet."}{" "}
              <Link href="/settings#computers" className="link-quiet">
                Computers
              </Link>
            </span>
          </p>
        ) : null}
        <Field label="In rooms with other people" group>
          <div className="flex flex-col gap-2">
            <Choice name={`rooms-${node.id}`} checked={sharedRooms === "ask"} onChange={() => void change({ autonomy: { sharedRooms: "ask" } }, "Saved: it asks you before posting.")} title="Ask me before posting" hint="you approve every message it sends for you." />
            <Choice name={`rooms-${node.id}`} checked={sharedRooms === "auto"} onChange={() => void change({ autonomy: { sharedRooms: "auto" } }, "Saved: it posts on its own.")} title="Post on its own" hint="changes to your workspace and computer still wait for you." />
          </div>
        </Field>
        <Field label="New nodes and crews" group>
          <div className="flex flex-col gap-2">
            <Choice name={`create-${node.id}`} checked={createNodes === "ask"} onChange={() => void change({ autonomy: { createNodes: "ask" } }, "Saved: it proposes new nodes and crews on a card.")} title="Ask me first" hint="it proposes a node or a crew on a card, and you make it or discard it." />
            <Choice name={`create-${node.id}`} checked={createNodes === "auto"} onChange={() => void change({ autonomy: { createNodes: "auto" } }, "Saved: it makes nodes and crews on its own.")} title="Make them on its own" hint="it makes the nodes and crews it needs, and tells you." />
          </div>
        </Field>
        <Field label="Helpers at once" hint="Temporary helpers it may have working at the same time. Your account allows twice this in all.">
          <select
            value={helpers}
            onChange={(event) => {
              const next = Number(event.target.value);
              void change({ autonomy: { helpers: next } }, next ? `Saved: up to ${next} helper${next === 1 ? "" : "s"} at once.` : "Saved: no limit on helpers.");
            }}
            className="w-full rounded-xl border border-line bg-bg px-2.5 py-2 text-sm text-ink outline-none transition focus:border-ink/30 sm:w-48"
          >
            {helperCounts.map((count) => (
              <option key={count} value={count}>
                {count === 4 ? "4 (the default)" : String(count)}
              </option>
            ))}
            <option value={0}>No limit</option>
          </select>
        </Field>
      </Section>

      : null}

      {tab === "routines" ? <Section title="Routines" hint={`Work ${node.name} does on its own: on a schedule, when something changes in Ensemble, or when a webhook calls.`}>
        <NodeRoutines node={node} />
      </Section>

      : null}

      {tab === "captures" ? <Section title="Captures" hint={`Screenshots and videos ${node.name} took on your computers. One that may show something private waits on a card in its chat until you check it.`}>
        <NodeCaptures node={node} />
      </Section>

      : null}

      {tab === "memory" ? <Section title="Memory" hint={`What ${node.name} remembers between chats.`}>
        <NodeMemories nodeId={node.id} />
      </Section> : null}

      {tab === "profile" ? <section className="flex flex-wrap gap-2 border-t border-line pt-5">
        <Button
          tone="danger"
          onClick={() => {
            if (!confirm(`Delete ${node.name}? Its direct chat and memory go too.`)) return;
            void api(`/api/node/nodes/${node.id}`, { method: "DELETE" })
              .then(async () => {
                await refresh();
                router.replace("/chat");
              })
              .catch(toastError);
          }}
        >
          <Trash2 size={15} /> Delete {node.name}
        </Button>
      </section> : null}
    </div>
  );
}
