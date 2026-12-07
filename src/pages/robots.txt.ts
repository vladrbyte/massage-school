import type { APIRoute } from "astro";

const isPreview = import.meta.env.PUBLIC_PREVIEW === "true";

export const GET: APIRoute = ({ site }) => {
  const lines = isPreview
    ? ["User-agent: *", "Disallow: /"]
    : ["User-agent: *", "Allow: /", ...(site ? [`Sitemap: ${new URL("sitemap.xml", site)}`] : [])];

  return new Response(lines.join("\n") + "\n", { headers: { "Content-Type": "text/plain; charset=utf-8" } });
};
