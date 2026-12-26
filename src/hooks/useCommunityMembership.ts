import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { useOnline } from "@/hooks/use-online";
import { resolveCommunityMembership } from "@/lib/community.functions";

export const communityMembershipKey = (userId?: string) =>
  ["community-membership", userId] as const;

export function useCommunityMembership() {
  const { isAuthenticated, user } = useAuth();
  const online = useOnline();
  return useQuery({
    queryKey: communityMembershipKey(user?.id),
    queryFn: async ({ signal }) => {
      const result = await resolveCommunityMembership({
        signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
      });
      if (result.status === "ready") return result.membership;
      if (result.status === "unavailable") return null;
      throw new Error("Unable to check your community membership.");
    },
    enabled: online && isAuthenticated && Boolean(user?.id),
    retry: false,
    staleTime: 30_000,
  });
}
