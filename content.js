import { initializeRecipeRuntime, cleanupRecipeRuntime } from './features/recipe-runtime/runtime.js';
import { initializePromptPerformance, cleanupPromptPerformance } from './features/prompt-performance/runtime.js';
import { initializeColdPrompts, cleanupColdPrompts } from './features/cold-prompts/runtime.js';
import { initializeVexRuntime, cleanupVexRuntime } from './features/vex-runtime/runtime.js';
import { initializePromptRendering, cleanupPromptRendering } from './features/prompt-rendering/runtime.js';
import { extension_settings } from '../../../extensions.js';
import { ensureSettingsNamespace, isFeatureEnabled, waitForElement, NEMO_EXTENSION_NAME } from './core/utils.js';
import logger from './core/logger.js';
import { initializeDirectiveCache, clearDirectiveCache } from './core/directive-cache.js';
import { NemoSettingsUI } from './ui/settings-ui.js';
import { getCustomDividerPatterns, validateDividerPatterns } from './core/divider-patterns.js';
import { cleanupDirectiveUI, initDirectiveUI } from './features/directives/directive-ui.js';
import {
    cleanupMessageTriggerHooks,
    cleanupPromptDirectiveHooks,
    initMessageTriggerHooks,
    initPromptDirectiveHooks,
} from './features/directives/prompt-directive-hooks.js';
import { cleanupDirectiveAutocomplete, initDirectiveAutocomplete } from './features/directives/directive-autocomplete-ui.js';
import { cleanupNemoEngineInstaller, initNemoEngineInstaller } from './features/preset-installer/runtime.js';
import { cleanupPromptTools, initializePromptTools } from './features/prompt-tools/runtime.js';
import { initializeLorebookSpacing, cleanupLorebookSpacing } from './features/lorebook-spacing/runtime.js';
import { initializeFinalUserRole, cleanupFinalUserRole } from './features/final-user-role/runtime.js';
import { initializeReSwipe, cleanupReSwipe } from './features/reswipe/runtime.js';
import { buildPresetIndex } from './features/preset-index/discovery.js';
import { initializeProviderModels, cleanupProviderModels } from './features/provider-models/runtime.js';
import { initializeZaiModels, cleanupZaiModels } from './features/zai-models/runtime.js';
import { initializeGeminiModels, cleanupGeminiModels } from './features/gemini-models/runtime.js';
import { initializeResponseTokens, cleanupResponseTokens } from './features/response-tokens/runtime.js';
import { initializeChatHistoryScrolling, cleanupChatHistoryScrolling } from './features/chat-history/runtime.js';
import { initializeNemoStart, cleanupNemoStart } from './features/nemo-start/runtime.js';

let initialized = false;
let cleanupInProgress = false;
const cleanupCallbacks = [];

const CAPABILITIES = Object.freeze({
    promptTools: true,
    promptUiModes: Object.freeze(['classic', 'modern', 'classicPlus']),
    directives: true,
    customDividers: true,
    nemoEngineInstaller: true,
    hub: true,
    finalUserRole: true,
    reSwipe: true,
});

function featureEnabled(key) {
    return isFeatureEnabled(extension_settings[NEMO_EXTENSION_NAME], key);
}

function getDividerPatterns() {
    return getCustomDividerPatterns();
}

function publishPublicApi() {
    const api = Object.freeze({
        capabilities: CAPABILITIES,
        cleanup: cleanupExtension,
        getDividerPatterns,
        refreshDividerPatterns: validateDividerPatterns,
        getPromptTools: () => window.NemoPromptTools ?? null,
        inspectPreset: buildPresetIndex,
    });
    window.NemoPresetExt = api;
    window.NemoPresetExtCleanup = cleanupExtension;
    window.dispatchEvent(new CustomEvent('nemo:preset-ext-capabilities', {
        detail: CAPABILITIES,
    }));
    return api;
}

export async function cleanupExtension() {
    if (cleanupInProgress || (!initialized && cleanupCallbacks.length === 0)) return;
    cleanupInProgress = true;
    try {
        for (const cleanup of cleanupCallbacks.splice(0).reverse()) {
            try {
                await cleanup();
            } catch (error) {
                logger.error('Core cleanup callback failed', error);
            }
        }
        await cleanupPromptRendering();
        cleanupReSwipe();
        cleanupColdPrompts();
        cleanupVexRuntime();
        cleanupPromptPerformance();
        cleanupRecipeRuntime();
        cleanupPromptTools();
        cleanupLorebookSpacing();
        cleanupFinalUserRole();
        cleanupProviderModels();
        cleanupGeminiModels();
        cleanupZaiModels();
        cleanupResponseTokens();
        cleanupChatHistoryScrolling();
        cleanupNemoStart();
        cleanupDirectiveAutocomplete();
        cleanupMessageTriggerHooks();
        cleanupPromptDirectiveHooks();
        cleanupDirectiveUI();
        cleanupNemoEngineInstaller();
        clearDirectiveCache();
        NemoSettingsUI.destroy();
    } finally {
        if (window.NemoPresetExt?.capabilities === CAPABILITIES) delete window.NemoPresetExt;
        if (window.NemoPresetExtCleanup === cleanupExtension) delete window.NemoPresetExtCleanup;
        initialized = false;
        cleanupInProgress = false;
    }
}

export async function initializeExtension() {
    if (initialized) return;
    initialized = true;
    cleanupCallbacks.length = 0;

    try {
        ensureSettingsNamespace();
        initializeResponseTokens();
        initializeChatHistoryScrolling();
        initializeNemoStart();
        initializeGeminiModels();
        initializeProviderModels();
        initializeZaiModels();
        validateDividerPatterns();
        initializeLorebookSpacing();
        initializeRecipeRuntime();
        initializePromptPerformance();
        initializeVexRuntime();
        initializeColdPrompts();
        initializeReSwipe();
        initializePromptRendering();
        await NemoSettingsUI.initialize();

        await initializePromptTools();

        if (featureEnabled('enableDirectives')) {
            initDirectiveUI();
            initPromptDirectiveHooks();
            initMessageTriggerHooks();
            if (featureEnabled('enableDirectiveAutocomplete')) initDirectiveAutocomplete();
            const cacheTimer = setTimeout(initializeDirectiveCache, 1000);
            cleanupCallbacks.push(() => clearTimeout(cacheTimer));
        }

        if (featureEnabled('enableNemoEngineInstaller')) initNemoEngineInstaller();

        initializeFinalUserRole();
        publishPublicApi();
        logger.info('Initialized prompt workstation, directives, dividers, hub, and NemoEngine installer');
    } catch (error) {
        logger.error('Core initialization failed', error);
        await cleanupExtension();
    }
}

publishPublicApi();

if (document.querySelector('#left-nav-panel')) {
    void initializeExtension();
} else {
    waitForElement('#left-nav-panel', () => void initializeExtension(), 10000);
}
