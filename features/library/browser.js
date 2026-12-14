import { getContext } from '../../../../../extensions.js';
import { generateUUID } from '../../core/utils.js';
import { home, trail, matches, characterInfo } from './model.js';
import { button, countLabel, el, field, notify, panel, confirmPanel } from './controls.js';
import { fullCard, characterPreview } from './characters.js';
import { compareNames, presetPreview } from './versions.js';
import { LibraryGrid } from './grid.js';

const date = value => Date.parse(value) || 0;
const empty = { pins: [], recent: [], collections: [], density: 'standard', profiles: {}, notes: {} };

function preferences(key) {
    const settings = getContext().extensionSettings.NemoPresetExt ??= {};
    settings.libraries ??= {};
    return settings.libraries[key] ??= structuredClone(empty);
}

export function recordLibraryUse(api, id) {
    const data = preferences(api);
    if (!id || data.recent[0] === id) return;
    data.recent = [id, ...data.recent.filter(x => x !== id)].slice(0, 50);
    getContext().saveSettingsDebounced();
}

export function recordLibraryEdit(api, id) {
    if (!id) return;
    const data = preferences(api);
    data.modified ??= {};
    Object.defineProperty(data.modified, id, {
        value: Date.now(), enumerable: true, writable: true, configurable: true,
    });
    getContext().saveSettingsDebounced();
}

export function trackLibraryUse(characters, presets) {
    const { eventSource, eventTypes = {} } = getContext();
    const cleanups = [];
    function listen(type, handler) {
        if (!type) return;
        eventSource.on(type, handler);
        cleanups.push(() => eventSource.removeListener(type, handler));
    }
    if (characters) {
        listen(eventTypes.CHAT_CHANGED, () => {
            const ctx = getContext();
            if (!ctx.groupId) recordLibraryUse('characters', ctx.characters[ctx.characterId]?.avatar);
        });
        listen(eventTypes.CHARACTER_EDITED, event => {
            recordLibraryEdit('characters', event?.detail?.character?.avatar);
        });
    }
    if (presets) {
        const change = event => {
            const api = event.target.dataset?.presetManagerFor;
            if (['openai', 'textgenerationwebui', 'novel', 'kobold'].includes(api)) {
                recordLibraryUse(api, event.target.selectedOptions?.[0]?.text);
            }
        };
        document.addEventListener('change', change, true);
        cleanups.push(() => document.removeEventListener('change', change, true));
        listen(eventTypes.OAI_PRESET_CHANGED_AFTER, () => {
            recordLibraryUse('openai', document.querySelector('#settings_preset_openai')?.selectedOptions[0]?.text);
        });
    }
    return () => cleanups.forEach(stop => stop());
}

export class Library {
    constructor(ui, root, persist) {
        this.ui = ui;
        this.root = root;
        this.persist = persist;
        this.characters = !ui.apiType;
        this.kind = this.characters ? 'characters' : 'presets';
        this.data = preferences(ui.apiType || 'characters');
        this.mode = 'home';
        this.filter = {};
        this.stack = [];
        this.index = new Map();
        this.closed = true;
        this.grid = new LibraryGrid(this);
        this.build();
    }

    selected() { return this.characters ? this.ui.selectedCharacter?.avatar : this.ui.selectedPreset.name; }
    folder() { return this.ui.currentPath.at(-1)?.id || 'root'; }
    save() { getContext().saveSettingsDebounced(); }
    load() { return this.characters ? this.ui.loadSelectedCharacter() : this.ui.loadSelectedPreset(); }

    start() {
        this.closed = false;
        this.index.clear();
        this.navStamp = null;
        this.grid.query = null;
        this.stack.length = 0;
        this.filter = {};
        this.mode = 'home';
        this.everywhere.checked = false;
        this.grid.cursor = this.grid.anchor = null;
        this.ui.lastSelectedItem = null;
        this.previewKey = null;
        this.lastState = null;
        const ctx = getContext();
        this.tagMap = ctx.tagMap || {};
        this.tagNames = new Map((ctx.tags || []).map(t => [String(t.id), t.name]));
        this.narrow.addEventListener('change', this.onResize);
        this.onResize();
    }

