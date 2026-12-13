# massage-school

Astro static site (DE/RU) for the wellness & massage school in Nuremberg.

- Live site: https://vladrbyte.github.io/massage-school/
- Repo: https://github.com/vladrbyte/massage-school (remote `origin`)
- Dev branch: `auto`; stable branch: `master`.
- Deploy: GitHub Actions (`.github/workflows/deploy.yml`) builds and publishes to GitHub Pages on every push to `master`/`main`. Vlad pushes himself.
- Photos live in `src/assets/media/` and are rendered through `src/components/Photo.astro` (AVIF + WebP). Alt texts are in `src/content/{de,ru}/*.json`.
- Photo tone is guarded by a test: after adding or replacing anything in `src/assets/media/` run `npm run test:photos`; if it fails, run `npm run photos:normalize` (regrades only the failing files to one brightness, contrast, saturation and warmth, targets are in `scripts/photo-tone.mjs`).
- Owner name lives once in `src/content/{de,ru}/site.json` as `contact.owner`. Contacts are the company's: business email `wema.nuernberg@gmail.com` and the business phone/WhatsApp number, all in `site.json`; links are rendered through `ContactLink.astro` as real `tel:`, `mailto:` and `wa.me` links (no obfuscation); never publish a private number or address of the owner.
- Words must never be glued in the rendered text: when pieces of one phrase sit in different inline elements or behind `<br />`, put `{" "}` (or a comma) between them. `npm run build && npm run test:text` scans `dist/` for glued words and must pass before reporting a text or markup change as done.
- Layout is guarded too: `npm run build && npm run test:layout` opens `dist/` in headless Chrome at 320, 360, 375, 768 and 1280 px (DE, RU and legal pages) and fails when an element sticks out of the screen or its card, or when text runs into other text. Run it before reporting any CSS or layout change as done.
- General rules for building websites (stale facts, tests, accessibility, DRY, legal notes, workflow): `/home/vladjislav/Projects/sozial_help/Claude/Regeln-fuer-Webseiten.md`. Read it before writing text, numbers or markup. Fixed claims like "6+ years in Germany" go stale; they are listed there with a review date (July 2027).
