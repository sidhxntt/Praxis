"use client";

import { ArrowRightIcon, CheckIcon, ExternalLinkIcon, LayoutTemplateIcon, SearchIcon, SearchXIcon, TagIcon, UnplugIcon } from "lucide-react";
import { type CSSProperties, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Brand } from "@/components/brand";
import { ThemeToggle } from "@/components/theme-toggle";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent, SidebarGroupLabel, SidebarInset, SidebarMenu, SidebarMenuBadge,
  SidebarMenuButton, SidebarMenuItem, SidebarProvider, SidebarTrigger, useSidebar,
} from "@/components/ui/sidebar";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { type Device, DEVICES, LivePreview } from "./live-preview";

interface Preview { path: string; alt: string }
export interface Style {
  id: string;
  label: string;
  description: string;
  traits: string[];
  theme: "light" | "dark" | "mixed";
  previews: { thumbnail: Preview; desktop: Preview; mobile: Preview };
}

type Sending = "idle" | "sending" | "selected" | "error";

const FRAME = { "--sidebar-width": "16rem", "--header-height": "3.5rem" } as CSSProperties;

/** Sends the choice to the waiting terminal. */
async function send(id: string): Promise<Sending> {
  try {
    const response = await fetch("/select", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id }) });
    return response.ok ? "selected" : "error";
  } catch {
    return "error";
  }
}

