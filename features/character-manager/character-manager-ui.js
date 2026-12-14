import { repairFolders, removeFolder, moveItems, updateStar } from '../../core/browser-library.js';
import { Library } from '../library/browser.js';
import { applyProfile, reviewProfile } from '../library/profiles.js';
import storage from '../../core/storage-migration.js';
import { callGenericPopup, POPUP_TYPE } from '../../../../../popup.js';
import { getContext } from '../../../../../extensions.js';
import { LOG_PREFIX, generateUUID, debounce, getExtensionPath } from '../../core/utils.js';
import { loadCharacterMetadata, saveCharacterMetadata, updateMetadataTimestamp } from './character-manager.js';
import { selectCharacterById } from '../../../../../../script.js';

export class CharacterManagerUI {
    constructor() {
        this.element = document.createElement('div');
        this.element.id = `nemo-character-manager-content-${generateUUID()}`;
        this.currentPath = [];
        this.selectedCharacter = null;
        this.debouncedRender = debounce(() => this.render(), 250);
        this.bulkSelection = new Set();
        this.lastSelectedItem = null;
        this.viewMode = 'grid';
        this.currentSort = 'name-asc';
        this.isInitialized = false;
        this.allCharacters = [];
        this.metadata = { folders: {}, characters: {} };
    }

    async init() {
        if (this.isInitialized) return;

        const response = await fetch(getExtensionPath('features/character-manager/character-manager-ui.html'));
        this.element.innerHTML = await response.text();

        // Cache DOM elements
        this.mainView = this.element.querySelector('#char-manager-grid-view');
        this.breadcrumbs = this.element.querySelector('#char-manager-breadcrumbs');
        this.searchInput = this.element.querySelector('#char-manager-search-input');
        this.searchClearBtn = this.element.querySelector('#char-manager-search-clear');
        this.loadBtn = this.element.querySelector('#char-manager-load-btn');
        this.newFolderBtn = this.element.querySelector('#char-manager-new-folder-btn');
        this.viewToggleBtn = this.element.querySelector('#char-manager-view-toggle-btn');
        this.sortBtn = this.element.querySelector('#char-manager-sort-btn');
        this.filterBtn = this.element.querySelector('#char-manager-filter-btn');

        this.library = new Library(this, this.element.querySelector('.nemo-character-manager-content-wrapper'), () => saveCharacterMetadata(this.metadata));
        // Add event listeners
        this.loadBtn.addEventListener('click', () => this.loadSelectedCharacter());
        this.newFolderBtn.addEventListener('click', () => this.createNewFolder());
        this.searchInput.addEventListener('input', this.debouncedRender);
        this.searchClearBtn.addEventListener('click', () => { this.searchInput.value = ''; this.render(); });
        this.viewToggleBtn.addEventListener('click', () => this.toggleViewMode());
        this.sortBtn.addEventListener('click', (e) => this.showSortMenu(e));
        this.filterBtn.addEventListener('click', (e) => this.showFilterMenu(e));

        this.mainView.addEventListener('click', (e) => this.handleGridClick(e), true);
        this.mainView.addEventListener('dblclick', (e) => this.handleGridDoubleClick(e));
        this.element.addEventListener('contextmenu', (e) => this.handleGridContextMenu(e));

        this.mainView.addEventListener('dragstart', (e) => this.handleDragStart(e));
        this.mainView.addEventListener('dragover', (e) => this.handleDragOver(e));
        this.mainView.addEventListener('dragleave', (e) => this.handleDragLeave(e));
        this.mainView.addEventListener('drop', (e) => this.handleDrop(e));
        this.isInitialized = true;
    }

