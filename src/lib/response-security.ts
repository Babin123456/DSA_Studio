const DOCUMENT_POLICY =
  "base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'";

export function secureResponse(request: Request, response: Response) {
  const url = new URL(request.url);
  const headers = new Headers(response.headers);
  const isHtml = headers.get("Content-Type")?.toLowerCase().includes("text/html");
  const isSharedPage =
    url.pathname.startsWith("/s/") ||
    url.pathname.startsWith("/u/") ||
    url.pathname.startsWith("/profile/");

  if (
    isSharedPage ||
    headers.has("Set-Cookie") ||
    request.headers.has("Authorization") ||
    (isHtml && request.headers.has("Cookie"))
  ) {
    headers.set("Cache-Control", "private, no-store");
  }

  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("X-Frame-Options", "DENY");
  headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  if (isSharedPage) {
    headers.set("Referrer-Policy", "no-referrer");
    headers.set("X-Robots-Tag", "noindex, nofollow, noarchive");
  } else if (!headers.has("Referrer-Policy")) {
    headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  }
  if (url.protocol === "https:") {
    headers.set("Strict-Transport-Security", "max-age=31536000");
  }
  if (isHtml) {
    headers.append("Content-Security-Policy", DOCUMENT_POLICY);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
