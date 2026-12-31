import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { useOnline } from "@/hooks/use-online";
import { resolveCommunityMembership } from "@/lib/community.functions";

export const communityMembershipKey = (userId?: string, referral?: string) =>
  ["community-membership", userId, referral] as const;

export function useCommunityMembership(referral?: string) {
  const { isAuthenticated, user } = useAuth();
  const online = useOnline();
  return useQuery({
    queryKey: communityMembershipKey(user?.id, referral),
    queryFn: async ({ signal }) => {
      const result = await resolveCommunityMembership({
        data: { referral },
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