    async open() {
        await this.init();

        // Load metadata from localStorage
        this.metadata = loadCharacterMetadata();
        if (repairFolders(this.metadata)) saveCharacterMetadata(this.metadata);
        this.selectedCharacter = null;
        this.bulkSelection.clear();
        this.searchInput.value = '';

        // Reuse ST’s list. Fetch only when it has not been initialized.
        const context = getContext();
        if (!context.characters?.length) await context.getCharacters();
        this.allCharacters = [...getContext().characters];
        this.library.start();

        // Reset path and render
        this.currentPath = [{ id: 'root', name: 'Home' }];
        this.render();

        callGenericPopup(this.element, POPUP_TYPE.DISPLAY, '', {
            wide: true,
            large: true,
            onClose: () => {
                this.library.stop();
            },
        });
    }

    render() {
        this.renderBreadcrumbs();
        this.renderGridView();
        this.updateHeaderControls();
    }

    renderBreadcrumbs() {
        this.breadcrumbs.innerHTML = '';
        this.currentPath.forEach((part, index) => {
            const partEl = document.createElement('span');
            partEl.dataset.id = part.id;
            partEl.textContent = part.name;
            if (index < this.currentPath.length - 1) {
                partEl.classList.add('link');
                partEl.addEventListener('click', () => {
                    this.currentPath.splice(index + 1);
                    this.render();
                });
            }
            this.breadcrumbs.appendChild(partEl);
            if (index < this.currentPath.length - 1) {
                const separator = document.createElement('span');
                separator.textContent = ' / ';
                this.breadcrumbs.appendChild(separator);
            }
        });
    }

    renderGridView() {
        if (this.indexSource !== this.allCharacters) {
            this.indexSource = this.allCharacters;
            this.byAvatar = new Map(this.allCharacters.map(item => [item.avatar, item]));
        }
        this.stars = new Set(storage.getFavoriteCharacters());
        this.renderFavoritesSidebar();
        this.library.render();
    }

    saveMetadata() {
        this.library.beforeSave();
        saveCharacterMetadata(this.metadata);
    }

    updateLoadButton() {
        this.loadBtn.disabled = !this.selectedCharacter || this.bulkSelection.size > 0;
        this.loadBtn.innerHTML = this.bulkSelection.size
            ? `${this.bulkSelection.size} selected` : '<i class="fa-solid fa-upload"></i> Load Character';
    }

    async loadSelectedCharacter() {
        const card = this.selectedCharacter;
        if (!card || this.loading) return;
        this.loading = true;
        try {
            const profile = await reviewProfile(this.library, card);
            if (this.library.closed || this.selectedCharacter !== card) return;
            const id = getContext().characters.findIndex(c => c.avatar === card.avatar);
            if (id < 0) throw new Error('Character no longer exists.');
            await selectCharacterById(id);
            const ctx = getContext();
            if (ctx.characters[ctx.characterId]?.avatar !== card.avatar) throw new Error('Character switch did not complete.');
            this.library.remember(card.avatar);
            await applyProfile(card, profile);
            this.element.closest('.popup_outer, dialog.popup')?.querySelector('.popup-button-close')?.click();
        } catch (error) {
            console.error('Character selection failed', error);
            toastr.error('Character selection failed. Refresh the library.');
        } finally { this.loading = false; }
    }

    async createNewFolder() {
        const name = await callGenericPopup('New Folder Name:', POPUP_TYPE.INPUT, 'New Folder');
        if (!name) return;
        const newId = generateUUID();
        const parentId = this.currentPath[this.currentPath.length - 1].id;
        const now = new Date().toISOString();
        this.metadata.folders[newId] = { id: newId, name, parentId, createdAt: now, lastModified: now };
        this.saveMetadata();
        this.render();
    }