    stop() {
        this.closed = true;
        this.pending?.abort();
        this.enrichment?.abort();
        this.narrow.removeEventListener('change', this.onResize);
        this.grid.stop();
        this.preview.replaceChildren();
    }

    build() {
        const { root, ui } = this;
        root.classList.add('nl-library');
        const body = root.querySelector('.navigator-body');
        this.sidebar = body.querySelector('.navigator-sidebar');
        this.preview = el('aside', 'nl-preview');
        this.narrow = window.matchMedia('(max-width: 850px)');
        this.onResize = () => {
            this.toggle('folders', !this.narrow.matches && !this.data.hideFolders);
            this.toggle('preview', !this.narrow.matches && !this.data.hidePreview);
        };
        body.append(this.preview);
        const heading = el('div', 'nl-heading');
        const title = this.characters ? 'Character library' : 'Preset library';
        this.count = el('span', 'nl-count');
        this.undo = button('', () => this.rollback(), 'rotate-left', 'Undo organization change');
        this.foldersBtn = button('', () => this.toggle('folders'), 'folder-tree', 'Toggle library navigation');
        this.previewBtn = button('', () => this.toggle('preview'), 'book-open', 'Toggle details');
        heading.append(this.foldersBtn, el('strong', '', title), this.count, this.undo, this.previewBtn);
        root.prepend(heading);
        this.navigation = el('nav', 'nl-navigation');
        this.sidebar.prepend(this.navigation);
        const header = ui.breadcrumbs.parentElement;
        this.status = el('div', 'nl-status');
        header.after(this.status);
        const controls = header.querySelector('.nemo-header-buttons');
        this.everywhere = field(this.status, 'Everywhere', false, 'checkbox');
        this.everywhere.onchange = () => {
            if (!this.everywhere.checked) this.mode = 'home';
            this.refresh();
        };
        const density = field(this.status, 'Size', this.data.density, [['compact','Compact'],['standard','Standard'],['showcase','Showcase']]);
        density.onchange = () => { this.data.density = density.value; this.save(); this.refresh(); };
        this.filterButton = controls.querySelector('[id$="-filter-btn"]');
        this.filterButton.title = 'Filters and smart collections';
        this.filterButton.setAttribute('aria-haspopup', 'dialog');
        this.clear = button('Reset', () => this.go('root'), 'xmark', 'Reset search and filters');
        this.status.append(this.clear);
        this.footer = root.querySelector('.modal-footer');
        this.actions = el('div', 'nl-actions');
        this.footer.prepend(this.actions);
        ui.searchInput.placeholder = this.characters ? 'Name, creator or tag' : 'Name or notes';
        ui.searchInput.addEventListener('keydown', e => {
            if (e.key !== 'ArrowDown') return;
            e.preventDefault();
            this.refresh();
            this.grid.cursor = null;
            this.grid.key({ key: 'ArrowDown', target: ui.mainView, preventDefault() {} });
        });
        root.addEventListener('keydown', e => {
            if (e.key === 'Escape' && window.matchMedia('(max-width: 850px)').matches
                && (root.classList.contains('nl-show-folders') || root.classList.contains('nl-show-preview'))) {
                e.preventDefault(); e.stopPropagation();
                this.toggle('folders', false); this.toggle('preview', false);
                return;
            }
            this.grid.key(e);
        }, true);
        ui.mainView.addEventListener('click', e => {
            const item = e.target.closest('.grid-item');
            if (!item || e.target.closest('button')) return;
            this.grid.cursor = item.dataset.id;
            if (!e.shiftKey) this.grid.anchor = item.dataset.id;
            if (item.dataset.type === 'folder' && !e.shiftKey && !e.ctrlKey && !e.metaKey) {
                e.stopImmediatePropagation();
                this.go(item.dataset.id);
            }
        }, true);
        ui.mainView.addEventListener('click', e => {
            if (e.target.closest('button')) return;
            ui.mainView.querySelectorAll('.nl-cursor').forEach(n => n.classList.remove('nl-cursor'));
            this.selection();
            ui.mainView.focus({ preventScroll: true });
        });
        this.sidebar.addEventListener('click', e => {
            if (e.target.closest('.navigator-favorite-item') && !e.target.closest('button')) {
                this.grid.cursor = this.selected();
                this.selection();
                if (this.root.clientWidth < 850) this.toggle('preview', true);
            }
        });
    }

