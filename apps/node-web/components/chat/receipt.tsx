"use client";

/**
 * The line a plan or an agent session leaves in the chat (the chat stays a conversation): what it is,
 * how far it got and its state, in one row that opens it in the work panel. The full card lives there
 * and in the chat list's work tree.
 */
import { ChevronRight, ListChecks, Sparkles } from "lucide-react";
import { cardRunSettings, engineName } from "@/lib/work-log";
import { isWorkCard, missionView, planProgress } from "@/lib/plan";
import { runState } from "@/lib/work-tree";
import { sessionStatus } from "@/lib/session";
import type { Message, PlanData } from "@/lib/types";
import { AgentMark, WorkStateIcon } from "../work/work-tree";

const line = (text: string | null | undefined) => (text ?? "").replace(/\s+/g, " ").trim();

export function WorkReceipt({ message, selected, onOpen, asking = false }: { message: Message; selected: boolean; onOpen: () => void; asking?: boolean }) {
  let icon;
  let kind: string;
  let title: string;
  let label: string;
  let state;
  let progress: { done: number; total: number } | null = null;
  if (message.kind === "plan") {
    const plan = message.data as PlanData;
    const mission = missionView(plan?.status);
    const work = isWorkCard(plan);
    progress = Array.isArray(plan?.steps) ? planProgress(plan) : null;
    icon = work ? <Sparkles size={15} className="text-muted" aria-hidden /> : <ListChecks size={15} className="text-muted" aria-hidden />;
    kind = work ? "Work" : "Plan";
    title = line(plan?.goal) || (work ? line(plan?.steps?.[0]?.brief) : "") || `Plan by @${plan?.leadHandle ?? "lead"}`;
    state = asking ? "needs-you" as const : mission.live ? "working" as const : mission.tone === "ok" ? "done" as const : mission.status === "stopped" ? "stopped" as const : "failed" as const;
    label = asking ? "Needs you" : mission.label;
  } else {
    const agent = cardRunSettings(message.data).engine;
    const status = typeof message.data?.status === "string" ? message.data.status : "queued";
    icon = agent ? <AgentMark agent={agent} size={16} /> : <ListChecks size={15} className="text-muted" aria-hidden />;
    kind = `${engineName(agent) ?? "Agent"} session`;
    title = line(message.body) || "Agent run";
    state = runState(status, asking);
    label = state === "needs-you" ? "Needs you" : sessionStatus(status).label;
  }
  return (
    <button type="button" onClick={onOpen} aria-current={selected ? "true" : undefined} aria-label={`Open the ${kind.toLowerCase()}: ${title}. ${label}${progress && progress.total > 1 ? `, ${progress.done} of ${progress.total} done` : ""}`}
      data-work-receipt={message.id}
      className={`work-receipt group/receipt flex min-h-12 w-full max-w-[560px] items-center gap-3 rounded-[16px] px-3.5 py-2 text-left transition-[background-color,box-shadow,transform] duration-150 ease-out active:scale-[.99] ${selected ? "bg-raised shadow-[inset_0_0_0_1.5px_rgb(var(--ink)/.28)]" : "bg-bubble/70 shadow-[inset_0_0_0_1px_rgb(var(--line))] hover:bg-bubble"}`}>
      <span className="flex size-8 shrink-0 items-center justify-center rounded-[10px] bg-ink/[.06]">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[11.5px] leading-4 text-faint">{kind}{progress && progress.total > 1 ? ` · ${progress.done} of ${progress.total} done` : ""}</span>
        <span className="block truncate text-[13.5px] font-medium leading-5 text-ink">{title}</span>
      </span>
      {progress && progress.total > 1 ? (
        <span className="hidden h-1 w-14 shrink-0 overflow-hidden rounded-full bg-ink/10 sm:block" aria-hidden>
          <span className="block h-full rounded-full bg-ok" style={{ width: `${Math.round((progress.done / progress.total) * 100)}%` }} />
        </span>
      ) : null}
      <span className="flex shrink-0 items-center gap-1.5 text-xs text-muted">
        <WorkStateIcon state={state} label={label} />
        <span className={`hidden sm:inline ${state === "needs-you" ? "text-warn" : ""}`}>{label}</span>
      </span>
      <ChevronRight size={15} className="shrink-0 text-faint transition-transform duration-150 group-hover/receipt:translate-x-0.5" aria-hidden />
    </button>
  );
}
