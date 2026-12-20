import { eventSource, event_types, settings as savedSettings, saveSettingsDebounced } from '../../../../../../script.js';
import { extension_settings } from '../../../../../extensions.js';
import { oai_settings } from '../../../../../openai.js';
import { NEMO_EXTENSION_NAME } from '../../core/utils.js';
import { applyProviderModelCompatibility, createProviderModelsPicker } from './controller.js';

let runtime = null;

export function initializeProviderModels() {
    if (runtime) return;
    runtime = createProviderModelsPicker({
        document,
        getSettings: () => oai_settings,
        getStartupSettings: () => savedSettings?.oai_settings ?? savedSettings,
        getModelMemory: () => extension_settings[NEMO_EXTENSION_NAME]?.providerModels,
        saveModelMemory(models) {
            const settings = extension_settings[NEMO_EXTENSION_NAME] ||= {};
            settings.providerModels = models;
            saveSettingsDebounced();
        },
        notifyChange: select => $(select).trigger('change'),
        Observer: globalThis.MutationObserver,
        events: eventSource,
        types: event_types,
    });
    eventSource.on(event_types.CHAT_COMPLETION_SETTINGS_READY, applyProviderModelCompatibility);
}

export function cleanupProviderModels() {
    eventSource.removeListener(event_types.CHAT_COMPLETION_SETTINGS_READY, applyProviderModelCompatibility);
    runtime?.dispose();
    runtime = null;
}