    toggle(which, value) {
        const key = 'nl-show-' + which;
        const open = value ?? !this.root.classList.contains(key);
        const mobile = window.matchMedia('(max-width: 850px)').matches;
        if (mobile && open) this.toggle(which === 'folders' ? 'preview' : 'folders', false);
        this.root.classList.toggle(key, open);
        this[which + 'Btn'].setAttribute('aria-expanded', String(open));
        if (value == null && !mobile) {
            this.data[which === 'folders' ? 'hideFolders' : 'hidePreview'] = !open;
            this.save();
        }
        if (which === 'preview') {
            if (!open) { this.pending?.abort(); this.previewKey = null; }
            else if (this.ui.currentPath.length) this.selection();
        }
    }

    clearSelection() {
        this.ui.selectedCharacter = null;
        if (!this.characters) this.ui.selectedPreset = { name: null, value: null };
        this.ui.lastSelectedItem = null;
    }

    go(id, mode = 'home', filter = {}) {
        this.clearSelection();
        this.ui.bulkSelection.clear();
        this.grid.cursor = this.grid.anchor = null;
        this.ui.searchInput.value = '';
        this.ui.currentPath = trail(this.ui.metadata.folders, id);
        this.filter = { ...filter };
        this.mode = mode;
        this.everywhere.checked = mode !== 'home';
        if (window.matchMedia('(max-width: 850px)').matches) this.toggle('folders', false);
        this.refresh();
    }

    refresh() {
        this.previewKey = null;
        this.ui.render();
    }

    remember(id) {
        recordLibraryUse(this.ui.apiType || 'characters', id);
    }

    tags(card) {
        return (this.tagMap[card.avatar] || []).map(id => this.tagNames.get(String(id))).filter(Boolean);
    }

    // Save small organization records only. Source cards and preset bodies are
    // never copied into undo history. Image strings are shared by reference.
    checkpoint() {
        const meta = this.ui.metadata;
        this.lastState = {
            folders: structuredClone(meta.folders),
            records: Object.fromEntries(Object.entries(meta[this.kind]).map(([id, data]) => [id, { ...data }])),
            pins: [...this.data.pins], collections: [...this.data.collections],
        };
        this.undo.disabled = !this.stack.length;
    }

    beforeSave() {
        if (!this.closed && this.lastState) {
            this.stack.push(this.lastState);
            if (this.stack.length > 20) this.stack.shift();
            this.checkpoint();
        }
    }

    rollback() {
        const state = this.stack.pop();
        if (!state) return;
        this.lastState = null;
        Object.assign(this.ui.metadata, { folders: state.folders, [this.kind]: state.records });
        Object.assign(this.data, { pins: state.pins, collections: state.collections });
        this.persist();
        this.save();
        this.go(this.folder());
    }

    move(ids) {
        return this.pick(ids).then(destination => {
            if (destination) this.ui.moveSelection(ids, destination);
        });
    }

    async pick(ids) {
        const folders = this.ui.metadata.folders;
        const root = panel('Move to folder', `${ids.length} selected. Choose a destination.`);
        const search = field(root, 'Find folder', '', 'search');
        const tree = el('div', 'nl-picker');
        let destination = null;
        function draw() {
            tree.replaceChildren();
            for (const folder of [home, ...Object.values(folders)]) {
                const path = trail(folders, folder.id);
                const title = path.map(f => f.name).join(' / ');
                if (!title.toLowerCase().includes(search.value.toLowerCase()) || path.some(f => ids.includes(f.id))) continue;
                const row = button(title, () => {
                    destination = folder.id;
                    for (const b of tree.children) b.classList.toggle('nl-active', b === row);
                }, 'folder');
                tree.append(row);
            }
        }
        search.oninput = draw;
        draw();
        root.append(tree);
        if (await confirmPanel(root, 'Move')) {
            if (!destination) notify('Choose a folder first. Nothing moved.');
            return destination;
        }
    }

