import type { APIRoute } from "astro";
import { langHome, withBase } from "../i18n";

const pages = [
  { path: langHome.de, alternates: { de: langHome.de, ru: langHome.ru, "x-default": langHome.de } },
  { path: langHome.ru, alternates: { de: langHome.de, ru: langHome.ru, "x-default": langHome.de } },
  { path: withBase("/impressum") },
  { path: withBase("/datenschutz") },
  { path: withBase("/ru/impressum") },
  { path: withBase("/ru/datenschutz") },
];

export const GET: APIRoute = ({ site }) => {
  const origin = site ?? new URL("http://localhost:4321");
  const abs = (path: string) => new URL(path, origin).href;

  const urls = pages
    .map(({ path, alternates }) => {
      const links = Object.entries(alternates ?? {})
        .map(([lang, href]) => `    <xhtml:link rel="alternate" hreflang="${lang}" href="${abs(href)}" />`)
        .join("\n");
      return `  <url>\n    <loc>${abs(path)}</loc>${links ? `\n${links}` : ""}\n  </url>`;
    })
    .join("\n");

  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls}\n</urlset>\n`;
  return new Response(xml, { headers: { "Content-Type": "application/xml; charset=utf-8" } });
};
