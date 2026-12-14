import { yaml } from '../../../../../../lib.js';
import { eventSource, event_types, settings as savedSettings, saveSettingsDebounced } from '../../../../../../script.js';
import { extension_settings } from '../../../../../extensions.js';
import { oai_settings } from '../../../../../openai.js';
import { NEMO_EXTENSION_NAME } from '../../core/utils.js';
import { createZaiPicker, applyZaiThinking } from './controller.js';

let runtime = null;
const onRequest = request => applyZaiThinking(request, oai_settings.reasoning_effort, yaml);

export function initializeZaiModels() {
    if (runtime) return;
    runtime = createZaiPicker({
        document,
        getSettings: () => oai_settings,
        getStartupSettings: () => savedSettings?.oai_settings ?? savedSettings,
        getModelMemory: () => extension_settings[NEMO_EXTENSION_NAME]?.zaiModels,
        saveModelMemory(models) {
            const settings = extension_settings[NEMO_EXTENSION_NAME] ||= {};
            settings.zaiModels = models;
            saveSettingsDebounced();
        },
        // Use the host's jQuery change path, including normal model persistence.
        notifyChange: select => $(select).trigger('change'),
        Observer: globalThis.MutationObserver,
        events: eventSource,
        types: event_types,
    });
    eventSource.on(event_types.CHAT_COMPLETION_SETTINGS_READY, onRequest);
}

export function cleanupZaiModels() {
    eventSource.removeListener(event_types.CHAT_COMPLETION_SETTINGS_READY, onRequest);
    runtime?.dispose();
    runtime = null;
}