    async filters() {
        const root = panel('Filter library', 'Apply to the current search or save a collection that updates as the library changes.');
        const grid = el('div', 'nl-fields');
        root.append(grid);
        const controls = {};
        const add = (key, label, type) => { controls[key] = field(grid, label, this.filter[key] || '', type); };
        add('query', this.characters ? 'Name, creator or tag contains' : 'Name or notes contain');
        if (!this.filter.query) controls.query.value = this.ui.searchInput.value;
        add('starred', 'Favorites', 'checkbox');
        add('pinned', 'Pinned', 'checkbox');
        add('loose', 'Uncategorized', 'checkbox');
        if (this.characters) {
            add('creator', 'Creator');
            add('include', 'Include all tags · comma separated');
            add('exclude', 'Exclude tags · comma separated');
            add('min', 'Min. estimated tokens', 'number');
            add('max', 'Max. estimated tokens', 'number');
            const options = [['','Any'], ['yes','With'], ['no','Without']];
            add('greetings', 'Greetings', options);
            add('embedded', 'Embedded lorebook', options);
            add('unplayed', 'Never chatted', 'checkbox');
        } else add('image', 'Has image', 'checkbox');
        add('days', this.characters ? 'Imported in last N days' : 'First seen in last N days', 'number');
        add('edited', 'Modified in last N days', 'number');
        root.append(el('p', 'nl-muted', this.characters
            ? 'Modification dates use host metadata or the last change observed here. Detailed filters can read shallow cards on demand.'
            : 'Dates track library activity. A collection searches every folder.'));
        const title = field(root, 'Save as smart collection (optional)');
        if (!await confirmPanel(root, 'Apply')) return;
        const filter = {};
        for (const [key, input] of Object.entries(controls)) {
            const value = input.type === 'checkbox' ? input.checked : input.value.trim();
            if (value) filter[key] = value;
        }
        if (Number(filter.min) > Number(filter.max || Infinity)) throw new Error('Minimum exceeds maximum.');
        this.ui.searchInput.value = '';
        if (title.value.trim()) {
            const collection = { id: generateUUID(), name: title.value.trim(), filter };
            this.data.collections.push(collection);
            this.beforeSave();
            this.save();
            this.go('root', collection.id, filter);
        } else {
            this.mode = 'home';
            this.filter = filter;
            this.refresh();
        }
    }

