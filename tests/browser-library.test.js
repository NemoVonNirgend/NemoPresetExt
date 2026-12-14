import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { Script } from 'node:vm';
import { chooseDestination, moveItems, removeFolder, repairFolders } from '../core/browser-library.js';

function folders() {
    return { outer: { name: 'Outer', parentId: 'root', id: 'outer' },
        inner: { name: 'Inner', parentId: 'outer', id: 'inner' } };
}

for (const type of ['characters', 'presets']) {
    test(type + ' survive ancestor deletion and invalid historical links', () => {
        const data = { folders: folders(), [type]: { a: { folderId: 'outer' }, b: { folderId: 'inner' } } };
        removeFolder(data, 'outer');
        assert.equal(data.folders.inner.parentId, 'root');
        assert.equal(data[type].a.folderId, undefined);
        assert.equal(data[type].b.folderId, 'inner');
        data.folders.inner.parentId = 'gone';
        data[type].a.folderId = 'gone';
        assert.equal(repairFolders(data), true);
        assert.equal(data.folders.inner.parentId, 'root');
        assert.equal(data[type].a.folderId, undefined);
        assert.equal(repairFolders(data), false);
    });

    test(type + ' move together or leave the whole selection untouched', () => {
        const data = { folders: folders(), [type]: {} };
        const available = new Set(['a','b']);
        for (const id of ['outer','inner','missing']) {
            assert.equal(moveItems(data, ['a', id], 'inner', available), false);
            assert.deepEqual(data[type], {});
        }
        assert(moveItems(data, ['a','b'], 'inner', available));
        assert.deepEqual(Object.values(data[type]).map(e => e.folderId), ['inner','inner']);
        assert(moveItems(data, ['a','b'], 'root', available));
        assert(Object.values(data[type]).every(e => !e.folderId));
    });
}

test('legacy cycles are repaired and duplicate destination names are ambiguous', async () => {
    const data = { folders: folders(), presets: {} };
    data.folders.outer.parentId = 'inner';
    assert(repairFolders(data));
    assert(Object.values(data.folders).some(f => f.parentId === 'root'));
    assert.equal(await chooseDestination(data.folders, () => 'outer'), 'outer');
    data.folders.inner.name = 'Outer';
    assert.equal(await chooseDestination(data.folders, () => 'Outer'), undefined);
    assert.equal(await chooseDestination(data.folders, () => '/'), 'root');
    assert.equal(await chooseDestination(data.folders, () => null), null);
});

function fixture() {
    const settings = { _migrated: true, favoriteCharacters: ['old.png'], favoritePresets: ['A'],
        navigatorMetadata: { folders: folders(), presets: { A: { folderId: 'inner' } } } };
    const local = new Map([['nemo-favorite-characters', '["old.png","new.png"]']]);
    const src = readFileSync(new URL('../core/storage-migration.js', import.meta.url),'utf8')
        .replace(/^import .*;$/gm,'').replace('export default storage;', '({storage,migrateFromLocalStorage})')
        .replace(/^export /gm,'');
    const api = new Script(src).runInNewContext({
        extension_settings: { nemo: settings }, NEMO_EXTENSION_NAME: 'nemo', applySettingsSchema: x => x,
        structuredClone, logger: console, saveSettingsDebounced() {},
        localStorage: { getItem: key => local.get(key), removeItem: key => local.delete(key) },
    });
    return { ...api, local };
}

test('character stars written after migration merge once and can be removed', () => {
    const { storage, migrateFromLocalStorage, local } = fixture();
    migrateFromLocalStorage();
    assert.deepEqual([...storage.getFavoriteCharacters()], ['old.png','new.png']);
    assert.equal(local.size, 0);
    storage.toggleFavoriteCharacter('old.png');
    migrateFromLocalStorage();
    assert.deepEqual([...storage.getFavoriteCharacters()], ['new.png']);
});

test('same named presets inherit legacy organization then change independently', () => {
    const { storage } = fixture();
    const a = storage.getPresetLibrary('novel');
    a.favorites.pop();
    removeFolder(a, 'inner');
    const b = storage.getPresetLibrary('openai');
    assert.equal(b.presets.A.folderId, 'inner');
    assert.equal(b.favorites[0], 'A');
    assert.equal(storage.getPresetLibrary('novel').favorites.length, 0);
});
