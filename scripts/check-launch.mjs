// Launch blockers: every stopgap in the project is listed here. The check fails until all are resolved.
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const blockers = [];

const formUsed = /<ContactForm\b/.test(read("src/components/Contact.astro"));
if (formUsed && /const FORM_ENDPOINT = "";/.test(read("src/components/ContactForm.astro"))) blockers.push("Contact form: FORM_ENDPOINT is empty, the form falls back to the visitor's mail program (src/components/ContactForm.astro)");

for (const page of ["src/pages/impressum.astro", "src/pages/datenschutz.astro"]) {
  const text = read(page);
  const open = text.match(/\[[^\]\n]{3,}\]/g);
  if (open) blockers.push(`${page}: ${open.length} placeholder(s) in square brackets, first: ${open[0].slice(0, 60)}`);
}

// Facts the client still has to confirm; listed here because they leave no placeholder in the pages.
const PENDING = [
  "Impressum: USt-IdNr. (client asks her Steuerberater; the section is left out until she has one)",
];
PENDING.forEach((p) => blockers.push(p));

if (/PUBLIC_PREVIEW:\s*"true"/.test(read(".github/workflows/deploy.yml"))) blockers.push("Deploy workflow: PUBLIC_PREVIEW is true (site is noindex/Disallow); remove it for the real domain");
if (!/SITE_URL/.test(read(".github/workflows/deploy.yml"))) blockers.push("Deploy workflow: SITE_URL (real domain) is not set");

if (blockers.length) {
  console.error(`Launch blockers (${blockers.length}):`);
  blockers.forEach((b, i) => console.error(`${i + 1}. ${b}`));
  process.exit(1);
}
console.log("ok: no launch blockers");
