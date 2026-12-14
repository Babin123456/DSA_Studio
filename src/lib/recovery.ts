export type RecoveryKind =
  | "shared-sheet"
  | "profile"
  | "visualization"
  | "topic"
  | "workspace"
  | "general";

export interface RecoveryLink {
  label: string;
  to: string;
  description: string;
  primary?: boolean;
}

export interface RecoveryContext {
  kind: RecoveryKind;
  statusCode: 404;
  badge: string;
  title: string;
  description: string;
  links: RecoveryLink[];
  helpLabel: string;
  helpHref: string;
}

const HELP_ISSUE_URL =
  "https://github.com/KanishJebaMathewM/DSA_Studio/issues/new?template=bug_report.md";

/**
 * Classifies a pathname into a recovery context so missing-page states
 * offer route-appropriate return paths rather than a generic dead end.
 */
export function resolveRecoveryContext(pathname: string): RecoveryContext {
  const normalized = pathname.trim().toLowerCase();

  if (normalized.startsWith("/s/")) {
    return {
      kind: "shared-sheet",
      statusCode: 404,
      badge: "404 · Shared link unavailable",
      title: "This shared sheet link no longer resolves",
      description:
        "The link may have been revoked by its owner, expired, or mistyped. You can ask the sender for a fresh link or explore public practice sheets.",
      links: [
        {
          label: "Explore practice",
          to: "/practice",
          description: "Browse curated DSA problems and sheets",
          primary: true,
        },
        {
          label: "Go to Dashboard",
          to: "/",
          description: "Return to your workspace overview",
        },
        {
          label: "Sign in",
          to: "/login",
          description: "Access your own saved sheets",
        },
      ],
      helpLabel: "Report a broken link",
      helpHref: HELP_ISSUE_URL,
    };
  }

  if (normalized.startsWith("/u/") || normalized.startsWith("/profile/")) {
    return {
      kind: "profile",
      statusCode: 404,
      badge: "404 · Profile not found",
      title: "We couldn't find that profile",
      description:
        "This profile may be private, renamed, or does not exist. Check the handle or return to the main studio.",
      links: [
        {
          label: "Go to Dashboard",
          to: "/",
          description: "Return to the main studio",
          primary: true,
        },
        {
          label: "Browse Problems",
          to: "/problems",
          description: "Jump straight into practice",
        },
      ],
      helpLabel: "Get help with profiles",
      helpHref: HELP_ISSUE_URL,
    };
  }

  if (normalized.startsWith("/visualizations")) {
    return {
      kind: "visualization",
      statusCode: 404,
      badge: "404 · Scene not found",
      title: "This visualization scene doesn't exist",
      description:
        "The algorithm or custom scene URL could not be matched. Pick an interactive visualization from the lab instead.",
      links: [
        {
          label: "Open Visualization Lab",
          to: "/visualizations",
          description: "Browse all interactive algorithm scenes",
          primary: true,
        },
        {
          label: "Custom Scene",
          to: "/visualizations/custom",
          description: "Build your own input trace",
        },
      ],
      helpLabel: "Report missing visualization",
      helpHref: HELP_ISSUE_URL,
    };
  }

  if (normalized.startsWith("/topics/")) {
    return {
      kind: "topic",
      statusCode: 404,
      badge: "404 · Topic not found",
      title: "That topic slug wasn't found",
      description:
        "The topic may have been renamed or removed. Browse the full problem catalog to pick a topic.",
      links: [
        {
          label: "Browse Problems",
          to: "/problems",
          description: "Filter by topic, difficulty, or platform",
          primary: true,
        },
        {
          label: "Go to Dashboard",
          to: "/",
          description: "Return to your workspace",
        },
      ],
      helpLabel: "Report missing topic",
      helpHref: HELP_ISSUE_URL,
    };
  }

  if (
    normalized.startsWith("/workspace") ||
    normalized.startsWith("/sheets") ||
    normalized.startsWith("/study") ||
    normalized.startsWith("/notes") ||
    normalized.startsWith("/bookmarks") ||
    normalized.startsWith("/revision") ||
    normalized.startsWith("/progress")
  ) {
    return {
      kind: "workspace",
      statusCode: 404,
      badge: "404 · Workspace page not found",
      title: "This workspace view isn't available",
      description:
        "The route you requested doesn't match an active workspace tool. Jump back to your dashboard or study queue.",
      links: [
        {
          label: "Go to Dashboard",
          to: "/",
          description: "Return to your workspace overview",
          primary: true,
        },
        {
          label: "Open Study Queue",
          to: "/study",
          description: "Continue your active study session",
        },
      ],
      helpLabel: "Get help",
      helpHref: HELP_ISSUE_URL,
    };
  }

  return {
    kind: "general",
    statusCode: 404,
    badge: "404 · Page not found",
    title: "Page not found",
    description:
      "The page you're looking for doesn't exist or has been moved. Use one of the links below to get back on track.",
    links: [
      {
        label: "Go home",
        to: "/",
        description: "Return to DSA Studio",
        primary: true,
      },
      {
        label: "Practice Problems",
        to: "/practice",
        description: "Browse curated problems",
      },
      {
        label: "Visualization Lab",
        to: "/visualizations",
        description: "Explore algorithm animations",
      },
    ],
    helpLabel: "Report an issue",
    helpHref: HELP_ISSUE_URL,
  };
}

/**
 * Distinguishes temporary network/server errors from permanent 404 missing-page states.
 */
export function isTransientConnectionError(error: unknown): boolean {
  if (!error) return false;
  if (typeof error === "object" && "status" in error) {
    const status = (error as { status?: unknown }).status;
    if (typeof status === "number" && (status >= 500 || status === 429 || status === 408)) {
      return true;
    }
  }
  const message =
    error instanceof Error
      ? error.message.toLowerCase()
      : typeof error === "string"
        ? error.toLowerCase()
        : "";
  return (
    message.includes("network") ||
    message.includes("fetch") ||
    message.includes("timeout") ||
    message.includes("timed out") ||
    message.includes("econnrefused") ||
    message.includes("offline") ||
    message.includes("temporarily unavailable")
  );
}