    createGridItem(item) {
        const { type, data, id } = item;
        const itemEl = document.createElement('div');
        itemEl.className = `grid-item ${type}`;
        itemEl.dataset.type = type;
        itemEl.dataset.id = id;
        itemEl.draggable = true;

        const icon = document.createElement('div');
        icon.className = 'item-icon';
        if (type === 'character' && data.avatar) {
            // Use the correct thumbnail URL format
            const avatarUrl = `/thumbnail?type=avatar&file=${encodeURIComponent(data.avatar)}`;
            icon.style.backgroundImage = `url(${JSON.stringify(avatarUrl)})`;
        } else {
            icon.innerHTML = `<i class="fa-solid ${type === 'folder' ? 'fa-folder' : 'fa-user'}"></i>`;
        }

        const nameEl = document.createElement('div');
        nameEl.className = 'item-name';
        nameEl.textContent = data.name;
        nameEl.title = data.name;

        itemEl.appendChild(icon);
        itemEl.appendChild(nameEl);

        // Add favorite toggle button for characters
        if (type === 'character') {
            const favoriteBtn = document.createElement('button');
            favoriteBtn.className = 'menu_button nemo-favorite-btn';
            favoriteBtn.title = 'Toggle favorite';

            const isFavorite = this.stars.has(data.avatar);
            favoriteBtn.innerHTML = `<i class="fa-solid fa-star ${isFavorite ? 'favorite-active' : ''}"></i>`;

            favoriteBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                this.toggleCharacterFavorite(data.avatar);
            });

