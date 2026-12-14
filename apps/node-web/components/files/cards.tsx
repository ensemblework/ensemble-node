"use client";

import { ArrowUpRight, Quote } from "lucide-react";
import { fileName, type FileQuote } from "@/lib/original-files";
import type { Message } from "@/lib/types";
import { FileChangesCard } from "../chat/file-changes";
import { useFileWorkspace } from "./workspace";

type Changed = { path: string; fileId: string; folder: string; deleted?: boolean };

/** The files a node changed on a computer (a `files` message), as the file changes card (spec §6.4): each opens its original. */
export function OriginalFilesCard({ message }: { message: Message }) {
  const workspace = useFileWorkspace();
  const sources = Array.isArray(message.data.sources) ? message.data.sources.filter((file: unknown): file is Changed => Boolean(file && typeof file === "object" && "path" in file && typeof file.path === "string" && "fileId" in file && typeof file.fileId === "string")) : [];
  if (!sources.length) return null;
  const byKey = new Map(sources.map((file) => [file.fileId, file]));
  return (
    <FileChangesCard
      files={sources.map((file) => ({ key: file.fileId, path: file.path, folder: file.folder, status: file.deleted ? "deleted" : "edited" }))}
      onOpen={(row) => {
        const file = byKey.get(row.key);
        if (file) workspace.open({ source: { kind: "node", id: message.id, fileId: file.fileId, path: file.path }, deviceId: message.data.deviceId, folder: file.folder, roomId: message.roomId, nodeId: message.authorNodeId ?? undefined, deleted: file.deleted });
      }}
    />
  );
}

export function SentFileQuotes({ quotes, own }: { quotes?: FileQuote[]; own: boolean }) {
  const workspace = useFileWorkspace();
  if (!quotes?.length) return null;
  return <div className="mb-1.5 space-y-1.5" aria-label="Quoted file selections">{quotes.map((quote, index) => <div key={index} className="overflow-hidden rounded-xl border border-line bg-panel text-left">
    <div className="flex items-center gap-2 px-3 py-2 text-xs"><Quote size={13} className="shrink-0 text-muted" /><span className="min-w-0 flex-1 truncate font-medium">{fileName(quote.source.path)} <span className="font-normal text-muted">· {quote.from === quote.to ? `line ${quote.from}` : `lines ${quote.from}–${quote.to}`}{quote.draft ? " · unsaved selection" : ""}</span></span>{own ? <button type="button" className="flex size-7 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-raised hover:text-ink" aria-label={`Open ${fileName(quote.source.path)}`} onClick={() => workspace.open({ source: quote.source })}><ArrowUpRight size={13} /></button> : null}</div>
    <details className="border-t border-line px-3 py-2"><summary className="cursor-pointer text-[11px] text-muted">Selected lines</summary><pre className="scroll-thin mt-2 max-h-48 overflow-auto whitespace-pre-wrap break-words pb-1 font-mono text-[11px] leading-5 text-muted">{quote.text}</pre></details>
  </div>)}</div>;
}