    paintNavigation() {
        const { ui, navigation } = this;
        const folders = ui.metadata.folders;
        const stamp = JSON.stringify([this.mode, this.folder(), folders, this.data.collections, this.filter]);
        if (stamp === this.navStamp) return;
        this.navStamp = stamp;
        const scroll = this.sidebar.scrollTop;
        navigation.replaceChildren();
        const link = (label, icon, mode, filter = {}) => {
            const item = button(label, () => this.go('root', mode, filter), icon);
            item.classList.toggle('nl-active', mode === this.mode);
            navigation.append(item);
            return item;
        };
        link('All ' + this.kind, 'layer-group', 'all');
        link('Pinned', 'thumbtack', 'pins', { pinned: true });
        link('Recently used', 'clock', 'recent');
        link('Favorites', 'star', 'stars', { starred: true });
        navigation.append(el('h4', '', 'Collections'));
        if (this.characters) {
            link('Unplayed', 'comment', 'unplayed', { unplayed: true });
            link('New imports', 'calendar', 'new', { days: '7' });
        }
        for (const c of this.data.collections) {
            const row = el('div', 'nl-actions');
            row.append(link(c.name, 'bookmark', c.id, c.filter), button('', () => {
                this.data.collections = this.data.collections.filter(x => x !== c);
                this.beforeSave();
                this.save();
                this.go('root');
            }, 'xmark', 'Remove collection'));
            navigation.append(row);
        }
        navigation.append(button('New collection', () => this.filters(), 'plus'));
        const branch = el('details', 'nl-tree');
        branch.open = true;
        branch.append(el('summary', '', 'Folders'));
        const children = new Map();
        for (const folder of Object.values(folders)) {
            if (!children.has(folder.parentId)) children.set(folder.parentId, []);
            children.get(folder.parentId).push(folder);
        }
        const draw = (parent, folder) => {
            const row = button(folder.name, () => this.go(folder.id), folder.id === 'root' ? 'house' : 'folder');
            row.classList.toggle('nl-active', this.mode === 'home' && folder.id === this.folder());
            const group = children.get(folder.id);
            if (!group) return parent.append(row);
            const container = el('details');
            container.open = ui.currentPath.some(p => p.id === folder.id);
            const head = el('summary');
            head.append(row);
            container.append(head);
            for (const child of group.sort((a, b) => a.name.localeCompare(b.name))) draw(container, child);
            parent.append(container);
        };
        draw(branch, home);
        navigation.append(branch);
        this.sidebar.scrollTop = scroll;
    }

    async enrich(queue) {
        this.enrichment?.abort();
        if (!queue.length) return;
        const job = this.enrichment = new AbortController();
        const status = el('small', 'nl-muted');
        this.count.append(status);
        let failed = 0;
        const worker = async () => {
            while (queue.length && !job.signal.aborted) {
                const card = queue.pop();
                status.textContent = ` · Reading ${queue.length + 1}`;
                try {
                    const data = await fullCard(card, job.signal);
                    if (!job.signal.aborted) this.index.set(card.avatar, characterInfo(data, this.tags(card)));
                } catch { failed++; }
            }
        };
        await Promise.all([worker(), worker(), worker()]);
        if (job.signal.aborted) return;
        if (failed) notify(`${failed} cards could not be read. Detailed results may be incomplete.`);
        this.render(true);
    }