export function Gallery() {
  const [styles, setStyles] = useState<Style[]>([]);
  const [catalog, setCatalog] = useState<"loading" | "ready" | "failed">("loading");
  const [starter, setStarter] = useState(false);
  const [query, setQuery] = useState("");
  const [trait, setTrait] = useState("");
  const [active, setActive] = useState<Style | null>(null);
  const [device, setDevice] = useState<Device>("desktop");
  const [sending, setSending] = useState<Sending>("idle");
  const opener = useRef<HTMLElement | null>(null);

  const load = useCallback(async () => {
    setCatalog("loading");
    try {
      const response = await fetch("/catalog.json");
      if (!response.ok) throw new Error(`the catalog answered ${response.status}`);
      setStyles(await response.json());
      // Said only when the terminal also takes the plain starter page (praxiflow templates).
      setStarter(response.headers.get("x-praxis-starter") === "1");
      setCatalog("ready");
    } catch {
      setCatalog("failed");
    }
  }, []);
  useEffect(() => void load(), [load]);

  const traits = useMemo(() => {
    const counts = new Map<string, number>();
    for (const style of styles) for (const name of style.traits) counts.set(name, (counts.get(name) ?? 0) + 1);
    return [...counts].sort(([a], [b]) => a.localeCompare(b));
  }, [styles]);
  const words = query.trim().toLowerCase();
  const visible = styles.filter((style) => (!trait || style.traits.includes(trait))
    && [style.label, style.description, ...style.traits].join(" ").toLowerCase().includes(words));

  const preview = (style: Style, from: HTMLElement) => {
    opener.current = from;
    setActive(style);
    setDevice(matchMedia("(max-width: 860px)").matches ? "phone" : "desktop");
    if (sending !== "selected") setSending("idle");
  };
  const choose = async (id: string) => {
    setSending("sending");
    setSending(await send(id));
  };
  const chosen = sending === "selected";

  return (
    <SidebarProvider style={FRAME}>
      <a href="#library" className="sr-only z-50 rounded-md bg-background px-3 py-2 focus:not-sr-only focus:fixed focus:top-2 focus:left-2">Skip to the pages</a>
      <Filters traits={traits} total={styles.length} trait={trait} setTrait={setTrait} />
      <SidebarInset className="min-w-0">
        <header className="sticky top-0 z-20 flex h-(--header-height) shrink-0 items-center gap-2 border-b bg-background px-4 lg:px-6">
          <SidebarTrigger className="-ml-1" />
          <Separator orientation="vertical" className="mr-2 data-[orientation=vertical]:h-4" />
          <h1 className="truncate text-base font-medium">Choose a landing page</h1>
          <div className="ml-auto flex items-center gap-2">
            <ThemeToggle />
            {starter && <Button id="praxis-starter" variant="outline" size="sm" disabled={sending === "sending" || chosen} onClick={() => void choose("starter")}><LayoutTemplateIcon /><span className="max-sm:sr-only">Use the plain starter page</span></Button>}
          </div>
        </header>

        <div id="library" className="@container/main flex flex-col gap-6 p-4 lg:p-6">
          {!active && sending !== "idle" && sending !== "sending" && <Answer sending={sending} />}
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-2xl space-y-1">
              <p className="text-sm text-muted-foreground">Open a page to scroll through it, film included, then send your choice back to the waiting terminal. Every page ships for Next.js, Vite, Vue, Astro and Angular.</p>
              <p id="count" aria-live="polite" className="text-sm font-medium">{catalog === "ready" ? `${visible.length} of ${styles.length} styles` : catalog === "loading" ? "Loading styles" : "Styles not loaded"}</p>
            </div>
            <div className="relative w-full sm:w-72">
              <SearchIcon aria-hidden="true" className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input id="search" type="search" aria-label="Search styles" placeholder="Search by style, mood or industry" autoComplete="off" value={query} onChange={(event) => setQuery(event.target.value)} className="pl-9" />
            </div>
          </div>

          <ul id="gallery" aria-label="Landing-page styles" className="grid gap-4 @2xl/main:grid-cols-2 @5xl/main:grid-cols-3">
            {visible.map((style) => (
              <li key={style.id}>
                <Card className="group relative h-full gap-4 overflow-hidden pt-0 pb-5 transition-colors hover:border-ring">
                  <div className="overflow-hidden border-b"><img src={`/${style.previews.thumbnail.path}`} alt={style.previews.thumbnail.alt} loading="lazy" width="640" height="400" className="aspect-[16/10] w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]" /></div>
                  <CardHeader className="gap-1.5">
                    <CardTitle className="flex items-center justify-between gap-2">
                      <h2><button type="button" className="card text-left after:absolute after:inset-0 after:rounded-xl" onClick={(event) => preview(style, event.currentTarget)}>{style.label}</button></h2>
                      <Badge variant="outline" className="capitalize">{style.theme}</Badge>
                    </CardTitle>
                    <CardDescription>{style.description}</CardDescription>
                  </CardHeader>
                  <CardContent className="mt-auto flex flex-wrap gap-1.5">{style.traits.map((name) => <Badge key={name} variant="secondary">{name}</Badge>)}</CardContent>
                </Card>
              </li>
            ))}
            {catalog === "loading" && [0, 1, 2].map((key) => <li key={key} aria-hidden="true"><Skeleton className="aspect-[4/3] rounded-xl" /></li>)}
          </ul>
          {catalog === "loading" && <p id="catalog-loading" role="status" className="sr-only">Loading the landing pages…</p>}
          {catalog === "failed" && (
            <Empty id="catalog-error" role="alert" className="border">
              <EmptyHeader><EmptyMedia variant="icon"><UnplugIcon /></EmptyMedia><EmptyTitle>The landing pages could not be loaded</EmptyTitle><EmptyDescription>Check that Praxis is still waiting in your terminal.</EmptyDescription></EmptyHeader>
              <EmptyContent><Button onClick={() => void load()}>Try again</Button></EmptyContent>
            </Empty>
          )}
          {catalog === "ready" && visible.length === 0 && (
            <Empty id="empty" className="border">
              <EmptyHeader><EmptyMedia variant="icon"><SearchXIcon /></EmptyMedia><EmptyTitle>No page matches</EmptyTitle><EmptyDescription>Try another word or trait.</EmptyDescription></EmptyHeader>
              <EmptyContent><Button variant="outline" onClick={() => { setQuery(""); setTrait(""); }}>Clear the filters</Button></EmptyContent>
            </Empty>
          )}
        </div>
      </SidebarInset>

      <Dialog open={active !== null} onOpenChange={(open) => !open && setActive(null)}>
        <DialogContent id="preview" onCloseAutoFocus={(event) => { event.preventDefault(); opener.current?.focus(); }} className="max-h-[calc(100dvh-2rem)] gap-0 overflow-y-auto p-0 sm:max-w-[min(1240px,calc(100vw-3rem))]">
          {active && (
            <div className="grid lg:grid-cols-[minmax(0,1fr)_320px]">
              <div className="min-w-0 border-b lg:border-r lg:border-b-0">
                <div className="flex h-14 items-center justify-between gap-2 border-b px-4 max-lg:pr-12">
                  <ToggleGroup type="single" variant="outline" size="sm" value={device} onValueChange={(value) => value && setDevice(value as Device)} aria-label="Preview size">
                    {(Object.keys(DEVICES) as Device[]).map((key) => <ToggleGroupItem key={key} value={key}>{DEVICES[key].label}</ToggleGroupItem>)}
                  </ToggleGroup>
                  <Button asChild variant="ghost" size="sm"><a href={`/live/${active.id}/`} target="_blank" rel="noopener">Full size<ExternalLinkIcon /></a></Button>
                </div>
                <LivePreview style={active} device={device} />
              </div>
              <div className="flex flex-col gap-5 p-5 lg:pt-14">
                <div className="space-y-2">
                  <Badge variant="outline" className="capitalize" id="preview-theme">{active.theme}</Badge>
                  <DialogTitle id="preview-title" className="text-xl">{active.label}</DialogTitle>
                  <DialogDescription id="preview-description">{active.description}</DialogDescription>
                </div>
                <div id="preview-traits" className="flex flex-wrap gap-1.5">{active.traits.map((name) => <Badge key={name} variant="secondary">{name}</Badge>)}</div>
                <dl id="preview-details" className="space-y-3 border-t pt-4 text-sm">
                  <div><dt className="font-medium">Frameworks</dt><dd className="text-muted-foreground">Next.js, Vite, Vue, Astro, Angular</dd></div>
                  <div><dt className="font-medium">Responsive</dt><dd className="text-muted-foreground">Desktop and mobile layouts included</dd></div>
                  <div><dt className="font-medium">Handoff</dt><dd className="text-muted-foreground">One component, its film and stills, and its design system in DESIGN.md</dd></div>
                </dl>
                <div className="mt-auto space-y-2">
                  <Button id="select" className="w-full" disabled={sending === "sending" || chosen} onClick={() => void choose(active.id)}>
                    {sending === "sending" ? "Sending…" : chosen ? "Page selected" : sending === "error" ? "Try again" : "Use this page"}{chosen ? <CheckIcon /> : <ArrowRightIcon />}
                  </Button>
                  <Answer sending={sending} />
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </SidebarProvider>
  );
}

function Answer({ sending }: { sending: Sending }) {
  return (
    <p id="status" role="status" className="text-sm text-muted-foreground">
      {sending === "selected" ? "Selected. You can return to the terminal."
        : sending === "error" ? "Praxis is no longer waiting. Return to the terminal and try again."
        : "Praxis continues as soon as you choose."}
    </p>
  );
}

function Filters({ traits, total, trait, setTrait }: { traits: Array<[string, number]>; total: number; trait: string; setTrait: (name: string) => void }) {
  const { setOpenMobile } = useSidebar();
  const pick = (name: string) => { setTrait(name); setOpenMobile(false); };
  return (
    <Sidebar>
      <aside aria-label="Filters" className="contents">
        <Brand name="Praxis templates" />
        <SidebarContent>
          <SidebarGroup id="traits">
            <SidebarGroupLabel>Visual traits</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {[["", total] as [string, number], ...traits].map(([name, count]) => (
                  <SidebarMenuItem key={name}>
                    <SidebarMenuButton isActive={trait === name} aria-pressed={trait === name} onClick={() => pick(name)}>{name ? <TagIcon /> : <LayoutTemplateIcon />}<span>{name || "All pages"}</span></SidebarMenuButton>
                    <SidebarMenuBadge>{count}</SidebarMenuBadge>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        </SidebarContent>
        <SidebarFooter className="px-4 py-3 text-xs text-muted-foreground">Nothing about your project leaves this machine</SidebarFooter>
      </aside>
    </Sidebar>
  );
}
