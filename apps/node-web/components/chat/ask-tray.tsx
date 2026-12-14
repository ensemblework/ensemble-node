"use client";

/**
 * Questions for me (Ensemble's rule for asks): every question a node or its run asks shows in full in the chat, where
 * it was asked, and stays there until it is answered, then folds into its checkpoint. While any wait, a compact strip
 * is pinned above the composer: what asks, "1 of 3", and Answer, which takes me to the card in the chat. Answered
 * here, in Ensemble's Needs me or on the phone, it leaves the strip at once.
 */
import { ArrowDown, ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useRef } from "react";
import { cardWords } from "@/lib/cards";
import { useAnsweredHere } from "@/lib/hooks";
import type { Message, NodePublic } from "@/lib/types";
import { NodeGlyph } from "../node-avatar";
import { ApprovalCard } from "./approval-card";
import type { MessageContext } from "./message";

/** A question's line in the strip: who asks, and what. */
export function askTitle(message: Message, node: NodePublic | undefined, roomTitle: string): string {
  const words = cardWords(message.data, node?.slug ?? "node", roomTitle);
  const detail = typeof message.data?.title === "string" && message.data.title.trim() && !words.title.includes(message.data.title.trim()) ? ` · ${message.data.title.trim()}` : "";
  return `${(message.body?.split("\n")[0]?.trim() || words.title).replace(/\.$/, "")}${detail}`;
}

/** A waiting question in the chat: its whole card, answered right there. */
export function AskLine({ message, ctx, node }: { message: Message; ctx: MessageContext; node?: NodePublic }) {
  return (
    <div data-ask-line={message.id} data-ask-current={ctx.askOpen === message.id || undefined}>
      <ApprovalCard message={message} ctx={ctx} node={node} />
    </div>
  );
}

/**
 * The strip pinned above the composer while questions wait. `current` is the one it names; choosing another (its
 * arrows, or "Go to the question" in the chat) also takes the chat to that card.
 */
export function AskTray({ asks: all, ctx, nodes, current, onCurrent }: { asks: Message[]; ctx: MessageContext; nodes: Map<string, NodePublic>; current: string | null; onCurrent: (id: string | null) => void }) {
  const answered = useAnsweredHere(all.map((row) => row.id));
  const asks = answered.size ? all.filter((row) => !answered.has(row.id)) : all;
  const index = Math.max(0, asks.findIndex((row) => row.id === current));
  const shown = asks[index];
  // Asked to show one (its arrows, or the chat's "Go to the question"): the chat goes to its card.
  const asked = useRef(current);
  useEffect(() => {
    if (current && current !== asked.current) ctx.onJump(current);
    asked.current = current;
  }, [current, ctx]);
  if (!shown) return null;
  const node = shown.authorNodeId ? nodes.get(shown.authorNodeId) : undefined;
  const go = (step: number) => onCurrent(asks[(index + step + asks.length) % asks.length]!.id);
  const title = askTitle(shown, node, ctx.roomTitle);
  return (
    <section aria-label="Questions for you" data-ask-tray data-ask-count={asks.length} className="ask-tray mx-auto mb-2 w-full max-w-[800px] px-3 md:px-6">
      <div className="flex h-11 items-center gap-1 overflow-hidden rounded-[20px] bg-panel pl-3.5 pr-1.5 shadow-[inset_0_0_0_1px_rgb(var(--line))]">
        <span className="needs-you-dot" aria-hidden />
        <button type="button" onClick={() => ctx.onJump(shown.id)} title={title} className="flex min-w-0 flex-1 items-center gap-1.5 self-stretch pl-1.5 text-left text-[12.5px]">
          <span className="shrink-0 font-medium text-warn">{asks.length > 1 ? `${asks.length} need you` : "Needs you"}</span>
          {node ? (
            <span className="hidden min-w-0 shrink-0 items-center gap-1 text-faint sm:flex">
              <span aria-hidden>·</span>
              <NodeGlyph avatar={node.avatar} size={15} />
              <span className="max-w-[10rem] truncate">{node.name}</span>
            </span>
          ) : null}
          <span className="min-w-0 truncate text-muted">· {title}</span>
        </button>
        {asks.length > 1 ? (
          <span className="flex shrink-0 items-center">
            <button type="button" onClick={() => go(-1)} aria-label="Previous question" className="inline-flex size-8 items-center justify-center rounded-md text-muted transition-colors duration-100 hover:bg-raised hover:text-ink"><ChevronLeft size={15} /></button>
            <span className="hidden min-w-[3.25rem] text-center text-[11.5px] tabular-nums text-faint sm:inline" aria-live="polite">{index + 1} of {asks.length}</span>
            <button type="button" onClick={() => go(1)} aria-label="Next question" className="inline-flex size-8 items-center justify-center rounded-md text-muted transition-colors duration-100 hover:bg-raised hover:text-ink"><ChevronRight size={15} /></button>
          </span>
        ) : null}
        <button type="button" onClick={() => ctx.onJump(shown.id)} aria-label={`Answer: ${title}`} className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full bg-warn/[.12] px-3 text-[12.5px] font-medium text-warn transition-colors duration-100 hover:bg-warn/[.2]">
          Answer <ArrowDown size={13} aria-hidden />
        </button>
      </div>
    </section>
  );
}
