import { StrictMode, startTransition } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import { RouterProvider } from "@tanstack/react-router";
import { StartClient } from "@tanstack/react-start/client";
import { getRouter } from "./router";
import { startInstance } from "./start";

async function startOfflineWorkspace() {
  Object.assign(window, { __TSS_START_OPTIONS__: await startInstance.getOptions() });
  const router = getRouter();
  createRoot(document).render(
    <StrictMode>
      <RouterProvider router={router} />
    </StrictMode>,
  );
}

if (document.documentElement.hasAttribute("data-offline-shell")) {
  void startOfflineWorkspace();
} else {
  startTransition(() => {
    hydrateRoot(
      document,
      <StrictMode>
        <StartClient />
      </StrictMode>,
    );
  });
}
