// Metadata helpers. List queries never hydrate prompt bodies or shallow cards.
export const estimate = value => Math.ceil((value?.length || 0) / 4);
export const split = value => String(value || '').split(',').map(v => v.trim()).filter(Boolean);
const timestamp = value => Number.isFinite(Number(value)) ? Number(value) : Date.parse(value) || 0;
const lower = value => String(value ?? '').toLowerCase();
const contains = (value, query) => lower(value).includes(lower(query));
export const home = { id: 'root', name: 'Home' };

export function trail(folders, id) {
    const path = [], visited = new Set();
    while (id && id !== 'root' && !visited.has(id) && Object.hasOwn(folders, id)) {
        visited.add(id);
        path.push(folders[id]);
        id = folders[id].parentId;
    }
    return [home, ...path.reverse()];
}

export function characterInfo(card, tags = []) {
    const data = card.data || card;
    const greetings = [data.first_mes, ...(data.alternate_greetings || [])].filter(Boolean);
    const parts = {
        Description: estimate(data.description), Personality: estimate(data.personality),
        Scenario: estimate(data.scenario), Examples: estimate(data.mes_example),
        Greeting: estimate(data.first_mes), Instructions: estimate(data.system_prompt) + estimate(data.post_history_instructions),
    };
    return {
        name: card.name, creator: data.creator, parts, shallow: Boolean(card.shallow),
        tokens: card.shallow ? null : Object.values(parts).reduce((a, b) => a + b, 0),
        tags: [...new Set([...tags, ...[card.tags, data.tags].flatMap(list => Array.isArray(list) ? list : [])])],
        greetings: greetings.length, embedded: Boolean(data.character_book),
        world: data.extensions?.world, excerpt: data.description?.slice(0, 160),
        last: timestamp(card.date_last_chat),
        chats: card.chat_size, created: timestamp(card.date_added) || timestamp(card.create_date),
        modified: timestamp(card.date_modified),
    };
}

export function matches(info, filter, starred, pinned, now = Date.now()) {
    if (filter.query && ![info.name, info.creator, ...(info.tags || [])].some(v => contains(v, filter.query))) return false;
    if (filter.starred && !starred || filter.pinned && !pinned) return false;
    if (filter.creator && !contains(info.creator, filter.creator)) return false;
    const tags = new Set(info.tags?.map(lower));
    if (split(filter.include).some(tag => !tags.has(lower(tag))) || split(filter.exclude).some(tag => tags.has(lower(tag)))) return false;
    if (filter.min || filter.max) {
        if (info.tokens == null || info.tokens < Number(filter.min || 0) || (filter.max && info.tokens > Number(filter.max))) return false;
    }
    if (filter.greetings && (info.shallow || Boolean(info.greetings) !== (filter.greetings === 'yes'))) return false;
    if (filter.embedded && (info.shallow || info.embedded !== (filter.embedded === 'yes'))) return false;
    if (filter.unplayed && (info.last || info.chats == null || Number(info.chats) > 0)) return false;
    if (filter.days && !(info.created >= now - Number(filter.days) * 86400000)) return false;
    if (filter.edited && !(info.modified >= now - Number(filter.edited) * 86400000)) return false;
    return true;
}

export function orderFor(preset, profile = 100001) {
    const profiles = preset.prompt_order || [];
    return (profiles.find(p => String(p.character_id) === String(profile)) || profiles[0])?.order
        || (preset.prompts || []).map(p => ({ identifier: p.identifier, enabled: p.enabled !== false }));
}

export function summarize(preset, profile) {
    const prompts = preset.prompts || [];
    const active = new Set(orderFor(preset, profile).filter(e => e.enabled).map(e => e.identifier));
    let enabled = 0, tokens = 0;
    const sections = [];
    for (const p of prompts) {
        if (active.has(p.identifier)) {
            enabled++;
            tokens += Math.ceil((p.nemoPromptBody?.characters ?? p.content?.length ?? 0) / 4);
        }
        if (/^(?:={3,}|<[^>]+>|[━─—–-]{2,})/.test(p.name?.trim()) || p.identifier?.startsWith('nemo-section-')) sections.push(p.name);
    }
    const ext = preset.extensions || {};
    const engine = prompts.some(p => p.identifier === 'nemo-runtime-state-resolver' || p.identifier === 'nemo-init-reset');
    return { tokens, enabled, total: prompts.length, sections, engine,
        regex: ext.regex_scripts || [], version: ext.nemoEngineVersion ?? preset.nemo_version,
        runtime: [ext.nemoRecipeRuntime && 'Recipes', ext.nemoVexRuntime && 'Vex',
            (ext.nemoGhostCatalog || prompts.some(p => p.nemoPromptBody)) && 'Stored prompts'].filter(Boolean) };
}

