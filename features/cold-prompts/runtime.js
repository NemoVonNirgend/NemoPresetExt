import { callGenericPopup, POPUP_TYPE } from '../../../../../popup.js';
import logger from '../../core/logger.js';
import { createNemoMacroSetup } from './macro-setup.js';
import { ToggleJournal } from './toggle-journal.js';
import { accountsEnabled, currentUser } from '../../../../../user.js';
import { eventSource, event_types, getRequestHeaders } from '../../../../../../script.js';
import { getContext, extension_settings } from '../../../../../extensions.js';
import { promptManager } from '../../../../../openai.js';
import { NemoPresetManager } from '../prompts/prompt-manager.js';
import { syncPromptMetadata } from '../directives/prompt-directives.js';
import { PromptBodyStore } from './store.js';
import { createColdPromptRuntime } from './controller.js';
import { isCold, BODY_KEY } from './format.js';

// Keep the reload requirement for the page lifetime, including extension cleanup/reinit.
const macroSetup = createNemoMacroSetup({
    getContext, getCheckbox: () => document.getElementById('experimental_macro_engine'), notify,
});

let runtime = null, api = null, clickHandler = null, archiveOriginal = null, archiveWrapper = null;
let recipePreflight = null, combinedPreflight = null, extractOriginal = null, extractWrapper = null;
const pendingClicks = new WeakSet();
async function copyFailureReport(report) {
    const text = JSON.stringify(report, null, 2);
    try {
        await navigator.clipboard.writeText(text);
        globalThis.toastr?.success?.('Prompt diagnostic report copied.', 'Nemo Engine');
    } catch {
        const field = document.createElement('textarea');
        field.readOnly = true;
        field.className = 'text_pole';
        field.rows = 14;
        field.value = text;
        field.setAttribute('aria-label', 'Prompt diagnostic report');
        const panel = document.createElement('div');
        const label = document.createElement('p');
        label.textContent = 'Select and copy this prompt diagnostic report.';
        panel.append(label, field);
        void callGenericPopup(panel, POPUP_TYPE.DISPLAY, '', { wide: true });
        field.focus();
        field.select();
    }
}
function notify(message, level, report) {
    if (report) {
        console.error('[Nemo prompt assembly]', message, report);
        globalThis.toastr?.error?.(`${message} Tap to copy report.`, 'Nemo Engine', {
            timeOut: 15000, preventDuplicates: true, escapeHtml: true, onclick: () => copyFailureReport(report),
        });
        return;
    }
    console[level === 'error' ? 'error' : 'info']('[Nemo prompt storage]', message);
    globalThis.toastr?.[level]?.(message, 'Nemo Engine', { preventDuplicates: true, timeOut: 8000 });
}
function editorLoading(loading, label = '') {
    const prefix = promptManager?.configuration?.prefix ?? 'completion_';
    for (const suffix of ['save', 'reset']) {
        const button = document.getElementById(`${prefix}prompt_manager_popup_entry_form_${suffix}`);
        if (button) {
            button.disabled = loading;
            button.setAttribute('aria-disabled', String(loading));
            button.style.pointerEvents = loading ? 'none' : '';
        }
    }
    const field = document.getElementById(`${prefix}prompt_manager_popup_entry_form_prompt`);
    if (field) {
        field.disabled = loading;
        field.setAttribute('aria-busy', String(loading));
        if (loading) { field.value = ''; field.placeholder = label.startsWith('Load failed:') ? label : `Loading ${label}…`; }
    }
}
export function initializeColdPrompts() {
    if (runtime) return;
    runtime = createColdPromptRuntime({
        events: eventSource, types: event_types, getManager: () => promptManager, getContext, macroSetup,
        debug: entry => logger.debug('[Nemo prompt assembly]', entry),
        getVersion: () => getContext()?.getExtensionManifest?.('NemoPresetExt')?.version,
        journal: new ToggleJournal(), getUser: () => accountsEnabled ? currentUser?.handle : 'default-user',
        waitForToggles: () => globalThis.NemoPromptRendering?.whenSettled?.(),
        store: new PromptBodyStore({ headers: getRequestHeaders }), notify, editorLoading,
        autoStore: () => extension_settings.NemoPresetExt?.enableColdPromptStorage !== false,
        sourceChanged(prompt) {
            const index = syncPromptMetadata();
            index.records.delete(prompt); // Release the previous full-body revision immediately.
        },
    });
    const owner = runtime;
    // Native toggles are replayed only after loading. Directive validation still
    // runs on the replay, including exclusivity and auto-enabled dependencies.
    clickHandler = event => {
        const button = event.target.closest?.('.prompt-manager-toggle-action');
        const row = button?.closest('[data-pm-identifier]');
        if (!row || !runtime) return;
        const prompt = promptManager.getPromptById(row.dataset.pmIdentifier);
        if (prompt && owner.isGhostPreset() && globalThis.NemoPromptRendering?.togglePrompt) {
            event.preventDefault(); event.stopImmediatePropagation();
            void globalThis.NemoPromptRendering.togglePrompt(prompt.identifier).catch(error => notify(error.message, 'error'));
            return;
        }
        if (!prompt || !isCold(prompt)) return;
        event.preventDefault(); event.stopImmediatePropagation();
        if (pendingClicks.has(button)) return;
        pendingClicks.add(button);
        const array = promptManager.serviceSettings.prompts;
        void owner.withBody(prompt, () => {
            if (runtime === owner && button.isConnected && promptManager.serviceSettings.prompts === array) button.click();
        }).catch(error => notify(error.message, 'error')).finally(() => pendingClicks.delete(button));
    };
    document.addEventListener('click', clickHandler, true);
    // The archive's Save Prompt action reads a source synchronously. Hydrate before
    // opening that dialog; leave its normal copy/save behavior unchanged.
    archiveOriginal = NemoPresetManager.showSavePromptDialog;
    if (typeof archiveOriginal === 'function') {
        const original = archiveOriginal;
        archiveWrapper = function (...args) {
            const id = this.selectedPromptItem?.dataset?.pmIdentifier;
            const prompt = promptManager?.getPromptById(id);
            if (!prompt?.[BODY_KEY]) return original.apply(this, args);
            const item = this.selectedPromptItem;
            return owner.withBody(prompt, () => {
                if (runtime === owner && this.selectedPromptItem === item) return original.apply(this, args);
            }).catch(error => notify(error.message, 'error'));
        };
        NemoPresetManager.showSavePromptDialog = archiveWrapper;
    }
    extractOriginal = NemoPresetManager.extractPromptData;
    if (typeof extractOriginal === 'function') {
        const original = extractOriginal;
        extractWrapper = function (element, ...args) {
            const p = promptManager?.getPromptById(element?.dataset?.pmIdentifier);
            if (p && isCold(p)) {
                const error = new Error('Load this stored prompt before copying it. Use Edit or Save Prompt.');
                notify(error.message, 'error'); throw error;
            }
            return original.call(this, element, ...args);
        };
        NemoPresetManager.extractPromptData = extractWrapper;
    }
    api = Object.freeze({ stage: '3/5', getMacroEngineStatus: macroSetup.getStatus, isGhostPreset: owner.isGhostPreset, isCold, saveToggles: owner.saveToggles, readSwitches: (data, name) => owner.restoreToggles(data, name, true, promptManager?.serviceSettings), getStats: owner.getStats, getLastFailure: owner.getLastFailure, readBody: owner.readBody, readBodies: owner.readBodies, ready: owner.ready, withBody: owner.withBody });
    globalThis.NemoColdPrompts = api;
    recipePreflight = globalThis.nemoRecipeRuntimePreflight;
    const previous = recipePreflight;
    combinedPreflight = async (...args) => {
        if (await owner.preflight(...args)) await previous?.(...args);
    };
    globalThis.nemoRecipeRuntimePreflight = combinedPreflight;
}
export function cleanupColdPrompts() {
    if (!runtime) return;
    document.removeEventListener('click', clickHandler, true);
    if (NemoPresetManager.showSavePromptDialog === archiveWrapper) NemoPresetManager.showSavePromptDialog = archiveOriginal;
    if (NemoPresetManager.extractPromptData === extractWrapper) NemoPresetManager.extractPromptData = extractOriginal;
    extractOriginal = null; extractWrapper = null;
    runtime.dispose();
    if (globalThis.NemoColdPrompts === api) delete globalThis.NemoColdPrompts;
    if (globalThis.nemoRecipeRuntimePreflight === combinedPreflight) {
        if (recipePreflight) globalThis.nemoRecipeRuntimePreflight = recipePreflight;
        else delete globalThis.nemoRecipeRuntimePreflight;
    }
    recipePreflight = null; combinedPreflight = null;
    runtime = null; api = null; clickHandler = null; archiveOriginal = null; archiveWrapper = null;
}