            itemEl.appendChild(favoriteBtn);
        }

        return itemEl;
    }

    createListItem(item) {
        const { type, data, id } = item;
        const itemEl = document.createElement('div');
        itemEl.className = `grid-item list-item ${type}`;
        itemEl.dataset.type = type;
        itemEl.dataset.id = id;
        itemEl.draggable = true;

        const icon = document.createElement('div');
        icon.className = 'item-icon';
        if (type === 'character' && data.avatar) {
            // For list view, maybe just an icon is better
            icon.innerHTML = `<i class="fa-solid fa-user"></i>`;
        } else {
            icon.innerHTML = `<i class="fa-solid fa-folder"></i>`;
        }

        const nameEl = document.createElement('div');
        nameEl.className = 'item-name';
        nameEl.textContent = data.name;
        nameEl.title = data.name;

        const dateEl = document.createElement('div');
        dateEl.className = 'item-date';
        dateEl.textContent = 'N/A'; // Placeholder for modification date

        itemEl.appendChild(icon);
        itemEl.appendChild(nameEl);
        itemEl.appendChild(dateEl);

        return itemEl;
    }

    // New methods to be added
    toggleViewMode() {
        this.viewMode = (this.viewMode === 'grid') ? 'list' : 'grid';
        this.render();
    }

    updateHeaderControls() {
        const viewIcon = this.viewToggleBtn.querySelector('i');
        viewIcon.className = `fa-solid ${this.viewMode === 'grid' ? 'fa-list' : 'fa-grip'}`;
        this.viewToggleBtn.title = `Switch to ${this.viewMode === 'grid' ? 'List' : 'Grid'} View`;
    }

    handleGridClick(e) {
        if (e.target.closest('.nemo-favorite-btn')) return;
        const item = e.target.closest('.grid-item');
        if (!item) return;

        const { type, id } = item.dataset;

        if (e.shiftKey || e.ctrlKey || e.metaKey || type === 'folder') {
            this.selectedCharacter = null;
            this.mainView.querySelector('.grid-item.selected')?.classList.remove('selected');
        }
        if (e.shiftKey && this.library.grid.anchor) {
            this.handleShiftClick(item);
        } else if (e.ctrlKey || e.metaKey) {
            this.toggleBulkSelection(id);
            this.lastSelectedItem = item;
        } else {
            this.bulkSelection.clear();
            if (type === 'folder') {
                const folder = this.metadata.folders[id];
                if (folder) {
                    this.currentPath.push({ id: folder.id, name: folder.name });
                    this.render();
                }
            } else if (type === 'character') {
                this.mainView.querySelectorAll('.grid-item.selected').forEach(el => el.classList.remove('selected'));
                item.classList.add('selected');
                this.selectedCharacter = this.byAvatar.get(id);
                this.lastSelectedItem = item;
            }
        }
        this.updateBulkSelectionVisuals();
        this.updateLoadButton();
    }

    handleGridDoubleClick(e) {
        if (e.target.closest('button')) return;
        const item = e.target.closest('.grid-item');
        if (!item || item.dataset.type !== 'character') return;

        // First select the character
        const id = item.dataset.id;
        this.mainView.querySelectorAll('.grid-item.selected').forEach(el => el.classList.remove('selected'));
        item.classList.add('selected');
        this.selectedCharacter = this.byAvatar.get(id);
        this.updateLoadButton();

        // Then load it
        this.loadSelectedCharacter();
    }

    handleGridContextMenu(e) {
        e.preventDefault();
        this.hideContextMenu(); // Hide any existing menu
        const item = e.target.closest('.grid-item');
        if (!item) return;

        const { type, id } = item.dataset;
        const menu = document.createElement('ul');
        menu.className = 'nemo-context-menu';
        let itemsHTML = '';

        if (this.bulkSelection.has(id)) {
            itemsHTML = `<li data-action="bulk_move"><i class="fa-solid fa-folder-plus"></i><span>Move ${this.bulkSelection.size} selected...</span></li>`;
        } else if (type === 'folder') {
            itemsHTML = '<li data-action="rename_folder"><i class="fa-solid fa-i-cursor"></i><span>Rename</span></li><li data-action="delete_folder"><i class="fa-solid fa-trash-can"></i><span>Delete</span></li>';
        } else if (type === 'character') {
            // Check if character is favorited
            const isFavorite = this.stars.has(id);
            const favoriteAction = isFavorite ? 'unfavorite' : 'favorite';
            const favoriteText = isFavorite ? 'Remove from Favorites' : 'Add to Favorites';
            const favoriteIcon = isFavorite ? 'fa-star-half-stroke' : 'fa-star';

            itemsHTML = `<li data-action="${favoriteAction}"><i class="fa-solid ${favoriteIcon}"></i><span>${favoriteText}</span></li><li data-action="add_to_folder"><i class="fa-solid fa-folder-plus"></i><span>Move to Folder...</span></li>`;
        }
        menu.innerHTML = itemsHTML;

        menu.querySelectorAll('li[data-action]').forEach(menuItem => {
            menuItem.dataset.id = id;
        });
        // Find the popup container - ST uses .popup_outer or dialog.popup
        const popupContainer = item.closest('.popup_outer, dialog.popup, .popup');
        if (popupContainer) {
            popupContainer.appendChild(menu);
            const popupRect = popupContainer.getBoundingClientRect();
            menu.style.left = `${e.clientX - popupRect.left}px`;
            menu.style.top = `${e.clientY - popupRect.top}px`;
        } else {
            // Fallback - append to body with fixed positioning
            document.body.appendChild(menu);
            menu.style.position = 'fixed';
            menu.style.left = `${e.clientX}px`;
            menu.style.top = `${e.clientY}px`;
        }
        menu.style.display = 'block';

        menu.addEventListener('click', (me) => {
            const actionTarget = me.target.closest('li[data-action]');
            if (actionTarget) this.runContextMenuAction(actionTarget.dataset.action, actionTarget.dataset.id);
            this.hideContextMenu();
        }, { once: true });
    }

    async runContextMenuAction(action, id) {
        switch (action) {
            case 'favorite': {
                this.toggleCharacterFavorite(id);
                break;
            }
            case 'unfavorite': {
                this.toggleCharacterFavorite(id);
                break;
            }
            case 'rename_folder': {
                const folder = this.metadata.folders[id];
                if (!folder) return;
                const newName = await callGenericPopup('Enter new folder name:', POPUP_TYPE.INPUT, folder.name);
                if (newName && newName.trim() && newName !== folder.name) {
                    folder.name = newName.trim();
                    updateMetadataTimestamp(this.metadata, id, 'folder');
                    this.saveMetadata();
                    this.render();
                }
                break;
            }
            case 'delete_folder': {
                const folder = this.metadata.folders[id];
                if (!folder) return;
                const confirmed = await callGenericPopup(`Delete "${folder.name}"? Characters inside will become unassigned.`, POPUP_TYPE.CONFIRM);
                if (confirmed) {
                    removeFolder(this.metadata, id);
                    this.saveMetadata();
                    this.render();
                }
                break;
            }
            case 'bulk_move':
                await this.moveItemToFolderDialog([...this.bulkSelection]);
                break;
            case 'add_to_folder': {
                this.moveItemToFolderDialog([id]);
                break;
            }
        }
    }

    hideContextMenu() {
        this.element.querySelector('.nemo-context-menu')?.remove();
    }

    showSortMenu(e) {
        e.stopPropagation(); this.hideContextMenu();
        const options = { 'name-asc': 'Name (A-Z)', 'name-desc': 'Name (Z-A)', 'date-desc': 'Recently modified', 'date-asc': 'Oldest changes' };
        const menu = document.createElement('ul'); menu.className = 'nemo-context-menu';
        menu.innerHTML = Object.entries(options).map(([key, value]) => `<li data-action="sort" data-value="${key}" class="${this.currentSort === key ? 'active' : ''}">${value}</li>`).join('');
        this.showMiniMenu(e.currentTarget, menu);
        menu.addEventListener('click', (me) => {
            const li = me.target.closest('li[data-action="sort"]');
            if (li) { this.currentSort = li.dataset.value; this.render(); }
            this.hideContextMenu();
        });
    }

    showFilterMenu(e) {
        e.stopPropagation();
        this.library.filters().catch(error => toastr.error(error.message));
    }

    showMiniMenu(anchor, menu) {
        // Find the popup container - ST uses .popup_outer or dialog.popup
        const popupContainer = anchor.closest('.popup_outer, dialog.popup, .popup');
        if (popupContainer) {
            popupContainer.appendChild(menu);
            const anchorRect = anchor.getBoundingClientRect();
            const popupRect = popupContainer.getBoundingClientRect();
            menu.style.left = `${anchorRect.left - popupRect.left}px`;
            menu.style.top = `${anchorRect.bottom - popupRect.top + 5}px`;
        } else {
            // Fallback - append to body with fixed positioning
            document.body.appendChild(menu);
            menu.style.position = 'fixed';
            const anchorRect = anchor.getBoundingClientRect();
            menu.style.left = `${anchorRect.left}px`;
            menu.style.top = `${anchorRect.bottom + 5}px`;
        }
        menu.style.display = 'block';
    }

    // Selection Methods
    toggleBulkSelection(id) {
        const itemEl = Array.from(this.mainView.querySelectorAll('.grid-item'))
            .find(element => element.dataset.id === id);
        if (this.bulkSelection.has(id)) {
            this.bulkSelection.delete(id);
            itemEl?.classList.remove('bulk-selected');
        } else {
            this.bulkSelection.add(id);
            itemEl?.classList.add('bulk-selected');
        }
    }

    handleShiftClick(clickedItem) {
        this.library.grid.range(clickedItem);
    }

    updateBulkSelectionVisuals() {
        this.mainView.querySelectorAll('.grid-item').forEach(el => {
            el.classList.toggle('bulk-selected', this.bulkSelection.has(el.dataset.id));
        });
    }

    // Drag and Drop Methods
    handleDragStart(e) {
        const item = e.target.closest('.grid-item');
        if (!item) { e.preventDefault(); return; }
        e.dataTransfer.setData('text/plain', item.dataset.id);
        e.dataTransfer.effectAllowed = 'move';
        setTimeout(() => item.classList.add('dragging-source'), 0);
    }

    handleDragOver(e) {
        e.preventDefault();
        const target = e.target.closest('.grid-item.folder');
        if (this.lastDropTarget && this.lastDropTarget !== target) {
            this.lastDropTarget.classList.remove('drag-over');
        }
        if (target) {
            target.classList.add('drag-over');
            this.lastDropTarget = target;
            e.dataTransfer.dropEffect = 'move';
        } else {
            e.dataTransfer.dropEffect = 'none';
        }
    }

    handleDragLeave(e) {
        const target = e.target.closest('.grid-item.folder');
        if (target) {
            target.classList.remove('drag-over');
        }
    }

    async handleDrop(e) {
        e.preventDefault();
        if (this.lastDropTarget) {
            this.lastDropTarget.classList.remove('drag-over');
            const draggedId = e.dataTransfer.getData('text/plain');
            const folderId = this.lastDropTarget.dataset.id;

            if (draggedId && folderId) {
                this.moveItemToFolder(draggedId, folderId);
            }
        }
        const draggedItem = this.mainView.querySelector('.dragging-source');
        if(draggedItem) draggedItem.classList.remove('dragging-source');

        this.lastDropTarget = null;
    }

    moveItemToFolder(itemId, folderId) {
        const ids = this.bulkSelection.has(itemId) ? [...this.bulkSelection] : [itemId];
        this.moveSelection(ids, folderId);
    }

    moveSelection(ids, destination) {
        if (!moveItems(this.metadata, ids, destination, this.byAvatar)) {
            toastr.warning('Invalid folder move. No items were moved.');
            return;
        }
        this.bulkSelection.clear();
        this.saveMetadata();
        this.render();
    }

    moveItemToFolderDialog(ids) {
        return this.library.move(ids);
    }

    toggleCharacterFavorite(avatar) {
        const active = storage.toggleFavoriteCharacter(avatar);
        if (active) this.stars.add(avatar);
        else this.stars.delete(avatar);
        updateStar(this, avatar, active);
    }

    renderFavoritesSidebar() {
        const favoritesList = this.element.querySelector('#char-favorites-list');
        if (!favoritesList) return;
        const favorites = [...this.stars].filter(id => this.byAvatar.has(id)).slice(0, 12);
        // Filtering and sorting the grid do not change the favorites sidebar.
        if (this.sidebarSource === this.allCharacters && this.sidebarIds?.length === favorites.length
            && favorites.every((id, i) => this.sidebarIds[i] === id)) return;
        this.sidebarIds = favorites;
        this.sidebarSource = this.allCharacters;
        favoritesList.innerHTML = '';

        if (favorites.length === 0) {
            favoritesList.innerHTML = '<div class="no-favorites">No favorites yet</div>';
            return;
        }

        favorites.forEach(avatar => {
            const character = this.byAvatar.get(avatar);
            if (character) {
                const favoriteItem = document.createElement('div');
                favoriteItem.className = 'navigator-favorite-item';
                favoriteItem.innerHTML = `
                    <div class="favorite-item-icon">
                        <i class="fa-solid fa-user"></i>
                    </div>
                    <div class="favorite-item-name"></div>
                    <button class="favorite-remove-btn" title="Remove from favorites">
                        <i class="fa-solid fa-times"></i>
                    </button>
                `;
                const favoriteIcon = favoriteItem.querySelector('.favorite-item-icon');
                const avatarUrl = `/thumbnail?type=avatar&file=${encodeURIComponent(avatar)}`;
                favoriteIcon.style.backgroundImage = `url(${JSON.stringify(avatarUrl)})`;
                const favoriteName = favoriteItem.querySelector('.favorite-item-name');
                favoriteName.textContent = character.name;
                favoriteName.title = character.name;
                favoriteItem.addEventListener('click', () => {
                    this.bulkSelection.clear();
                    this.updateBulkSelectionVisuals();
                    this.mainView.querySelector('.grid-item.selected')?.classList.remove('selected');
                    this.selectedCharacter = character;
                    this.updateLoadButton();
                });

                favoriteItem.addEventListener('dblclick', () => {
                    // Select and load this character
                    this.selectedCharacter = character;
                    this.updateLoadButton();
                    this.loadSelectedCharacter();
                });

                // Add remove button event listener
                const removeBtn = favoriteItem.querySelector('.favorite-remove-btn');
                removeBtn.addEventListener('click', (e) => {
                    e.stopPropagation(); // Prevent triggering the item click
                    this.toggleCharacterFavorite(avatar);
                });

                favoritesList.appendChild(favoriteItem);
            }
        });
    }
}
