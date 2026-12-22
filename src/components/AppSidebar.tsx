import { Link, useRouterState } from "@tanstack/react-router";
import {
  BarChart3,
  Bookmark,
  BookOpenCheck,
  Boxes,
  Folders,
  LayoutDashboard,
  Share2,
  Network,
  Sigma,
  MoveHorizontal,
  ArrowLeftRight,
  ArrowDownAZ,
  GitFork,
  Link2,
  Layers,
  SearchCode,
  Layers3,
  ListOrdered,
  GitBranch,
  TrendingUp,
  TreePine,
  Binary,
  CaseSensitive,
  Grid3x3,
  Calculator,
  LayoutList,
  Type,
  Hash,
  AppWindow,
  RotateCcw,
  StickyNote,
  CircleHelp,
  X,
  type LucideIcon,
} from "lucide-react";
import { TOPICS } from "@/data/problems";
import { StudioLogo } from "@/components/StudioLogo";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarFooter,
  SidebarTrigger,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const workspaceLinks = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard },
  { to: "/practice", label: "Topic Tracks", icon: BookOpenCheck },
  { to: "/sheets", label: "My Sheets", icon: Folders },
  { to: "/help", label: "Help & Contact", icon: CircleHelp },
] as const;

const studyToolLinks = [
  { to: "/revision", label: "Revision", icon: RotateCcw },
  { to: "/bookmarks", label: "Bookmarks", icon: Bookmark },
  { to: "/notes", label: "Notes Library", icon: StickyNote },
  { to: "/progress", label: "Progress", icon: BarChart3 },
] as const;

const visualizationLink = {
  to: "/visualizations",
  label: "Visualization Lab",
  icon: Boxes,
} as const;

const iconMap: Record<string, LucideIcon> = {
  Share2,
  Network,
  Sigma,
  MoveHorizontal,
  ArrowLeftRight,
  ArrowDownAZ,
  GitFork,
  Link2,
  Layers,
  SearchCode,
  Layers3,
  ListOrdered,
  GitBranch,
  TrendingUp,
  TreePine,
  Binary,
  CaseSensitive,
  Grid3x3,
  Calculator,
  LayoutList,
  Type,
  Hash,
  AppWindow,
};

export function AppSidebar() {
  const pathname = useRouterState({ select: (r) => r.location.pathname });
  const { state, toggleSidebar, isMobile, setOpenMobile } = useSidebar();
  const collapsed = state === "collapsed" && !isMobile;
  const isTopicActive = (slug: string) => pathname === `/topics/${slug}`;
  const isRouteActive = (to: string) =>
    pathname === to || (to !== "/" && pathname.startsWith(`${to}/`));
  const closeMobileSidebar = () => {
    if (isMobile) setOpenMobile(false);
  };

  return (
    <Sidebar variant="floating" collapsible="icon">
      <SidebarHeader className="border-b border-sidebar-border/40 p-2 group-data-[collapsible=icon]:items-center group-data-[collapsible=icon]:p-2">
        <div
          className={cn(
            "flex h-[clamp(2.5rem,calc(2rem+0.2vw+0.5vh),3.1rem)] w-full items-center justify-between transition-all",
            collapsed
              ? "h-8 w-8 justify-center p-0"
              : "px-2 group-data-[collapsible=icon]:h-8 group-data-[collapsible=icon]:w-8 group-data-[collapsible=icon]:p-0 group-data-[collapsible=icon]:justify-center",
          )}
        >
          {collapsed ? (
            <SidebarTrigger
              className="h-8 w-8 text-muted-foreground hover:text-foreground cursor-pointer"
              title="Expand sidebar"
            />
          ) : (
            <>
              <Link
                to="/"
                className="flex min-w-0 items-center gap-2 rounded-md focus-visible:outline-2 focus-visible:outline-ring"
                aria-label="DSA Studio dashboard"
              >
                <StudioLogo className="size-9 shrink-0 rounded-lg bg-background object-contain" />
                <div className="flex flex-col leading-tight truncate">
                  <span className="text-fluid-sm font-semibold truncate">DSA Studio</span>
                  <span className="text-fluid-2xs text-muted-foreground">Practice tracker</span>
                </div>
              </Link>
              {isMobile ? (
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={toggleSidebar}
                  className="h-[var(--ctrl-sm)] w-[var(--ctrl-sm)] text-muted-foreground hover:text-foreground cursor-pointer"
                  aria-label="Close sidebar"
                >
                  <X className="h-[var(--icon-sm)] w-[var(--icon-sm)]" />
                </Button>
              ) : (
                <SidebarTrigger
                  className="h-[var(--ctrl-sm)] w-[var(--ctrl-sm)] text-muted-foreground hover:text-foreground cursor-pointer"
                  title="Collapse sidebar"
                />
              )}
            </>
          )}
        </div>
      </SidebarHeader>

      <SidebarContent>
        <nav aria-label="Workspace">
          <SidebarGroup>
            <SidebarGroupLabel>Workspace</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {workspaceLinks.map(({ to, label, icon: Icon }) => (
                  <SidebarMenuItem key={to}>
                    <SidebarMenuButton asChild isActive={isRouteActive(to)} tooltip={label}>
                      <Link to={to} onClick={closeMobileSidebar}>
                        <Icon />
                        <span className="truncate">{label}</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        </nav>

        <SidebarGroup>
          <SidebarGroupLabel>Topics</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {TOPICS.map((t) => {
                const Icon = iconMap[t.icon] ?? Layers;
                return (
                  <SidebarMenuItem key={t.slug}>
                    <SidebarMenuButton asChild isActive={isTopicActive(t.slug)} tooltip={t.name}>
                      <Link
                        to="/topics/$slug"
                        params={{ slug: t.slug }}
                        onClick={closeMobileSidebar}
                      >
                        <Icon />
                        <span className="truncate">{t.name}</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        <nav aria-label="Study tools">
          <SidebarGroup>
            <SidebarGroupLabel>Study tools</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {studyToolLinks.map(({ to, label, icon: Icon }) => (
                  <SidebarMenuItem key={to}>
                    <SidebarMenuButton asChild isActive={isRouteActive(to)} tooltip={label}>
                      <Link to={to} onClick={closeMobileSidebar}>
                        <Icon />
                        <span className="truncate">{label}</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        </nav>
      </SidebarContent>

      <SidebarFooter className="border-t border-sidebar-border/40 p-2 group-data-[collapsible=icon]:items-center group-data-[collapsible=icon]:p-2">
        <nav aria-label="Visualization Lab">
          <SidebarGroup className="p-0">
            <SidebarGroupContent>
              <SidebarMenu>
                <SidebarMenuItem>
                  <SidebarMenuButton
                    asChild
                    isActive={isRouteActive("/visualizations")}
                    tooltip="Visualization Lab"
                  >
                    <Link to="/visualizations" onClick={closeMobileSidebar}>
                      <Boxes />
                      <span className="truncate">Visualization Lab</span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        </nav>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
