import { getContext } from '../../../../../extensions.js';
import { accountsEnabled, currentUser } from '../../../../../user.js';
import { promptManager } from '../../../../../openai.js';
import { generateUUID } from '../../core/utils.js';
import { digest } from '../../core/sha256.js';
import { historyFor, installBackups, savedPreset } from './history.js';
import { comparePrompts, metrics, restorePrompt, summarize } from './model.js';
import { button, confirmPanel, countLabel, detail, display, el, facts, field, notify, panel } from './controls.js';

const account = () => accountsEnabled ? currentUser?.handle : 'default-user';
const profile = () => promptManager?.activeCharacter?.id;
const history = (api, name) => historyFor(account(), api, name);

export async function readPreset(api, name) {
    const source = savedPreset(getContext(), api, name);
    if (!source || typeof source !== 'object') throw new Error('Saved preset unavailable. Refresh the library.');
    if (!source.extensions?.nemoGhostCatalog) return source;
    // Work on a private order copy, never hydrate prompt bodies for statistics.
    const data = { ...source, prompt_order: structuredClone(source.prompt_order) };
    const cold = globalThis.NemoColdPrompts;
    if (!cold?.readSwitches) throw new Error('Local prompt switches unavailable.');
    await cold.readSwitches(data, name);
    return data;
}

export function startHistory(onSaved) {
    return installBackups(window, async (api, name) => {
        if (savedPreset(getContext(), api, name)) {
            const preset = await readPreset(api, name);
            await history(api, name).save(preset, 'Before overwrite', '', true);
        }
    }, () => notify('Local history unavailable. Native save will continue without a backup.'), onSaved);
}

function changesTable(root, a, b, left, right) {
    const table = el('table', 'nl-table');
    const row = (values, tag, changed) => {
        const tr = el('tr', changed ? 'nl-changed' : '');
        for (const value of values) tr.append(el(tag, '', value ?? '—'));
        table.append(tr);
    };
    row(['Setting', a, b], 'th');
    for (const key of Object.keys(left)) {
        if (left[key] != null || right[key] != null) row([key, left[key], right[key]], 'td', left[key] !== right[key]);
    }
    root.append(table);
}

async function compare(left, right, a, b) {
    const root = panel('Compare presets', 'Highlighted settings differ. Prompt changes run from left to right.');
    changesTable(root, a, b, metrics(left, profile()), metrics(right, profile()));
    const changes = comparePrompts(left, right, profile());
    root.append(el('h4', '', countLabel(changes.length, 'prompt change')));
    if (changes.length) {
        const select = field(root, 'Inspect changes', changes[0].id, changes.map(c => [c.id, `${(c.y || c.x).name} · ${c.reasons.join(', ')}`]));
        const box = el('div', 'nl-compare');
        let request = 0;
        async function show() {
            const token = ++request;
            const current = changes[select.selectedIndex];
            const columns = [current.x, current.y].map((p, i) => panel(i ? b : a, p ? p.name : 'Absent'));
            box.replaceChildren(...columns);
            await Promise.all([current.x, current.y].map(async (p, i) => {
                if (!p) return;
                try {
                    const text = p.nemoPromptBody ? await globalThis.NemoColdPrompts?.readBody(p) : p.content;
                    if (token === request) {
                        columns[i].append(el('pre', 'nl-prose', text ?? 'Source unavailable'));
                        const { content, nemoPromptBody, ...attributes } = p;
                        detail(columns[i], 'Prompt settings', JSON.stringify(attributes, null, 2));
                    }
                } catch { columns[i].append(el('p', '', 'Stored source unavailable.')); }
            }));
        }
        select.onchange = show;
        root.append(box);
        void show();
    }
    await display(root);
}

export async function compareNames(api, names) {
    const [a, b] = names;
    await compare(await readPreset(api, a), await readPreset(api, b), a, b);
}

async function restore(library, name, store, revision, previous, promptId, original) {
    const api = library.ui.apiType;
    const ctx = getContext();
    const manager = ctx.getPresetManager(api);
    const target = promptId ? restorePrompt(original, previous, promptId) : structuredClone(previous);
    const message = promptId ? `Replace just “${target.prompts.find(p => p.identifier === promptId).name}” in ${name}?`
        : `Replace ${name} with “${revision.title}”?`;
    if (!await confirmPanel(panel(message, 'This saves and selects the preset. Unsaved editor changes can be lost. A restore point will be created first.'), 'Restore')) return false;
    if (target.extensions?.nemoGhostCatalog) {
        // Prevent journal flags for the previous version masking restored flags.
        const catalog = target.extensions.nemoGhostCatalog;
        const id = await digest(generateUUID());
        target.extensions.nemoGhostCatalog = typeof catalog === 'object' ? { ...catalog, id } : id;
    }
    if (target.prompts?.some(p => p.nemoPromptBody)) {
        const cold = globalThis.NemoColdPrompts;
        if (!cold?.readBodies) throw new Error('Prompt storage unavailable.');
        await cold.readBodies(target.prompts.filter(p => p.nemoPromptBody), () => {});
    }
    await store.save(original, 'Before restore', '', true);
    if (JSON.stringify(await readPreset(api, name)) !== JSON.stringify(original)) throw new Error('Preset changed. Reopen history.');
    await manager.savePreset(name, target);
    library.refresh();
    notify('Restore saved. Close history to review the updated preset.', 'success');
    return true;
}

