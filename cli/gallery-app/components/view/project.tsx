"use client";

import { cn } from "cn";
import { GitCommitHorizontalIcon } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { ago, plural } from "@/lib/format";
import type { ViewData, ViewFunction, ViewLayer, ViewRoute } from "../../../src/view/types";
import { commitColumns, missingVariables, operations } from "./overview";
import { Block, Code, type Column, Count, DataTable, Explain, Findings, LetterTile, Muted, Panel, StateBadge } from "./parts";
import { useView } from "./store";
import { changeColumns } from "./work";

/* ---------------------------------------------------------------- Features */

export function Features() {
  const { data, feature: open, setFeature } = useView();
  const feature = data.features.find((item) => item.name === open);
  // Whoever opened the details gets the focus back, also when that was a row of the overview, which is gone by then.
  const back = (event: Event) => {
    event.preventDefault();
    [...document.querySelectorAll<HTMLElement>("#feature-cards button")].find((button) => button.textContent === last.current)?.focus();
  };
  const last = useRef(open);
  if (open) last.current = open;
  if (!data.features.length) return <Muted>{data.architecture.record ? "No feature folders yet. praxiflow add resource <name> writes one." : "A project without backend layers has no feature folders."}</Muted>;
  return (
    <>
      <ul className="grid gap-4 @xl/main:grid-cols-2 @4xl/main:grid-cols-3" id="feature-cards">
        {data.features.map((item) => (
          <li key={item.name}>
            <Card className="relative h-full gap-4 py-5 transition-colors hover:border-ring">
              <CardHeader className="flex flex-row items-center gap-3">
                <LetterTile name={item.name} />
                <div className="min-w-0"><CardTitle><button type="button" className="text-left after:absolute after:inset-0 after:rounded-xl" onClick={() => setFeature(item.name)}>{item.name}</button></CardTitle><CardDescription className="font-mono text-xs break-all">{item.path}</CardDescription></div>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-2">
                <StateBadge state={item.findings ? "bad" : "good"}>{item.findings ? plural(item.findings, "finding") : "Clean"}</StateBadge>
                <Badge variant="secondary">{item.functions.length ? plural(item.functions.length, "function") : plural(item.routes.length, "route")}</Badge>
                <Badge variant="secondary">{plural(item.tests, "test file")}</Badge>
              </CardContent>
              <CardFooter className="mt-auto gap-2 text-sm text-muted-foreground">
                <GitCommitHorizontalIcon className="size-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{item.lastChange ? `${ago(item.lastChange.at)}: ${item.lastChange.subject}` : data.activity.available ? `No commit in ${data.activity.days} days` : "No Git history"}</span>
              </CardFooter>
            </Card>
          </li>
        ))}
      </ul>
      <Sheet open={feature !== undefined} onOpenChange={(next) => !next && setFeature(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-2xl" id="feature-detail" onCloseAutoFocus={back}>
          {feature && <FeatureDetail feature={feature} data={data} />}
        </SheetContent>
      </Sheet>
    </>
  );
}

function FeatureDetail({ feature, data }: { feature: ViewData["features"][number]; data: ViewData }) {
  const inside = (file: string | null) => file !== null && file.startsWith(`${feature.path}/`);
  const findings = [...data.architecture.violations, ...data.health.problems].filter((finding) => inside(finding.file));
  const changes = data.changes.entries.filter((entry) => inside(entry.path));
  const commits = data.activity.commits.filter((commit) => commit.features.includes(feature.name));
  const functions = data.api.functions.filter((fn) => fn.feature === feature.name);
  const heading = (name: string, count: number) => <h3 className="flex items-center gap-2 text-sm font-medium">{name} <Count>{count}</Count></h3>;
  return (
    <>
      <SheetHeader><SheetTitle className="text-lg">{feature.name}</SheetTitle><SheetDescription>{plural(feature.files, "file")} in {feature.path}, {plural(feature.tests, "test file")}</SheetDescription></SheetHeader>
      <div className="flex flex-col gap-8 px-4 pb-8">
        {findings.length > 0 && <section className="space-y-3">{heading("Findings", findings.length)}<Findings findings={findings} empty={null} /></section>}
        {functions.length > 0
          ? <section className="space-y-3">{heading("Functions", functions.length)}<FunctionTable functions={functions} /></section>
          : <section className="space-y-3">{heading("Routes", feature.routes.length)}{feature.routes.length ? <DataTable label="Routes" columns={routeColumns.slice(0, 2)} rows={feature.routes as ViewRoute[]} /> : <Muted>No route in the contract is served from this folder.</Muted>}</section>}
        <section className="space-y-3">{heading("Changed since generation", changes.length)}{changes.length ? <DataTable label="Changed files" columns={changeColumns} rows={changes} /> : <Muted>Nothing, or its files are not compared.</Muted>}</section>
        <section className="space-y-3">{heading("Commits", commits.length)}{commits.length ? <DataTable label="Commits" columns={[commitColumns[0], commitColumns.at(-1)!]} rows={commits} limit={8} /> : <Muted>{data.activity.note ?? `None in ${data.activity.days} days.`}</Muted>}</section>
        <section className="border-t pt-6"><Explain path={feature.path} /></section>
      </div>
    </>
  );
}

/* ------------------------------------------------------------ Architecture */

type Chosen = { layer: ViewLayer } | { path: string; title: string } | null;

export function Architecture() {
  const { data } = useView();
  const { architecture } = data;
  const [chosen, setChosen] = useState<Chosen>(null);
  const detail = useRef<HTMLDivElement>(null);
  const choose = (next: Chosen) => {
    setChosen(next);
    // Under the map on a narrow screen, so it has to be brought into view.
    if (matchMedia("(max-width: 1279px)").matches) detail.current?.scrollIntoView({ block: "start" });
  };
  return (
    <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
      <Panel title="Layers and allowed imports" description="An arrow points from a layer to one it may import. Choose a layer or a feature to explain it.">
        {architecture.record ? <LayerMap chosen={chosen} choose={choose} /> : <Muted>{architecture.note ?? "No architecture record."}</Muted>}
      </Panel>
      <div className="flex min-w-0 flex-col gap-4 max-xl:contents">
        <Panel title="Architecture findings" count={architecture.record ? architecture.violations.length : undefined} className="max-xl:order-first">
          <Findings
            findings={architecture.violations}
            empty={<Muted>{architecture.record ? "None: the code follows praxis.architecture.json." : "No architecture record, so there are no layer rules to check."}</Muted>}
            onExplain={(finding) => choose({ path: finding.file!, title: "Finding" })}
          />
        </Panel>
        <div ref={detail} className="scroll-mt-20">
          <Panel title="Explain">
            {!chosen ? <Muted>Choose a layer, a feature or a finding to see what praxiflow explain says about it.</Muted>
              : "path" in chosen ? <Explain path={chosen.path} />
              : <LayerDetail layer={chosen.layer} root={architecture.root} />}
          </Panel>
        </div>
      </div>
    </div>
  );
}

function LayerDetail({ layer, root }: { layer: ViewLayer; root: string }) {
  // The part of its first path before a wildcard is a folder or a file explain can name.
  const segments = (layer.paths[0] ?? "").split("/");
  const wild = segments.findIndex((segment) => /[*?{[]/.test(segment));
  const path = [root, ...(wild < 0 ? segments : segments.slice(0, wild))].filter(Boolean).join("/");
  return (
    <div className="space-y-4">
      <div className="text-sm"><h3 className="font-medium">Layer {layer.id}</h3><p className="text-muted-foreground">{layer.description}</p></div>
      <Block title="Paths" items={layer.paths} code />
      <Block title="May import" items={layer.mayImport.length ? layer.mayImport : ["nothing outside itself"]} />
      <Block title="Generators" items={layer.generators.map((name) => `praxiflow add ${name}`)} code />
      {path && <div className="border-t pt-4"><Explain path={path} /></div>}
    </div>
  );
}

/** How far each layer is from the ones that import nothing; layers that may import anything go on top. */
function ranks(layers: ViewLayer[]): Map<string, number> {
  const byId = new Map(layers.map((layer) => [layer.id, layer]));
  const rank = new Map<string, number>();
  const visit = (layer: ViewLayer, seen: Set<string>): number => {
    const done = rank.get(layer.id);
    if (done !== undefined) return done;
    if (seen.has(layer.id)) return 0;
    seen.add(layer.id);
    const needs = layer.mayImport.map((name) => name.split(":")[0]).filter((id) => id !== layer.id && byId.has(id));
    const own = Math.max(0, ...needs.map((id) => visit(byId.get(id)!, seen) + 1));
    rank.set(layer.id, own);
    return own;
  };
  const any = layers.filter((layer) => layer.mayImport.includes("*"));
  for (const layer of layers) if (!any.includes(layer)) visit(layer, new Set());
  const top = Math.max(0, ...rank.values()) + 1;
  for (const layer of any) rank.set(layer.id, top);
  return rank;
}

/** One row a layer, the ones that import the most on top, so every arrow can run down the left side. */
function LayerMap({ chosen, choose }: { chosen: Chosen; choose: (next: Chosen) => void }) {
  const { data: { architecture } } = useView();
  const { layers, edges, modules, violations, root } = architecture;
  const list = useRef<HTMLUListElement>(null);
  const [lit, setLit] = useState<string | null>(null);
  const [drawn, setDrawn] = useState<{ width: number; height: number; paths: string[] }>({ width: 0, height: 0, paths: [] });
  const order = useMemo(() => {
    const rank = ranks(layers);
    return layers.map((layer, index) => ({ layer, index })).sort((a, b) => rank.get(b.layer.id)! - rank.get(a.layer.id)! || a.index - b.index).map(({ layer }) => layer);
  }, [layers]);
  const arrows = useMemo(() => edges.filter((edge) => edge.from !== edge.to), [edges]);

  useEffect(() => {
    const rows = list.current;
    if (!rows) return;
    const draw = () => {
      const gutter = Number.parseFloat(getComputedStyle(rows).paddingLeft);
      const top = new Map(order.map((layer, index) => [layer.id, { index, y: (rows.children[index] as HTMLElement).offsetTop }]));
      const span = (edge: (typeof arrows)[number]) => Math.abs(top.get(edge.to)!.index - top.get(edge.from)!.index);
      const longest = Math.max(1, ...arrows.map(span));
      setDrawn({
        width: gutter,
        height: rows.offsetHeight,
        paths: arrows.map((edge) => {
          const [from, to] = [top.get(edge.from)!.y + 18, top.get(edge.to)!.y + 32];
          const x = gutter - (10 + (gutter - 16) * span(edge) / longest) / 0.75;
          return `M${gutter},${from} C${x},${from} ${x},${to} ${gutter - 1},${to}`;
        }),
      });
    };
    const watch = new ResizeObserver(draw);
    watch.observe(rows);
    return () => watch.disconnect();
  }, [order, arrows]);

  const active = lit ?? (chosen && "layer" in chosen ? chosen.layer.id : null);
  return (
    <div className="relative" id="map">
      <ul aria-hidden="true" className="mb-4 flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground">
        <li className="flex items-center gap-2"><span className="w-5 border-t-2 border-primary" />may import</li>
        <li className="flex items-center gap-2"><span className="w-5 border-t-2 border-dashed border-primary" />only another feature&apos;s public entry</li>
      </ul>
      <div className="relative">
        <svg aria-hidden="true" width={drawn.width} height={drawn.height} className="pointer-events-none absolute top-0 left-0 overflow-visible">
          <defs><marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="9" markerHeight="9" markerUnits="userSpaceOnUse" orient="auto"><path d="M0,0 L10,5 L0,10 z" className="fill-primary" /></marker></defs>
          {drawn.paths.map((path, index) => (
            <path key={index} d={path} markerEnd="url(#arrow)" strokeDasharray={arrows[index].publicOnly ? "4 4" : undefined}
              className={cn("fill-none stroke-primary transition-opacity", active === null ? "opacity-50" : arrows[index].from === active ? "stroke-2" : "opacity-15")} />
          ))}
        </svg>
        <ul ref={list} className="flex flex-col gap-2 pl-10 sm:pl-24" aria-label="Architecture layers; arrows point to the layers each may import">
          {order.map((layer) => {
            const count = violations.filter((finding) => finding.layer === layer.id).length;
            const any = layer.mayImport.includes("*");
            const others = layer.mayImport.filter((name) => name.split(":")[0] !== layer.id).map((name) => name.replace(":public", " (public)"));
            if (layer.mayImport.includes(`${layer.id}:public`)) others.push("other features (public)");
            const imports = any ? "may import any layer" : others.length ? `imports ${others.join(", ")}` : "imports nothing";
            return (
              <li key={layer.id} onMouseEnter={() => setLit(layer.id)} onMouseLeave={() => setLit(null)}
                className={cn("relative rounded-lg border bg-muted/40 px-4 py-3 transition-colors hover:border-ring", any && "border-dashed", count > 0 && "border-bad/60", chosen && "layer" in chosen && chosen.layer.id === layer.id && "border-ring ring-1 ring-ring")}>
                <div className="flex flex-wrap items-baseline justify-between gap-x-4">
                  <span className="flex items-center gap-2">
                    <button type="button" className="font-semibold after:absolute after:inset-0" onFocus={() => setLit(layer.id)} onBlur={() => setLit(null)} onClick={() => choose({ layer })}>{layer.id}</button>
                    {count > 0 && <StateBadge state="bad">{plural(count, "finding")}</StateBadge>}
                  </span>
                  <span className="text-xs text-muted-foreground">{imports}</span>
                </div>
                <p className="text-sm text-muted-foreground">{layer.description}</p>
                {modules?.layer === layer.id && modules.features.length > 0 && (
                  <ul className="relative z-10 mt-2 flex w-fit flex-wrap gap-1.5">
                    {modules.features.map((name) => (
                      <li key={name}><Badge asChild variant="outline" className="bg-background"><button type="button" aria-label={`Feature ${name}`} onClick={() => choose({ path: [root, modules.root, name].filter(Boolean).join("/"), title: name })}>{name}</button></Badge></li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

/* --------------------------------------------------------------------- API */

const METHOD = { GET: "text-good", DELETE: "text-bad", PUT: "text-warn", PATCH: "text-warn" } as Record<string, string>;

const routeColumns: Array<Column<ViewRoute>> = [
  { name: "Method", className: "w-24", cell: (route) => <Badge variant="outline" className={cn("font-mono", METHOD[route.method])}>{route.method}</Badge> },
  { name: "Path", cell: (route) => <Code>{route.path}</Code> },
  { name: "Feature", wide: true, cell: (route) => route.feature ?? "" },
  { name: "Summary", wide: true, cell: (route) => route.summary ?? route.operationId ?? "" },
];

function FunctionTable({ functions }: { functions: ViewFunction[] }) {
  const columns: Array<Column<ViewFunction>> = [{ name: "Name", cell: (fn) => <Code>{fn.name}</Code> }];
  if (functions.some((fn) => fn.access)) columns.push({ name: "Who may call it", wide: true, cell: (fn) => fn.access ?? "" });
  if (functions.some((fn) => fn.file)) columns.push({ name: "File", wide: true, cell: (fn) => fn.file && <Code>{fn.file}{fn.line ? `:${fn.line}` : ""}</Code> });
  return <DataTable label="Functions" columns={columns} rows={functions} />;
}

const KINDS: Array<[string, string]> = [["query", "Queries"], ["mutation", "Mutations"], ["action", "Actions"], ["Edge Function", "Edge Functions"], ["HTTP route", "HTTP routes"], ["scheduled job", "Scheduled jobs"]];

export function Api() {
  const { data } = useView();
  const [words, setWords] = useState("");
  const { api } = data;
  const has = (...parts: Array<string | null | undefined>) => parts.join(" ").toLowerCase().includes(words.trim().toLowerCase());
  const groups = api.groups.map((group) => ({ ...group, routes: group.routes.filter((route) => has(route.method, route.path, route.summary, route.operationId, route.feature, group.name)) })).filter((group) => group.routes.length);
  const kinds = KINDS.map(([kind, name]) => ({ name, functions: api.functions.filter((fn) => fn.kind === kind && has(fn.name, fn.kind, fn.access, fn.file)) })).filter((kind) => kind.functions.length);
  const total = operations(data);
  const serverless = data.kind === "serverless";
  return (
    <>
      <Panel
        title={serverless ? "Functions" : "Routes"} count={total}
        description={api.contract ? `From ${api.contract}${api.note ? `. ${api.note}` : ""}` : serverless ? "Read from the code: clients call these through the platform's own client." : api.note}
        action={total > 0 && <Input id="api-filter" type="search" aria-label="Filter by name or path" placeholder="Filter…" value={words} onChange={(event) => setWords(event.target.value)} className="w-32 sm:w-56" />}
      >
        <div className="flex flex-col gap-6">
          {groups.map((group) => <section key={group.name} className="space-y-2"><h3 className="flex items-center gap-2 text-sm font-medium">{group.name} <Count>{group.routes.length}</Count></h3><DataTable label={group.name} columns={routeColumns} rows={group.routes} /></section>)}
          {kinds.map((kind) => <section key={kind.name} className="space-y-2"><h3 className="flex items-center gap-2 text-sm font-medium">{kind.name} <Count>{kind.functions.length}</Count></h3><FunctionTable functions={kind.functions} /></section>)}
          {total > 0 && !groups.length && !kinds.length && <Muted>Nothing matches.</Muted>}
          {total === 0 && <Muted>{api.note ?? "Nothing to list yet."}</Muted>}
        </div>
      </Panel>
      {api.tables.length > 0 && (
        <Panel title="Tables" count={api.tables.length} description="What the schema or the migrations define">
          <ul className="flex flex-wrap gap-2">{api.tables.map((name) => <li key={name}><Badge variant="secondary" className="font-mono">{name}</Badge></li>)}</ul>
        </Panel>
      )}
    </>
  );
}

/* ------------------------------------------------------------- Environment */

export function Environment() {
  const { data } = useView();
  const [only, setOnly] = useState(false);
  const { env, envFiles } = data.api;
  const { missing, total } = missingVariables(data);
  const groups = env.map((group) => ({ ...group, variables: group.variables.filter((variable) => !only || !variable.inEnv) })).filter((group) => group.variables.length);
  return (
    <Panel
      title="Variables" count={total}
      description={`${envFiles.length ? `Checked against ${envFiles.join(", ")}: ` : total ? "No .env file yet, so every variable is missing (copy .env.example to .env). " : ""}${plural(missing, "variable")} missing. Names only: values are never read into this page.`}
      action={<label className="flex items-center gap-2 text-sm"><Checkbox id="env-missing" checked={only} onCheckedChange={(value) => setOnly(value === true)} />Only missing</label>}
    >
      {groups.length === 0 && <Muted>{env.length ? "Every variable is set." : "No module declares environment variables."}</Muted>}
      <div className="grid items-start gap-6 @4xl/main:grid-cols-2">
        {groups.map((group) => (
          <section key={`${group.module} ${group.file}`} className="min-w-0 space-y-2">
            <h3 className="flex flex-wrap items-baseline gap-x-2 text-sm font-medium">{group.module} <span className="font-normal text-muted-foreground">{group.file}</span></h3>
            <DataTable label={group.module} rows={group.variables} columns={[
              { name: "Variable", cell: (variable) => <Code className="break-all">{variable.name}</Code> },
              { name: "In .env", className: "w-28", cell: (variable) => <StateBadge state={variable.inEnv ? "good" : "bad"}>{variable.inEnv ? "Set" : "Missing"}</StateBadge> },
            ]} />
          </section>
        ))}
      </div>
    </Panel>
  );
}
