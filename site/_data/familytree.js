const fs = require("fs");
const path = require("path");

const ARTICLES_DIR = path.join(__dirname, "../../articles");
const DATES_RE = /\(\d{4}(?:[–\-]\d*)?\s*\)/;
const PARENT_COUNT_WARNING_THRESHOLD = 3;
const SUFFIX_RE_START = /^(Jr\.?|IV|III|II|V)\b/i;
const SORT_SUFFIX_RE = /\s+(Jr\.?|Sr\.?|IV|III|II|V)$/i;
const LINKED_RE = /\[([^\]]+)\]\(\/([^)/]+)\/\)/;

function stripDates(str) {
  return str.replace(/\s*\(\d{4}(?:[–\-]\d*)?\s*\)/g, "").trim();
}

function extractDates(str) {
  const m = str.match(/\((\d{4}(?:[–\-]\d*)?)\s*\)/);
  return m ? m[1].trim() : null;
}

function slugify(name) {
  return name.toLowerCase()
    .replace(/[–—]/g, "-")
    .replace(/[^\w\s-]/g, "")
    .replace(/[\s_]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

// Only Jr. needs normalisation — other generational suffixes (II, III, IV, V)
// do not appear with trailing periods in the current dataset.
function normalizeJr(str) {
  return str.replace(/\bJr\./gi, "Jr");
}

// Honorifics that read before the given name: "Lawrence, Francis, Rev." → "Rev. Francis Lawrence".
const PREFIX_TITLE_RE = /^(Rev|Dr|Hon|Capt|Col|Gen|Maj|Lt)\.?$/i;
const GENERATION_RE = /^(Jr\.?|Sr\.?|IV|III|II|V)$/i;

// Commas inside brackets belong to the name: "Schenck, Anna (Anne, “Nancy”) Remsen".
function splitTopLevelCommas(text) {
  const parts = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === "(") depth++;
    if (char === ")") depth = Math.max(0, depth - 1);
    if (char !== "," || depth > 0) continue;
    parts.push(text.slice(start, i).trim());
    start = i + 1;
  }
  parts.push(text.slice(start).trim());
  return parts.filter(Boolean);
}

function reverseNameOrder(titleAfterDatesStripped) {
  // "Surname, Given Name[ Jr][, Sr.][, Rev.][, 2nd Baronet]"
  //   → "[Rev. ]Given Name Surname[ Jr][ Sr.][, 2nd Baronet]"
  const [surname, given, ...extras] = splitTopLevelCommas(titleAfterDatesStripped);
  if (!given) return titleAfterDatesStripped.trim();

  const prefixes = [];
  const suffixes = [];
  const honours = [];
  let core = given;
  const suffixMatch = core.match(SORT_SUFFIX_RE);
  if (suffixMatch) {
    suffixes.push(suffixMatch[1]);
    core = core.slice(0, suffixMatch.index).trim();
  }
  for (const extra of extras) {
    if (PREFIX_TITLE_RE.test(extra)) prefixes.push(extra);
    else if (GENERATION_RE.test(extra)) suffixes.push(extra);
    else honours.push(extra);
  }
  const fullName = [...prefixes, core, surname, ...suffixes].join(" ");
  return [fullName, ...honours].join(", ");
}

// "Given Name Surname [Jr]" → "Surname, Given Name [Jr]", for sorting people
// who have no article (and so no "Surname, Given" title to sort by).
// Anything from a "(" (or a mistyped ")") on is dropped: some parsed names carry stray dates
// such as "(?–1871)" or an unclosed "(c" that would otherwise sort first.
function surnameFirst(rawName) {
  const name = rawName.replace(/\s*[()].*$/, "").replace(/^[^\p{L}]+/u, "").trim() || rawName.trim();
  const suffixMatch = name.match(SORT_SUFFIX_RE);
  const base = suffixMatch ? name.slice(0, suffixMatch.index).trim() : name;
  const suffix = suffixMatch ? ` ${suffixMatch[1]}` : "";
  const lastSpace = base.lastIndexOf(" ");
  if (lastSpace === -1) return name;
  return `${base.slice(lastSpace + 1)}, ${base.slice(0, lastSpace)}${suffix}`;
}

function shouldSkip(name) {
  const clean = name.replace(/[.,;]/g, "").trim();
  if (/not yet identified/i.test(clean)) return true;
  if (/^unknown/i.test(clean)) return true;
  if (clean.split(/\s+/).filter(Boolean).length < 2) return true;
  return false;
}

