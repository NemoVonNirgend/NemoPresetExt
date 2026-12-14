import { digest } from '../../core/sha256.js';

const privateField = /(?:api[_-]?key|password|secret|authorization|custom_include_headers|access_token)/i;

// Preserve external body descriptors. Named versions refer to existing ST
// packs, never to an expansion of the entire runtime library.
export async function encodeVersion(preset) {
    const { prompts, ...header } = preset;
    if (prompts != null && !Array.isArray(prompts)) throw new Error('Invalid prompt collection.');
    for (const key of Object.keys(header)) if (privateField.test(key)) delete header[key];
    const parts = [JSON.stringify(header), ...(prompts || []).map(row => JSON.stringify(row))];
    const blocks = new Map(), ids = [];
    // Bound concurrent hashing for large inline presets and LAN fallback.
    for (let i = 0; i < parts.length; i += 32) {
        const batch = parts.slice(i, i + 32);
        const keys = await Promise.all(batch.map(digest));
        keys.forEach((key, j) => blocks.set(key, batch[j]));
        ids.push(...keys);
    }
    return { ids, blocks, hasPrompts: Array.isArray(prompts), hash: await digest(JSON.stringify([!!prompts, ids])) };
}

export function decodeVersion(version, parts, current) {
    if (parts.length !== version.ids.length || parts.some(p => typeof p !== 'string')) throw new Error('Incomplete restore point.');
    const [header, ...rows] = parts.map(p => JSON.parse(p));
    if (version.hasPrompts) header.prompts = rows;
    for (const [key, value] of Object.entries(current)) if (privateField.test(key)) header[key] = value;
    return header;
}

function open(account) {
    if (!account) throw new Error('Cannot identify the current account for local history.');
    return new Promise((resolve, reject) => {
        const request = indexedDB.open('NemoPresetExt.versions.' + account, 1);
        request.onupgradeneeded = () => {
            const db = request.result;
            db.createObjectStore('blocks');
            const versions = db.createObjectStore('versions', { keyPath: 'id', autoIncrement: true });
            versions.createIndex('preset', ['api', 'name']);
        };
        request.onerror = () => reject(request.error);
        request.onblocked = () => reject(new Error('Close other tabs to open preset history.'));
        request.onsuccess = () => resolve(request.result);
    });
}

async function transaction(account, mode, work) {
    const db = await open(account);
    try {
        return await new Promise((resolve, reject) => {
            const tx = db.transaction(['versions', 'blocks'], mode);
            let result;
            tx.oncomplete = () => resolve(result);
            tx.onabort = () => reject(tx.error || new Error('History update cancelled.'));
            work(tx.objectStore('versions'), tx.objectStore('blocks'), value => { result = value; });
        });
    } finally { db.close(); }
}

export function historyFor(account, api, name) {
    const key = [api, name];
    return {
        list: () => transaction(account, 'readonly', (versions, _, done) => {
            const rows = versions.index('preset').getAll(key);
            rows.onsuccess = () => done(rows.result.reverse());
        }),
        async save(preset, title, note = '', automatic = false) {
            const { blocks, ...info } = await encodeVersion(preset);
            return transaction(account, 'readwrite', (versions, store, done) => {
                const last = versions.index('preset').openCursor(key, 'prev');
                last.onsuccess = () => {
                    if (automatic && last.result?.value.hash === info.hash) return done(last.result.value);
                    for (const [hash, body] of blocks) {
                        const present = store.getKey(hash);
                        present.onsuccess = () => { if (!present.result) store.put(body, hash); };
                    }
                    const version = { api, name, title, note, time: Date.now(), automatic, ...info };
                    const add = versions.add(version);
                    add.onsuccess = () => done({ ...version, id: add.result });
                };
            });
        },
        async read(version, current) {
            if (version.api !== api || version.name !== name) throw new Error('Different preset.');
            const rows = await transaction(account, 'readonly', (_, blocks, done) => {
                const data = [];
                version.ids.forEach((id, i) => {
                    const row = blocks.get(id);
                    row.onsuccess = () => { data[i] = row.result; };
                });
                done(data);
            });
            return decodeVersion(version, rows, current);
        },
        remove(version) {
            if (version.api !== api || version.name !== name) throw new Error('Different preset.');
            return transaction(account, 'readwrite', (versions, blocks) => {
                versions.delete(version.id);
                const unused = new Set(version.ids);
                const cursor = versions.openCursor();
                cursor.onsuccess = () => {
                    if (cursor.result) {
                        for (const id of cursor.result.value.ids) unused.delete(id);
                        cursor.result.continue();
                    } else for (const id of unused) blocks.delete(id);
                };
            });
        },
    };
}

export function savedPreset(context, api, name) {
    const manager = context.getPresetManager?.(api);
    const list = manager?.getPresetList?.();
    if (!list) return manager?.getCompletionPresetByName?.(name);
    const names = list.preset_names;
    const index = Array.isArray(names) ? names.indexOf(name) : names?.[name];
    return list.presets?.[index];
}

// Native OpenAI Update and generic PresetManager saves share this endpoint,
// but ST exposes no common before-save event. Observe only these JSON writes.
// Always let a native save proceed on local storage failure.
export function installBackups(host, before, warn, onSaved) {
    const original = host.fetch;
    let active = true;
    async function wrapped(resource, options) {
        let target;
        if (active && options?.method === 'POST' && typeof options.body === 'string'
            && typeof resource === 'string' && resource.startsWith('/api/presets/save')
            && resource.split('?')[0] === '/api/presets/save') {
            try {
                const { apiId, name } = JSON.parse(options.body);
                if (['openai', 'textgenerationwebui', 'kobold', 'novel'].includes(apiId) && typeof name === 'string') {
                    target = [apiId, name];
                    await before(apiId, name);
                }
            } catch (error) { warn(error); }
        }
        const response = original.apply(this, arguments);
        if (!target || !onSaved) return response;
        const saved = await response;
        if (active && saved.ok) {
            // A local metadata failure must never turn a successful native save into an error.
            try { onSaved(...target); }
            catch (error) { console.warn('Nemo library could not record the preset edit.', error); }
        }
        return saved;
    }
    host.fetch = wrapped;
    return () => {
        active = false;
        if (host.fetch === wrapped) host.fetch = original;
    };
}
