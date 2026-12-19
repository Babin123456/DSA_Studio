import { createFileRoute, redirect } from "@tanstack/react-router";
import { getProfile } from "@/lib/auth/profile.functions";

export const Route = createFileRoute("/_authenticated/profile")({
  validateSearch: (search): { edit?: boolean } => (search.edit === true ? { edit: true } : {}),
  beforeLoad: async ({ context, search }) => {
    const profile = await getProfile();
    throw redirect({
      to: "/profile/$slug",
      params: { slug: profile?.urlSegment ?? context.user.id },
      search,
      replace: true,
    });
  },
});
