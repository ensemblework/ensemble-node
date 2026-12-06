"use client";

import type { CSSProperties } from "react";
import { useDelayedFlag } from "@/lib/use-delayed-flag";

/** Ensemble's content placeholders (`components/motion/skeletons.tsx`, `Skeleton` in its `components/ui.tsx`). */
export function Skeleton({ className = "", active = true, index = 0, style }: { className?: string; active?: boolean; index?: number; style?: CSSProperties }) {
  const shown = useDelayedFlag(active);
  return (
    <div
      className={`skeleton ${className}`}
      style={{ ...style, ["--i" as string]: index }}
      data-visible={shown ? "1" : "0"}
      data-motion-loading={shown ? "1" : "0"}
      data-motion-slot="content.skeleton"
      data-state={shown ? "loading" : "ready"}
      aria-hidden
    />
  );
}

export function SkeletonRows({ count = 4, rowClassName = "h-11", className = "space-y-2", label = "Loading content" }: { count?: number; rowClassName?: string; className?: string; label?: string }) {
  return (
    <div className={className} role="status" aria-label={label}>
      {Array.from({ length: count }, (_, index) => (
        <Skeleton key={index} index={index} className={`w-full ${rowClassName}`} />
      ))}
    </div>
  );
}

/** A block CSS reveals after the usual delay, so it shows even before scripts run. */
function Painted({ className }: { className: string }) {
  return <div className={`skeleton ${className}`} data-paint="css" data-motion-slot="content.skeleton" data-state="loading" aria-hidden />;
}

/** A page's content while it opens: Ensemble's general route fallback. */
export function ContentSkeleton({ label = "Opening content" }: { label?: string }) {
  return <div className="mx-auto w-full max-w-[1080px] space-y-6 p-6" data-route-loading role="status" aria-label={label} aria-busy="true">
    <Painted className="h-8 w-40" />
    <Painted className="h-4 w-64 max-w-full" />
    <div className="space-y-3"><Painted className="h-12 w-full" /><Painted className="h-12 w-full" /><Painted className="h-12 w-3/4" /></div>
  </div>;
}

/** The whole window while Node opens. */
export function Splash({ active = true, label = "Opening Ensemble Node" }: { active?: boolean; label?: string }) {
  const shown = useDelayedFlag(active);
  if (!shown) return null;
  return (
    <div className="m-splash" data-motion-slot="content.opening" data-state="loading" data-motion-loading="1" role="status" aria-label={label}>
      <div className="m-content-opening" aria-hidden>
        <div className="skeleton h-7 w-40" data-visible="1" />
        <div className="skeleton h-24 w-full" data-visible="1" />
        <div className="skeleton h-16 w-full" data-visible="1" />
      </div>
    </div>
  );
}
