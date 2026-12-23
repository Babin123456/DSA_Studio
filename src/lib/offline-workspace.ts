export const offlineShellPath = "/_offline-shell.html";

export function isOfflineStudyPath(pathname: string): boolean {
  const path = pathname.replace(/\/$/, "") || "/";
  return (
    [
      "/",
      "/practice",
      "/problems",
      "/study",
      "/revision",
      "/notes",
      "/bookmarks",
      "/progress",
      "/help",
      "/visualizations",
    ].includes(path) || /^\/(?:topics|visualizations)\/[^/]+$/.test(path)
  );
}

export function isBrowserOffline(): boolean {
  return typeof window !== "undefined" && window.navigator.onLine === false;
}
