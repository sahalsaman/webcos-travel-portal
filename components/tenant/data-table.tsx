"use client";

"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { Select } from "@/components/select";
import { Children, isValidElement, type ReactNode, useMemo,useState, useRef, useEffect } from "react";
import { createPortal } from "react-dom";
import { MoreVertical } from "lucide-react";
import { Button } from "@/components/button";

export type DataTableColumn = { key: string; header: ReactNode; className?: string; actionMenu?: boolean };
export type DataTableRow = { id: string; cells: ReactNode[]; className?: string };

/** Standard tenant table: responsive layout, empty state and pagination. */
export function DataTable({ columns, rows, empty, label = "results", minWidth = "", children }: { columns?: Array<DataTableColumn | ReactNode>; rows?: Array<DataTableRow | ReactNode>; empty?: ReactNode; label?: string; minWidth?: string; children?: ReactNode }) {
  if (children) return <TablePagination label={label}>{children}</TablePagination>;
  const dataRows: DataTableRow[] = (rows ?? []).filter(Boolean).map((row, index) => {
    if (isValidElement<{ children?: ReactNode }>(row)) return { id: String(row.key ?? index), cells: Children.toArray(row.props.children).filter(isValidElement).map((cell) => (cell.props as { children?: ReactNode }).children) };
    const dataRow = row as DataTableRow;
    return { ...dataRow, id: dataRow.id ?? String(index), cells: Array.isArray(dataRow.cells) ? dataRow.cells : [] };
  }).filter((row) => Array.isArray(row.cells));
  const dataColumns: DataTableColumn[] = (columns ?? []).filter(Boolean).map((column, index) => {
    const dataColumn = isValidElement<{ children?: ReactNode }>(column) ? { key: String(index), header: column.props.children } : column as DataTableColumn;
    // A few legacy tables reuse a static key for every generated column.
    // The index keeps each header and cell identity stable and unique.
    return { ...dataColumn, key: `${dataColumn.key}-${index}` };
  });
  function text(value: ReactNode): string { return isValidElement<{children?: ReactNode}>(value) ? text(value.props.children) : Array.isArray(value) ? value.map(text).join("") : typeof value === "string" ? value : ""; }
  const actionColumns = new Set(dataColumns.map((column, index) => column.actionMenu === true || /^(actions?|edit|send)$/i.test(text(column.header).trim()) || (index === dataColumns.length - 1 && !text(column.header).trim()) ? index : -1));
  function hasMenu(cell: ReactNode): boolean {
    if (!isValidElement<{children?: ReactNode}>(cell)) return false;
    // Server pages pass client components as lazy references whose names are not visible here,
    // so cells that already render a menu opt out explicitly with data-row-actions.
    if ((cell.props as Record<string, unknown>)["data-row-actions"] !== undefined) return true;
    const component = cell.type as {name?: string; displayName?: string};
    if (cell.type === RowActionMenu || /Actions$/.test(component.displayName ?? component.name ?? "")) return true;
    return Children.toArray(cell.props.children).some(hasMenu);
  }
  // Only plain elements are wrapped. Server pages stream later rows' cells as lazy references (not elements):
  // their props can't be inspected, and they already carry their own menu, so wrapping them gives an empty menu.
  dataRows.forEach((row) => { row.cells = row.cells.map((cell, index) => actionColumns.has(index) && dataColumns[index]?.actionMenu !== false && isValidElement(cell) && !hasMenu(cell) ? <RowActionMenu key={index}>{cell}</RowActionMenu> : cell); });
  if (!dataRows.length) return empty ? <>{empty}</> : <div className="rounded-t-xl border py-12 text-center text-sm text-muted-foreground">No results found.</div>;
  return <TablePagination label={label}><div className=""><table className={`w-full text-sm ${minWidth}`}><thead><tr className="border-b text-left text-muted-foreground">{dataColumns.map((column) => <th key={column.key} className={`px-4 py-2.5 font-medium ${column.className ?? ""}`}>{column.header}</th>)}</tr></thead><tbody suppressHydrationWarning>{dataRows.map((row) => <tr key={row.id} className={`border-b border-border/50 hover:bg-secondary/30 ${row.className ?? ""}`}>{row.cells.map((cell, index) => <td key={`${row.id}-${dataColumns[index]?.key ?? index}`} className={`px-4 py-2 align-middle [&>div.p-4]:p-0 ${dataColumns[index]?.className ?? ""}`}>{cell}</td>)}</tr>)}</tbody></table></div></TablePagination>;
}

