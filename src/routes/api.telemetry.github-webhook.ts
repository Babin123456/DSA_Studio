import { createFileRoute } from "@tanstack/react-router";
import { handleGithubTelemetryWebhook } from "@/lib/telemetry/github-webhook";

export const Route = createFileRoute("/api/telemetry/github-webhook")({
  server: {
    handlers: {
      POST: ({ request }) => handleGithubTelemetryWebhook(request),
    },
  },
});
