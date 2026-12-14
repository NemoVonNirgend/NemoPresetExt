/** Keep every surviving folder reachable, including after older broken moves. */
export function repairFolders({ folders, presets, characters }) {
    const visited = new Set(['root']);
    let changed = false;
    for (const start of Object.keys(folders)) {
        const chain = new Set();
        let id = start;
        while (!visited.has(id)) {
            chain.add(id);
            const folder = folders[id];
            if (chain.has(folder.parentId) || (folder.parentId !== 'root' && !Object.hasOwn(folders, folder.parentId))) {
                folder.parentId = 'root';
                changed = true;
            }
            id = folder.parentId;
        }
        for (const key of chain) visited.add(key);
    }
    for (const data of Object.values(presets || characters)) {
        if (data.folderId && !Object.hasOwn(folders, data.folderId)) {
            delete data.folderId;
            changed = true;
        }
    }
    return changed;
}

export function removeFolder(metadata, id) {
    const { folders, presets, characters } = metadata;
    if (!Object.hasOwn(folders, id)) return;
    for (const folder of Object.values(folders)) {
        if (folder.parentId === id) folder.parentId = folders[id].parentId;
    }
    for (const item of Object.values(presets || characters)) {
        if (item.folderId === id) delete item.folderId;
    }
    delete folders[id];
}

export function moveItems(metadata, ids, destination, available) {
    const { folders, presets, characters } = metadata;
    const moving = new Set(ids);
    const ancestors = new Set();
    for (let id = destination; id !== 'root'; id = folders[id].parentId) {
        if (moving.has(id) || ancestors.has(id) || !Object.hasOwn(folders, id)) return false;
        ancestors.add(id);
    }
    const records = presets || characters;
    for (const id of moving) {
        if (!Object.hasOwn(folders, id) && !available.has(id)) return false;
    }
    const lastModified = new Date().toISOString();
    for (const id of moving) {
        if (Object.hasOwn(folders, id)) {
            Object.assign(folders[id], { parentId: destination, lastModified });
        } else {
            const data = Object.hasOwn(records, id) ? records[id] : {};
            if (destination === 'root') delete data.folderId;
            else data.folderId = destination;
            data.lastModified = lastModified;
            Object.defineProperty(records, id, { value: data, writable: true, enumerable: true, configurable: true });
        }
    }
    return true;
}

export async function chooseDestination(folders, ask) {
    const names = Object.values(folders).map(f => f.name);
    const input = await ask('Enter a folder name or / for Home.\n' + names.join(', '));
    if (!input?.trim()) return null;
    if (input.trim() === '/') return 'root';
    const matches = Object.values(folders).filter(f => f.name.trim().toLowerCase() === input.trim().toLowerCase());
    return matches.length === 1 ? matches[0].id : undefined;
}

export function updateStar(ui, id, active) {
    if (ui.library.filter.starred) return ui.render();
    for (const button of ui.mainView.querySelectorAll('.nemo-favorite-btn')) {
        if (button.closest('.grid-item').dataset.id === id) {
            button.querySelector('i')?.classList.toggle('favorite-active', active);
            break;
        }
    }
    ui.renderFavoritesSidebar();
}
