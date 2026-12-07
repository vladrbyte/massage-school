# massage-school

Astro static site (DE/RU) for the wellness & massage school in Nuremberg.

- Live site: https://vladrbyte.github.io/massage-school/
- Repo: https://github.com/vladrbyte/massage-school (remote `origin`)
- Dev branch: `auto`; stable branch: `master`.
- Deploy: GitHub Actions (`.github/workflows/deploy.yml`) builds and publishes to GitHub Pages on every push to `master`/`main`. Vlad pushes himself.
- Photos live in `src/assets/media/` and are rendered through `src/components/Photo.astro` (AVIF + WebP). Alt texts are in `src/content/{de,ru}/*.json`.
- Photo tone is guarded by a test: after adding or replacing anything in `src/assets/media/` run `npm run test:photos`; if it fails, run `npm run photos:normalize` (regrades only the failing files to one brightness, contrast, saturation and warmth, targets are in `scripts/photo-tone.mjs`).
- Owner name lives once in `src/content/{de,ru}/site.json` as `contact.owner`. Phone and email are never rendered as plain text or links, only through `ContactLink.astro`.
