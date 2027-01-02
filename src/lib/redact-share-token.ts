/** A share path, a bare token, or leftover encoding that could hide either one. */
const maybeShareLink = /\/s\/|[a-f0-9]{48}|[%\\]/i;

/** Share links are secrets, so keep them out of URLs sent to analytics, such as `/login?next=`. */
export function redactShareToken<T extends { url: string }>(event: T): T | null {
  try {
    const url = new URL(event.url);
    if (maybeShareLink.test(decodeURIComponent(url.pathname))) url.pathname = "/redacted";
    for (const [name, value] of [...url.searchParams])
      if (maybeShareLink.test(name) || maybeShareLink.test(value)) url.searchParams.delete(name);
    if (maybeShareLink.test(decodeURIComponent(url.hash))) url.hash = "";
    return { ...event, url: url.href };
  } catch {
    // A URL that cannot be parsed cannot be checked, so drop the event.
    return null;
  }
}
