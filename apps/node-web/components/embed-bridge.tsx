"use client";

import { Suspense, useEffect, useRef } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { focusManager, useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { ENSEMBLE_APP } from "@/lib/config";
import { EMBED_THEME_KEY, guestMessage, isNodeAppPath, pageTitle, plainClick, readHostMessage, sharedHubPath, zoomKey } from "@/lib/embed";
import { currentPath, HOST_SHOWN_EVENT, postToHost, routeHubClick, setEmbedState, useEmbed } from "@/lib/embed-client";
import { keys } from "@/lib/hooks";
import { offerCompose } from "@/lib/compose";
import type { Bootstrap } from "@/lib/types";
import { NodeAvatar } from "./node-avatar";
import { Button } from "./ui";

function useHostTitle(pathname: string): string | undefined {
  // Reads the cached bootstrap only; the shell fetches it.
  const boot = useQuery({ queryKey: keys.bootstrap, queryFn: () => api<Bootstrap>("/api/node/bootstrap"), enabled: false });
  return pageTitle(pathname, {
    room: (id) => boot.data?.rooms.find((room) => room.id === id)?.title,
    node: (id) => boot.data?.nodes.find((node) => node.id === id)?.name,
  });
}

/** The handshake, the host's messages, every other link into Ensemble, and where Node is. */
function Bridge() {
  const router = useRouter();
  const pathname = usePathname();
  // Query-only moves count too (`/r/x?settings=1`), so a reload of the Hub keeps them.
  const search = useSearchParams().toString();
  const { confirmed, sharedSurfaces, desktopHost } = useEmbed();
  const title = useHostTitle(pathname);

  useEffect(() => {
    const parent = window.parent;
    const onMessage = (event: MessageEvent) => {
      const message = readHostMessage(event, { app: ENSEMBLE_APP, parent });
      if (!message) return;
      if (message.type === "init" || message.type === "theme") {
        setEmbedState({ mode: message.mode, ...(message.type === "init" ? { confirmed: true, sharedSurfaces: message.sharedSurfaces === true, desktopHost: message.host === "desktop" } : {}) });
        try { sessionStorage.setItem(EMBED_THEME_KEY, message.mode); } catch { /* the mode still applies until a reload */ }
      } else if (message.type === "surface-theme") {
        setEmbedState({ colors: message.colors });
      } else if (message.type === "navigate") {
        // The Hub already added a history entry for this move: replace, never push a second one.
        // Applied even while hidden (the Hub does not send it then).
        if (isNodeAppPath(message.path)) router.replace(message.path);
      } else if (message.type === "compose") {
        // Ask a node in Ensemble: the chat's view puts it in its composer (lib/compose.ts). Nothing is sent.
        offerCompose(message.roomId, message.text);
      } else {
        // Hidden in the Hub: polls that only matter on screen pause and chats are not marked read; the
        // live stream, heartbeats and work go on. Shown again, a window waiting for Node may rejoin.
        setEmbedState({ hostVisible: message.visible });
        focusManager.setFocused(message.visible ? undefined : false);
        if (message.visible) window.dispatchEvent(new Event(HOST_SHOWN_EVENT));
      }
    };
    // Links that External and rich text do not draw (Markdown tables, cards' own anchors).
    const onClick = (event: MouseEvent) => {
      const anchor = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!(anchor instanceof HTMLAnchorElement) || anchor.hasAttribute("download")) return;
      const url = new URL(anchor.href);
      const shared = sharedSurfaces && url.origin === window.location.origin ? sharedHubPath(`${url.pathname}${url.search}${url.hash}`) : null;
      if (shared && !event.defaultPrevented && plainClick(event)) {
        event.preventDefault();
        event.stopPropagation();
        postToHost(guestMessage.open(shared));
      } else routeHubClick(event, anchor.href);
    };
    window.addEventListener("message", onMessage);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("message", onMessage);
      document.removeEventListener("click", onClick, true);
    };
  }, [router, sharedSurfaces]);

  // Ensemble's desktop app zooms its whole window, and its own shortcuts cannot hear keys pressed in this frame: pass
  // them on, once Node's own listeners have run, so one that takes the key keeps it. Browsers zoom by themselves.
  useEffect(() => {
    if (!desktopHost) return;
    const mac = /Mac|iPhone|iPad/.test(navigator.platform);
    const onKey = (event: KeyboardEvent) => {
      const change = zoomKey(event, mac);
      if (!change) return;
      window.setTimeout(() => {
        if (!event.defaultPrevented) postToHost(guestMessage.zoom(change));
      }, 0);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [desktopHost]);

  // Say hello until the Hub answers: its listener may attach after the frame's first paint.
  useEffect(() => {
    if (confirmed) return;
    let tries = 0;
    const hello = () => postToHost(guestMessage.hello(currentPath()));
    hello();
    const timer = setInterval(() => {
      tries += 1;
      if (tries > 6) clearInterval(timer);
      else hello();
    }, 1500);
    return () => clearInterval(timer);
  }, [confirmed]);

  useEffect(() => {
    if (confirmed) postToHost(guestMessage.navigated(currentPath(), title));
  }, [confirmed, pathname, search, title]);

  useEffect(() => {
    if (!confirmed) return;
    const changed = () => postToHost(guestMessage.navigated(currentPath(), title));
    window.addEventListener("hashchange", changed);
    return () => window.removeEventListener("hashchange", changed);
  }, [confirmed, title]);

  return null;
}

function SignedOut() {
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    if (document.hasFocus()) panel.current?.focus({ preventScroll: true });
  }, []);
  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center overflow-y-auto overscroll-contain bg-bg p-6">
      <section ref={panel} tabIndex={-1} role="alertdialog" aria-modal="true" aria-labelledby="signed-out-title" aria-describedby="signed-out-line" className="flex w-full max-w-sm flex-col items-center text-center outline-none">
        <NodeAvatar avatar={{ shape: "orb", color: "#D7B56F", eyes: "line" }} size={56} resting />
        <h1 id="signed-out-title" className="mt-5 text-balance text-xl font-semibold tracking-[-0.01em]">Sign in to Ensemble</h1>
        <p id="signed-out-line" className="mt-2 text-sm text-muted">Your nodes come back here once you are signed in.</p>
        <Button tone="ghost" className="mt-6 min-h-11" onClick={() => window.location.reload()}>Check again</Button>
      </section>
    </div>
  );
}

/** Mounted once at the root: the bridge to the Hub when embedded, and the signed-out note. */
export function EmbedLayer() {
  const { embedded, signedOut } = useEmbed();
  if (!embedded) return null;
  return <>
    <Suspense fallback={null}><Bridge /></Suspense>
    {signedOut ? <SignedOut /> : null}
  </>;
}
