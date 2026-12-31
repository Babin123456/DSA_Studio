import { createFileRoute } from "@tanstack/react-router";

const imageVariants = [
  "/og-image-indigo.png",
  "/og-image-blue.png",
  "/og-image-cyan.png",
  "/og-image-teal.png",
  "/og-image-emerald.png",
  "/og-image-amber.png",
  "/og-image-rose.png",
  "/og-image-violet.png",
];

function hash(value: string): number {
  let result = 2166136261;
  for (const byte of new TextEncoder().encode(value)) {
    result = Math.imul(result ^ byte, 16777619);
  }
  return result >>> 0;
}

export const Route = createFileRoute("/api/og-image")({
  server: {
    handlers: {
      GET: ({ request }) => {
        const requestUrl = new URL(request.url);
        const reference = requestUrl.searchParams.get("ref") ?? "/";
        const imagePath = imageVariants[hash(reference) % imageVariants.length];

        return new Response(null, {
          status: 302,
          headers: {
            Location: new URL(imagePath, requestUrl).toString(),
            "Cache-Control": "public, max-age=31536000, immutable",
          },
        });
      },
    },
  },
});
