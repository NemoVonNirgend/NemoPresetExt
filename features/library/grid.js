import { el } from './controls.js';

// A bounded row window keeps the scrollbar proportional to the full result.
// Selection and range anchors refer to IDs, independent of recycled elements.
export class LibraryGrid {
    constructor(library) {
        this.lib = library;
        this.ui = library.ui;
        this.view = this.ui.mainView;
        this.view.tabIndex = 0;
        this.view.setAttribute('aria-label', 'Library results. Arrow keys to browse, Space to preview, Enter to open.');
        this.view.addEventListener('scroll', () => this.paint(), { passive: true });
        this.resize = new ResizeObserver(() => this.paint());
        this.items = [];
    }

    show(items) {
        this.resize.observe(this.view);
        this.items = items;
        this.positions = new Map(items.map((r, i) => [r.id, i]));
        const { ui, lib } = this;
        const selected = lib.selected();
        if (selected && !this.positions.has(selected)) lib.clearSelection();
        for (const id of ui.bulkSelection) if (!this.positions.has(id)) ui.bulkSelection.delete(id);
        if (!this.positions.has(this.anchor)) this.anchor = null;
        if (!this.positions.has(this.cursor)) this.cursor = null;
        this.view.className = `nl-results view-mode-${ui.viewMode}`;
        const query = JSON.stringify([lib.folder(), lib.mode, lib.filter, ui.searchInput.value, ui.currentSort, ui.viewMode, lib.data.density]);
        if (this.query !== query) this.view.scrollTop = 0;
        this.query = query;
        this.paint(true);
        ui.updateLoadButton();
        lib.selection();
    }

    paint(force = false) {
        const { ui, lib, view, items } = this;
        const list = ui.viewMode === 'list';
        const density = lib.data.density || 'standard';
        const [width, height] = list ? [0, 52] : ({ compact: [102, 117], standard: [142, 185], showcase: [212, 302] })[density];
        const columns = list ? 1 : Math.max(1, Math.floor(((view.clientWidth || 640) - 8) / (width + 8)));
        const step = height + 8;
        const count = Math.ceil(items.length / columns);
        const start = Math.max(0, Math.min(count - 1, Math.floor(view.scrollTop / step)) - 3);
        const end = Math.min(count, Math.ceil((view.scrollTop + (view.clientHeight || 660)) / step) + 4);
        const key = [start, end, columns, step].join('.');
        this.columns = columns;
        this.step = step;
        if (!force && this.last === key) return;
        this.last = key;
        const active = document.activeElement?.closest('.grid-item');
        if (active && view.contains(active)) view.focus({ preventScroll: true });
        view.style.gridTemplateColumns = `repeat(${columns}, minmax(0, 1fr))`;
        view.style.gridAutoRows = height + 'px';
        // Use explicit empty grid tracks. Large block padding would inflate
        // this flex child's minimum height and feed back into ResizeObserver.
        const rows = [];
        if (start) rows.push((start * step - 8) + 'px');
        if (end > start) rows.push(`repeat(${end - start}, ${height}px)`);
        if (count > end) rows.push(((count - end) * step - 8) + 'px');
        view.style.gridTemplateRows = rows.join(' ');
        const fragment = document.createDocumentFragment();
        const nodes = new Map();
        if (!items.length) {
            const empty = el('div', 'nl-empty', 'No items here');
            empty.style.gridColumn = '1 / -1';
            empty.append(el('p', 'nl-muted', 'Try another folder or adjust the filters.'));
            fragment.append(empty);
        }
        for (let i = start * columns; i < Math.min(items.length, end * columns); i++) {
            const row = items[i];
            let node = !force && this.nodes?.get(row.id);
            if (!node) {
                node = list ? ui.createListItem(row) : ui.createGridItem(row);
                node.title = [row.name, row.path].filter(Boolean).join('\n');
                node.setAttribute('aria-label', node.title);
                if (row.path) node.append(el('small', 'nl-path', row.path));
                if (!list && density === 'showcase' && row.info) {
                    const info = row.info;
                    node.append(el('small', 'nl-excerpt', [info.tags?.slice(0, 3).join(' · '), info.excerpt].filter(Boolean).join(' — ')));
                }
                if (lib.pins.has(row.id)) node.append(el('i', 'fa-solid fa-thumbtack nl-pinned'));
                if (list && row.type === 'character') node.querySelector('.item-date').textContent = row.info.creator || '';
            }
            node.style.gridRow = String(Math.floor(i / columns) - start + (start ? 2 : 1));
            node.classList.toggle('selected', lib.selected() === row.id);
            node.classList.toggle('bulk-selected', ui.bulkSelection.has(row.id));
            node.classList.toggle('nl-cursor', this.cursor === row.id);
            nodes.set(row.id, node);
            fragment.append(node);
        }
        this.nodes = nodes;
        view.replaceChildren(fragment);
    }

    range(item) {
        const first = this.positions.get(this.anchor), last = this.positions.get(item.dataset.id);
        if (first == null || last == null) return;
        for (let i = Math.min(first, last); i <= Math.max(first, last); i++) this.ui.bulkSelection.add(this.items[i].id);
        this.ui.updateBulkSelectionVisuals();
    }

    key(event) {
        if (event.target.closest('input,textarea,select,button,summary,[contenteditable]') || event.ctrlKey || event.metaKey || event.altKey) return;
        const { key } = event;
        if (key === 'Backspace') {
            event.preventDefault();
            this.lib.go(this.ui.currentPath.at(-2)?.id || 'root');
            return;
        }
        const steps = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: this.columns, ArrowUp: -this.columns };
        const index = this.positions?.get(this.cursor ?? this.lib.selected());
        if (Object.hasOwn(steps, key) && this.items.length) {
            event.preventDefault();
            const next = index == null ? 0 : Math.min(this.items.length - 1, Math.max(0, index + steps[key]));
            this.cursor = this.items[next].id;
            const top = Math.floor(next / this.columns) * this.step;
            if (top < this.view.scrollTop) this.view.scrollTop = top;
            else if (top + this.step > this.view.scrollTop + this.view.clientHeight) this.view.scrollTop = top + this.step - this.view.clientHeight + 8;
            this.paint();
            this.view.focus({ preventScroll: true });
            if (this.items[next].type !== 'folder') this.nodes.get(this.cursor)?.click();
            else {
                this.lib.clearSelection();
                this.ui.bulkSelection.clear();
                this.ui.updateLoadButton();
                this.lib.selection();
                this.paint(true);
            }
        } else if (index != null && (key === 'Enter' || key === ' ')) {
            event.preventDefault();
            const row = this.items[index];
            if (row.type === 'folder') return this.lib.go(row.id);
            this.nodes.get(row.id)?.click();
            if (key === 'Enter') this.lib.load();
            else this.lib.toggle('preview', true);
        }
    }

    stop() {
        this.resize.disconnect();
        this.nodes?.clear();
        this.last = null;
    }
}
