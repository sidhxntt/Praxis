"use client";

import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, LabelList, XAxis, YAxis } from "recharts";
import { type ChartConfig, ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import { ago, date, dayStart, duration, lastDays, moment, plural } from "@/lib/format";
import type { HistoryRun, HistorySnapshot } from "../../../src/view/types";
import { AsTable, Muted } from "./parts";
import { useView } from "./store";

export type Metric = "findings" | "problems" | "edited" | "missingEnv" | "features" | "operations";

export const HISTORY_OFF = "Nothing is recorded: history is off (PRAXIS_HISTORY=off, or CI).";

/** What a chart is drawn at before it has measured its place: no wider than the narrowest phone leaves it. */
const FIRST_FRAME = { width: 220, height: 170 };

const COLORS = ["var(--color-primary)", "var(--color-chart-2)"];

/**
 * One point a day: what the last look at the project that day or before it
 * found. A count holds until somebody looks again. Days before the first look
 * have no value.
 */
export function daily(snapshots: HistorySnapshot[], days: number, metrics: readonly Metric[]) {
  return lastDays(days).map((day) => {
    const next = new Date(day);
    const end = next.setDate(next.getDate() + 1);
    const last = snapshots.findLast((snapshot) => Date.parse(snapshot.at) < end);
    return { day, ...Object.fromEntries(metrics.map((metric) => [metric, last?.[metric] ?? null])) } as { day: number } & Partial<Record<Metric, number | null>>;
  });
}

/** How a count moved since the start of the period, or since the first look inside it; null with nothing to compare. */
export function movement(snapshots: HistorySnapshot[], days: number, metric: Metric): number | null {
  const values = daily(snapshots, days, [metric]).map((point) => point[metric]).filter((value) => value !== null && value !== undefined);
  return values.length > 1 ? values.at(-1)! - values[0] : null;
}

export function TrendChart({ series, tall }: { series: Array<{ metric: Metric; label: string }>; tall?: boolean }) {
  const { history, days } = useView();
  if (!history.enabled) return <Muted>{HISTORY_OFF}</Muted>;
  const points = daily(history.snapshots, days, series.map((item) => item.metric));
  const known = points.filter((point) => series.some(({ metric }) => point[metric] !== null && point[metric] !== undefined));
  if (!known.length) return <Muted>Nothing recorded in this period.</Muted>;
  const config: ChartConfig = Object.fromEntries(series.map(({ metric, label }, index) => [metric, { label, color: COLORS[index] }]));
  return (
    <div>
      <ChartContainer initialDimension={FIRST_FRAME} config={config} className={tall ? "aspect-auto h-[250px] w-full" : "aspect-auto h-[170px] w-full"} role="group" aria-label={`${series.map((item) => item.label).join(" and ")}, by day`}>
        <AreaChart accessibilityLayer data={points} margin={{ left: 0, right: 12, top: 8 }}>
          <defs>
            {series.map(({ metric }) => (
              <linearGradient key={metric} id={`fill-${metric}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor={`var(--color-${metric})`} stopOpacity={0.7} />
                <stop offset="95%" stopColor={`var(--color-${metric})`} stopOpacity={0.05} />
              </linearGradient>
            ))}
          </defs>
          <CartesianGrid vertical={false} />
          <XAxis dataKey="day" tickLine={false} axisLine={false} tickMargin={8} minTickGap={40} tickFormatter={date} />
          <YAxis width={36} tickLine={false} axisLine={false} allowDecimals={false} tickCount={4} />
          <ChartTooltip cursor={false} content={<ChartTooltipContent className="min-w-52" indicator="dot" labelFormatter={(_, payload) => date(payload?.[0]?.payload.day)} />} />
          {/* monotone never passes a value it was not given, so no curve shows a count nobody saw. */}
          {series.map(({ metric }) => (
            <Area key={metric} dataKey={metric} type="monotone" fill={`url(#fill-${metric})`} stroke={`var(--color-${metric})`} strokeWidth={2} dot={known.length === 1} isAnimationActive={false} />
          ))}
          {series.length > 1 && <ChartLegend content={<ChartLegendContent />} />}
        </AreaChart>
      </ChartContainer>
      {history.snapshots.length === 1 && <Muted className="mt-2">Recording started {ago(history.snapshots[0].at)}. Each look at the project adds to this.</Muted>}
      <AsTable
        label={series.map((item) => item.label).join(" and ")}
        rows={known.toReversed()}
        columns={[{ name: "Day", cell: (point) => date(point.day) }, ...series.map(({ metric, label }) => ({ name: label, numeric: true, cell: (point: (typeof known)[number]) => point[metric] ?? "" }))]}
      />
    </div>
  );
}

export function RunChart({ runs, label }: { runs: HistoryRun[]; label: string }) {
  const longest = Math.max(...runs.map((run) => run.durationMs));
  const [unit, size] = longest < 120_000 ? ["s", 1000] as const : ["min", 60_000] as const;
  const rows = runs.map((run) => ({ at: run.at, value: run.durationMs / size, result: `${run.ok ? "Passed" : "Failed"} in ${duration(run.durationMs)}`, failed: run.ok ? "" : "✕" }));
  return (
    <div>
      <ChartContainer initialDimension={FIRST_FRAME} config={{ value: { label, color: COLORS[0] } }} className="aspect-auto h-[200px] w-full" role="group" aria-label={`${label}: how long each took`}>
        <BarChart accessibilityLayer data={rows} margin={{ top: 20, right: 4 }}>
          <CartesianGrid vertical={false} />
          <XAxis dataKey="at" tickLine={false} axisLine={false} tickMargin={8} minTickGap={24} tickFormatter={date} />
          <YAxis width={56} tickLine={false} axisLine={false} tickCount={4} tickFormatter={(value) => `${value} ${unit}`} />
          <ChartTooltip cursor={false} content={<ChartTooltipContent hideIndicator labelFormatter={(_, payload) => moment(payload?.[0]?.payload.at)} formatter={(_, __, item) => item.payload.result} />} />
          <Bar dataKey="value" radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false}>
            {rows.map((row) => <Cell key={row.at} fill={row.failed ? "var(--color-bad)" : "var(--color-value)"} />)}
            <LabelList dataKey="failed" position="top" className="fill-bad font-semibold" />
          </Bar>
        </BarChart>
      </ChartContainer>
      <ul className="mt-2 flex justify-center gap-4 text-xs text-muted-foreground">
        <li className="flex items-center gap-1.5"><span className="size-2 rounded-[2px] bg-primary" aria-hidden="true" />Passed</li>
        <li className="flex items-center gap-1.5"><span className="size-2 rounded-[2px] bg-bad" aria-hidden="true" />Failed, marked ✕</li>
      </ul>
    </div>
  );
}

export function CommitChart({ times }: { times: string[] }) {
  const { days } = useView();
  const rows = lastDays(days).map((day) => ({ day, commits: 0 }));
  const byDay = new Map(rows.map((row) => [row.day, row]));
  for (const at of times) {
    const row = byDay.get(dayStart(at));
    if (row) row.commits += 1;
  }
  return (
    <div>
      <ChartContainer initialDimension={FIRST_FRAME} config={{ commits: { label: "Commits", color: COLORS[0] } }} className="aspect-auto h-[200px] w-full" role="group" aria-label="Commits per day">
        <BarChart accessibilityLayer data={rows} margin={{ top: 8, right: 4 }}>
          <CartesianGrid vertical={false} />
          <XAxis dataKey="day" tickLine={false} axisLine={false} tickMargin={8} minTickGap={32} tickFormatter={date} />
          <YAxis width={30} tickLine={false} axisLine={false} allowDecimals={false} tickCount={4} />
          <ChartTooltip cursor={false} content={<ChartTooltipContent labelFormatter={(_, payload) => date(payload?.[0]?.payload.day)} />} />
          <Bar dataKey="commits" fill="var(--color-commits)" radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} />
        </BarChart>
      </ChartContainer>
      <AsTable label="Commits per day" rows={rows.filter((row) => row.commits).toReversed()} columns={[{ name: "Day", cell: (row) => date(row.day) }, { name: "Commits", numeric: true, cell: (row) => row.commits }]} />
    </div>
  );
}

export function FeatureChart({ counts }: { counts: Array<{ feature: string; commits: number }> }) {
  return (
    <ChartContainer initialDimension={FIRST_FRAME} config={{ commits: { label: "Commits", color: COLORS[0] } }} className="aspect-auto w-full" style={{ height: counts.length * 34 + 10 }} role="group" aria-label={counts.map((row) => `${row.feature} ${plural(row.commits, "commit")}`).join(", ")}>
      <BarChart accessibilityLayer data={counts} layout="vertical" margin={{ right: 32 }}>
        <XAxis type="number" hide />
        <YAxis type="category" dataKey="feature" width={110} tickLine={false} axisLine={false} />
        <ChartTooltip cursor={false} content={<ChartTooltipContent />} />
        <Bar dataKey="commits" fill="var(--color-commits)" radius={[0, 4, 4, 0]} maxBarSize={18} isAnimationActive={false}>
          <LabelList dataKey="commits" position="right" className="fill-foreground" />
        </Bar>
      </BarChart>
    </ChartContainer>
  );
}
