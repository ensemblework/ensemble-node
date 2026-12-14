"use client";
/** @jsxRuntime automatic */

import { Check, Copy, Download, Maximize2, X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { numericColumn, tableCsv, tableMarkdown, type TableBlock } from "@/lib/markdown";
import { toastError } from "@/lib/toast";

/** Rows shown before the toolbar says how many there are. */
const MANY_ROWS = 12;

/** Whether more of the table is hidden to the right: the right edge fades while it is (spec §6.2). */
function useMoreRight(scroller: React.RefObject<HTMLDivElement | null>): boolean {
  const [more, setMore] = useState(false);
  useEffect(() => {
    const element = scroller.current;
    if (!element) return;
    const check = () => setMore(element.scrollWidth - element.clientWidth - element.scrollLeft > 2);
    check();
    element.addEventListener("scroll", check, { passive: true });
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(check);
    observer?.observe(element);
    return () => {
      element.removeEventListener("scroll", check);
      observer?.disconnect();
    };
  }, [scroller]);
  return more;
}

function TableGrid({ table, cell, tall }: { table: TableBlock; cell: (text: string) => ReactNode; tall?: boolean }) {
  const scroller = useRef<HTMLDivElement>(null);
  const more = useMoreRight(scroller);
  // GFM alignment wins; a column of numbers reads right-aligned with even figures.
  const align = table.header.map((_, column) => table.align[column] ?? (numericColumn(table, column) ? "right" : null));
  const numeric = table.header.map((_, column) => numericColumn(table, column));
  return (
    <div className="relative overflow-hidden rounded-xl shadow-[inset_0_0_0_1px_rgb(var(--line))]">
      <div ref={scroller} className={`scroll-thin overflow-auto focus-visible:outline focus-visible:outline-2 focus-visible:outline-ink/50 ${tall ? "max-h-[calc(90dvh-7rem)]" : "max-h-[400px]"}`} role="region" aria-label="Table" tabIndex={0}>
        <table className="w-full min-w-max border-collapse text-left">
          <thead>
            <tr>
              {table.header.map((text, column) => (
                <th key={column} scope="col" className="sticky top-0 z-[1] whitespace-nowrap bg-raised px-3 py-2 text-[12.5px] font-medium text-muted" style={{ textAlign: align[column] ?? undefined }}>
                  {cell(text)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.rows.map((row, at) => (
              <tr key={at} className="transition-colors duration-100 hover:bg-ink/[.03]">
                {table.header.map((_, column) => (
                  <td key={column} className={`min-w-24 max-w-80 border-t border-line px-3 py-2 align-top text-[13.5px] leading-5 ${numeric[column] ? "tabular-nums" : ""}`} style={{ textAlign: align[column] ?? undefined }}>
                    {cell(row[column] ?? "")}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {more ? <span className="pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-bubble to-transparent" aria-hidden /> : null}
    </div>
  );
}

const toolButton = "inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-[12px] text-muted transition-colors duration-150 hover:bg-raised hover:text-ink";

/**
 * A GFM table in a reply (spec §6.2, MausBot's frame, OpenBot's copy actions): a framed grid that scrolls
 * sideways on a phone and down past 400 px, its header kept in view, and under it Copy (as Markdown or as
 * CSV), Download CSV and Full screen. `cell` renders a cell's inline Markdown.
 */
export function RichTable({ table, cell, streaming }: { table: TableBlock; cell: (text: string) => ReactNode; streaming?: boolean }) {
  const [menu, setMenu] = useState(false);
  const [copied, setCopied] = useState(false);
  const [full, setFull] = useState(false);
  const menuBox = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  useEffect(() => {
    if (!menu) return;
    const away = (event: MouseEvent) => {
      if (menuBox.current && !menuBox.current.contains(event.target as Node)) setMenu(false);
    };
    document.addEventListener("mousedown", away);
    return () => document.removeEventListener("mousedown", away);
  }, [menu]);
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (full && !element.open) element.showModal?.();
    if (!full && element.open) element.close();
  }, [full]);

  const copy = (text: string) => {
    setMenu(false);
    if (typeof navigator === "undefined" || !navigator.clipboard) return;
    void navigator.clipboard.writeText(text).then(() => {
      if (timer.current) clearTimeout(timer.current);
      setCopied(true);
      timer.current = setTimeout(() => setCopied(false), 1500);
    }, toastError);
  };
  const download = () => {
    const blob = new Blob([`﻿${tableCsv(table)}`], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "table.csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="my-2 min-w-0 max-w-full" data-rich-table>
      <TableGrid table={table} cell={cell} />
      {streaming ? null : (
        <div className="mt-1 flex items-center justify-end gap-1">
          {table.rows.length > MANY_ROWS ? <span className="mr-auto px-1 text-[12px] text-faint">{table.rows.length} rows</span> : null}
          <div ref={menuBox} className="relative">
            <button type="button" className={toolButton} aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu(!menu)}>
              {copied ? <Check size={14} className="text-ok" aria-hidden /> : <Copy size={14} aria-hidden />}
              {copied ? "Copied" : "Copy"}
            </button>
            {menu ? (
              <div role="menu" className="popover-in card-frame absolute bottom-full right-0 z-30 mb-1 w-44 p-1 shadow-pop">
                <button type="button" role="menuitem" className="flex h-8 w-full items-center rounded-md px-2 text-left text-[13px] hover:bg-raised" onClick={() => copy(tableMarkdown(table))}>
                  Copy as Markdown
                </button>
                <button type="button" role="menuitem" className="flex h-8 w-full items-center rounded-md px-2 text-left text-[13px] hover:bg-raised" onClick={() => copy(tableCsv(table))}>
                  Copy as CSV
                </button>
              </div>
            ) : null}
          </div>
          <button type="button" className={toolButton} onClick={download}>
            <Download size={14} aria-hidden /> Download CSV
          </button>
          <button type="button" className={toolButton} onClick={() => setFull(true)} aria-label="Full screen">
            <Maximize2 size={14} aria-hidden />
            <span className="hidden sm:inline">Full screen</span>
          </button>
        </div>
      )}
      <dialog
        ref={dialog}
        onClose={() => setFull(false)}
        onClick={(event) => event.target === dialog.current && setFull(false)}
        aria-label="Table"
        className="w-[min(96vw,1400px)] max-w-none rounded-2xl bg-panel p-0 text-ink shadow-pop backdrop:bg-black/50"
      >
        {full ? (
          <div className="flex max-h-[90dvh] flex-col">
            <div className="flex h-12 shrink-0 items-center justify-between gap-2 px-4">
              <span className="text-[13px] font-medium">{table.rows.length} {table.rows.length === 1 ? "row" : "rows"}</span>
              <button type="button" className="inline-flex size-8 items-center justify-center rounded-md text-muted hover:bg-raised hover:text-ink" aria-label="Close" onClick={() => setFull(false)}>
                <X size={16} />
              </button>
            </div>
            <div className="min-h-0 px-4 pb-4">
              <TableGrid table={table} cell={cell} tall />
            </div>
          </div>
        ) : null}
      </dialog>
    </div>
  );
}
