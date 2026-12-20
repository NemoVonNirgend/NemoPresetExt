/** Add missing options without taking ownership of native or CustomModels entries. */
export function createModelPicker({
    document, getSettings, notifyChange, Observer, events, types,
    getStartupSettings = getSettings, getModelMemory = () => ({}), saveModelMemory = () => {},
}, providers) {
    const bindings = new Map();
    const ownedOptions = new Set();
    const ownedGroups = new Set();
    const lastModels = new Map();
    const listeners = [];
    let disposed = false;
    let refreshing = false;

    const memory = getModelMemory();
    const startup = getStartupSettings();
    let persistedModels = {};
    for (const { selector, setting, modelIds } of providers) {
        if (modelIds.includes(memory?.[setting])) persistedModels[setting] = memory[setting];
        // The original settings snapshot predates native dropdown initialization.
        // A real non-empty saved choice takes precedence over an older backup.
        const model = startup?.[setting] || persistedModels[setting];
        if (typeof model === 'string' && model) lastModels.set(selector, model);
    }

    function persistModels() {
        const models = {};
        for (const { selector, setting, modelIds } of providers) {
            const model = lastModels.get(selector);
            if (modelIds.includes(model)) models[setting] = model;
        }
        if (providers.some(({ setting }) => models[setting] !== persistedModels[setting])) {
            saveModelMemory(models);
            persistedModels = models;
        }
    }

    function refresh(startupSettings) {
        if (disposed || refreshing) return;
        // Native change notifications emit model events synchronously. A repair
        // must finish all providers before those events can start another pass.
        refreshing = true;
        try {
            syncSelectors(getSettings(), startupSettings);
            persistModels();
        } finally {
            refreshing = false;
        }
    }

    function syncSelectors(settings, startupSettings) {
        for (const { selector, setting, modelIds, fallbackForDisabledOptions } of providers) {
            const select = document.querySelector(selector);
            const previousBinding = bindings.get(selector);
            if (previousBinding?.select !== select) {
                previousBinding?.observer?.disconnect();
                bindings.delete(selector);
            }
            if (!select) continue;

            const previousValue = select.value;
            const options = [...select.options];
            const isAvailable = option => !fallbackForDisabledOptions || option.matches(':enabled');
            const previousNativeOption = previousBinding?.selectedNativeOption;
            // SillyTavern can select its default when a Vertex auth mode switch
            // disables the selected native option. Retain it via our fallback.
            const disabledSelection = previousNativeOption && options.includes(previousNativeOption)
                && !isAvailable(previousNativeOption) ? previousNativeOption.value : null;
            const startupModel = startupSettings?.[setting];
            // On boot the host can substitute its default before this extension
            // loads. Recover the saved choice if its option was missing.
            const missingStartupModel = modelIds.includes(startupModel)
                && !options.some(option => option.value === startupModel && isAvailable(option));
            let group = [...select.children].find(child => ownedGroups.has(child));
            for (const model of modelIds) {
                const matches = options.filter(option => option.value === model);
                const external = matches.some(option => !ownedOptions.has(option) && isAvailable(option));
                const owned = matches.filter(option => ownedOptions.has(option));
                // A later native update or CustomModels load supersedes our option.
                if (external) {
                    for (const option of owned) {
                        option.remove();
                        ownedOptions.delete(option);
                    }
                } else if (owned.length === 0) {
                    if (!group) {
                        group = document.createElement('optgroup');
                        group.label = 'Nemo Models';
                        ownedGroups.add(group);
                        select.prepend(group);
                    }
                    const option = document.createElement('option');
                    option.value = model;
                    option.textContent = model;
                    ownedOptions.add(option);
                    group.append(option);
                }
            }
            if (group && group.children.length === 0) {
                group.remove();
                ownedGroups.delete(group);
            }

            const savedModel = settings?.[setting];
            // A list rebuild can .val(savedModel).trigger('change') before our
            // observer restores the options. The host may save an empty model.
            // Outside startup and auth mode changes, recover only a blank choice.
            const fallback = modelIds.includes(previousValue) ? previousValue : lastModels.get(selector);
            const restoreModel = missingStartupModel ? startupModel
                : disabledSelection ?? (modelIds.includes(savedModel) ? savedModel
                    : !savedModel && modelIds.includes(fallback) ? fallback : null);
            const value = restoreModel ?? previousValue;
            const selectedOption = fallbackForDisabledOptions ? select.selectedOptions[0] : null;
            if (select.value !== value || (selectedOption && !isAvailable(selectedOption))) select.value = value;
            // Remember native choices too, so switching away releases the old
            // managed model instead of resurrecting it on a later blank field.
            if (savedModel || value) lastModels.set(selector, restoreModel ?? (savedModel || value));
            if (restoreModel && (previousValue !== value || getSettings()?.[setting] !== value)) notifyChange(select);

            if (!bindings.has(selector)) {
                const observer = Observer ? new Observer(() => refresh()) : null;
                const observeOptions = { childList: true, subtree: true };
                if (fallbackForDisabledOptions) observeOptions.attributeFilter = ['disabled'];
                observer?.observe(select, observeOptions);
                bindings.set(selector, { select, observer });
            }
            if (fallbackForDisabledOptions) {
                const option = select.selectedOptions[0];
                bindings.get(selector).selectedNativeOption = modelIds.includes(option?.value)
                    && !ownedOptions.has(option) && isAvailable(option) ? option : null;
            }
        }
    }

    function listen(key, handler) {
        const type = types[key];
        if (!type) return;
        events.on(type, handler);
        listeners.push([type, handler]);
    }

    // SETTINGS_LOADED has no payload. Initial recovery uses the captured startup
    // snapshot and persistent backup; later events use the live native settings.
    for (const key of ['SETTINGS_LOADED', 'APP_READY', 'OAI_PRESET_CHANGED_BEFORE', 'OAI_PRESET_CHANGED_AFTER', 'CHATCOMPLETION_SOURCE_CHANGED', 'CHATCOMPLETION_MODEL_CHANGED', 'CONNECTION_PROFILE_LOADED']) {
        listen(key, () => refresh());
    }
    refresh(startup);

    return {
        dispose() {
            disposed = true;
            for (const { observer } of bindings.values()) observer?.disconnect();
            bindings.clear();
            lastModels.clear();
            for (const [type, handler] of listeners) events.removeListener(type, handler);
            listeners.length = 0;
            for (const option of ownedOptions) option.remove();
            ownedOptions.clear();
            for (const group of ownedGroups) if (group.children.length === 0) group.remove();
            ownedGroups.clear();
        },
    };
}
