(function () {
    // Shared by the Family Tree page (grouped by surname letter) and the
    // Generations page (grouped by generation): data-group-by says which.
    const pageEl = document.querySelector('.tree-page');
    const groupsEl = document.getElementById('tree-groups');
    if (!pageEl || !groupsEl) return;

    const groupBy = pageEl.dataset.groupBy;
    const navEl = document.getElementById('tree-nav');
    const filterEl = document.getElementById('tree-filter');
    const popupEl = document.getElementById('tree-popup');
    const popupBody = document.getElementById('tree-popup-body');
    const closeButton = document.getElementById('tree-popup-close');

    const { nodes, links } = JSON.parse(document.getElementById('familytree-data').textContent);
    const nodeById = new Map(nodes.map((node) => [node.id, node]));
    const parentsOf = new Map();
    const childrenOf = new Map();

    function addRelative(map, id, relative) {
        if (!relative) return;
        if (!map.has(id)) map.set(id, []);
        map.get(id).push(relative);
    }

    for (const link of links) {
        addRelative(parentsOf, link.target, nodeById.get(link.source));
        addRelative(childrenOf, link.source, nodeById.get(link.target));
    }

    const generations = groupBy === 'generation' ? computeGenerations() : null;

    // The grid button that opened the popup, to return focus to on close.
    let openedFrom = null;
    let lineObserver = null;

    // ── Helpers ──────────────────────────────────────────────────────────────

    function makeElement(tag, className, text) {
        const element = document.createElement(tag);
        if (className) element.className = className;
        if (text) element.textContent = text;
        return element;
    }

    /** Lowercase without accents, so "thebaud" finds "Thébaud". */
    function fold(text) {
        return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
    }

    function compareNames(a, b) {
        return a.sortName.localeCompare(b.sortName, undefined, { sensitivity: 'base' });
    }

    function birthYear(node) {
        const year = parseInt(node.dates || '', 10);
        return Number.isNaN(year) ? Infinity : year;
    }

    function compareByBirth(a, b) {
        return birthYear(a) - birthYear(b) || compareNames(a, b);
    }

    function letterFor(node) {
        const first = fold(node.sortName).charAt(0).toUpperCase();
        return /[A-Z]/.test(first) ? first : '#';
    }

    function isConnected(node) {
        return parentsOf.has(node.id) || childrenOf.has(node.id);
    }

    /**
     * Generation of everyone with a parent or child on record, 0 for the
     * earliest ancestors: one below the lowest of a person's parents.
     */
    function computeGenerations() {
        const levels = new Map();
        const visiting = new Set();

        function levelOf(id) {
            if (levels.has(id)) return levels.get(id);
            // A loop in the parent data: break it here rather than recurse forever.
            if (visiting.has(id)) return 0;
            visiting.add(id);
            const parents = parentsOf.get(id) || [];
            const level = parents.length ? Math.max(...parents.map((parent) => levelOf(parent.id))) + 1 : 0;
            visiting.delete(id);
            levels.set(id, level);
            return level;
        }

        for (const node of nodes) levelOf(node.id);

        // Someone with no parents on record who married into the family sits
        // with their partner, a generation above their children, rather than
        // among the founders.
        for (const node of nodes) {
            if (parentsOf.has(node.id) || !childrenOf.has(node.id)) continue;
            const childLevels = childrenOf.get(node.id).map((child) => levels.get(child.id));
            levels.set(node.id, Math.min(...childLevels) - 1);
        }
        return levels;
    }

    function generationLabel(node) {
        return `Generation ${generations.get(node.id) + 1}`;
    }

    /** A person's circle: name and dates. */
    function buildNode(tag, node, className) {
        const element = makeElement(tag, `tree-node ${className}`);
        if (!node.hasArticle) element.classList.add('no-article');
        element.dataset.id = node.id;
        element.append(makeElement('span', 'tree-node-name', node.name));
        if (node.dates) element.append(makeElement('span', 'tree-node-dates', node.dates));
        return element;
    }

    function buildNodeButton(node, className) {
        const button = buildNode('button', node, className);
        button.type = 'button';
        return button;
    }

    // ── Grid of everyone ─────────────────────────────────────────────────────

    function groupByLetter() {
        const groups = new Map();
        for (const node of [...nodes].sort(compareNames)) {
            const letter = letterFor(node);
            if (!groups.has(letter)) {
                groups.set(letter, {
                    id: `tree-letter-${letter === '#' ? 'other' : letter}`,
                    heading: letter,
                    navLabel: letter,
                    people: [],
                });
            }
            groups.get(letter).people.push(node);
        }
        return [...groups.values()];
    }

    function groupByGeneration() {
        const groups = new Map();
        for (const node of [...nodes].sort(compareNames)) {
            // People linked to no one go last, in a group of their own.
            const level = isConnected(node) ? generations.get(node.id) : Infinity;
            if (!groups.has(level)) {
                const connected = level !== Infinity;
                groups.set(level, {
                    id: connected ? `tree-generation-${level + 1}` : 'tree-generation-none',
                    heading: connected ? generationLabel(node) : 'Not yet linked to anyone',
                    navLabel: connected ? String(level + 1) : 'Other',
                    navTitle: connected ? generationLabel(node) : 'Not yet linked to anyone',
                    people: [],
                });
            }
            groups.get(level).people.push(node);
        }
        return [...groups.entries()].sort(([a], [b]) => a - b).map(([, group]) => group);
    }

    function renderGrid() {
        const groups = groupBy === 'generation' ? groupByGeneration() : groupByLetter();
        for (const group of groups) {
            const section = makeElement('section', 'tree-group');
            const heading = makeElement('h2', 'index-letter-heading', group.heading);
            heading.id = group.id;
            section.append(heading);

            const grid = makeElement('div', 'tree-grid');
            for (const node of group.people) {
                const button = buildNodeButton(node, 'tree-grid-node');
                button.dataset.search = fold(`${node.name} ${node.sortName}`);
                grid.append(button);
            }
            section.append(grid);
            groupsEl.append(section);

            const navLink = makeElement('a', 'index-letter-link', group.navLabel);
            navLink.href = `#${group.id}`;
            navLink.dataset.group = group.id;
            if (group.navTitle) navLink.title = group.navTitle;
            navEl.append(navLink);
        }
    }

    function applyFilter() {
        const words = fold(filterEl.value).split(/\s+/).filter(Boolean);
        for (const section of groupsEl.querySelectorAll('.tree-group')) {
            let visibleCount = 0;
            for (const button of section.querySelectorAll('.tree-grid-node')) {
                const matches = words.every((word) => button.dataset.search.includes(word));
                button.hidden = !matches;
                if (matches) visibleCount += 1;
            }
            section.hidden = visibleCount === 0;
            const headingId = section.querySelector('h2').id;
            navEl.querySelector(`[data-group="${headingId}"]`).hidden = visibleCount === 0;
        }
    }

    // ── Popup of one person and their parents and children ──────────────────

    function buildRow(label, relatives, emptyText) {
        const row = makeElement('div', 'tree-popup-row');
        row.append(makeElement('div', 'tree-popup-label', label));
        if (!relatives.length) {
            row.append(makeElement('p', 'tree-popup-empty', emptyText));
            return row;
        }
        const list = makeElement('div', 'tree-popup-nodes');
        for (const relative of relatives) {
            list.append(buildNodeButton(relative, 'tree-popup-node'));
        }
        row.append(list);
        return row;
    }

    function buildFocus(node) {
        const focus = makeElement('div', 'tree-popup-focus');
        const circle = buildNode('div', node, 'tree-popup-person');
        circle.querySelector('.tree-node-name').id = 'tree-popup-name';
        focus.append(circle);
        if (generations && isConnected(node)) {
            focus.append(makeElement('p', 'tree-popup-generation', generationLabel(node)));
        }
        if (!node.hasArticle) return focus;

        const readLink = makeElement('a', 'tree-popup-read', 'Read article →');
        readLink.href = `/${node.id}/`;
        focus.append(readLink);
        return focus;
    }

    /** "M x1 y1 V mid H x2 V y2": down, across, down. */
    function elbowPath(x1, y1, x2, y2, midY) {
        return `M ${x1} ${y1} V ${midY} H ${x2} V ${y2}`;
    }

    function centerOf(element, origin) {
        const rect = element.getBoundingClientRect();
        return {
            x: rect.left + rect.width / 2 - origin.left,
            top: rect.top - origin.top,
            bottom: rect.bottom - origin.top,
        };
    }

    function drawLines(content, svg) {
        const origin = content.getBoundingClientRect();
        svg.setAttribute('width', content.scrollWidth);
        svg.setAttribute('height', content.scrollHeight);
        svg.replaceChildren();

        const person = centerOf(content.querySelector('.tree-popup-person'), origin);
        // Children hang from below the whole block, clear of the article link.
        const personBlock = centerOf(content.querySelector('.tree-popup-focus'), origin);
        const parents = [...content.querySelectorAll('.tree-popup-row.parents .tree-popup-node')]
            .map((element) => centerOf(element, origin));
        const children = [...content.querySelectorAll('.tree-popup-row.children .tree-popup-node')]
            .map((element) => centerOf(element, origin));

        const paths = [];
        if (parents.length) {
            const lowest = Math.max(...parents.map((parent) => parent.bottom));
            const midY = (lowest + person.top) / 2;
            for (const parent of parents) {
                paths.push(elbowPath(parent.x, parent.bottom, person.x, person.top, midY));
            }
        }
        if (children.length) {
            const highest = Math.min(...children.map((child) => child.top));
            const midY = (personBlock.bottom + highest) / 2;
            for (const child of children) {
                paths.push(elbowPath(person.x, personBlock.bottom + 4, child.x, child.top, midY));
            }
        }

        for (const d of paths) {
            const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
            path.setAttribute('d', d);
            svg.append(path);
        }
    }

    function renderPopup(node) {
        const parents = [...(parentsOf.get(node.id) || [])];
        const children = [...(childrenOf.get(node.id) || [])].sort(compareByBirth);

        const content = makeElement('div', 'tree-popup-content');
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('class', 'tree-popup-lines');
        svg.setAttribute('aria-hidden', 'true');

        const parentsRow = buildRow('Parents', parents, 'No parents recorded');
        parentsRow.classList.add('parents');
        const childrenRow = buildRow('Children', children, 'No children recorded');
        childrenRow.classList.add('children');

        content.append(svg, parentsRow, buildFocus(node), childrenRow);
        popupBody.replaceChildren(content);
        popupBody.scrollTop = 0;

        // Lines depend on where the circles land, which changes as the
        // popup resizes and rows wrap.
        if (lineObserver) lineObserver.disconnect();
        lineObserver = new ResizeObserver(() => drawLines(content, svg));
        lineObserver.observe(content);
    }

    function showPerson(id) {
        const node = nodeById.get(id);
        if (!node) {
            hidePopup();
            return;
        }
        renderPopup(node);
        popupEl.hidden = false;
        document.body.classList.add('tree-popup-open');
        closeButton.focus();
    }

    function hidePopup() {
        if (popupEl.hidden) return;
        popupEl.hidden = true;
        document.body.classList.remove('tree-popup-open');
        if (lineObserver) lineObserver.disconnect();
        if (openedFrom && openedFrom.isConnected) openedFrom.focus();
        openedFrom = null;
    }

    // The open person lives in the URL hash, so the back button steps back
    // through the people visited and a link can open someone directly.
    function personFromHash() {
        try {
            return decodeURIComponent(location.hash.slice(1));
        } catch {
            return '';
        }
    }

    function openPerson(id) {
        location.hash = id;
    }

    function closePopup() {
        history.pushState(null, '', location.pathname + location.search);
        hidePopup();
    }

    // ── Wiring ───────────────────────────────────────────────────────────────

    renderGrid();

    groupsEl.addEventListener('click', (event) => {
        const button = event.target.closest('.tree-grid-node');
        if (!button) return;
        openedFrom = button;
        openPerson(button.dataset.id);
    });

    popupBody.addEventListener('click', (event) => {
        const button = event.target.closest('.tree-popup-node');
        if (!button) return;
        openPerson(button.dataset.id);
    });

    // Group links scroll without touching the hash, which holds the person.
    navEl.addEventListener('click', (event) => {
        const link = event.target.closest('.index-letter-link');
        if (!link) return;
        event.preventDefault();
        document.getElementById(link.dataset.group).scrollIntoView({ behavior: 'smooth' });
    });

    filterEl.addEventListener('input', applyFilter);
    closeButton.addEventListener('click', closePopup);

    popupEl.addEventListener('click', (event) => {
        if (event.target === popupEl) closePopup();
    });

    document.addEventListener('keydown', (event) => {
        if (event.key !== 'Escape' || popupEl.hidden) return;
        closePopup();
    });

    window.addEventListener('hashchange', () => showPerson(personFromHash()));

    if (nodeById.has(personFromHash())) showPerson(personFromHash());
}());
