# Litany of Lawrences: processes and procedures

Last reviewed 2026-10-17. See [history.md](history.md) for how the repository got to its current state.

## How content reaches the site

```
Word files (source-documents/*.docx)
    │  ./run.sh  (run locally, by hand)
    ▼
articles/*.md, images/*, locations.json, site/_data/timeline.json   ← committed to main
    │  Litany desktop editor: hand edits to articles/ and images/, pushed to main
    ▼
main branch on GitHub
    │  .github/workflows/deploy.yml  (Eleventy build + Pagefind index)
    ▼
gh-pages branch  →  GitHub Pages  →  https://litany-of-lawrences.com
```

- GitHub Actions does **not** run the Python pipeline. Whatever is in `articles/`, `images/`, `locations.json` and `site/_data/timeline.json` on `main` is exactly what gets built.
- **Today, `articles/` is the source of truth, not the Word files.** Since 2026-08-26, 47 articles have been edited in the desktop editor, and those edits exist only in the Markdown. See "Adding new Word documents" before you re-run the pipeline.

## Repositories and people

| Repo | Visibility | Local path | Purpose |
| --- | --- | --- | --- |
| `litany-of-lawrences/litany-of-lawrences.github.io` | public | this repo | Site source (`main`) and build output (`gh-pages`). It was called `litany-of-lawrences/litany-of-lawrences` before being renamed in May 2026; GitHub still redirects the old URL. |
| `litany-of-lawrences/editor` | private | `../litany` | The Litany desktop editor (Tauri 2) used to edit articles. |

- **James** maintains the site code and the pipeline, and adds Word documents.
- **Lee** edits content with the desktop editor on Windows. The editor's working copy is `C:\Users\Les\AppData\Roaming\litany-of-lawrences\repo`.
- Every push to GitHub authenticates as the shared `litany-of-lawrences` account, so the GitHub activity log can't show who pushed. The commit author (James or Lee) is the only record of who made a change.

## Branches

- **`main`**: the only branch people commit to. Each push triggers a deploy.
- **`gh-pages`**: build output. The `peaceiris/actions-gh-pages` action writes it. **Never commit to it, merge into it, or push to it by hand.** GitHub Pages serves this branch ("Deploy from a branch", root).
- The local `gh-pages` branch in this clone is stale. It points at old source commits plus one stray, never-pushed commit (`f96323b4`), which already duplicates what's on `main`. It has already caused one commit to land on the wrong branch, so it's safe and advisable to delete it: `git branch -D gh-pages`.

## Adding new Word documents

### Word formatting conventions the parser relies on

- **Article title:** any paragraph with a run at **18pt** starts a new article. Bold isn't required. If an 18pt paragraph comes straight after another title, before any body text, it's treated as a subtitle and folded into that article.
- **People:** title them `Last, First Middle (YYYY–YYYY)`. This form drives auto-linking (`linkify.py`), the timeline (births) and the family tree. Titles with no comma (houses, ships, families) are linked by their exact title.
- **Metadata panel:** leading bold labels such as `Parents:`, `Spouse:`, `Children:` and `Kinship:` at the top of an article become the side panel. Only bold text at the start of a line is kept as bold. Bold names in the middle of a sentence become plain text so they can be auto-linked.
- **Images:** inline images are extracted to `images/<slug>-<n>.<ext>`.
- **File naming:** `Lawrence Family History <Letter><revision>.docx`. Older files are named `lawrences-<letter><rev>.docx`.
- Files are processed in sorted, case-sensitive order: all `Lawrence Family History …` files first, then `lawrences-…`. If two documents contain the same title, **the later file silently wins**. For example, `scaramanga-ralli-constantine-1854-1934` appears both in `S1` and in an earlier document.

### Danger: `run.sh` regenerates everything

`run.sh` runs `parse_docx.py → linkify.py → build_timeline.py → geocode.py`. The first step **deletes every `articles/*.md` and every file in `images/`**, then rebuilds them from the Word files. Running it as-is would revert all hand edits made in the desktop editor.

### Safe procedure (adds new articles, keeps existing edits)

Run these from the repo root with a clean working tree:

```sh
git pull
venv/bin/python parse_docx.py

# Keep the committed version of every article and image that existed before.
# Only the brand-new files produced by the import remain.
git diff --name-only --diff-filter=MD -- articles images | xargs git checkout HEAD --

venv/bin/python linkify.py          # links the new articles from existing ones and vice versa
venv/bin/python build_timeline.py   # rewrites site/_data/timeline.json
venv/bin/python geocode.py          # incremental; ~1 request/sec to OpenStreetMap Nominatim

git status                          # new articles/images, plus linkify changes to existing articles
cd site && npm run build && npm run test
```

