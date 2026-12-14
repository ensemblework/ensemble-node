"use client";

/**
 * Questions for me (DESIGN_SPEC §5): every question a node or its run asks shows in full in the chat, where it was
 * asked, and stays there until it is answered, then folds into its checkpoint. While any wait, a strip is pinned above
 * the composer: "Needs you", who asks and what, "1 of 3", and Answer, which opens the same card inside the strip so the
 * chat keeps its place. Answered here, in Ensemble's Needs me or on the phone, it leaves the strip at once.
 */
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { cardWords } from "@/lib/cards";
import { useAnsweredHere } from "@/lib/hooks";
import type { Message, NodePublic } from "@/lib/types";
import { NodeGlyph } from "../node-avatar";
import { ApprovalCard } from "./approval-card";
import type { MessageContext } from "./message";
import { InTray } from "./owner-card";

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
 * The strip pinned above the composer while questions wait: folded to one line by default; Answer opens the card
 * inside it, the chevron folds it again. `current` is the one it names; each `request` (a question chosen in the chat,
 * "Go to the question" or the work tree) opens it here. It cannot be dismissed while a question waits.
 */
export function AskTray({ asks: all, ctx, nodes, current, onCurrent, request = 0 }: { asks: Message[]; ctx: MessageContext; nodes: Map<string, NodePublic>; current: string | null; onCurrent: (id: string | null) => void; request?: number }) {
  const answered = useAnsweredHere(all.map((row) => row.id));
  const asks = answered.size ? all.filter((row) => !answered.has(row.id)) : all;
  const [open, setOpen] = useState(false);
  const body = useRef<HTMLDivElement>(null);
  const index = Math.max(0, asks.findIndex((row) => row.id === current));
  const shown = asks[index];
  // Asked to show one from the chat ("Go to the question", the work tree): the strip opens on it, each time.
  useEffect(() => {
    if (request > 0) setOpen(true);
  }, [request]);
  useEffect(() => {
    body.current?.scrollTo({ top: 0 });
  }, [current]);
  if (!shown) return null;
  const node = shown.authorNodeId ? nodes.get(shown.authorNodeId) : undefined;
  const go = (step: number) => onCurrent(asks[(index + step + asks.length) % asks.length]!.id);
  const title = askTitle(shown, node, ctx.roomTitle);
  return (
    <section aria-label="Questions for you" data-ask-tray data-ask-count={asks.length} data-open={open || undefined} className="ask-tray mx-auto mb-2 w-full max-w-[800px] px-3 md:px-6">
      <div className="overflow-hidden rounded-[20px] bg-panel shadow-[inset_0_0_0_1px_rgb(var(--line))]">
        <div className="flex h-10 items-center gap-1.5 pl-3.5 pr-1.5">
          <span className="needs-you-dot" aria-hidden />
          <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} title={title} className="flex min-w-0 flex-1 items-center gap-1.5 self-stretch pl-0.5 text-left text-[12.5px] font-medium">
            <span className="shrink-0 text-warn">Needs you</span>
            {node ? (
              <span className="hidden min-w-0 shrink-0 items-center gap-1.5 text-muted sm:flex">
                <span className="text-faint" aria-hidden>·</span>
                <NodeGlyph avatar={node.avatar} size={16} />
                <span className="max-w-[10rem] truncate">{node.name}</span>
              </span>
            ) : null}
            <span className="min-w-0 truncate text-muted"><span className="text-faint" aria-hidden>· </span>{title}</span>
          </button>
          {asks.length > 1 ? (
            <span className="flex shrink-0 items-center">
              <button type="button" onClick={() => go(-1)} aria-label="Previous question" className="inline-flex size-7 items-center justify-center rounded-md text-muted transition-colors duration-100 hover:bg-raised hover:text-ink"><ChevronLeft size={15} /></button>
              <span className="min-w-[2.75rem] text-center text-[11px] tabular-nums text-faint" aria-live="polite">{index + 1} of {asks.length}</span>
              <button type="button" onClick={() => go(1)} aria-label="Next question" className="inline-flex size-7 items-center justify-center rounded-md text-muted transition-colors duration-100 hover:bg-raised hover:text-ink"><ChevronRight size={15} /></button>
            </span>
          ) : null}
          {open ? (
            <button type="button" onClick={() => setOpen(false)} aria-label="Fold the question" className="inline-flex size-7 shrink-0 items-center justify-center rounded-md text-muted transition-colors duration-100 hover:bg-raised hover:text-ink"><ChevronDown size={15} /></button>
          ) : (
            <button type="button" onClick={() => setOpen(true)} aria-label={`Answer: ${title}`} className="inline-flex h-7 shrink-0 items-center rounded-full bg-warn/[.12] px-3 text-[12.5px] font-medium text-warn transition-colors duration-100 hover:bg-warn/[.2]">
              Answer
            </button>
          )}
        </div>
        {open ? (
          <div ref={body} key={shown.id} className="ask-tray-body scroll-thin max-h-[min(46dvh,440px)] overflow-y-auto overscroll-contain px-3.5 pb-3.5">
            <InTray.Provider value>
              <ApprovalCard message={shown} ctx={ctx} node={node} />
            </InTray.Provider>
          </div>
        ) : null}
      </div>
    </section>
  );
}
