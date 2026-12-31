import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { RootErrorScreen } from "./components/CrashScreen";
import { routeTree } from "./routeTree.gen";

export const getRouter = () => {
  const queryClient = new QueryClient();

  const router = createRouter({
    routeTree,
    context: { queryClient },
    defaultPreload: "intent",
    defaultPreloadDelay: 50,
    scrollRestoration: true,
    defaultPreloadStaleTime: 0,
    // Without this, a loader that fails on the server gets the router's own error
    // page, which shows the raw message and has no way to get help.
    defaultErrorComponent: RootErrorScreen,
  });

  return router;
};
