import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterContextProvider,
  RouterProvider,
} from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ShellContext } from "@/lib/shell-context";
import { CrashScreen, RootErrorScreen } from "@/components/CrashScreen";
import { renderErrorPage } from "@/lib/error-page";
import { getRouter } from "@/router";

const SECRET = "token=abc123 learner@example.com";

let broken = true;
let whileLoading: () => void | Promise<void> = () => {};

function renderAt(path: string, message = SECRET) {
  const rootRoute = createRootRoute({
    component: () => <Outlet />,
    errorComponent: RootErrorScreen,
  });
  const loaderRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/loader",
    loader: () => {
      const load = () => {
        if (broken) throw new Error(message);
        return null;
      };
      const wait = whileLoading();
      return wait ? wait.then(load) : load();
    },
    component: () => <p>Loader page works</p>,
  });
  const renderRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/render",
    component: function RenderPage() {
      if (broken) throw new Error(message);
      return <p>Render page works</p>;
    },
  });
  const sharedRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/s/$token",
    component: function SharedPage(): never {
      throw new Error(message);
    },
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([loaderRoute, renderRoute, sharedRoute]),
    history: createMemoryHistory({ initialEntries: [path] }),
  });
  render(<RouterProvider router={router} />);
  return router;
}

const heading = () => screen.findByRole("heading", { level: 1, name: "This page didn't load" });
const hrefs = () => screen.getAllByRole("link").map((link) => link.getAttribute("href"));

beforeEach(() => {
  broken = true;
  whileLoading = () => {};
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  window.scrollTo = () => {};
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe.each([
  ["a route loader failure", "/loader", "Loader page works"],
  ["a component render failure", "/render", "Render page works"],
])("%s", (_name, path, recovered) => {
  it("moves focus to the heading and offers retry, home and help", async () => {
    renderAt(path);

    const title = await heading();

    await waitFor(() => expect(document.activeElement).toBe(title));
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Go home" }).getAttribute("href")).toBe("/");
    expect(screen.getByRole("link", { name: "Get help" }).getAttribute("href")).toBe("/help");
  });

  it("shows the page again after a successful retry", async () => {
    renderAt(path);
    await heading();

    broken = false;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByText(recovered)).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "This page didn't load" })).toBeNull();
  });

  it("offers a full reload when the retry fails too", async () => {
    renderAt(path);
    await heading();

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByRole("button", { name: "Reload page" })).toBeTruthy();
    expect(screen.getByText(/failed again/i)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
    expect(screen.getByRole("link", { name: "Get help" })).toBeTruthy();
  });
});