function parseParentsField(rawValue) {
  // Step 1: strip backslashes (defensive cleanup for "\. Spouse:" continuations)
  let text = rawValue.replace(/\\/g, "");
  // Step 2: normalise Jr. → Jr so the period doesn't act as a sentence terminator
  text = normalizeJr(text);
  // Step 3: truncate at first period or semicolon
  const stop = text.search(/[.;]/);
  if (stop !== -1) text = text.slice(0, stop);
  // Step 4: split on " and " to get individual parent tokens
  const parents = [];
  for (const token of text.split(" and ")) {
    const t = token.trim();
    if (!t) continue;

    const linkedMatch = t.match(LINKED_RE);
    if (linkedMatch) {
      const linkText = linkedMatch[1];
      const slug = linkedMatch[2];
      const remainder = t.slice(linkedMatch.index + linkedMatch[0].length).trim();
      const nameBase = stripDates(linkText);
      if (shouldSkip(nameBase)) continue;
      // Extract generational suffix from start of remainder (e.g. "Jr (1883–1956)" → suffix "Jr")
      const suffixMatch = remainder.match(SUFFIX_RE_START);
      const name = suffixMatch ? `${nameBase} ${suffixMatch[1]}` : nameBase;
      const dates = extractDates(linkText) || extractDates(remainder);
      parents.push({ id: slug, name, dates });
    } else {
      // Treat bare bracket expressions without a URL as plain text
      const plain = t.replace(/\[([^\]]+)\]/g, "$1");
      const nameText = stripDates(plain);
      if (shouldSkip(nameText)) continue;
      const dates = extractDates(plain);
      const id = slugify(nameText);
      parents.push({ id, name: nameText, dates });
    }
  }
  return parents;
}

module.exports = function () {
  const nodeMap = new Map();
  const linkSet = new Set();
  const links = [];
  const parentCounts = {};

  // Step 1: add all person articles to the map (hasArticle: true)
  const files = fs.readdirSync(ARTICLES_DIR)
    .filter(f => f.endsWith(".md"))
    .sort();

  for (const file of files) {
    const slug = file.replace(/\.md$/, "");
    const content = fs.readFileSync(path.join(ARTICLES_DIR, file), "utf8");
    const titleMatch = content.match(/^# (.+)$/m);
    if (!titleMatch) continue;
    const rawTitle = titleMatch[1].trim();
    // Filter: only include person articles (titles with a date pattern)
    if (!DATES_RE.test(rawTitle)) continue;

    const dates = extractDates(rawTitle);
    const normalized = normalizeJr(rawTitle);
    const withoutDates = stripDates(normalized);
    const name = reverseNameOrder(withoutDates);
    const sortName = stripDates(rawTitle);
    nodeMap.set(slug, { id: slug, name, sortName, dates, hasArticle: true });
  }

  // Step 2: parse Parents fields, upsert nodes, collect links
  for (const file of files) {
    const childSlug = file.replace(/\.md$/, "");
    if (!nodeMap.has(childSlug)) continue;

    const content = fs.readFileSync(path.join(ARTICLES_DIR, file), "utf8");
    const parentsMatch = content.match(/\*\*Parents:\*\*\s*(.+)/);
    if (!parentsMatch) continue;

    const parents = parseParentsField(parentsMatch[1]);
    for (const parent of parents) {
      if (!nodeMap.has(parent.id)) {
        // Step 1 is authoritative for hasArticle — nodes first seen in step 2 have no article
        nodeMap.set(parent.id, {
          id: parent.id,
          name: parent.name,
          sortName: surnameFirst(parent.name),
          dates: parent.dates,
          hasArticle: false,
        });
      } else {
        // Fill in missing name/dates without overwriting existing values
        const existing = nodeMap.get(parent.id);
        if (!existing.name && parent.name) {
          existing.name = parent.name;
          existing.sortName = surnameFirst(parent.name);
        }
        if (!existing.dates && parent.dates) existing.dates = parent.dates;
      }

      // Track parent slug usage for over-linking warnings
      parentCounts[parent.id] = (parentCounts[parent.id] || 0) + 1;

      const key = `${parent.id}\u2192${childSlug}`;
      if (!linkSet.has(key)) {
        linkSet.add(key);
        links.push({ source: parent.id, target: childSlug });
      }
    }
  }

  // Warn if a slug is used as parent in more than threshold articles (likely a mislinked slug)
  for (const [slug, count] of Object.entries(parentCounts)) {
    if (count > PARENT_COUNT_WARNING_THRESHOLD) {
      process.stderr.write(
        `[familytree] WARNING: "${slug}" appears as a parent in ${count} articles — possible mislinked slug\n`
      );
    }
  }

  return { nodes: Array.from(nodeMap.values()), links };
};

// Expose helpers for unit testing only
module.exports._test = {
  reverseNameOrder,
  surnameFirst,
  parseParentsField,
  extractDates,
  stripDates,
  shouldSkip,
  normalizeJr,
};
