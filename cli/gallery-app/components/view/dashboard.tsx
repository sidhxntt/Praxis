"use client";

import {
  ActivityIcon, ArrowUpCircleIcon, BoxIcon, CircleCheckIcon, CodeXmlIcon, FilesIcon, FolderIcon, GitCommitHorizontalIcon,
  KeyRoundIcon, LayersIcon, LayoutDashboardIcon, type LucideIcon, RefreshCwIcon, TrendingUpIcon,
} from "lucide-react";
import { cn } from "cn";
import { type ComponentType, type CSSProperties, useEffect, useRef } from "react";
import { Brand } from "@/components/brand";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent, SidebarGroupLabel, SidebarInset, SidebarMenu, SidebarMenuBadge,
  SidebarMenuButton, SidebarMenuItem, SidebarProvider, SidebarTrigger, useSidebar,
} from "@/components/ui/sidebar";
import { Skeleton } from "@/components/ui/skeleton";
import { Health, RunButton, Trends, Verify } from "./checks";
import { missingVariables, Overview } from "./overview";
import { Api, Architecture, Environment, Features } from "./project";
import { BACKEND_SECTIONS, type SectionId, SECTIONS, useView, ViewProvider } from "./store";
import { Activity, Files, Projects, Upgrade } from "./work";

const NAVIGATION: Array<{ label: string; sections: Array<[SectionId, LucideIcon, ComponentType]> }> = [
  { label: "Project", sections: [["overview", LayoutDashboardIcon, Overview], ["features", BoxIcon, Features], ["architecture", LayersIcon, Architecture], ["api", CodeXmlIcon, Api], ["environment", KeyRoundIcon, Environment]] },
  { label: "Checks", sections: [["health", ActivityIcon, Health], ["verify", CircleCheckIcon, Verify], ["trends", TrendingUpIcon, Trends]] },
  { label: "Work", sections: [["files", FilesIcon, Files], ["activity", GitCommitHorizontalIcon, Activity], ["upgrade", ArrowUpCircleIcon, Upgrade]] },
  { label: "This computer", sections: [["projects", FolderIcon, Projects]] },
];
const PAGES = Object.fromEntries(NAVIGATION.flatMap((group) => group.sections.map(([id, , Page]) => [id, Page]))) as Record<SectionId, ComponentType>;

const FRAME = { "--sidebar-width": "16rem", "--header-height": "3.5rem" } as CSSProperties;

export function Dashboard() {
  return (
    <SidebarProvider style={FRAME}>
      <a href="#main" className="sr-only z-50 rounded-md bg-background px-3 py-2 focus:not-sr-only focus:fixed focus:top-2 focus:left-2">Skip to content</a>
      <ViewProvider waiting={(error, retry) => <Waiting error={error} retry={retry} />}>
        <Menu />
        <Main />
      </ViewProvider>
    </SidebarProvider>
  );
}