/** Shared three-dot action trigger for table action cells. */
export type RowAction = { key: string; content: ReactNode; hidden?: boolean };
export function RowActionMenu({ label = "Row actions", actions, children }: { label?: string; actions?: RowAction[]; children?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const trigger = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({top:0,left:0});
  useEffect(() => { setMounted(true); }, []);
  useEffect(() => {
    if (!open) return;
    const close = (event: Event) => { if (!trigger.current?.contains(event.target as Node) && !menu.current?.contains(event.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown",close);
    const escape = (event: KeyboardEvent) => { if(event.key === "Escape") setOpen(false); };
    document.addEventListener("keydown",escape);
    return () => {document.removeEventListener("pointerdown",close);document.removeEventListener("keydown",escape);};
  },[open]);
  const items = actions?.filter((action) => !action.hidden).map((action) => <div key={action.key}>{action.content}</div>) ?? children;
  return <div ref={trigger} className="relative inline-flex justify-end"><Button type="button" variant="ghost" size="icon" aria-label={label} aria-expanded={open} onClick={() => {const rect=trigger.current!.getBoundingClientRect();setPosition({top:Math.min(rect.bottom+4,window.innerHeight-240),left:Math.max(8,rect.right-160)});setOpen(value=>!value);}}><MoreVertical className="size-4"/></Button>{mounted ? createPortal(<div ref={menu} data-state={open ? "open" : "closed"} onClick={() => setOpen(false)} style={{position:"fixed",top:position.top,left:position.left,width:160,zIndex:100}} className={`rounded-t-lg border border-border bg-popover p-1 text-left shadow-lg ${open ? "" : "invisible pointer-events-none"} [&_div.flex:not(.fixed_*)]:flex-col [&_div.flex:not(.fixed_*)]:items-stretch [&_div.flex:not(.fixed_*)]:gap-0 [&_button:not(.fixed_*)]:h-8 [&_button:not(.fixed_*)]:w-full [&_button:not(.fixed_*)]:justify-start [&_button:not(.fixed_*)]:gap-2 [&_button:not(.fixed_*)]:rounded-md [&_button:not(.fixed_*)]:border-0 [&_button:not(.fixed_*)]:bg-transparent [&_button:not(.fixed_*)]:px-3 [&_button:not(.fixed_*)]:py-2 [&_button:not(.fixed_*)]:text-xs [&_button:not(.fixed_*)]:font-medium [&_button:not(.fixed_*)]:shadow-none [&_button:not(.fixed_*):hover]:bg-secondary [&_button.text-destructive:not(.fixed_*)]:text-destructive [&_button.text-destructive:not(.fixed_*):hover]:bg-destructive/10 [&_button:not(.fixed_*)_svg]:size-4 [&_a:not(.fixed_*)]:flex [&_a:not(.fixed_*)]:h-8 [&_a:not(.fixed_*)]:items-center [&_a:not(.fixed_*)]:gap-2 [&_a:not(.fixed_*)]:rounded-md [&_a:not(.fixed_*)]:px-3 [&_a:not(.fixed_*)]:py-2 [&_a:not(.fixed_*)]:text-xs [&_a:not(.fixed_*)]:font-medium [&_a:not(.fixed_*):hover]:bg-secondary [&_a:not(.fixed_*)_svg]:size-4 [&_.fixed]:visible [&_.fixed]:pointer-events-auto [&_.fixed]:text-sm`}>{items}</div>,document.body) : null}</div>;
}



const sizes = [10, 25, 50, 100];

/** Client-side pagination for dashboard tables. It keeps existing table markup intact. */
export function TablePagination({ children, label = "results" }: { children: ReactNode; label?: string }) {
  const root = useRef<HTMLDivElement>(null);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  useEffect(() => {
    const table = root.current?.querySelector("table");
    if (table) table.dataset.paginated = "true";
    const rows = Array.from(root.current?.querySelectorAll("tbody > tr") ?? []) as HTMLElement[];
    setTotal(rows.length);
    const pages = Math.max(1, Math.ceil(rows.length / pageSize));
    if (page > pages) setPage(pages);
    rows.forEach((row, index) => { row.style.display = index >= (page - 1) * pageSize && index < page * pageSize ? "" : "none"; });
  }, [children, page, pageSize]);

  const pages = Math.max(1, Math.ceil(total / pageSize));
  const visible = useMemo(() => Array.from({ length: Math.min(pages, 7) }, (_, index) => index + 1), [pages]);
  const from = total ? (page - 1) * pageSize + 1 : 0;
  const to = Math.min(page * pageSize, total);
  return <div ref={root}>{children}{total > 0 ? <div className="flex flex-wrap items-center gap-2 border-t rounded-b-lg bg-background px-4 py-4 sm:gap-3"><Button type="button" variant="outline" size="sm" disabled={page === 1} onClick={() => setPage((value) => value - 1)}><ChevronLeft className="size-4"/>Back</Button>{visible.map((value) => <Button key={value} type="button" variant={value === page ? "default" : "outline"} size="sm" className="min-w-10" onClick={() => setPage(value)}>{value}</Button>)}{pages > 7 ? <span className="px-1 text-muted-foreground">…</span> : null}{pages > 7 ? <Button type="button" variant={page === pages ? "default" : "outline"} size="sm" className="min-w-10" onClick={() => setPage(pages)}>{pages}</Button> : null}<Button type="button" variant="outline" size="sm" disabled={page === pages} onClick={() => setPage((value) => value + 1)}>Next<ChevronRight className="size-4"/></Button><span className="ml-0 text-sm text-muted-foreground sm:ml-3">{from}–{to} of {total} {label}</span><div className="ml-auto flex items-center gap-2 text-sm font-medium">Results per page <Select value={String(pageSize)} onChange={(event) => { setPageSize(Number(event.target.value)); setPage(1); }} className="h-9 w-20"><option value="10">10</option><option value="25">25</option><option value="50">50</option><option value="100">100</option></Select></div></div> : null}</div>;
}

