"use client";

import { Activity, AlertTriangle, Check, ChevronDown, Copy, CornerUpLeft, Handshake, Lock, MessageSquareShare, Paperclip, Pin, PinOff, Reply, Send, SmilePlus, SquareCheckBig, Trash2, Wrench, X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { canDelete, canPin, canReact, isDeleted, messagePreview, reactionRows, reactionsOf } from "@/lib/chat";
import { ENSEMBLE_APP, ENSEMBLE_LINKS } from "@/lib/config";
import { useDeleteMessage, usePin, useReact } from "@/lib/hooks";
import { clock, TOOL_LABEL } from "@/lib/text";
import { formatEntityText, messageRefs, readableBody } from "@/lib/entity-text";
import { mediaItems } from "@/lib/evidence";
import { canShare, sharedLabel, type RoomTab } from "@/lib/rooms";
import type { HelperThread } from "@/lib/threads";
import { toast, toastError } from "@/lib/toast";
import { messageTurn } from "@/lib/trace";
import type { Member, Message, MessageFile, NodePublic, PeerRequest, ReplyTo, RoomKind, ToolChip } from "@/lib/types";
import { messageTask } from "@/lib/work";
import { toolChipSummary } from "@/lib/work-log";
import { nodeTint, PersonAvatar } from "../node-avatar";
import { NodeCompanion } from "../node-companion";
import { ToolIcon } from "../tool-icon";
import { External, LinkMark } from "../ui";
import { useOpensInHub } from "@/lib/embed-client";
import { EvidenceGallery } from "./evidence";
import { MessageFiles } from "./file-chips";
import { ApprovalCard } from "./approval-card";
import { HelperThreadChip } from "./helper-thread";
import { RichText } from "./rich-text";
import { RunCard } from "./run-card";
import { PlanCard } from "./plan-card";
import { WorkReceipt } from "./receipt";
import { AskLine } from "./ask-tray";
import { isAsk } from "@/lib/work-tree";
import { RequestCard, StatusCardsMessage } from "./room-cards";
import { DecisionLine, DeclinedLine, DigestCard, PageRoleLine, ResultCard, RoomEventsExtras, SpaceOfferCard } from "./room-work";
import { OriginalFilesCard, SentFileQuotes } from "../files/cards";

export type MessageContext = {
  meId: string;
  roomId: string;
  roomTitle: string;
  roomKind: RoomKind;
  handles: ReadonlySet<string>;
  nodes: Map<string, NodePublic>;
  people: Map<string, Extract<Member, { kind: "person" }>>;
  /** The eight reactions this server offers. */
  reactions: readonly string[];
  pinned: ReadonlySet<string>;
  onReply: (message: Message) => void;
  onJump: (messageId: string) => void;
  /** A message that was not sent: send it again as it was, or put it back in the composer. */
  onRetry: (message: Message) => void;
  onEdit: (message: Message) => void;
  /** Cards of plan steps, by plan: shown inside the plan card. */
  inPlan: Map<string, Message[]>;
  /** Helpers' threads a message brought in, shown under it (lib/threads.ts). */
  threadsOf?: (message: Message) => HelperThread[];
  /** A helper's thread by the helper's node id: a plan's helper step links to it. */
  helperOf?: (nodeId: string) => HelperThread | undefined;
  onHelper?: (thread: HelperThread) => void;
  /** In a room with other people: the tab shown (Room, or my My crew). */
  tab?: RoomTab;
  /** A peer request as the room's list has it (my own card's id, its plan). */
  requestOf?: (requestId: string) => PeerRequest | undefined;
  /** Share to room, as me or through my lead (`lead`: whether I have one here). */
  onShare?: (message: Message, as: "me" | "lead") => void;
  myLead?: NodePublic | null;
  /** The Room's copy of a message of mine shared from My crew. */
  sharedCopyOf?: (messageId: string) => Message | undefined;
  /** A session's newest card in this conversation: it keeps the session's line (who manages it, Hand to…) once its run ended. */
  sessionCardOf?: (sessionId: string) => string | undefined;
  /** A run's card here, by its job: a run's question card links to it and names its agent. */
  runCardOf?: (jobId: string) => Message | undefined;
  /** The card in the chat for one of a run's questions, by its decision: the run card then leaves it out. */
  decisionCardOf?: (decisionId: string) => string | undefined;
  /** In a room with other people: shows another view of the room (its Board). */
  onView?: (view: "board") => void;
  /** The space that holds the room's work, when it has one: tasks and pages there open in it. */
  spaceId?: string | null;
  /** In a chat with only my nodes: asks them to save a file I attached on my computer (a reply to its message, in the composer). */
  onAskSave?: (message: Message, file: MessageFile) => void;
  /** Opens the trace of the turn that posted a message of one of my own nodes (lib/trace.ts). */
  onTrace?: (turnId: string) => void;
  /**
   * Opens a plan or a run in the work panel. With it, plans and runs leave one line in the chat (a
   * receipt, components/chat/receipt.tsx); without it (the panel itself, a detached card) they show in full.
   */
  onOpenWork?: (messageId: string | null) => void;
  /** The card open in the work panel: its receipt is highlighted. */
  workOpen?: string | null;
  /** Whether a plan or run waits on one of my answers. */
  askingOf?: (message: Message) => boolean;
  /** Brings a waiting question up in the tray above the composer. Without it, questions show as cards. */
  onAsk?: (messageId: string) => void;
  /** The question open in the tray: its line in the chat is highlighted. */
  askOpen?: string | null;
};

const appLink = (href: string | null | undefined) => (href ? (href.startsWith("http") ? href : `${ENSEMBLE_APP}${href}`) : null);

function ToolRow({ tool }: { tool: ToolChip }) {
  const link = appLink(tool.href);
  const inHub = useOpensInHub(link);
  const failed = tool.state === "failed";
  // Receipts name records by title; an older one may still carry an id beside its title.
  const summary = tool.summary ? formatEntityText(tool.summary, tool.refs, { plain: true }) : null;
  const content = (
    <>
      {failed ? <X size={12} className="shrink-0 text-danger" aria-label="Failed" role="img" /> : null}
      <ToolIcon name={tool.name} size={14} />
      <span className="shrink-0 font-medium">{TOOL_LABEL(tool.name)}</span>
      {summary ? <span className="min-w-0 truncate text-muted">· {summary}</span> : null}
      {link ? <LinkMark inHub={inHub} size={11} className="text-muted" /> : null}
    </>
  );
  const style = `inline-flex min-h-6 max-w-full items-center gap-1.5 rounded-md px-2 py-0.5 text-xs transition-colors duration-100 ${failed ? "bg-danger/10" : "bg-ink/[.05]"}`;
  return link ? (
    <External href={link} className={`${style} hover:bg-ink/10`} title={summary ?? undefined}>
      {content}
    </External>
  ) : (
    <span className={style} title={summary ?? undefined}>
      {content}
    </span>
  );
}

/** The Ensemble task a node's message is about (one assigned to it), opening in Ensemble. */
function TaskChip({ message, ctx }: { message: Message; ctx: MessageContext }) {
  const task = messageTask(message.data);
  const href = task ? ENSEMBLE_LINKS.inSpace(`/tasks/${encodeURIComponent(task.id)}`, ctx.spaceId) : null;
  const inHub = useOpensInHub(href);
  if (!task || !href) return null;
  return (
    <External
      href={href}
      className="mt-1.5 inline-flex min-h-7 max-w-full items-center gap-1.5 rounded-md bg-ink/[.05] px-2 py-1 text-xs transition-colors duration-100 hover:bg-ink/10"
      title="Open the task in Ensemble"
      data-task-chip
    >
      <SquareCheckBig size={13} className="shrink-0 text-muted" aria-hidden />
      <span className="shrink-0 text-muted">Task</span>
      <span className="min-w-0 truncate font-medium">{task.title}</span>
      {task.due ? <span className="shrink-0 text-muted">· due {task.due}</span> : null}
      <LinkMark inHub={inHub} size={11} className="text-muted" />
    </External>
  );
}

/** What a reply used in Ensemble: one line ("Used 4 tools") that opens into the list, so ordinary chats stay clean. */
/** Tools a node uses to write to another room or another node: they read as a quiet line (GrokBot's "Messaged"). */
const MESSAGING = new Set(["node_post", "node_delegate"]);

/** "Posted in “Design review”.": one quiet line under the bubble, its room's mentions and links working. */
function MessagedLine({ tool, handles }: { tool: ToolChip; handles: ReadonlySet<string> }) {
  const summary = tool.summary ? formatEntityText(tool.summary, tool.refs, { plain: true }) : TOOL_LABEL(tool.name);
  const link = appLink(tool.href);
  const body = <><Send size={12} className="shrink-0" aria-hidden /><span className="min-w-0 [&_p]:inline [&>div]:inline"><RichText text={summary} handles={handles} small /></span></>;
  const style = `mt-1.5 inline-flex max-w-full items-center gap-1.5 px-1 text-xs [&_*]:!text-[12px] [&_*]:!leading-4 ${tool.state === "failed" ? "text-danger" : "text-faint"}`;
  return link ? <External href={link} className={`${style} hover:text-ink`}>{body}</External> : <span className={style} data-messaged>{body}</span>;
}

function ToolChips({ tools: every, handles }: { tools: ToolChip[]; handles: ReadonlySet<string> }) {
  const [open, setOpen] = useState(false);
  if (!every?.length) return null;
  const messaged = every.filter((tool) => MESSAGING.has(tool.name));
  const tools = every.filter((tool) => !MESSAGING.has(tool.name));
  const lines = messaged.map((tool) => <MessagedLine key={tool.id} tool={tool} handles={handles} />);
  if (!tools.length) return <div className="flex flex-col items-start">{lines}</div>;
  if (tools.length === 1) {
    return (
      <div className="mt-1.5 flex flex-col items-start gap-0.5">
        {lines}
        <ToolRow tool={tools[0]!} />
      </div>
    );
  }
  const summary = toolChipSummary(tools);
  return (
    <div className="mt-1.5 flex flex-col items-start">
      {lines}
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="inline-flex min-h-6 max-w-full items-center gap-1.5 rounded-md px-1 text-xs text-faint transition-colors duration-100 hover:text-ink"
      >
        <Wrench size={12} className="shrink-0" aria-hidden />
        <span className="shrink-0 font-medium text-muted">{summary.label}</span>
        {summary.names ? <span className="min-w-0 truncate">· {summary.names}</span> : null}
        {summary.failed ? <span className="shrink-0 text-danger">· {summary.failed} failed</span> : null}
        <ChevronDown size={12} className={`shrink-0 transition-transform duration-150 ${open ? "rotate-180" : ""}`} aria-hidden />
      </button>
      {open ? (
        <ul className="mt-1 flex flex-col items-start gap-1" aria-label="Tools used">
          {tools.map((tool) => (
            <li key={tool.id} className="flex max-w-full">
              <ToolRow tool={tool} />
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/** Who wrote a message, as a short label for quotes and search results. */
export function authorLabel(message: Pick<Message, "authorKind" | "authorAccountId" | "authorNodeId">, ctx: Pick<MessageContext, "meId" | "nodes" | "people">): string {
  if (message.authorKind === "system") return "Ensemble";
  if (message.authorNodeId) return ctx.nodes.get(message.authorNodeId)?.name ?? "A node";
  if (message.authorAccountId === ctx.meId) return "You";
  return ctx.people.get(message.authorAccountId)?.name ?? "Someone";
}

/** What a reply quotes: shown above the reply, and above the composer while writing one. */
export function replyOf(message: Message, ctx: Pick<MessageContext, "meId" | "nodes" | "people">): ReplyTo {
  return {
    id: message.id,
    seq: message.seq,
    authorKind: message.authorKind,
    handle: message.authorNodeId ? (ctx.nodes.get(message.authorNodeId)?.slug ?? null) : (ctx.people.get(message.authorAccountId)?.handle ?? null),
    excerpt: messagePreview(message).slice(0, 160),
  };
}

function ReplyQuote({ reply, onJump, mine }: { reply: ReplyTo; onJump: (id: string) => void; mine: boolean }) {
  return (
    <button
      type="button"
      onClick={() => onJump(reply.id)}
      className={`mb-1 flex max-w-full items-start gap-1.5 rounded-xl bg-raised/60 px-2.5 py-1.5 text-left text-xs text-muted transition-colors duration-100 hover:bg-raised hover:text-ink ${mine ? "ml-auto" : ""}`}
      title="Go to the message"
    >
      <CornerUpLeft size={12} className="mt-0.5 shrink-0 text-faint" />
      <span className="min-w-0">
        <span className="font-medium text-ink">{reply.handle ? `@${reply.handle}` : reply.authorKind === "node" ? "A node" : "Someone"}</span>{" "}
        <span className="line-clamp-2 break-words">{reply.excerpt || <span className="inline-flex items-center gap-1"><Paperclip size={11} aria-hidden /> Files</span>}</span>
      </span>
    </button>
  );
}

function Reactions({ message, ctx, mine }: { message: Message; ctx: MessageContext; mine: boolean }) {
  const react = useReact();
  const rows = reactionRows(reactionsOf(message), ctx.reactions, ctx.meId, (id) => ctx.people.get(id)?.name ?? "Someone");
  if (!rows.length) return null;
  return (
    <div className={`mt-1 flex flex-wrap gap-1 ${mine ? "justify-end" : ""}`}>
      {rows.map((row) => (
        <button
          key={row.emoji}
          type="button"
          title={row.names}
          aria-label={`${row.emoji} ${row.count}: ${row.names}. ${row.mine ? "Take back yours" : "Add yours"}`}
          aria-pressed={row.mine}
          onClick={() => react.mutate({ message, emoji: row.emoji })}
          className={`inline-flex h-6 items-center gap-1 rounded-full px-2 text-xs transition-colors duration-100 ${row.mine ? "bg-accent/[.22] text-ink" : "bg-raised text-muted shadow-[inset_0_0_0_1px_rgb(var(--line))] hover:text-ink"}`}
        >
          <span className="text-sm leading-none">{row.emoji}</span>
          <span className="tabular-nums">{row.count}</span>
        </button>
      ))}
    </div>
  );
}

function ActionButton({ label, onClick, children, tone }: { label: string; onClick: () => void; children: ReactNode; tone?: "danger" }) {
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick} className={`inline-flex size-7 items-center justify-center rounded-md text-muted transition-colors duration-100 hover:bg-raised ${tone === "danger" ? "hover:text-danger" : "hover:text-ink"}`}>
      {children}
    </button>
  );
}

/** Reply, react, copy, share to room, pin and delete: on hover or focus on a computer, after a long press on a phone. */
function MessageActions({ message, ctx, mine, open, setOpen, place }: { message: Message; ctx: MessageContext; mine: boolean; open: boolean; setOpen: (open: boolean) => void; place: "left" | "right" | "card" }) {
  const react = useReact();
  const pin = usePin(ctx.roomId);
  const remove = useDeleteMessage();
  const [emoji, setEmoji] = useState(false);
  const [sharing, setSharing] = useState(false);
  const pinned = ctx.pinned.has(message.id);
  const shareable = Boolean(ctx.onShare) && canShare(message, ctx.meId) && !ctx.sharedCopyOf?.(message.id);
  const close = () => {
    setEmoji(false);
    setSharing(false);
    setOpen(false);
  };
  const turnId = ctx.onTrace ? messageTurn(message, ctx.meId, (id) => ctx.nodes.get(id)?.ownerId) : null;
  const reactable = canReact(message);
  // A card of my own node's (an ask, a plan) offers only its trace here.
  if (!reactable && !turnId) return null;
  const share = (as: "me" | "lead") => {
    ctx.onShare?.(message, as);
    close();
  };
  const textButton = "inline-flex h-7 items-center rounded-md px-2 text-xs font-medium text-ink transition-colors duration-100 hover:bg-raised";
  return (
    <div
      // Beside the bubble where there is room (GrokBot), on its top corner otherwise (globals.css `.msg-actions`).
      className={`msg-actions z-20 flex items-center gap-px rounded-lg bg-panel p-0.5 shadow-float transition-opacity duration-150 ${open || emoji || sharing ? "opacity-100" : "pointer-events-none opacity-0 group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100"}`}
      data-place={place}
      data-wide={emoji || sharing || undefined}
      role="toolbar"
      aria-label="Message actions"
    >
      {sharing ? (
        <>
          <span className="px-1.5 text-[11px] text-muted">Share to room</span>
          <button type="button" className={textButton} onClick={() => share("me")} title="Posted in the Room as you">
            As me
          </button>
          {ctx.myLead ? (
            <button type="button" className={textButton} onClick={() => share("lead")} title={`Posted in the Room by @${ctx.myLead.slug}, for you`}>
              Through @{ctx.myLead.slug}
            </button>
          ) : null}
        </>
      ) : emoji ? (
        ctx.reactions.map((value) => (
          <button
            key={value}
            type="button"
            aria-label={`React with ${value}`}
            onClick={() => {
              react.mutate({ message, emoji: value });
              close();
            }}
            className="inline-flex size-7 items-center justify-center rounded-md text-base transition-[transform,background-color] duration-150 ease-out hover:scale-110 hover:bg-raised active:scale-[.96]"
          >
            {value}
          </button>
        ))
      ) : (
        <>
          {reactable ? (
            <>
              <ActionButton label="Add a reaction" onClick={() => setEmoji(true)}>
                <SmilePlus size={15} />
              </ActionButton>
              <ActionButton label="Reply" onClick={() => (ctx.onReply(message), close())}>
                <Reply size={15} />
              </ActionButton>
              {message.body ? (
                <ActionButton label="Copy text" onClick={() => void navigator.clipboard.writeText(readableBody(message)).then(() => toast("Copied.", "ok"), toastError).finally(close)}>
                  <Copy size={14} />
                </ActionButton>
              ) : null}
              {shareable ? (
                <ActionButton label="Share to room" onClick={() => setSharing(true)}>
                  <MessageSquareShare size={14} />
                </ActionButton>
              ) : null}
              {pinned || canPin(message) ? (
                <ActionButton label={pinned ? "Unpin" : "Pin for everyone here"} onClick={() => (pin.mutate({ messageId: message.id, pinned: !pinned }, { onSuccess: () => toast(pinned ? "Unpinned." : "Pinned.", "ok") }), close())}>
                  {pinned ? <PinOff size={14} /> : <Pin size={14} />}
                </ActionButton>
              ) : null}
            </>
          ) : null}
          {turnId ? (
            <ActionButton label="Trace" onClick={() => (ctx.onTrace?.(turnId), close())}>
              <Activity size={14} />
            </ActionButton>
          ) : null}
          {reactable && canDelete(message, ctx.meId) ? (
            <ActionButton
              label="Delete"
              tone="danger"
              onClick={() => {
                close();
                if (confirm("Delete this message? Its text goes for everyone; a “Message deleted” line stays.")) remove.mutate(message);
              }}
            >
              <Trash2 size={14} />
            </ActionButton>
          ) : null}
        </>
      )}
      {emoji || sharing ? (
        <ActionButton label={sharing ? "Do not share" : "Close reactions"} onClick={() => (setEmoji(false), setSharing(false))}>
          <X size={14} />
        </ActionButton>
      ) : null}
    </div>
  );
}

/** Opens the action bar after a long press (phones), and closes it on a tap elsewhere. */
function useLongPress(): { open: boolean; setOpen: (open: boolean) => void; bind: Record<string, unknown>; ref: React.RefObject<HTMLDivElement | null> } {
  const [open, setOpen] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!open) return;
    const away = (event: Event) => {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);
  const cancel = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(() => cancel, []);
  return {
    open,
    setOpen,
    ref,
    bind: {
      onTouchStart: () => {
        cancel();
        timer.current = setTimeout(() => setOpen(true), 450);
      },
      onTouchEnd: cancel,
      onTouchMove: cancel,
      onContextMenu: (event: React.MouseEvent) => {
        if (window.matchMedia("(pointer: coarse)").matches) event.preventDefault();
      },
    },
  };
}

function Deleted() {
  return <span className="text-sm italic text-muted">Message deleted</span>;
}

/** "Shared from Mira's crew" over a message shared to the Room; on mine it goes back to where it came from. */
function SharedLine({ message, ctx, mine }: { message: Message; ctx: MessageContext; mine: boolean }) {
  const label = sharedLabel(
    message.data,
    { accountId: message.authorAccountId, nodeId: message.authorNodeId },
    ctx.meId,
    (id) => ctx.people.get(id)?.name ?? "Someone",
    (id) => ctx.nodes.get(id)?.slug ?? null,
  );
  if (!label) return null;
  const origin: unknown = message.data.sharedFrom?.id;
  const owner = typeof message.data.sharedBy === "string" ? message.data.sharedBy : message.authorAccountId;
  const content = (
    <>
      <MessageSquareShare size={11} aria-hidden /> {label}
    </>
  );
  return (
    <div className={`mb-1 flex ${mine ? "justify-end" : ""}`}>
      {owner === ctx.meId && typeof origin === "string" ? (
        <button type="button" onClick={() => ctx.onJump(origin)} className="inline-flex items-center gap-1 text-[11px] text-muted hover:text-ink" title="Go to where it came from">
          {content}
        </button>
      ) : (
        <span className="inline-flex items-center gap-1 text-[11px] text-muted">{content}</span>
      )}
    </div>
  );
}

/** Under a private message of mine that was shared: where its copy is. */
function SharedTo({ message, ctx }: { message: Message; ctx: MessageContext }) {
  const copy = message.private ? ctx.sharedCopyOf?.(message.id) : undefined;
  if (!copy) return null;
  return (
    <button type="button" onClick={() => ctx.onJump(copy.id)} className="inline-flex items-center gap-1 text-[11px] text-ok hover:underline" title="Go to it in the Room">
      <Check size={11} aria-hidden /> Shared to room
    </button>
  );
}

export function MessageItem({ message, ctx, grouped, tail = true, highlighted, fresh }: { message: Message; ctx: MessageContext; grouped: boolean; tail?: boolean; highlighted?: boolean; fresh?: boolean }) {
  const press = useLongPress();
  if (message.kind === "status") {
    const type = message.data?.type;
    if (type === "status_cards" || type === "space_offer" || type === "digest" || type === "room_events") {
      return (
        <div id={`m-${message.id}`} data-new-message={fresh || undefined} className={`chat-message mt-6 rounded-2xl transition ${highlighted ? "msg-highlight" : ""}`}>
          {type === "status_cards" ? (
            <StatusCardsMessage message={message} ctx={ctx} />
          ) : type === "space_offer" ? (
            <SpaceOfferCard message={message} ctx={ctx} />
          ) : type === "digest" ? (
            <DigestCard message={message} ctx={ctx} />
          ) : (
            <div className="rounded-2xl border border-transparent bg-private/10 px-3 py-2">
              <RichText text={message.body} handles={ctx.handles} />
              <RoomEventsExtras message={message} ctx={ctx} />
            </div>
          )}
        </div>
      );
    }
    if (type === "decision_logged") return <DecisionLine message={message} ctx={ctx} highlighted={highlighted} />;
    if (message.data?.pageRole) return <PageRoleLine message={message} highlighted={highlighted} />;
    if (message.data?.declineNote === true || message.data?.declined === true) return <DeclinedLine message={message} ctx={ctx} highlighted={highlighted} />;
    return (
      <div id={`m-${message.id}`} className={`py-2 text-center text-xs text-muted ${highlighted ? "rounded-lg bg-accent/10" : ""}`}>
        {message.body}
      </div>
    );
  }
  const mine = message.authorKind === "human" && message.authorAccountId === ctx.meId;
  const node = message.authorNodeId ? ctx.nodes.get(message.authorNodeId) : undefined;
  const person = message.authorKind === "human" ? ctx.people.get(message.authorAccountId) : undefined;
  const ownerName = node && node.ownerId !== ctx.meId ? ctx.people.get(node.ownerId)?.name : null;
  // A peer request's card is the system's, on behalf of the person who asked.
  const asker = message.kind === "request" && typeof message.data?.from?.name === "string" ? (message.data.from.name as string) : null;
  // In My crew everything is private: the tab says so once.
  const privateLabel = message.private && ctx.tab !== "crew";
  const media = mediaItems(message.data?.media);
  const deleted = isDeleted(message);
  const reply = message.data?.replyTo as ReplyTo | undefined;
  const pinned = ctx.pinned.has(message.id);
  const ring = highlighted ? "msg-highlight" : "";

  // GrokBot's bubbles: corners tighten to 6px on the sender's side where a group's bubbles join.
  const joined = (side: "l" | "r") => `${grouped ? `rounded-t${side}-md` : ""} ${tail ? "" : `rounded-b${side}-md`}`;

  if (mine && message.kind === "text") {
    return (
      <div id={`m-${message.id}`} ref={press.ref} {...press.bind} data-new-message={fresh || undefined} className={`chat-message group relative flex justify-end ${grouped ? "mt-0.5" : "mt-5"}`}>
        <div className="flex min-w-0 max-w-[86%] flex-col items-end md:max-w-[72%]">
          {reply ? <ReplyQuote reply={reply} onJump={ctx.onJump} mine /> : null}
          {deleted ? null : <SharedLine message={message} ctx={ctx} mine />}
          {deleted ? null : <SentFileQuotes quotes={message.data.fileQuotes} own />}
          {deleted || message.body ? (
            <div className="relative max-w-full">
              <MessageActions message={message} ctx={ctx} mine open={press.open} setOpen={press.setOpen} place="left" />
              <div data-message-surface className={`chat-bubble rounded-[18px] px-3.5 py-2 ${joined("r")} ${ring} ${deleted ? "bg-transparent shadow-[inset_0_0_0_1px_rgb(var(--line))]" : message.private ? "chat-bubble-private" : "chat-bubble-own"}`}>
                {deleted ? <Deleted /> : <RichText text={message.body} handles={ctx.handles} />}
              </div>
            </div>
          ) : <MessageActions message={message} ctx={ctx} mine open={press.open} setOpen={press.setOpen} place="card" />}
          {deleted ? null : (
            <div className={`flex max-w-full flex-col items-end rounded-2xl ${message.body ? "" : ring}`}>
              <EvidenceGallery items={media} messageId={message.id} label="Media" className={message.body ? "mt-1" : ""} />
              <MessageFiles message={message} meId={ctx.meId} align="end" onSave={ctx.onAskSave && !message.sending && !message.failed ? (file) => ctx.onAskSave!(message, file) : undefined} />
            </div>
          )}
          {deleted ? null : (ctx.threadsOf?.(message) ?? []).map((thread) => (
            <div key={thread.roomId} className="flex flex-col items-end">
              <HelperThreadChip thread={thread} />
            </div>
          ))}
          <Reactions message={message} ctx={ctx} mine />
          {tail || message.failed || message.sending || pinned || privateLabel ? <div className="mt-1 flex flex-wrap justify-end gap-x-2 px-1 text-[11px] text-faint">
            {pinned ? (
              <span className="inline-flex items-center gap-1 text-muted">
                <Pin size={10} /> pinned
              </span>
            ) : null}
            {deleted ? null : <SharedTo message={message} ctx={ctx} />}
            {privateLabel ? (
              <span className="inline-flex items-center gap-1 text-private">
                <Lock size={10} /> only you and your nodes
              </span>
            ) : null}
            {message.failed ? (
              <span className="inline-flex flex-wrap items-center justify-end gap-x-2 text-danger">
                <span>Not sent: {message.failed}</span>
                <button type="button" onClick={() => ctx.onRetry(message)} className="font-medium text-ink underline-offset-2 hover:underline" title="Send it again, with the same files">
                  Retry
                </button>
                <button type="button" onClick={() => ctx.onEdit(message)} className="font-medium text-ink underline-offset-2 hover:underline" title="Put it back in the message box">
                  Edit
                </button>
              </span>
            ) : message.sending ? (
              "Sending…"
            ) : (
              <span className="tabular-nums">{clock(message.createdAt)}</span>
            )}
          </div> : null}
        </div>
      </div>
    );
  }

  const authorName = node ? node.name : (asker ?? person?.name ?? (message.authorKind === "system" ? "Ensemble" : "Someone"));
  // Plain words get a bubble; cards (plans, runs, questions, files…) stand on their own.
  const bubbled = !deleted && message.kind === "text" && !["device_code", "live", "digest", "room_result"].includes(message.data.type);
  const extras = bubbled ? (
    <>
      {message.authorKind === "node" ? <TaskChip message={message} ctx={ctx} /> : null}
      <EvidenceGallery items={media} messageId={message.id} label="Media" className="mt-1" />
      <MessageFiles message={message} meId={ctx.meId} sender={person?.name} />
      <ToolChips tools={Array.isArray(message.data.tools) ? message.data.tools : []} handles={ctx.handles} />
      {(ctx.threadsOf?.(message) ?? []).map((thread) => (
        <HelperThreadChip key={thread.roomId} thread={thread} />
      ))}
      {message.data.type === "room_events" ? <RoomEventsExtras message={message} ctx={ctx} /> : null}
      <SharedTo message={message} ctx={ctx} />
    </>
  ) : null;

  return (
    <div id={`m-${message.id}`} ref={press.ref} {...press.bind} data-new-message={fresh || undefined} className={`chat-message group relative flex gap-2.5 ${grouped ? "mt-0.5" : "mt-5"}`} style={node ? nodeTint(node.avatar) : undefined}>
      <div className="flex w-[42px] shrink-0 items-end">
        {!tail ? null : node ? (
          <NodeCompanion node={node} size={42} compact />
        ) : asker ? (
          <span className="flex size-[42px] items-center justify-center rounded-full bg-raised text-muted" title={`${asker}'s request`}>
            <Handshake size={17} aria-hidden />
          </span>
        ) : (
          <PersonAvatar name={person?.name ?? "?"} size={38} />
        )}
      </div>
      <div className={`relative min-w-0 flex-1 ${bubbled ? "max-w-[86%] md:max-w-[78%]" : "max-w-[94%] md:max-w-[86%]"}`}>
        {grouped ? null : (
          <div className="mb-1 flex flex-wrap items-baseline gap-x-1.5 px-1 text-[12.5px] leading-4">
            <span className={`font-medium ${node ? "node-ink" : "text-muted"}`}>{authorName}</span>
            {ownerName ? <span className="text-faint">· {ownerName}&apos;s node</span> : null}
            <span className="text-[11px] tabular-nums text-faint">{clock(message.createdAt)}</span>
            {pinned ? (
              <span className="inline-flex items-center gap-1 self-center text-[11px] text-muted">
                <Pin size={10} /> pinned
              </span>
            ) : null}
            {privateLabel && message.kind === "text" ? (
              <span className="inline-flex items-center gap-1 self-center text-[11px] text-private">
                <Lock size={10} /> only you
              </span>
            ) : null}
          </div>
        )}
        {reply ? <ReplyQuote reply={reply} onJump={ctx.onJump} mine={false} /> : null}
        {deleted ? null : <SentFileQuotes quotes={message.data.fileQuotes} own={message.authorAccountId === ctx.meId} />}
        {bubbled ? (
          <>
            {message.body || message.data?.sharedFrom ? (
              <div className="relative w-fit max-w-full">
                <MessageActions message={message} ctx={ctx} mine={false} open={press.open} setOpen={press.setOpen} place="right" />
                <div data-message-surface className={`chat-bubble rounded-[18px] px-3.5 py-2 ${joined("l")} ${ring} ${message.private ? "chat-bubble-private" : "bg-bubble"}`}>
                  <SharedLine message={message} ctx={ctx} mine={false} />
                  {message.body ? <RichText text={message.body} handles={ctx.handles} {...(message.authorKind === "node" ? { refs: messageRefs(message.data), showIds: message.data.showIds === true, kindLinks: true } : {})} /> : null}
                </div>
              </div>
            ) : <MessageActions message={message} ctx={ctx} mine={false} open={press.open} setOpen={press.setOpen} place="card" />}
            <div className={`flex flex-col items-start ${ring && !message.body ? ring : ""}`}>{extras}</div>
          </>
        ) : (
          <>
          <MessageActions message={message} ctx={ctx} mine={false} open={press.open} setOpen={press.setOpen} place="card" />
          <div data-message-surface className={`rounded-2xl ${ring}`}>
            {message.kind === "approval" && isAsk(message) && ctx.onAsk ? (
              <AskLine message={message} ctx={ctx} node={node} />
            ) : message.kind === "approval" ? (
              <ApprovalCard message={message} ctx={ctx} node={node} />
            ) : (message.kind === "run" || message.kind === "plan") && ctx.onOpenWork ? (
              <div className="flex flex-col items-start gap-1">
                {message.kind === "plan" && message.body && message.body !== "Plan" && message.body !== "Work" ? (
                  <div className="chat-bubble w-fit max-w-full rounded-[18px] bg-bubble px-3.5 py-2">
                    <RichText text={message.body} handles={ctx.handles} refs={messageRefs(message.data)} kindLinks />
                  </div>
                ) : null}
                <WorkReceipt message={message} selected={ctx.workOpen === message.id} asking={ctx.askingOf?.(message) ?? false} onOpen={() => ctx.onOpenWork?.(message.id)} />
              </div>
            ) : message.kind === "run" ? (
              <RunCard message={message} ctx={ctx} node={node} />
            ) : message.kind === "files" ? (
              <OriginalFilesCard message={message} />
            ) : message.kind === "plan" ? (
              <PlanCard message={message} ctx={ctx} />
            ) : message.kind === "request" ? (
              <RequestCard message={message} ctx={ctx} />
            ) : message.kind === "error" ? (
              <div className="flex w-fit max-w-full items-start gap-2 rounded-[18px] bg-danger/10 px-3.5 py-2 text-[15px] leading-[22px]">
                <AlertTriangle size={16} className="mt-[3px] shrink-0 text-danger" aria-hidden />
                <span>
                  {message.body}
                  <span className="ml-2 inline-flex items-center gap-1 text-[11px] text-private">
                    <Lock size={10} /> only you
                  </span>
                </span>
              </div>
            ) : deleted ? (
              <div className="w-fit rounded-[18px] px-3.5 py-2 shadow-[inset_0_0_0_1px_rgb(var(--line))]"><Deleted /></div>
            ) : message.data.type === "device_code" || message.data.type === "live" ? (
              // Owner-only cards that ask nothing to approve: a device code, a live session.
              <ApprovalCard message={message} ctx={ctx} node={node} />
            ) : message.data.type === "digest" ? (
              <DigestCard message={message} ctx={ctx} />
            ) : message.data.type === "room_result" ? (
              <ResultCard message={message} ctx={ctx} />
            ) : null}
          </div>
          </>
        )}
        {/* A helper's thread whose asking message is not loaded goes under the plan card its step is in. */}
        {message.kind === "plan"
          ? (ctx.threadsOf?.(message) ?? []).map((thread) => (
              <HelperThreadChip key={thread.roomId} thread={thread} />
            ))
          : null}
        <Reactions message={message} ctx={ctx} mine={false} />
      </div>
    </div>
  );
}
