import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  redirect,
  createRootRouteWithContext,
  useRouter,
  useRouterState,
  HeadContent,
  Scripts,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";

import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting"; // neutral console reporter
import { SearchProvider } from "@/lib/search-context";
import { ThemeProvider } from "@/lib/theme";
import { SoundscapeProvider } from "@/lib/soundscape";
import { SidebarProvider, sidebarWidthScript, useSidebar } from "@/components/ui/sidebar";
import { PersistentWorkspaceLayout } from "@/components/AppShell";
import { Analytics } from "@vercel/analytics/react";
import { SpeedInsights } from "@vercel/speed-insights/react";
import { Toaster } from "@/components/ui/sonner";
import { AuthProvider } from "@/lib/auth/AuthProvider";
import { getCurrentUser } from "@/lib/auth/auth.functions";
import { ProgressSyncProvider } from "@/lib/progress/ProgressSyncProvider";
import { OfflineWorkspaceStatus } from "@/components/OfflineWorkspaceStatus";
import { isBrowserOffline, isOfflineStudyPath } from "@/lib/offline-workspace";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: { error: unknown; reset: () => void }) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          This page didn't load
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something went wrong on our end. You can try refreshing or head back home.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Try again
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  beforeLoad: ({ location }) => {
    if (isBrowserOffline() && !isOfflineStudyPath(location.pathname)) {
      throw redirect({ to: "/", replace: true });
    }
  },
  loader: async ({ location }) => {
    if (isBrowserOffline() || location.pathname.startsWith("/s/")) return { user: null };
    try {
      const user = await getCurrentUser();

      return { user };
    } catch {
      return { user: null };
    }
  },
  head: ({ matches }) => {
    const requestedPath = matches.at(-1)?.pathname ?? "/";
    const pathname = /^\/s(?:\/|$)/i.test(requestedPath) ? "/" : requestedPath;
    const shareUrl = new URL(pathname, "https://dsa-studio-nine.vercel.app").toString();
    const imageUrl = new URL("/api/og-image", "https://dsa-studio-nine.vercel.app");
    imageUrl.searchParams.set("ref", shareUrl);

    return {
      meta: [
        { charSet: "utf-8" },
        { name: "viewport", content: "width=device-width, initial-scale=1" },
        { title: "DSA Studio — Practice Tracker" },
        {
          name: "description",
          content:
            "A clean workspace for structured DSA practice with per-topic progress and revision.",
        },
        { property: "og:title", content: "DSA Studio — Practice Tracker" },
        {
          property: "og:description",
          content:
            "A clean workspace for structured DSA practice with per-topic progress and revision.",
        },
        { property: "og:url", content: shareUrl },
        { property: "og:site_name", content: "DSA Studio" },
        { property: "og:type", content: "website" },
        { property: "og:image", content: imageUrl.toString() },
        { property: "og:image:width", content: "1200" },
        { property: "og:image:height", content: "630" },
        {
          property: "og:image:alt",
          content: "DSA Studio — Track your DSA practice, topic by topic",
        },
        { name: "twitter:card", content: "summary_large_image" },
        { name: "twitter:image", content: imageUrl.toString() },
      ],
      links: [
        { rel: "stylesheet", href: appCss },
        { rel: "icon", href: "/favicon.png", type: "image/png" },
        { rel: "preconnect", href: "https://fonts.googleapis.com" },
        { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
        {
          rel: "stylesheet",
          href: "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap",
        },
      ],
      scripts: [
        { children: sidebarWidthScript },
        {
          children: `try{var m=localStorage.getItem('dsa-sheet-theme');if(!m){m=window.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';}if(m==='dark'){document.documentElement.classList.add('dark');}var p=localStorage.getItem('dsa-studio-theme-preset')||'clean-slate';document.documentElement.setAttribute('data-theme',p);var a=localStorage.getItem('dsa-studio-theme-artwork');var isArt=(a===null||a==='true')&&(p!=='clean-slate');document.documentElement.setAttribute('data-theme-artwork',isArt?'true':'false');}catch(e){}`,
        },
      ],
    };
  },
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function MobileSidebarCloser() {
  const pathname = useRouterState({ select: (r) => r.location.pathname });
  const { setOpenMobile, isMobile } = useSidebar();

  useEffect(() => {
    if (isMobile) {
      setOpenMobile(false);
    }
  }, [pathname, isMobile, setOpenMobile]);

  return null;
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();

  const { user } = Route.useLoaderData();
  const isSharedSheet = useRouterState({
    select: (state) => state.location.pathname.startsWith("/s/"),
  });
  if (isSharedSheet) return <Outlet />;

  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider initialUser={user}>
        <ProgressSyncProvider>
          {(syncStatus) => (
            <ThemeProvider>
              <SoundscapeProvider>
                <SearchProvider>
                  <SidebarProvider>
                    <MobileSidebarCloser />

                    <PersistentWorkspaceLayout>
                      {syncStatus}
                      <OfflineWorkspaceStatus />
                      <Outlet />
                    </PersistentWorkspaceLayout>

                    <Toaster />
                    <Analytics />

                    <SpeedInsights />
                  </SidebarProvider>
                </SearchProvider>
              </SoundscapeProvider>
            </ThemeProvider>
          )}
        </ProgressSyncProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
}