    render(enriched = false) {
        if (this.closed) return;
        const { ui, filter, characters } = this;
        this.root.dataset.density = this.data.density;
        this.pins = new Set(this.data.pins);
        const active = this.mode !== 'home' || Object.keys(filter).length > 0;
        const search = ui.searchInput.value.trim().toLowerCase();
        const global = this.everywhere.checked;
        const folder = this.folder();
        const items = [], queue = [];
        const recent = new Map(this.data.recent.map((id, i) => [id, i]));
        const folders = ui.metadata.folders;
        if (!active) {
            for (const f of Object.values(folders)) {
                if ((global || f.parentId === folder) && f.name.toLowerCase().includes(search)) {
                    items.push({ type: 'folder', data: f, id: f.id, name: f.name, parent: f.parentId });
                }
            }
        }
        const detailed = filter.min || filter.max || filter.greetings || filter.embedded;
        const records = ui.metadata[this.kind];
        const catalog = characters ? ui.allCharacters : ui.allPresets;
        for (const card of catalog) {
            const id = characters ? card.avatar : card.name;
            const meta = records[id] || {};
            const parent = meta.folderId || 'root';
            if (!global && parent !== folder || this.mode === 'recent' && !recent.has(id)
                || filter.loose && parent !== 'root' || filter.image && !meta.imageUrl) continue;
            let info = this.index.get(id);
            if (characters) {
                if (!info) {
                    info = characterInfo(card, this.tags(card));
                    this.index.set(id, info);
                }
            } else info = { name: card.name, tags: [Object.hasOwn(this.data.notes, id) ? this.data.notes[id] : ''], created: date(meta.createdAt) };
            const edited = this.data.modified?.[id];
            info.modified = Math.max(info.modified || 0, Number.isFinite(edited) ? edited : 0, date(meta.lastModified));
            if (search && !matches(info, { query: search })) continue;
            if (detailed && info.shallow && !enriched) {
                // Reject metadata-only mismatches before requesting any full card.
                const subset = { ...filter, min: '', max: '', greetings: '', embedded: '' };
                if (matches(info, subset, ui.stars.has(id), this.pins.has(id))) queue.push(card);
                continue;
            }
            if (!matches(info, filter, ui.stars.has(id), this.pins.has(id))) continue;
            items.push({ id, name: card.name, data: characters ? card : { ...meta, ...card }, parent, info, type: characters ? 'character' : 'preset' });
        }
        const paths = new Map();
        if (global) for (const row of items) {
            if (!paths.has(row.parent)) paths.set(row.parent, trail(folders, row.parent).map(f => f.name).join(' / '));
            row.path = paths.get(row.parent);
        }
        items.sort((a, b) => {
            if (this.mode === 'recent') return recent.get(a.id) - recent.get(b.id);
            const rank = Number(this.pins.has(b.id)) - Number(this.pins.has(a.id));
            if (rank) return rank;
            if (a.type !== b.type) return a.type === 'folder' ? -1 : 1;
            if (ui.currentSort.startsWith('date')) {
                const diff = (a.info?.modified || date(a.data.lastModified)) - (b.info?.modified || date(b.data.lastModified));
                if (diff) return ui.currentSort === 'date-desc' ? -diff : diff;
            }
            return ui.currentSort === 'name-desc' ? b.name.localeCompare(a.name) : a.name.localeCompare(b.name);
        });
        this.count.textContent = countLabel(items.length, 'item');
        this.clear.hidden = !search && !global && !active;
        this.filterButton.classList.toggle('nl-active', active);
        this.paintNavigation();
        this.grid.show(items);
        if (!this.lastState) this.checkpoint();
        if (!enriched) void this.enrich(queue);
    }

    selection() {
        if (this.closed) return;
        const { ui, actions, preview } = this;
        const id = this.selected();
        const bulk = [...ui.bulkSelection];
        const ids = bulk.length ? bulk : id ? [id] : [];
        actions.replaceChildren();
        if (ids.length) {
            actions.append(button('Move', () => this.move(ids), 'folder-open'));
            if (id && !bulk.length) {
                const pinned = this.data.pins.includes(id);
                actions.append(button(pinned ? 'Unpin' : 'Pin', () => {
                    this.data.pins = pinned ? this.data.pins.filter(p => p !== id) : [...this.data.pins, id];
                    this.beforeSave();
                    this.save();
                    this.refresh();
                }, 'thumbtack'));
            }
        }
        if (!this.characters && bulk.length === 2 && bulk.every(key => ui.byName.has(key))) {
            actions.append(button('Compare', () => compareNames(ui.apiType, bulk), 'code-compare'));
        }
        const key = JSON.stringify([id, bulk.length]);
        if (!this.root.classList.contains('nl-show-preview') || key === this.previewKey) return;
        preview.scrollTop = 0;
        this.previewKey = key;
        this.pending?.abort();
        const job = this.pending = new AbortController();
        const card = this.characters ? ui.selectedCharacter : ui.selectedPreset;
        const box = panel(bulk.length ? `${bulk.length} selected` : card?.name || 'Details');
        preview.replaceChildren(box);
        if (!id || bulk.length) {
            box.append(el('p', 'nl-muted', bulk.length ? 'Use the actions below to manage your selection.' :
                'Select an item to preview it. Use arrows to browse, Space for details and Enter to load.'));
            return;
        }
        const meta = ui.metadata[this.kind][id];
        box.append(el('p', 'nl-muted', trail(ui.metadata.folders, meta?.folderId).map(p => p.name).join(' / ')));
        const work = this.characters ? characterPreview(this, card, box, job.signal) : presetPreview(this, id, box);
        work.catch(error => {
            if (!job.signal.aborted) box.append(el('p', 'nl-muted', error.message));
        });
    }
}