Before you commit, read `git diff -- articles`. Existing articles should only gain links. Any other kind of change needs a closer look.

If a Word document contains a **revised version of an existing article**, exclude that article from the `git checkout` step. Then merge any editor changes into the new version by hand, using `git log -p -- articles/<slug>.md`.

### Python environment

The project venv is in `venv/` (gitignored). Dependencies are listed in `requirements.txt` (`python-docx`, `lxml`). To recreate it: `python3 -m venv venv && venv/bin/pip install -r requirements.txt`.

## Editing articles with the desktop editor

- **Get Updates** runs `git pull`. **Save** commits the changed files under `articles/` and `images/` locally. **Publish** saves and then runs `git push origin main`. Commit messages are generated automatically: `Edits to <Article> and <Article>`.
- The site updates about a minute after Publish.
- Always click Get Updates before you start editing. The editor has no conflict handling, so if James and Lee edit the same article at the same time, the second Publish fails and someone has to resolve it with git by hand.
- Editor builds from before 2026-08-30 (before editor commits `6e7eb70` and `d291bec`) saved image links as local `http://asset.localhost/C%3A…` paths, which break on the site. Make sure everyone is running a current build.

## Site development

All commands run from `site/`. Never run `eleventy` directly; see `CLAUDE.md`.

| Command | What it does |
| --- | --- |
| `npm run build` | Eleventy build to `site/_site/` and Pagefind search index |
| `npm run serve` | Dev server with live reload |
| `npm run test` | Node test runner (`site/test/`) |

- CI uses Node 20 and `npm ci` against `site/package-lock.json`.
- `site/test/locations.test.js` temporarily overwrites the real `locations.json` and then restores it. If a test run is interrupted, check `git status locations.json`. The "Could not parse locations.json" warning during tests is expected, because one test deliberately writes invalid JSON.
- Planning documents from AI-assisted feature work are in `docs/superpowers/` (specs and plans, March–April 2026). They're historical. The desktop editor plan describes pushing to `gh-pages`, which is wrong; the shipped editor pushes to `main`.

## Deployment

- Workflow: `.github/workflows/deploy.yml`. It runs on push to `main` or on manual dispatch, and builds with `npx @11ty/eleventy --config=site/.eleventy.js` and then `npx pagefind`.
- The custom domain is kept by the action's `cname: litany-of-lawrences.com` setting. Before that was added (2026-05-10), every deploy wiped the `CNAME` file and the domain had to be re-entered in the Pages settings. **Don't remove `cname:`.**
- After each deploy, GitHub runs its own "pages build and deployment" workflow to publish `gh-pages`. Both runs should be green: `gh run list`.
- HTTPS is enforced. The certificate covers `litany-of-lawrences.com` and `www.` and is managed by GitHub. It's currently valid until 2026-12-07 and renews automatically.

## Data files

| File | Produced by | Used by |
| --- | --- | --- |
| `source-documents/*.docx` | Authors | `parse_docx.py` |
| `source-documents/events.json` | Hand-maintained | `build_timeline.py` (historical events on the timeline) |
| `articles/*.md` | `parse_docx.py`, `linkify.py`, desktop editor | Eleventy (`site/_data/articles.js`, `familytree.js`, `backlinks.js`, …) |
| `images/*` | `parse_docx.py`, desktop editor | Passthrough copy to the site |
| `locations.json` | `geocode.py` (incremental, cached) | Map page (`site/_data/locations.js`) |
| `site/_data/timeline.json` | `build_timeline.py` | Timeline page |

## Open issues found during the 2026-10-17 review

1. **`articles/abrams-margaret-1816-1848.md` is empty on the live site.** It was blanked by commit `bdde94b9` (2026-08-30). Lee's last good version is in `b149b876`: `git show b149b876:articles/abrams-margaret-1816-1848.md`. This empty file is why the `articles.js` test fails.
2. **A test link is on the live site:** `articles/alexandre-family.md` line 5 contains `[originated](google.com)`. It came from the same commit.
3. **A family-tree test fails** on the name `"James Henry, Sr. Caldwell"`: a title containing `Sr.` isn't converted to natural name order.
4. Five new Word files (`S1`, `T1`, `U`, `W1`, `Z`: 158 titles, 157 of them new) are untracked and haven't been imported yet. Use the safe procedure above.
5. The desktop editor still clones from the old repo name (`litany-of-lawrences/litany-of-lawrences.git`). This works only because of GitHub's rename redirect.
6. `.superpowers/` is in `.gitignore`, but its files were committed before that line was added, so git still tracks them.
