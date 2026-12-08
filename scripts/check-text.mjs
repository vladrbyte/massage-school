// Finds words glued together in the built HTML: a heading, address or label whose pieces sit in
// inline elements (<em>, <span>, <a>) or behind a <br> without a space between them. Browsers draw
// them on separate lines, but search engines, screen readers and plain-text copies read one word
// ("SieWellness", "4590441").
// Usage: npm run build && npm run test:text
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

const DIST = "dist";
const BLOCK = /<(div|p|ul|ol|li|h[1-6]|section|article|header|footer|nav|dl|dt|dd|table|thead|tbody|tr|th|td|form|dialog|details|summary|button|label|select|option|textarea|template|main|address|blockquote)\b/i;
const INLINE = "br|em|strong|b|i|span|a|small|sup|sub|abbr|mark";

async function htmlFiles(dir) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await htmlFiles(path)));
    else if (entry.name.endsWith(".html")) out.push(path);
  }
  return out;
}

// innermost text containers: elements that hold no block-level child, so every tag inside is inline
const TAGS = ["h1", "h2", "h3", "h4", "h5", "h6", "address", "p", "li", "dt", "dd", "th", "td", "button", "summary", "label", "a", "span", "strong"];
// one pass per tag name, so a <p> nested in an <li> is still seen on its own
const containers = (html) =>
  TAGS.flatMap((tag) => [...html.matchAll(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`, "g"))].map((m) => m[1])).filter((inner) => !BLOCK.test(inner));

function glued(inner) {
  const cleaned = inner
    .replace(/<svg[\s\S]*?<\/svg>/g, "") // icons carry no text
    .replace(/<script[\s\S]*?<\/script>/g, "");
  // mark inline tag boundaries, drop every other tag
  const marked = cleaned
    .replace(new RegExp(`</?(${INLINE})\\b[^>]*>`, "gi"), "\u0001")
    .replace(/<[^>]+>/g, "")
    .replace(/&[a-z#0-9]+;/gi, " ");
  const tags = [...marked.matchAll(/([\p{L}\p{N}])\u0001+([\p{L}\p{N}])/gu)].map((m) => m[1] + "|" + m[2]);
  // a postcode followed straight by the city ("90441Nürnberg"): whitespace lost between two expressions
  const zip = [...marked.matchAll(/\d{5}[\p{Lu}]/gu)].map((m) => m[0]);
  return [...tags, ...zip];
}

let problems = 0;
for (const file of await htmlFiles(DIST)) {
  const html = await readFile(file, "utf8");
  for (const inner of containers(html)) {
    const hits = glued(inner);
    if (hits.length) {
      problems++;
      const text = inner.replace(/<[^>]+>/g, "").trim().slice(0, 60);
      console.log(`${file}: "${text}"  ← glued at ${hits.join(", ")}`);
    }
  }
}

if (problems) {
  console.error(`${problems} element(s) with glued words`);
  process.exit(1);
}
console.log("ok: no glued words");
