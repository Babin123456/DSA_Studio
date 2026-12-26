import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { resolveCommunityMembership } from "@/lib/community.functions";

export const communityMembershipKey = (userId?: string) =>
  ["community-membership", userId] as const;

export function useCommunityMembership() {
  const { isAuthenticated, user } = useAuth();
  return useQuery({
    queryKey: communityMembershipKey(user?.id),
    queryFn: () => resolveCommunityMembership(),
    enabled: isAuthenticated,
  });
}
