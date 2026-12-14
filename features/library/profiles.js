import { getContext } from '../../../../../extensions.js';
import { promptManager } from '../../../../../openai.js';
import { button, confirmPanel, countLabel, el, facts, field, notify, panel } from './controls.js';

const loreProfiles = [['short-rp','Short RP'], ['long-form','Long Form'], ['episodic','Episodic'], ['epic','Epic']];
const empty = ['', 'Leave unchanged'];
const presetSelect = api => document.querySelector(`select[data-preset-manager-for="${api}"]`);
const connections = () => getContext().extensionSettings?.connectionManager?.profiles || [];
const personas = () => getContext().powerUserSettings?.personas || {};
const current = () => {
    const ctx = getContext();
    return !ctx.groupId ? ctx.characters[ctx.characterId]?.avatar : null;
};

function capture() {
    const manager = promptManager;
    const name = manager?.serviceSettings?.preset_settings_openai;
    if (!name || getContext().mainApi !== 'openai') throw new Error('Select a Chat Completion preset before capturing its switches.');
    const rows = manager.getPromptOrderForCharacter(manager.activeCharacter);
    return { name, rows: rows.filter(r => manager.isPromptToggleAllowed(manager.getPromptById(r.identifier)))
        .map(({ identifier, enabled }) => ({ identifier, enabled: !!enabled })) };
}

export async function editProfile(library, card) {
    const old = library.data.profiles?.[card.avatar] || {};
    const root = panel(`Profile · ${card.name}`, 'Only applies when loading from this browser. Connection, lorebook, persona and NemoLore changes can persist across chats.');
    const enabled = field(root, 'Offer this profile on load', old.enabled, 'checkbox');
    const connection = field(root, 'Connection', old.connection, [empty, ...connections().map(p => [p.id, p.name])]);
    const choices = [empty];
    for (const api of ['openai', 'textgenerationwebui', 'novel', 'kobold']) {
        for (const opt of presetSelect(api)?.options || []) {
            if (!opt.disabled && opt.value && opt.value !== '---') choices.push([JSON.stringify([api, opt.text]), `${api} / ${opt.text}`]);
        }
    }
    const preset = field(root, 'Preset', old.preset, choices);
    const persona = field(root, 'Persona', old.persona, [empty, ...Object.entries(personas()).map(([id, name]) => [id, `${name} · ${id}`])]);
    const lore = field(root, 'NemoLore story profile', old.lore, [empty, ...loreProfiles]);
    if (!globalThis.NemoLore?.settingsController?.selectPreset) {
        lore.disabled = true;
        root.append(el('small', '', 'NemoLore profile controls unavailable.'));
    }
    const books = field(root, 'Also enable global lorebooks', '', getContext().getWorldInfoNames?.() || []);
    books.multiple = true;
    books.size = 5;
    for (const opt of books.options) opt.selected = old.books?.includes(opt.value) || false;
    let snapshot = old.snapshot;
    const status = el('div', 'nl-muted');
    function update() { status.textContent = snapshot ? `${snapshot.name} · ${countLabel(snapshot.rows.length, 'switch', 'switches')}` : 'No prompt snapshot'; }
    update();
    root.append(status, button('Capture current switches', () => {
        snapshot = capture();
        preset.value = JSON.stringify(['openai', snapshot.name]);
        update();
    }, 'camera'), button('Clear snapshot', () => { snapshot = null; update(); }));
    if (!await confirmPanel(root, 'Save profile')) return;
    if (snapshot && preset.value !== JSON.stringify(['openai', snapshot.name])) throw new Error('The snapshot requires its matching preset.');
    library.data.profiles ??= {};
    library.data.profiles[card.avatar] = {
        enabled: enabled.checked, connection: connection.value, preset: preset.value, persona: persona.value,
        lore: lore.value, books: Array.from(books.selectedOptions, opt => opt.value), snapshot,
    };
    library.save();
    notify('Character profile saved.', 'success');
}