function Menu() {
  const { data, history, projects, section, shown, openProject } = useView();
  const { setOpenMobile } = useSidebar();
  const counts: Partial<Record<SectionId, { count: number; bad: boolean }>> = {
    architecture: { count: data.architecture.violations.length, bad: true },
    health: { count: data.health.problems.length, bad: data.health.problems.some((problem) => problem.severity === "error") },
    environment: { count: missingVariables(data).missing, bad: false },
    verify: { count: history.runs.at(-1)?.ok === false ? 1 : 0, bad: true },
  };
  const hidden = data.kind === "frontend" ? BACKEND_SECTIONS : [];
  return (
    <Sidebar>
      <aside aria-label="Project and sections" className="contents">
        <Brand name="Praxis view" />
        <SidebarContent>
          {projects.projects.length > 1 && (
            <SidebarGroup className="pb-0">
              <Select value={shown} onValueChange={openProject}>
                <SelectTrigger id="project-select" aria-label="Project" className="w-full bg-background"><SelectValue /></SelectTrigger>
                <SelectContent>{projects.projects.map((project) => <SelectItem key={project.id} value={project.id}>{project.name}</SelectItem>)}</SelectContent>
              </Select>
            </SidebarGroup>
          )}
          <nav aria-label="Sections">
            {NAVIGATION.map((group) => (
              <SidebarGroup key={group.label}>
                <SidebarGroupLabel>{group.label}</SidebarGroupLabel>
                <SidebarGroupContent>
                  <SidebarMenu>
                    {group.sections.filter(([id]) => !hidden.includes(id)).map(([id, Icon]) => {
                      const badge = counts[id];
                      return (
                        <SidebarMenuItem key={id}>
                          <SidebarMenuButton asChild isActive={section === id}>
                            <a href={`#${id}`} data-section={id} aria-current={section === id ? "page" : undefined} onClick={() => setOpenMobile(false)}><Icon /><span>{SECTIONS[id]}</span></a>
                          </SidebarMenuButton>
                          {badge && badge.count > 0 && <SidebarMenuBadge className={badge.bad ? "text-bad" : "text-warn"}>{badge.count}</SidebarMenuBadge>}
                        </SidebarMenuItem>
                      );
                    })}
                  </SidebarMenu>
                </SidebarGroupContent>
              </SidebarGroup>
            ))}
          </nav>
        </SidebarContent>
        <SidebarFooter className="px-4 py-3 text-xs text-muted-foreground">Read-only, on this machine</SidebarFooter>
      </aside>
    </Sidebar>
  );
}

function Main() {
  const { data, section, refresh, refreshing } = useView();
  const Page = PAGES[section];
  const title = useRef<HTMLHeadingElement>(null);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    window.scrollTo(0, 0);
    title.current?.focus({ preventScroll: true });
  }, [section]);
  const about = [data.project.name, data.stack, data.backend && data.frontend, `Praxis ${data.project.writtenBy ?? "(unrecorded)"}`].filter(Boolean).join(" · ");
  return (
    <SidebarInset id="main" tabIndex={-1} className="min-w-0 outline-none" aria-busy={refreshing}>
      <header className="sticky top-0 z-20 flex h-(--header-height) shrink-0 items-center gap-2 border-b bg-background px-4 lg:px-6">
        <SidebarTrigger className="-ml-1" />
        <Separator orientation="vertical" className="mr-2 data-[orientation=vertical]:h-4" />
        <h1 ref={title} tabIndex={-1} className="truncate text-base font-medium outline-none md:shrink-0">{SECTIONS[section]}</h1>
        <p id="subtitle" className="ml-2 hidden min-w-0 truncate text-sm text-muted-foreground md:block">{about}</p>
        <div className="ml-auto flex shrink-0 items-center gap-1">
          <Button id="refresh" variant="ghost" size="icon" aria-label="Read the project again" onClick={refresh}><RefreshCwIcon className={cn(refreshing && "animate-spin")} /></Button>
          <ThemeToggle />
          <RunButton />
        </div>
      </header>
      <div className="@container/main flex flex-1 flex-col">
        <div data-page={section} className={cn("flex flex-col gap-4 px-4 py-4 transition-opacity md:gap-6 md:py-6 lg:px-6", refreshing && "opacity-60")}><Page /></div>
      </div>
    </SidebarInset>
  );
}

function Waiting({ error, retry }: { error: string | null; retry: () => void }) {
  return (
    <>
      <Sidebar><Brand name="Praxis view" /></Sidebar>
      <SidebarInset id="main">
        <header className="flex h-(--header-height) items-center border-b px-6"><h1 className="text-base font-medium">Praxis view</h1></header>
        <div className="p-6">
          {error
            ? <div role="alert" className="space-y-3"><p>Could not read the project: {error}</p><Button onClick={retry}>Try again</Button></div>
            : <div role="status" className="space-y-6"><p className="text-sm text-muted-foreground">Reading the project…</p><div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">{[0, 1, 2, 3].map((key) => <Skeleton key={key} className="h-40 rounded-xl" />)}</div><Skeleton className="h-80 rounded-xl" /></div>}
        </div>
      </SidebarInset>
    </>
  );
}
