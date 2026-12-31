"use client";

import { CheckIcon, CircleCheckIcon, CircleXIcon, CopyIcon, InfoIcon, TriangleAlertIcon } from "lucide-react";
import { cn } from "cn";
import { type ComponentProps, type ReactNode, useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { ViewFinding } from "../../../src/view/types";
import { type Explained, useView } from "./store";

export type State = "good" | "bad" | "warn" | "info";

const STATES = {
  good: { Icon: CircleCheckIcon, color: "text-good" },
  bad: { Icon: CircleXIcon, color: "text-bad" },
  warn: { Icon: TriangleAlertIcon, color: "text-warn" },
  info: { Icon: InfoIcon, color: "text-muted-foreground" },
} as const;

/** A state is always a shape and a word, never a colour alone. */
export function StateIcon({ state, className }: { state: State; className?: string }) {
  const { Icon, color } = STATES[state];
  return <Icon aria-hidden="true" className={cn("size-4 shrink-0", color, className)} />;
}

export function StateBadge({ state, children }: { state: State; children: ReactNode }) {
  return <Badge variant="outline"><StateIcon state={state} />{children}</Badge>;
}

export function Panel({ title, count, description, action, children, className, ...props }: Omit<ComponentProps<typeof Card>, "title"> & {
  title: ReactNode;
  count?: number;
  description?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <Card className={cn("min-w-0", className)} {...props}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><h2>{title}</h2>{count !== undefined && <Count>{count}</Count>}</CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
        {action && <CardAction className="max-sm:col-span-full max-sm:col-start-1 max-sm:row-span-1 max-sm:row-start-auto max-sm:mt-2 max-sm:justify-self-start">{action}</CardAction>}
      </CardHeader>
      <CardContent className="min-w-0">{children}</CardContent>
    </Card>
  );
}

export function Count({ children }: { children: number }) {
  return <Badge variant="secondary" className="bg-foreground/10 tabular-nums">{children}</Badge>;
}

export function LetterTile({ name }: { name: string }) {
  return <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-lg bg-primary/10 text-base font-semibold text-primary">{name.charAt(0).toUpperCase()}</span>;
}

export const Muted = ({ className, ...props }: ComponentProps<"p">) => <p className={cn("text-sm text-muted-foreground", className)} {...props} />;
export const Code = ({ className, ...props }: ComponentProps<"code">) => <code className={cn("font-mono text-[0.8125rem] break-words", className)} {...props} />;

export function Command({ children }: { children: string }) {
  const [said, setSaid] = useState("");
  useEffect(() => {
    if (!said) return;
    const timer = setTimeout(() => setSaid(""), 1500);
    return () => clearTimeout(timer);
  }, [said]);
  const copy = () => {
    if (!navigator.clipboard) return setSaid("Select it to copy");
    navigator.clipboard.writeText(children).then(() => setSaid("Copied"), () => setSaid("Select it to copy"));
  };
  return (
    <span className="inline-flex max-w-full items-center gap-1 rounded-md border bg-background py-0.5 pr-0.5 pl-3">
      <Code className="min-w-0">{children}</Code>
      <Button variant="ghost" size="icon-sm" aria-label={`Copy ${children}`} onClick={copy}>{said === "Copied" ? <CheckIcon /> : <CopyIcon />}</Button>
      <span role="status" className={said && said !== "Copied" ? "pr-2 text-xs" : "sr-only"}>{said}</span>
    </span>
  );
}

export function Check({ state, title, children }: { state: State; title: ReactNode; children?: ReactNode }) {
  return (
    <li className="flex gap-3 text-sm">
      <StateIcon state={state} className="mt-0.5" />
      <div className="min-w-0 flex-1 break-words"><p className="font-medium">{title}</p>{children && <div className="text-muted-foreground">{children}</div>}</div>
    </li>
  );
}
export const Checks = ({ className, ...props }: ComponentProps<"ul">) => <ul className={cn("flex flex-col gap-3", className)} {...props} />;

const FINDING_STATE = { error: "bad", warning: "warn", info: "info" } as const;

export function Finding({ finding, onExplain }: { finding: Pick<ViewFinding, "severity" | "file" | "line" | "rule" | "message" | "fix">; onExplain?: () => void }) {
  const where = finding.file ? `${finding.file}${finding.line ? `:${finding.line}` : ""}` : "project";
  return (
    <li className="flex gap-3 rounded-lg border p-3 text-sm">
      <StateIcon state={FINDING_STATE[finding.severity]} className="mt-0.5" />
      <div className="min-w-0 flex-1 space-y-1 break-words">
        {onExplain && finding.file
          ? <button type="button" className="text-left font-mono text-[0.8125rem] font-medium break-all underline underline-offset-4" onClick={onExplain}>{where}</button>
          : <p className="font-mono text-[0.8125rem] font-medium break-all">{where}</p>}
        {finding.rule && <Badge variant="outline" className="font-mono">{finding.rule}</Badge>}
        <p>{finding.message}</p>
        {finding.fix && <p className="text-muted-foreground">Fix: {finding.fix}</p>}
      </div>
    </li>
  );
}

export function Findings({ findings, empty, onExplain }: { findings: ViewFinding[]; empty: ReactNode; onExplain?: (finding: ViewFinding) => void }) {
  if (!findings.length) return <>{empty}</>;
  return <ul className="flex flex-col gap-2">{findings.map((finding, index) => <Finding key={index} finding={finding} onExplain={onExplain && (() => onExplain(finding))} />)}</ul>;
}

export interface Column<Row> {
  name: string;
  /** Numbers line up on the right. */
  numeric?: boolean;
  /** Left out on a narrow screen. */
  wide?: boolean;
  className?: string;
  cell: (row: Row) => ReactNode;
}

export function DataTable<Row>({ columns, rows, limit = 300, more = "more", onRow, label }: {
  columns: Array<Column<Row>>;
  rows: Row[];
  limit?: number;
  more?: string;
  /** Opens the row; its first cell is then a button. */
  onRow?: (row: Row) => void;
  label?: string;
}) {
  const place = (column: Column<Row>) => cn(column.numeric && "text-right tabular-nums", column.wide && "hidden md:table-cell", column.className);
  return (
    <div className="min-w-0">
      <div className="overflow-hidden rounded-lg border">
        <Table aria-label={label}>
          <TableHeader className="bg-muted">
            <TableRow>{columns.map((column) => <TableHead key={column.name} className={cn("px-3", place(column))}>{column.name}</TableHead>)}</TableRow>
          </TableHeader>
          <TableBody>
            {rows.slice(0, limit).map((row, index) => (
              <TableRow key={index} className={cn(onRow && "relative")}>
                {columns.map((column, at) => (
                  <TableCell key={column.name} className={cn("px-3 whitespace-normal", place(column))}>
                    {onRow && at === 0
                      ? <button type="button" className="text-left font-medium after:absolute after:inset-0" onClick={() => onRow(row)}>{column.cell(row)}</button>
                      : column.cell(row)}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {rows.length > limit && <Muted className="mt-2">and {(rows.length - limit).toLocaleString("en")} {more}</Muted>}
    </div>
  );
}

/** Every chart's numbers, for whoever cannot or does not want to read them off the picture. */
export function AsTable<Row>(props: { columns: Array<Column<Row>>; rows: Row[]; label: string }) {
  return (
    <details className="mt-3 text-sm">
      <summary className="w-fit text-muted-foreground">Show as a table</summary>
      <div className="mt-2 max-h-72 overflow-auto"><DataTable {...props} /></div>
    </details>
  );
}

export function Files({ files, empty, limit = 200 }: { files: string[]; empty: ReactNode; limit?: number }) {
  if (!files.length) return <>{empty}</>;
  return (
    <ul className="flex flex-col divide-y rounded-lg border">
      {files.slice(0, limit).map((file) => <li key={file} className="px-3 py-1.5"><Code className="break-all">{file}</Code></li>)}
      {files.length > limit && <li className="px-3 py-1.5 text-sm text-muted-foreground">and {files.length - limit} more</li>}
    </ul>
  );
}

const PERIODS = [[90, "Last 3 months"], [30, "Last 30 days"], [7, "Last 7 days"]] as const;

/** The period every chart follows. */
export function Period() {
  const { days, setDays } = useView();
  return (
    <ToggleGroup type="single" variant="outline" value={String(days)} onValueChange={(value) => value && setDays(Number(value))} aria-label="Period of the charts">
      {PERIODS.map(([value, label]) => (
        <ToggleGroupItem key={value} value={String(value)} aria-label={label} className="px-3"><span className="hidden lg:inline">{label}</span><span className="lg:hidden">{value}d</span></ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

const Bullets = ({ items, code }: { items: string[]; code?: boolean }) => (
  <ul className="ml-4 list-disc space-y-1 marker:text-muted-foreground">{items.map((item) => <li key={item} className="break-words">{code ? <Code>{item}</Code> : item}</li>)}</ul>
);

export function Block({ title, items, code, children }: { title: string; items?: string[]; code?: boolean; children?: ReactNode }) {
  if (items && !items.length) return null;
  return <section className="space-y-1.5 text-sm"><h3 className="font-medium">{title}</h3>{items ? <Bullets items={items} code={code} /> : children}</section>;
}

/** What `praxiflow explain` says about a path. */
export function Explain({ path }: { path: string }) {
  const { explain } = useView();
  const [answer, setAnswer] = useState<{ path: string; said?: Explained; error?: string } | null>(null);
  useEffect(() => {
    let live = true;
    explain(path).then(
      (said) => live && setAnswer({ path, said }),
      (error: Error) => live && setAnswer({ path, error: error.message }),
    );
    return () => { live = false; };
  }, [explain, path]);
  if (answer?.path !== path) return <Muted>praxiflow explain {path}…</Muted>;
  if (!answer.said) return <p className="text-sm text-bad">{answer.error}</p>;
  const { said } = answer;
  const facts: Array<[string, string]> = [["Exists", said.exists], ["Layer", said.layer?.id ?? "outside every layer"]];
  if (said.feature) facts.push(["Feature", said.feature.name + (said.feature.isPublic ? " (public entry)" : "")]);
  if (said.generator) facts.push(["Generator", said.generator]);
  return (
    <div className="space-y-4">
      <h3 className="font-mono text-[0.8125rem] font-medium break-all">praxiflow explain {said.path}</h3>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        {facts.map(([name, value]) => <div key={name} className="contents"><dt className="text-muted-foreground">{name}</dt><dd className="min-w-0 break-words">{value}</dd></div>)}
      </dl>
      <Block title="Rules" items={said.rules} />
      <Block title="May import" items={said.mayImport} />
      <Block title="Imported by" items={said.importedBy} />
      <Block title="Read" items={said.docs} code />
    </div>
  );
}
