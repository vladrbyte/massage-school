// @ts-check
import { defineConfig } from 'astro/config';

const [owner, repo] = (process.env.GITHUB_REPOSITORY ?? '').split('/');
const customSite = process.env.SITE_URL;
const isUserSite = repo && repo.toLowerCase() === `${owner}.github.io`.toLowerCase();

export default defineConfig({
  site: customSite ?? (owner ? `https://${owner.toLowerCase()}.github.io` : undefined),
  base: !customSite && repo && !isUserSite ? `/${repo}` : '/',
});
