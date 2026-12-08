# Litany of Lawrences

## Building the site

IMPORTANT: Never run `eleventy` directly. Always use the npm scripts from the `site/` directory:

- `npm run build` — build the site (outputs to `site/_site/`)
- `npm run serve` — build + live reload dev server
- `npm run test` — run tests

Running `npx eleventy` without the correct `--config` flag will output files to the wrong directory and pollute the repo root.

## Deployment

Deployment is automatic via GitHub Actions. Push to `main` and the workflow builds the site and deploys to the `gh-pages` branch, which serves at https://litany-of-lawrences.com/ (custom domain set by `cname:` in the workflow).

Never commit to, merge into, or push `gh-pages` by hand — it is build output owned by the deploy action.

## Content pipeline

Do not run `run.sh` as-is: `parse_docx.py` deletes and regenerates all of `articles/` and `images/`, which reverts edits made in the desktop editor. Follow the safe import procedure in `docs/processes.md`. See `docs/history.md` for past incidents.

## Project structure

- `articles/` — markdown source files for all articles
- `site/` — Eleventy site (templates, JS, SCSS, data)
- `site/_site/` — build output (gitignored)
- `site/_includes/` — Nunjucks templates (base.njk, article.njk)
- `site/_data/` — data files (familytree.js, articles.js, locations.js, timeline.json)
- `site/js/` — client-side JavaScript
- `site/scss/` — SCSS stylesheets
- `images/` — article images