describe("how long a retry is remembered", () => {
  let now = 1_000_000;
  beforeEach(() => {
    vi.spyOn(Date, "now").mockImplementation(() => now);
  });

  const failRetry = async (path: string) => {
    const router = renderAt(path);
    await heading();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await screen.findByRole("button", { name: "Reload page" });
    return router;
  };

  it("treats a different query string as a new problem", async () => {
    const router = await failRetry("/render?a=1");

    await router.navigate({ href: "/render?a=2" });

    expect(await screen.findByRole("button", { name: "Try again" })).toBeTruthy();
  });

  it("forgets the retry once some time has passed", async () => {
    const router = await failRetry("/render");

    now += 31_000;
    await router.navigate({ href: "/loader" });
    await router.navigate({ href: "/render" });

    expect(await screen.findByRole("button", { name: "Try again" })).toBeTruthy();
  });

  it("still offers a reload when the retry itself is slow to fail", async () => {
    renderAt("/loader");
    await heading();

    whileLoading = () => {
      now += 31_000;
    };
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByRole("button", { name: "Reload page" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  });
});

describe("while a retry is running", () => {
  const slowRetry = async () => {
    renderAt("/loader");
    await heading();
    const loads: Array<() => void> = [];
    whileLoading = () => new Promise<void>((resolve) => loads.push(resolve));
    return { loads, button: screen.getByRole<HTMLButtonElement>("button", { name: "Try again" }) };
  };

  it("cannot be started a second time", async () => {
    const { loads, button } = await slowRetry();

    fireEvent.click(button);
    fireEvent.click(button);
    await waitFor(() => expect(loads.length).toBeGreaterThan(0));
    await new Promise((resolve) => setTimeout(resolve, 50));
    fireEvent.click(button);
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(button.isConnected).toBe(true);
    expect(button.disabled).toBe(true);
    expect(loads).toHaveLength(1);
    loads.forEach((resolve) => resolve());
    const reload = await screen.findByRole<HTMLButtonElement>("button", { name: "Reload page" });
    expect(reload.disabled).toBe(false);
  });

  it("shows the page when the slow retry succeeds", async () => {
    const { loads, button } = await slowRetry();

    broken = false;
    fireEvent.click(button);
    await waitFor(() => expect(loads).toHaveLength(1));
    loads[0]();

    expect(await screen.findByText("Loader page works")).toBeTruthy();
  });
});

describe("a retry that throws", () => {
  const throwingRetry = async () => {
    const router = renderAt("/render");
    await heading();
    vi.spyOn(router, "invalidate").mockRejectedValueOnce(new Error("invalidate failed"));
    return router;
  };

  it("offers a reload, then forgets the retry once some time has passed", async () => {
    let now = 1_000_000;
    vi.spyOn(Date, "now").mockImplementation(() => now);
    const router = await throwingRetry();

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    const reload = await screen.findByRole<HTMLButtonElement>("button", { name: "Reload page" });
    expect(reload.disabled).toBe(false);

    now += 31_000;
    await router.navigate({ href: "/loader" });
    await router.navigate({ href: "/render" });

    const again = await screen.findByRole<HTMLButtonElement>("button", { name: "Try again" });
    expect(again.disabled).toBe(false);
  });

  it("shows the page if it works again", async () => {
    await throwingRetry();

    broken = false;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByText("Render page works")).toBeTruthy();
  });
});

describe("what the crash screen leaves out", () => {
  it("shows no error message and keeps private link tokens out of support links", async () => {
    renderAt("/s/private-share-token");
    await heading();

    expect(document.body.textContent).not.toContain("abc123");
    expect(document.body.textContent).not.toContain("learner@example.com");
    expect(document.body.textContent).not.toContain("private-share-token");
    expect(hrefs().join(" ")).not.toMatch(/private-share-token|abc123|example\.com/);
  });

  it("gives ways to get help that do not depend on the app", async () => {
    renderAt("/render");
    await heading();

    expect(hrefs()).toContain("https://github.com/KanishJebaMathewM/DSA_Studio/issues/new");
    expect(hrefs()).toContain("https://discord.gg/7MhyE48Au");
  });
});

describe("an app update since the page was opened", () => {
  it.each([
    "Failed to fetch dynamically imported module: /assets/x.js",
    "Unable to preload CSS for /assets/x.css",
  ])("asks for a reload straight away: %s", async (message) => {
    renderAt("/loader", message);
    await heading();

    expect(screen.getByRole("button", { name: "Reload page" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  });

  it("reloads when the button is pressed", () => {
    const onReload = vi.fn();
    render(<CrashScreen reason="outdated" onRetry={vi.fn()} onReload={onReload} />);

    fireEvent.click(screen.getByRole("button", { name: "Reload page" }));

    expect(onReload).toHaveBeenCalledOnce();
  });
});

describe("a button that asks for a reload", () => {
  it("stays usable even if a retry is still marked as running", () => {
    const onReload = vi.fn();
    render(<CrashScreen reason="repeated" retrying onRetry={vi.fn()} onReload={onReload} />);

    fireEvent.click(screen.getByRole("button", { name: "Reload page" }));

    expect(onReload).toHaveBeenCalledOnce();
  });
});

describe("server rendering", () => {
  it("still logs the error there, where effects never run", () => {
    const router = createRouter({
      routeTree: createRootRoute(),
      history: createMemoryHistory(),
    });
    const error = new Error("server side failure");

    renderToString(
      <RouterContextProvider router={router}>
        <RootErrorScreen error={error} reset={() => {}} />
      </RouterContextProvider>,
    );

    expect(console.error).toHaveBeenCalledWith(error);
  });

  it("shows the crash screen when a page loader fails before the page is sent", async () => {
    const rootRoute = createRootRoute({ component: () => <Outlet /> });
    const loaderRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: "/loader",
      loader: () => {
        throw new Error(SECRET);
      },
      component: () => null,
    });
    const router = createRouter({
      routeTree: rootRoute.addChildren([loaderRoute]),
      history: createMemoryHistory({ initialEntries: ["/loader"] }),
      defaultErrorComponent: getRouter().options.defaultErrorComponent,
      isServer: true,
    });
    await router.load();

    const html = renderToString(<RouterProvider router={router} />);

    expect(html).toContain("Get help");
    expect(html).not.toContain("abc123");
  });
});

describe("inside the workspace shell", () => {
  const screenProps = { reason: "first", onRetry: () => {}, onReload: () => {} } as const;

  it("does not add a second main landmark", () => {
    render(
      <ShellContext.Provider value={{ setTitle: () => {} }}>
        <CrashScreen {...screenProps} />
      </ShellContext.Provider>,
    );

    expect(screen.queryByRole("main")).toBeNull();
  });

  it("is the main landmark when it has the page to itself", () => {
    render(<CrashScreen {...screenProps} />);

    expect(screen.getByRole("main")).toBeTruthy();
  });
});

describe("the server fallback page", () => {
  it("links to help, home and the outside support channels", () => {
    const html = renderErrorPage();

    expect(html).toContain('href="/help"');
    expect(html).toContain('href="/"');
    expect(html).toContain("https://github.com/KanishJebaMathewM/DSA_Studio/issues/new");
    expect(html).toContain("https://discord.gg/7MhyE48Au");
  });
});