function savedModel(preset, provider) {
    // Chat Completion presets retain inactive providers' models alongside the selected one.
    if (!provider) return preset.model ?? preset.openai_model ?? preset.custom_model ?? preset.claude_model;
    const field = provider === 'makersuite' ? 'google_model' : `${provider}_model`;
    const model = preset[field] ?? preset.model;
    // OpenRouter can delegate model selection to the user's website settings.
    return provider === 'openrouter' && model === 'OR_Website' ? null : model;
}

export function metrics(preset, profile) {
    const summary = summarize(preset, profile);
    const provider = preset.chat_completion_source ?? preset.source ?? preset.api;
    return {
        Provider: provider,
        Model: savedModel(preset, provider),
        Context: preset.openai_max_context ?? preset.max_context ?? preset.max_context_length ?? preset.max_length,
        Response: preset.openai_max_tokens ?? preset.max_tokens ?? preset.genamt,
        Temperature: preset.temperature ?? preset.temp, 'Top P': preset.top_p, 'Top K': preset.top_k,
        'Min P': preset.min_p, 'Typical P': preset.typical_p ?? preset.typical,
        'Frequency penalty': preset.frequency_penalty ?? preset.freq_pen,
        'Presence penalty': preset.presence_penalty ?? preset.pres_pen,
        'Repetition penalty': preset.rep_pen ?? preset.repetition_penalty,
        'Active prompts': summary.enabled, 'Total prompts': summary.total, 'Est. active tokens': summary.tokens,
        'Regex scripts': summary.regex.length,
    };
}

const byId = preset => new Map((preset.prompts || []).map(p => [p.identifier, p]));
export function comparePrompts(left, right, profile) {
    const a = byId(left), b = byId(right);
    const positions = data => new Map(orderFor(data, profile).map((e, i) => [e.identifier, { ...e, position: i + 1 }]));
    const first = positions(left), second = positions(right);
    const changes = [];
    for (const id of new Set([...a.keys(), ...b.keys()])) {
        const x = a.get(id), y = b.get(id), before = first.get(id), after = second.get(id);
        const reasons = [];
        if (!x || !y) reasons.push(x ? 'Removed' : 'Added');
        else {
            if (JSON.stringify(x) !== JSON.stringify(y)) reasons.push('Edited');
            if (before?.enabled !== after?.enabled) reasons.push(after?.enabled ? 'Enabled' : 'Disabled');
            if (before?.position !== after?.position) reasons.push(`${before?.position ?? '—'} → ${after?.position ?? '—'}`);
        }
        if (reasons.length) changes.push({ id, x, y, reasons });
    }
    return changes;
}

// Replacing a single body preserves the current order and switches. A missing
// row returns disabled to the profiles where it originally appeared.
export function restorePrompt(current, old, id) {
    const sources = old.prompts?.filter(p => p.identifier === id);
    if (sources?.length !== 1 || !Array.isArray(current.prompts)) throw new Error('No unique source prompt.');
    const target = structuredClone(current);
    const index = target.prompts.findIndex(p => p.identifier === id);
    if (index >= 0) target.prompts[index] = structuredClone(sources[0]);
    else {
        target.prompts.push(structuredClone(sources[0]));
        for (const profile of target.prompt_order || []) {
            const order = old.prompt_order?.find(p => p.character_id === profile.character_id)?.order;
            const at = order?.findIndex(p => p.identifier === id);
            if (at >= 0 && !profile.order.some(p => p.identifier === id)) {
                profile.order.splice(at, 0, { ...order[at], enabled: false });
            }
        }
    }
    return target;
}