export async function reviewProfile(library, card) {
    const profile = library.data.profiles?.[card.avatar];
    if (!profile?.enabled) return null;
    const root = panel(`Apply profile for ${card.name}?`, 'These settings can affect other chats. A connection can also change the provider and model. NemoLore presets reset custom overrides.');
    facts(root, {
        Connection: profile.connection && (connections().find(p => p.id === profile.connection)?.name || 'Missing'),
        Preset: profile.preset && JSON.parse(profile.preset).join(' / '),
        Persona: profile.persona && (personas()[profile.persona] || 'Missing'),
        'Enable lorebooks': profile.books.join(', '),
        NemoLore: profile.lore, 'Prompt switches': profile.snapshot && `${profile.snapshot.rows.filter(r => r.enabled).length} on of ${profile.snapshot.rows.length}`,
    });
    if (profile.snapshot) {
        const details = el('details');
        details.append(el('summary', '', 'Review switches'), el('pre', 'nl-prose', profile.snapshot.rows.map(r => (r.enabled ? '+ ' : '− ') + r.identifier).join('\n')));
        root.append(details);
    }
    return await confirmPanel(root, 'Load and apply', 'Load character only') ? profile : null;
}

async function switchConnection(profile) {
    const select = document.getElementById('connection_profiles');
    const { eventSource, eventTypes } = getContext();
    const type = eventTypes?.CONNECTION_PROFILE_LOADED;
    if (!type || !Array.from(select?.options || []).some(o => o.value === profile.id)) throw new Error('Connection unavailable.');
    await new Promise((resolve, reject) => {
        function finish(error) {
            clearTimeout(timer);
            eventSource.removeListener(type, loaded);
            if (error) reject(error);
            else resolve();
        }
        function loaded(name) { finish(name === profile.name && select.value === profile.id ? null : new Error('Connection changed.')); }
        const timer = setTimeout(() => finish(new Error('Connection timed out.')), 20000);
        eventSource.on(type, loaded);
        select.value = profile.id;
        select.dispatchEvent(new Event('change', { bubbles: true }));
    });
}

export async function applyProfile(card, profile) {
    if (!profile) return;
    const chat = getContext().chatId;
    const assertCard = () => {
        if (current() !== card.avatar || getContext().chatId !== chat) throw new Error('Character or chat changed.');
    };
    const { connection, preset, persona, books, lore, snapshot } = profile;
    const conn = connection && connections().find(p => p.id === connection);
    const world = document.getElementById('world_info');
    const options = () => books.map(name => Array.from(world?.options || []).find(o => o.text === name));
    try {
        assertCard();
        if (connection && !conn || persona && !Object.hasOwn(personas(), persona) || options().some(o => !o)
            || lore && !globalThis.NemoLore?.settingsController?.selectPreset) throw new Error('A configured item is unavailable. Check the profile.');
        if (conn) await switchConnection(conn);
        assertCard();
        if (preset) {
            const [api, name] = JSON.parse(preset);
            const ctx = getContext();
            const found = Array.from(presetSelect(api)?.options || []).filter(o => !o.disabled && o.text === name);
            if (found.length !== 1 || (ctx.mainApi === 'koboldhorde' ? 'kobold' : ctx.mainApi) !== api) throw new Error('Check the connection and preset name.');
            await ctx.getPresetManager(api).selectPreset(found[0].value);
            assertCard();
            if (presetSelect(api)?.selectedOptions[0]?.text !== name) throw new Error('Preset was not applied.');
        }
        if (snapshot) {
            const active = capture();
            const available = new Set(active.rows.map(r => r.identifier));
            if (active.name !== snapshot.name || snapshot.rows.some(r => !available.has(r.identifier))) throw new Error('Snapshot no longer matches this preset.');
            await globalThis.NemoPromptRendering.applyChanges(snapshot.rows, { interactive: false });
            assertCard();
        }
        if (persona) {
            const { autoSelectPersona } = await import('../../../../../personas.js');
            assertCard();
            if (!await autoSelectPersona(personas()[persona], { personaKey: persona })) throw new Error('Persona unavailable.');
            assertCard();
        }
        if (books.length) {
            for (const opt of options()) opt.selected = true;
            world.dispatchEvent(new Event('change', { bubbles: true }));
        }
        if (lore) globalThis.NemoLore.settingsController.selectPreset(lore);
        notify('Character profile applied.', 'success');
    } catch (error) {
        notify(`Profile stopped. ${error.message} Earlier steps may still be active.`, 'error');
    }
}
