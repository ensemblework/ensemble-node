"use client";

import { useEffect, useRef, useState } from "react";
import { connectorLogo, toolConnectorId } from "@/lib/connector-logos";
import type { LiveCall } from "@/lib/live";
import { activityText, durationWords } from "@/lib/steps";
import type { NodePublic } from "@/lib/types";
import { NodeCompanion } from "../node-companion";

/** How long a phrase holds before the next replaces it, so quick calls do not flicker. */
const HOLD_MS = 1500;
/** The time shows once a turn has worked this long. */
const TIME_AFTER_MS = 10_000;

/** `text`, changed at most once every `HOLD_MS`. */
function useHeld(text: string): string {
  const [shown, setShown] = useState(text);
  const since = useRef(Date.now());
  useEffect(() => {
    if (text === shown) return;
    const wait = since.current + HOLD_MS - Date.now();
    const show = () => {
      since.current = Date.now();
      setShown(text);
    };
    if (wait <= 0) return show();
    const timer = setTimeout(show, wait);
    return () => clearTimeout(timer);
  }, [text, shown]);
  return shown;
}

/** Seconds since `since`, ticking each second once past `TIME_AFTER_MS`; null before. */
function useElapsed(since: number | undefined): string | null {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!since) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [since]);
  if (!since || now - since < TIME_AFTER_MS) return null;
  return durationWords(now - since);
}

/**
 * A node working (spec §4.3): its face in its working expression, what it does now ("Thinking…",
 * "Reading auth.ts…", "Using Gmail…") with a shimmer, and the time after 10 s. Waiting on you: an amber dot,
 * "Waiting for your answer" and Go to the question. `name`: shown in a crew or a room, where several work.
 */
export function ActivityLine({
  node,
  tools,
  note,
  since,
  waiting,
  reconnecting,
  name,
  onQuestion,
}: {
  node: NodePublic | undefined;
  tools: readonly LiveCall[];
  /** What the API says the turn waits on ("Waiting for MacBook…"): it wins over the calls' words. */
  note?: string | null;
  since?: number;
  waiting?: boolean;
  reconnecting?: boolean;
  name?: string | null;
  onQuestion?: () => void;
}) {
  const last = tools.at(-1);
  const connector = last ? toolConnectorId(last.name) : null;
  const words = useHeld(reconnecting ? "Reconnecting…" : note ? note : activityText(last ?? null, connector ? (connectorLogo(connector)?.name ?? null) : null));
  const elapsed = useElapsed(waiting ? undefined : since);
  return (
    <div className="flex h-8 items-center gap-2 px-1" role="status" aria-live="polite">
      <NodeCompanion node={node} size={28} thinking={!waiting} compact />
      {name ? <span className="node-ink shrink-0 text-[12.5px] font-medium">{name}</span> : null}
      {waiting ? (
        <span className="flex min-w-0 flex-wrap items-center gap-x-2 text-[13px] text-warn">
          <span className="size-1.5 shrink-0 rounded-full bg-warn" aria-hidden />
          <span>Waiting for your answer</span>
          {onQuestion ? (
            <button type="button" onClick={onQuestion} className="font-medium text-ink underline-offset-2 hover:underline">
              Go to the question
            </button>
          ) : null}
        </span>
      ) : (
        <span className="flex min-w-0 items-center gap-1.5 text-[13px] text-muted">
          <span className="shimmer-text min-w-0 truncate" data-text={words}>
            {words}
          </span>
          {elapsed ? <span className="shrink-0 text-[12px] tabular-nums text-faint">· {elapsed}</span> : null}
        </span>
      )}
    </div>
  );
}
