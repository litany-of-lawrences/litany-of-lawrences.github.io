"""
linkify.py

For each article in articles/, generates the name forms that might appear in
other articles, then scans all other articles for those forms and replaces them
with markdown links.

Name conversion: "Last, First Middle (dates)" → "First Middle Last (dates)"
Non-person articles (no comma): searched by exact title.

Names already inside a link or image are never re-linked. A name form shared
by several articles (e.g. "Effingham Lawrence") is linked to whichever of them
was most recently identified earlier in the same article, by a dated mention
or a link; if none was, the mention is left unlinked.
"""

import re
from collections import defaultdict
from pathlib import Path

ARTICLES_DIR = Path("articles")

# Existing markdown links and images, e.g. "[text](/slug/)" or "![alt](/images/x.png)"
EXISTING_LINK_RE = re.compile(r'!?\[[^\]]*\]\([^)]*\)')


def get_title(md_path: Path) -> str | None:
    for line in md_path.read_text(encoding="utf-8").splitlines():
        if line.startswith("# "):
            return line[2:].strip()
    return None


def get_search_variants(title: str) -> list[str]:
    """
    Return the text forms to search for in other articles, longest first
    (so more specific matches are applied before less specific ones).

    For "Last, First Middle (dates)" returns:
      - "Last, First Middle (dates)"      — exact title form
      - "First Middle Last (dates)"       — reversed with dates
      - "First Middle Last"               — reversed without dates (catches
                                            bare name mentions in body text)
    """
    if ", " not in title:
        return [title]

    comma_idx = title.index(", ")
    last = title[:comma_idx]
    rest = title[comma_idx + 2:]  # e.g. "James Henry (1848–1912)"

    # Split off the trailing date "(YYYY–YYYY)" or "(YYYY– )"
    date_match = re.search(r'\s*\(\d{4}[–\-]\d*\s*\)\s*$', rest)
    if date_match:
        name_part = rest[:date_match.start()].strip()  # e.g. "James Henry"
        dates = date_match.group().strip()             # e.g. "(1848–1912)"
        reversed_with_dates = f"{name_part} {last} {dates}"
        reversed_no_dates = f"{name_part} {last}"
    else:
        reversed_with_dates = f"{rest} {last}"
        reversed_no_dates = reversed_with_dates

    # Deduplicate, then sort longest-first so specific variants match before general ones
    seen = set()
    variants = []
    for v in [title, reversed_with_dates, reversed_no_dates]:
        if v not in seen:
            seen.add(v)
            variants.append(v)

    # Expand Jr/Jr. — add the alternate form for each variant that contains either
    extras = []
    for v in variants:
        if "Jr." in v:
            extras.append(v.replace("Jr.", "Jr"))
        elif re.search(r"\bJr\b", v):
            extras.append(re.sub(r"\bJr\b", "Jr.", v))
    for v in extras:
        if v not in seen:
            seen.add(v)
            variants.append(v)

    variants.sort(key=len, reverse=True)
    return variants


def resolve_shared_name(before: str, candidates: dict[str, list[str]]) -> str | None:
    """
    Decide which article a shared name form refers to, given the text that
    precedes the mention. `candidates` maps each possible slug to the strings
    that identify it unambiguously (its dated name forms and a link to it).
    The candidate identified closest before the mention wins; returns None
    when no candidate is identified at all.
    """
    best_slug = None
    best_pos = -1
    for slug, markers in candidates.items():
        for marker in markers:
            pos = before.rfind(marker)
            if pos > best_pos:
                best_slug = slug
                best_pos = pos
    return best_slug


def replace_bare(text: str, search: str, link_target: str, should_link=None) -> tuple[str, int]:
    """
    Replace bare (not already linked) occurrences of `search` in `text`
    with a markdown link. Returns (new_text, replacement_count).

    Occurrences inside an existing link or image are left alone. If
    `should_link` is given, it is called with the text before each occurrence
    and the occurrence is linked only when it returns True.

    If `search` has no trailing date, refuse to match when followed by a
    "(YYYY…)" date expression — that mention belongs to a differently-dated
    person and should be picked up by their dated variant instead.
    """
    escaped = re.escape(search)
    has_trailing_date = bool(re.search(r'\(\d{4}[–\-]\d*\s*\)\s*$', search))
    # Negative lookbehind: not preceded by '[' (already link text)
    # Negative lookahead: not followed by ']' (already link text)
    # Extra lookahead for bare names: reject if followed by " (YYYY" — that's
    # a dated mention that must be linked by the dated variant, not the bare one.
    tail = r'(?!\])' if has_trailing_date else r'(?!\])(?!\s*\(\d{4})'
    pattern = r'(?<!\[)' + escaped + tail
    replacement = f"[{search}]({link_target})"
    link_spans = [m.span() for m in EXISTING_LINK_RE.finditer(text)]
    count = 0

    def substitute(match: re.Match) -> str:
        nonlocal count
        start = match.start()
        if any(span_start <= start < span_end for span_start, span_end in link_spans):
            return match.group(0)
        if should_link and not should_link(text[:start]):
            return match.group(0)
        count += 1
        return replacement

    new_text = re.sub(pattern, substitute, text)
    return new_text, count


def main():
    md_files = sorted(ARTICLES_DIR.glob("*.md"))

    # Build lookup: path → (title, [search_variants])
    articles: list[tuple[Path, str, list[str]]] = []
    for path in md_files:
        title = get_title(path)
        if title:
            variants = get_search_variants(title)
            articles.append((path, title, variants))

    # Which articles each name form could refer to
    owners: dict[str, list[str]] = defaultdict(list)
    for path, _, variants in articles:
        for variant in variants:
            owners[variant].append(path.stem)

    # Strings that identify each article unambiguously: its unshared name
    # forms (in practice the dated ones) and any link to it
    markers: dict[str, list[str]] = {}
    for path, _, variants in articles:
        unshared = [v for v in variants if len(owners[v]) == 1]
        markers[path.stem] = unshared + [f"](/{path.stem}/)"]

    # Every (name form, article) pair across all articles, longest name first,
    # so a full name like "John Lawrence Lawrence" is linked before a shorter
    # one like "John Lawrence" can match inside it
    searches = sorted(
        ((variant, path, title) for path, title, variants in articles for variant in variants),
        key=lambda search: len(search[0]),
        reverse=True,
    )

    total_links = 0

    for other_path, _, other_variants in articles:
        text = other_path.read_text(encoding="utf-8")

        # Split off the title line so we never inject links into headings
        first_newline = text.index("\n") if "\n" in text else len(text)
        title_line = text[:first_newline]
        body = text[first_newline:]
        linked_titles = []

        for variant, target_path, target_title in searches:
            if target_path == other_path:
                continue
            # Don't link a name that also describes the article being scanned
            if variant in other_variants:
                continue
            should_link = None
            if len(owners[variant]) > 1:
                candidates = {slug: markers[slug] for slug in owners[variant]}
                should_link = lambda before, c=candidates, t=target_path.stem: resolve_shared_name(before, c) == t
            link_target = "/" + target_path.stem + "/"  # e.g. "/alexandre-james-henry-1848-1912/"
            body, count = replace_bare(body, variant, link_target, should_link)
            if count:
                total_links += count
                linked_titles.append(target_title)

        if linked_titles:
            other_path.write_text(title_line + body, encoding="utf-8")
            for target_title in dict.fromkeys(linked_titles):
                print(f"  Linked '{target_title}' in {other_path.name}")

    print(f"\nDone. {total_links} link(s) added across {len(md_files)} articles.")


if __name__ == "__main__":
    main()
