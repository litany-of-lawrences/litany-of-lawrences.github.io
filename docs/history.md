# Project history and what was lost

This document was reconstructed on 2026-10-17 from git history, local reflogs, unreachable git objects, the GitHub repository activity API, workflow runs, and Claude Code's local data. Times are local Pacific time unless marked UTC.

## Summary

- **No source history has been lost from `main`.** Every commit from the first push (2026-03-30) to today is still on `main`, and nothing on `main` was ever force-pushed.
- **History before 2026-03-30 never reached GitHub.** The repo was created on GitHub on 2026-03-24, but `main` was first pushed on 2026-03-31 (UTC) with a single squashed `initial commit` (`9e55c339`). That commit already contained six days of work: specs and plans dated 2026-03-24 to 03-26, plus brainstorm sessions. That work was done on a Linux machine (`/home/james/development/litany-of-lawrences`). Any earlier commits would exist only there, if they exist at all.
- **The old `gh-pages` deploy history was deleted on 2026-05-10.** The branch was deleted on GitHub and recreated from source commit `d915875d`. The 14 earlier deploy commits are no longer on GitHub. They contained only generated HTML, so no content was lost, but it is the most visible gap in the history. This clone still has them (see "Recovering what's left").
- **The desktop editor's development history before 2026-08-26 is gone.** The editor was in use by 2026-04-03 (`Edit articles — …` commits), but the `editor` repo begins with an `Initial commit` on 2026-08-26.
- **Claude Code conversation transcripts from before mid-September are gone.** Claude Code deletes session transcripts after 30 days by default (no `cleanupPeriodDays` override is set), so the April–May sessions run from `site/` are no longer available. Only the prompt lines in `~/.claude/history.jsonl` remain. The Linux machine's project memory was exported as `~/.claude/projects/-home-james-development-litany-of-lawrences.zip` and matches this project's current memory files.
- **Real content was lost, and it is recoverable:** commit `bdde94b9` (2026-08-30) blanked `articles/abrams-margaret-1816-1848.md`. See [processes.md](processes.md#open-issues-found-during-the-2026-10-17-review).

## Timeline

| Date | Event |
| --- | --- |
| 2026-03-24 | GitHub repo `litany-of-lawrences/litany-of-lawrences` created. Wiki design spec and plan written. |
| 2026-03-25/26 | Family tree spec and plan. Brainstorm sessions saved in `.superpowers/brainstorm/`. |
| 2026-03-30 | `initial commit` (`9e55c339`) made on the Linux machine with everything to date, followed by the map spec and the `maps` commit. A memory note "No unsolicited git commits" was saved the same evening. |
| 2026-03-31 UTC | First push. `main` created on GitHub at `d456954a`. First deploy creates `gh-pages`. |
| 2026-04-03 | The project is cloned to this Mac. First desktop-editor commits (`Edit articles — 2026-04-03, …`). Timeline added. |
| 2026-05-10 | A busy day of work, including a deploy-branch incident (details below). Generations page, sticky header, geocoding and cache-busting added. The repo is renamed to `litany-of-lawrences.github.io` and served at `litany-of-lawrences.com`. |
| 2026-06-27 | Word files `F1`–`L2` added, and the article pipeline re-run (`39180ff6`, `c725a2d3`, `c5db5ce0`). This is the last full regeneration of `articles/`. |
| 2026-08-26 | `editor` repo created with a fresh initial commit. Lee starts editing articles. |
| 2026-08-26 to 08-30 | 46 commits by Lee, all made in the editor. On Windows, the editor wrote image links as `http://asset.localhost/C%3A%5CUsers%5CLes…` paths. |
| 2026-08-30 | James's commits `bdde94b9` and `34549d4d` fix those image paths and split images onto their own lines. `bdde94b9` also empties the Abrams article and adds a `google.com` test link. The editor fixes ship the same afternoon. |
| 2026-10-17 | Five new Word files (`S1`, `T1`, `U`, `W1`, `Z`) added to `source-documents/`, not yet committed. |

## The 2026-05-10 deploy-branch incident

Reconstructed from the local reflog and GitHub's activity log:

1. **14:58–15:10.** On the local `gh-pages` branch, James committed `add site` (`05c5d00b`), which included all of `site/node_modules/` (2,762 files). He merged it with the remote `gh-pages` (`8b7da130`) and pushed. Meanwhile, `CNAME` was created and then deleted on `gh-pages` in the GitHub UI.
2. **15:12 (22:12 UTC).** The remote `gh-pages` branch was **deleted**.
3. **15:48.** A new local `gh-pages` was created from `main` (`d915875d`, source code) and pushed. GitHub Actions then deployed on top of it, so the live `gh-pages` branch now has the source history underneath the deploy commits. The 14 previous deploy commits (`487c2edb` … `848a4daa`) and the CNAME commits were orphaned.
4. **15:58.** `main` was merged with `gh-pages` (`cae97225`, "mrege"). This pulled 723 generated HTML files into `main`.
5. **16:08.** `main` was reset back to `d915875d` to undo that merge. This also discarded `673d446a` ("remove link", a one-line change to `bradish-johnson-house.md`). It was redone a minute later in `d90e76ac` ("…fix Bradish Johnson title").
6. **16:12–16:27.** Every deploy wiped `CNAME`, and the custom domain was re-entered in the Pages UI three times. `b98aaa7e` ("deploy action") added `cname:` to the workflow and fixed it permanently.

**Effect:** only build output and the throwaway `add site` commit left GitHub. No article content was lost, and `main` is intact.

A smaller repeat happened on **2026-06-27**: the pipeline re-run was first committed on the stale local `gh-pages` branch (`f96323b4`, never pushed), then redone on `main`. That commit matches `c5db5ce0` apart from one whitespace line, so nothing is missing.

## Recovering what's left

Everything below exists only in this clone (as reflog entries and unreachable objects). Running `git gc` will eventually delete it. To keep it, tag it now and push the tags:

```sh
git tag archive/gh-pages-pre-2026-05-10 8b7da130   # old deploy history + "add site"
git tag archive/mrege-2026-05-10 cae97225           # accidental merge of built HTML into main
git tag archive/stray-gh-pages-2026-06-27 f96323b4
```

Also check whether the Linux machine still has its original clone (`/home/james/development/litany-of-lawrences`). If anything was committed there before the squashed `initial commit` on 2026-03-30, that clone is the only place it could be.

## Preventing a repeat

- Don't check out, commit to, or push `gh-pages` by hand. Delete the local branch (`git branch -D gh-pages`).
- Consider enabling branch protection on `gh-pages` that allows only the Actions bot to push, and blocking force pushes to and deletion of both `main` and `gh-pages`.
- Don't re-run `./run.sh` unmodified. Follow the safe import procedure in [processes.md](processes.md#adding-new-word-documents).
- To keep Claude Code transcripts longer, set `cleanupPeriodDays` in `~/.claude/settings.json`.
