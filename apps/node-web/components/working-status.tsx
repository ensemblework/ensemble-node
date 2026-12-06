"use client";

import { useEffect, useRef, useState } from "react";
import { useVisibleMotion } from "./appearance-provider";
import { AgentActivityMark } from "./motion/agent-activity-mark";

const PHRASES = ["Thinking it through", "Connecting the dots", "Working on it", "Putting it together"];

/**
 * A node's reply in progress, as Ensemble's assistant shows one: loop exchange while it waits for its first
 * words or tool, open weave once it writes or uses tools (`streaming`).
 */
export function WorkingStatus({ writing = false, streaming = writing }: { writing?: boolean; streaming?: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  const visible = useVisibleMotion(ref);
  const [index, setIndex] = useState(0);
  useEffect(() => {
    if (!visible || writing) return;
    const timer = setInterval(() => setIndex(current => (current + 1) % PHRASES.length), 5200);
    return () => clearInterval(timer);
  }, [visible, writing]);
  return <span ref={ref} className="inline-flex min-w-0 items-center gap-2 text-xs text-muted">
    <span className="sr-only" role="status">{writing ? "Writing a reply" : "Working on your request"}</span>
    <AgentActivityMark kind={streaming ? "weave" : "exchange"} rest />
    <span aria-hidden key={writing ? "writing" : index} className={visible ? "working-words" : undefined}>{writing ? "Writing a reply" : PHRASES[visible ? index : 0]}<span className="text-muted">…</span></span>
  </span>;
}