export async function openHistory(library, name) {
    const api = library.ui.apiType;
    const store = history(api, name);
    const root = panel(`Version history · ${name}`, 'Saved versions on this browser and account. Stored prompts still require their original SillyTavern files. Unsaved edits are excluded.');
    const title = field(root, 'Restore point name');
    const note = field(root, 'Revision note', '', 'area');
    const list = el('div', 'nl-history');
    async function refresh() {
        const versions = await store.list();
        list.replaceChildren(el('h4', '', countLabel(versions.length, 'restore point')));
        for (const revision of versions) {
            const entry = panel(revision.title, new Date(revision.time).toLocaleString());
            if (revision.note) entry.append(el('p', 'nl-prose', revision.note));
            const actions = el('div', 'nl-actions');
            async function inspect(mode) {
                const current = structuredClone(await readPreset(api, name));
                const older = await store.read(revision, current);
                if (mode === 'diff') return compare(older, current, revision.title, 'Current');
                let id;
                if (mode === 'prompt') {
                    const picker = panel('Restore one prompt', 'Current order and switches are kept. Missing prompts return disabled.');
                    const select = field(picker, 'Prompt', older.prompts[0].identifier, older.prompts.map(p => [p.identifier, p.name || p.identifier]));
                    if (!await confirmPanel(picker, 'Review')) return;
                    id = select.value;
                }
                if (await restore(library, name, store, revision, older, id, current)) await refresh();
            }
            actions.append(button('Compare', () => inspect('diff')), button('Restore', () => inspect('full')));
            if (revision.hasPrompts && revision.ids.length > 1) actions.append(button('Restore prompt', () => inspect('prompt')));
            actions.append(button('', async () => {
                if (await confirmPanel(panel('Delete this restore point?', revision.title), 'Delete')) {
                    await store.remove(revision);
                    await refresh();
                }
            }, 'trash-can', 'Delete restore point'));
            entry.append(actions);
            list.append(entry);
        }
    }
    root.append(button('Save restore point', async () => {
        if (!title.value.trim()) return notify('Enter a name first.');
        await store.save(await readPreset(api, name), title.value.trim(), note.value);
        title.value = note.value = '';
        await refresh();
    }, 'clock-rotate-left'), list);
    await refresh();
    await display(root);
}

export async function presetPreview(library, name, box) {
    const api = library.ui.apiType;
    const data = await readPreset(api, name);
    if (!box.isConnected) return;
    const summary = summarize(data, profile());
    const installed = getContext().extensionSettings?.NemoPresetExt?.nemoEnginePresetInstaller;
    const version = summary.version || installed?.presets?.[name]?.version || name.match(/(?:Nemo.*?v)(\d+(?:\.\d+)+)/i)?.[1];
    const saved = Object.hasOwn(library.data.notes, name) ? library.data.notes[name] : '';
    const note = field(box, 'Personal notes', saved, 'area');
    box.append(button('Save notes', () => {
        library.data.notes ??= {};
        Object.defineProperty(library.data.notes, name, { value: note.value, configurable: true, writable: true, enumerable: true });
        library.save();
        notify('Notes saved.', 'success');
    }, 'pen'), button('History', () => openHistory(library, name), 'clock-rotate-left'));
    const alternatives = library.ui.allPresets.filter(p => p.name !== name);
    if (alternatives.length) {
        const other = field(box, 'Compare with', alternatives[0].name, alternatives.map(p => p.name));
        box.append(button('Compare', () => compareNames(api, [name, other.value]), 'code-compare'));
    }
    detail(box, 'Description', data.description || data.extensions?.description, true);
    facts(box, { API: api, ...metrics(data, profile()), 'NemoEngine': version || (summary.engine ? 'Detected' : null),
        'Storage': summary.runtime.join(', ') || 'Inline' });
    if (summary.engine || summary.runtime.length) {
        const missing = summary.runtime.filter(t => !globalThis[({ Recipes: 'NemoRecipeRuntime', Vex: 'NemoVexRuntime', 'Stored prompts': 'NemoColdPrompts' })[t]]);
        box.append(el('p', 'nl-muted', missing.length ? 'Missing runtime · ' + missing.join(', ') : 'Required storage runtimes available. Macro compatibility is checked during setup.'));
    }
    detail(box, 'Sections', summary.sections.join('\n'));
    detail(box, 'Embedded regex', summary.regex.map(r => r.scriptName || r.name || r.id).join('\n'));
    box.append(el('small', 'nl-muted', 'Estimates use four characters per token, before macro expansion.'));
}
