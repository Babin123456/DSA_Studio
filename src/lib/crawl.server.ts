import { TOPICS } from "../data/problems";
import { VISUALIZATIONS } from "./visualizations/registry";

const SITE_ORIGIN = "https://dsa-studio-nine.vercel.app";
const SITEMAP_URL = `${SITE_ORIGIN}/sitemap.xml`;

const publicPaths = [
  "/",
  "/practice",
  "/problems",
  "/visualizations",
  ...TOPICS.map(({ slug }) => `/topics/${encodeURIComponent(slug)}`),
  ...VISUALIZATIONS.map(({ id }) => `/visualizations/${encodeURIComponent(id)}`),
];

const sitemap = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
  ...Array.from(new Set(publicPaths), (path) => `  <url><loc>${SITE_ORIGIN}${path}</loc></url>`),
  "</urlset>",
  "",
].join("\n");

const robots = `User-agent: *\nDisallow:\nSitemap: ${SITEMAP_URL}\n`;

export function getCrawlerResponse(pathname: "/robots.txt" | "/sitemap.xml", method: string) {
  if (method !== "GET" && method !== "HEAD") {
    return new Response(null, {
      status: 405,
      headers: { Allow: "GET, HEAD", "Cache-Control": "no-store" },
    });
  }

  const isSitemap = pathname === "/sitemap.xml";
  const body = isSitemap ? sitemap : robots;
  return new Response(method === "HEAD" ? null : body, {
    headers: {
      "Content-Type": isSitemap ? "application/xml; charset=utf-8" : "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
}
