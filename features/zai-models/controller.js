import { createModelPicker } from '../model-picker/controller.js';

const models = ['glm-5.4', 'glm-5.3', 'glm-5.3-flash', 'glm-5.3-flashx'];
const providers = [{ selector: '#model_zai_select', setting: 'zai_model', modelIds: models }];

export function createZaiPicker(options) {
    return createModelPicker(options, providers);
}

// These models require thinking. Only the Custom backend forwards arbitrary
// request parameters, and ST normalizes Maximum to High before this event.
export function applyZaiThinking(request, effort, yaml) {
    if (!models.includes(request?.model)) return;
    if (request.chat_completion_source === 'zai') {
        request.include_reasoning = true;
        return;
    }
    if (request.chat_completion_source !== 'custom'
        || !/^https:\/\/api\.z\.ai\/api\/(?:coding\/)?paas\/v4\/?$/.test(request.custom_url)) return;

    const level = new Map([
        ['min', 'low'], ['low', 'low'], ['medium', 'high'], ['high', 'high'], ['max', 'max'],
    ]).get(effort);
    // Respect explicit Additional Parameters on Auto. Leave malformed YAML
    // to SillyTavern's normal error handling.
    try {
        const parsed = request.custom_include_body?.trim() ? yaml.parse(request.custom_include_body) : {};
        // ST also accepts a sequence of mappings, with later keys winning.
        const body = Array.isArray(parsed)
            ? Object.assign(Object.create(null), ...parsed.filter(item => item && typeof item === 'object' && !Array.isArray(item)))
            : parsed;
        if (!body || typeof body !== 'object') return;
        if (level) body.reasoning_effort = level;
        body.thinking = { ...body.thinking, type: 'enabled' };
        request.custom_include_body = JSON.stringify(body);
    } catch {
        return;
    }
}
