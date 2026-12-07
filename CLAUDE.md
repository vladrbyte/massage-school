# massage-school

Astro static site (DE/RU) for the wellness & massage school in Nuremberg.

- Live site: https://vladrbyte.github.io/massage-school/
- Repo: https://github.com/vladrbyte/massage-school (remote `origin`)
- Dev branch: `auto`; stable branch: `master`.
- Deploy: GitHub Actions (`.github/workflows/deploy.yml`) builds and publishes to GitHub Pages on every push to `master`/`main`. Vlad pushes himself.
- Photos live in `src/assets/media/` and are rendered through `src/components/Photo.astro` (AVIF + WebP). Alt texts are in `src/content/{de,ru}/*.json`.
