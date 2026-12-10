"use client";

/**
 * Questions for me, docked above the composer (ORCA's approval card, OpenMausBot's "1 of 3" queue): what
 * my nodes and their runs wait on, one at a time, answered where I reply. The chat keeps one quiet line
 * for each (`AskLine`), which brings it up here. Answered, a question shows its checkpoint until the
 * card updates, then leaves.
 */
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { cardWords } from "@/lib/cards";
import { useLocalAnswer } from "@/lib/hooks";
import { cardWaits, usePermissionEpoch, useQuietEpoch } from "./quiet-permission";
import type { Message, NodePublic } from "@/lib/types";
import { NodeGlyph } from "../node-avatar";
import { ApprovalCard } from "./approval-card";
import type { MessageContext } from "./message";
import { InTray } from "./owner-card";

/** A question's line in the chat and the tray's header: who asks, and what. */
export function askTitle(message: Message, node: NodePublic | undefined, roomTitle: string): string {
  const words = cardWords(message.data, node?.slug ?? "node", roomTitle);
  const detail = typeof message.data?.title === "string" && message.data.title.trim() && !words.title.includes(message.data.title.trim()) ? ` · ${message.data.title.trim()}` : "";
  return `${(message.body?.split("\n")[0]?.trim() || words.title).replace(/\.$/, "")}${detail}`;
}

/** The quiet line a waiting question leaves in the chat; answered here, it becomes the card's checkpoint. */
export function AskLine({ message, ctx, node }: { message: Message; ctx: MessageContext; node?: NodePublic }) {
  const local = useLocalAnswer(message.id);
  useQuietEpoch();
  usePermissionEpoch();
  if (local || !ctx.onAsk) return <ApprovalCard message={message} ctx={ctx} node={node} />;
  if (!cardWaits(node, message.data)) return null;
  const title = askTitle(message, node, ctx.roomTitle);
  return (
    <button type="button" onClick={() => ctx.onAsk?.(message.id)} data-ask-line={message.id}
      className={`group/ask inline-flex min-h-9 w-fit max-w-full items-center gap-2 rounded-full py-1.5 pl-3 pr-3.5 text-left text-[13px] transition-colors duration-100 ${ctx.askOpen === message.id ? "bg-warn/[.16]" : "bg-warn/[.09] hover:bg-warn/[.14]"}`}>
      <span className="needs-you-dot" aria-hidden />
      <span className="min-w-0 truncate text-ink/90">{title}</span>
      <span className="shrink-0 font-medium text-warn">Answer</span>
    </button>
  );
}

export function AskTray({ asks, ctx, nodes, current, onCurrent }: { asks: Message[]; ctx: MessageContext; nodes: Map<string, NodePublic>; current: string | null; onCurrent: (id: string | null) => void }) {
  // On a phone the question starts folded to one line, so the chat keeps the screen; Answer opens it.
  const [open, setOpen] = useState(true);
  useEffect(() => {
    if (matchMedia("(pointer: coarse)").matches) setOpen(false);
  }, []);
  const body = useRef<HTMLDivElement>(null);
  const index = Math.max(0, asks.findIndex((row) => row.id === current));
  const shown = asks[index];
  // Asked to show one (from its line in the chat or the list): the tray opens on it.
  const asked = useRef(current);
  useEffect(() => {
    if (current && current !== asked.current) setOpen(true);
    asked.current = current;
    body.current?.scrollTo({ top: 0 });
  }, [current]);
  if (!shown) return null;
  const node = shown.authorNodeId ? nodes.get(shown.authorNodeId) : undefined;
  const go = (step: number) => onCurrent(asks[(index + step + asks.length) % asks.length]!.id);
  return (
    <section aria-label="Questions for you" data-ask-tray className="ask-tray mx-auto mb-2 w-full max-w-[800px] px-3 md:px-6">
      <div className="overflow-hidden rounded-[20px] bg-panel shadow-[inset_0_0_0_1px_rgb(var(--line))]">
        <div className="flex h-10 items-center gap-2 pl-3.5 pr-1.5">
          <span className="needs-you-dot" aria-hidden />
          <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex min-w-0 flex-1 items-center gap-1.5 text-left text-[12.5px]">
            <span className="shrink-0 font-medium text-warn">Needs you</span>
            {node ? <span className={`min-w-0 shrink-0 items-center gap-1 text-faint ${open ? "flex" : "hidden sm:flex"}`}><span aria-hidden>·</span><NodeGlyph avatar={node.avatar} size={15} /><span className="max-w-[10rem] truncate">{node.name}</span></span> : null}
            {!open ? <span className="min-w-0 truncate text-muted">· {askTitle(shown, node, ctx.roomTitle)}</span> : null}
          </button>
          {asks.length > 1 ? (
            <span className="flex shrink-0 items-center">
              <button type="button" onClick={() => go(-1)} aria-label="Previous question" className="inline-flex size-7 items-center justify-center rounded-md text-muted transition-colors duration-100 hover:bg-raised hover:text-ink"><ChevronLeft size={15} /></button>
              <span className="min-w-[3.25rem] text-center text-[11.5px] tabular-nums text-faint" aria-live="polite">{index + 1} of {asks.length}</span>
              <button type="button" onClick={() => go(1)} aria-label="Next question" className="inline-flex size-7 items-center justify-center rounded-md text-muted transition-colors duration-100 hover:bg-raised hover:text-ink"><ChevronRight size={15} /></button>
            </span>
          ) : null}
          <button type="button" onClick={() => setOpen(!open)} aria-label={open ? "Fold the questions" : "Show the question"} className="inline-flex size-7 shrink-0 items-center justify-center rounded-md text-muted transition-colors duration-100 hover:bg-raised hover:text-ink"><ChevronDown size={15} className={`transition-transform duration-150 ${open ? "" : "rotate-180"}`} /></button>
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
