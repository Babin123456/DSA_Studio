import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/u/$slug")({
  beforeLoad: ({ params }) => {
    throw redirect({ to: "/profile/$slug", params: { slug: params.slug }, replace: true });
  },
});
