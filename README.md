# MAXSAVE PWA Portal

App Store-inspired application directory. Three pages: `/`, `/help`, `/cms`.

## Architecture
Cloudflare Workers, vanilla HTML/CSS/JS, D1 for content, R2 for uploaded media. CMS requires server-side authentication. No secrets in Git.

## Roadmap
- [ ] Responsive home: sticky search, colorful slideshow, category icons, expandable app details, featured items.
- [ ] Help: About, Report a Problem, Terms & Conditions.
- [ ] Private CMS: categories, apps, featured flags, publish flags, ordering, banners, help content.
- [ ] D1/R2 bindings, authentication, PWA manifest and service worker.
- [ ] Deployment and testing.

Target: https://portal.maxsave.workers.dev
