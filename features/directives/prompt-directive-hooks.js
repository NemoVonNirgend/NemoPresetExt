import { saveToggleChanges } from '../prompt-rendering/state-actions.js';
import { metadataContent } from '../cold-prompts/format.js';
/**
 * Nemo Prompt Directive Hooks
 * Intercepts prompt toggle events to validate directives
 *
 * @module prompt-directive-hooks
 */

import logger from '../../core/logger.js';
import { validatePromptActivation, getAllPromptsWithState, parsePromptDirectives, evaluateMessageTriggers, getCurrentMessageCount } from './prompt-directives.js';
import { showConflictToast, showMessageTriggerToast } from './directive-ui.js';
import { promptManager } from '../../../../../openai.js';
import { eventSource, event_types } from '../../../../../../script.js';

// Track which prompts are currently being validated (prevents double popups)
const validatingPrompts = new Set();
const validationTimeouts = new Set();
const messageTriggerTimeouts = new Set();
let hooksInitialized = false;

function scheduleTrackedTimeout(callback, delay, registry) {
    const timeout = setTimeout(() => {
        registry.delete(timeout);
        callback();
    }, delay);
    registry.add(timeout);
    return timeout;
}

function clearTrackedTimeouts(registry) {
    registry.forEach(timeout => clearTimeout(timeout));
    registry.clear();
}

/**
 * Initialize directive validation hooks
 */
export function initPromptDirectiveHooks() {
    if (hooksInitialized) {
        logger.warn('Directive hooks already initialized, skipping');
        return cleanupPromptDirectiveHooks;
    }

    logger.info('Initializing prompt directive hooks');

    // Hook into prompt toggle clicks
    interceptPromptToggles();

    hooksInitialized = true;
    logger.info('Prompt directive hooks initialized');
    return cleanupPromptDirectiveHooks;
}

export function cleanupPromptDirectiveHooks() {
    document.removeEventListener('click', handlePromptToggleClick, true);
    clearTrackedTimeouts(validationTimeouts);
    validatingPrompts.clear();
    hooksInitialized = false;
}

/**
 * Intercept prompt toggle events
 */
function interceptPromptToggles() {
    // IMPORTANT: Remove any existing listener first to prevent duplicates
    document.removeEventListener('click', handlePromptToggleClick, true);

    // Use event delegation to catch all prompt toggle clicks
    document.addEventListener('click', handlePromptToggleClick, true);
    logger.info('Registered click event listener for directive validation');
}

/**
 * Handle click events on prompt toggles
 */
function handlePromptToggleClick(event) {
    // Check if it's actually a toggle action (not edit button, etc.)
    const toggleAction = event.target.closest('.prompt-manager-toggle-action');

    if (!toggleAction) {
        return; // Not a toggle action, ignore
    }

    // Find the parent prompt element
    const promptElement = toggleAction.closest('.completion_prompt_manager_prompt[data-pm-identifier]');

    if (!promptElement) {
        return;
    }

    const identifier = promptElement.getAttribute('data-pm-identifier');
    if (!identifier) {
        return;
    }

    // Check if this specific prompt is already being validated
    if (validatingPrompts.has(identifier)) {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
        return;
    }

    // Determine if we're enabling or disabling
    const isCurrentlyEnabled = !promptManager?.isPromptDisabledForActiveCharacter(identifier);

    // Only validate when enabling a prompt
    if (isCurrentlyEnabled) {
        return;
    }

    // Prevent the default toggle action - we'll handle it manually
    event.preventDefault();
    event.stopPropagation();

    // Mark this prompt as being validated
    validatingPrompts.add(identifier);

    // Share the same atomic dependency resolution as tray and snapshot toggles.
    const actions = globalThis.NemoPromptRendering;
    if (actions?.applyChanges) {
        event.stopImmediatePropagation();
        void actions.applyChanges([{ identifier, enabled: true }])
            .catch(error => {
                logger.error('Could not enable prompt:', error);
                globalThis.toastr?.error?.(error.message, 'Nemo prompt switch');
            })
            .finally(() => validatingPrompts.delete(identifier));
        return;
    }
    validateAndToggle(identifier);
}

/**
 * Validate prompt activation and show conflict UI if needed
 */
function validateAndToggle(promptId) {
    try {
        const allPrompts = getAllPromptsWithState();
        const issues = validatePromptActivation(promptId, allPrompts);

        if (issues.length === 0) {
            // No issues, proceed with toggle
            performToggle(promptId, true);
            // Remove from validating set after a short delay
            scheduleTrackedTimeout(() => {
                validatingPrompts.delete(promptId);
            }, 300, validationTimeouts);
            return;
        }

        // Check if we have errors or just warnings
        const hasErrors = issues.some(i => i.severity === 'error');

        if (!hasErrors) {
            // Just warnings, show toast but allow proceeding
            showConflictToast(issues, promptId, (proceed) => {
                if (proceed) {
                    performToggle(promptId, true);
                }
                // Remove from validating set
                validatingPrompts.delete(promptId);
            });
            return;
        }

        // Has errors, check if we can auto-resolve
        const canAutoResolve = checkAutoResolution(issues, allPrompts, promptId);

        if (canAutoResolve) {
            // Auto-resolve and enable
            performAutoResolution(issues, allPrompts, promptId);
            performToggle(promptId, true);
            // Remove from validating set
            scheduleTrackedTimeout(() => {
                validatingPrompts.delete(promptId);
            }, 300, validationTimeouts);
        } else {
            // Show conflict toast for manual resolution
            showConflictToast(issues, promptId, (proceed) => {
                if (proceed) {
                    performToggle(promptId, true);
                }
                // Remove from validating set
                validatingPrompts.delete(promptId);
            });
        }
    } catch (error) {
        logger.error('Error validating prompt activation:', error);
        // On error, allow the toggle to proceed
        performToggle(promptId, true);
        // Remove from validating set on error
        validatingPrompts.delete(promptId);
    }
}

/**
 * Check if issues can be auto-resolved
 */
function checkAutoResolution(issues, allPrompts, promptId) {
    const prompt = allPrompts.find(p => p.identifier === promptId);
    if (!metadataContent(prompt)) return false;

    const directives = parsePromptDirectives(metadataContent(prompt));

    // Can auto-resolve if:
    // 1. Has auto-disable directives that match exclusive conflicts
    // 2. Has auto-enable-dependencies and all required prompts exist

    let canResolve = true;

    for (const issue of issues) {
        if (issue.type === 'exclusive' || issue.type === 'category-limit' || issue.type === 'mutual-exclusive-group') {
            // Check if we have auto-disable for these prompts
            const conflictingIds = [];
            if (issue.conflictingPrompt) conflictingIds.push(issue.conflictingPrompt.identifier);
            if (issue.conflictingPrompts) conflictingIds.push(...issue.conflictingPrompts.map(p => p.identifier));

            const hasAutoDisable = conflictingIds.every(id => directives.autoDisable.includes(id));
            if (!hasAutoDisable) {
                canResolve = false;
                break;
            }
        }

        if (issue.type === 'missing-dependency') {
            if (!directives.autoEnableDependencies) {
                canResolve = false;
                break;
            }
            if (!issue.requiredPrompt) {
                canResolve = false;
                break;
            }
        }
    }

    return canResolve;
}

/**
 * Perform auto-resolution of conflicts
 */
function performAutoResolution(issues, allPrompts, promptId) {
    const prompt = allPrompts.find(p => p.identifier === promptId);
    if (!metadataContent(prompt)) return;

    const directives = parsePromptDirectives(metadataContent(prompt));

    for (const issue of issues) {
        if (issue.type === 'exclusive' || issue.type === 'category-limit' || issue.type === 'mutual-exclusive-group') {
            // Auto-disable conflicting prompts
            if (issue.conflictingPrompt) {
                performToggle(issue.conflictingPrompt.identifier, false);
                logger.info(`Auto-disabled conflicting prompt: ${issue.conflictingPrompt.name}`);
            }
            if (issue.conflictingPrompts) {
                for (const p of issue.conflictingPrompts) {
                    performToggle(p.identifier, false);
                    logger.info(`Auto-disabled conflicting prompt: ${p.name}`);
                }
            }
        }

        if (issue.type === 'missing-dependency' && directives.autoEnableDependencies) {
            // Auto-enable required prompts
            if (issue.requiredPrompt) {
                performToggle(issue.requiredPrompt.identifier, true);
                logger.info(`Auto-enabled required prompt: ${issue.requiredPrompt.name}`);
            }
        }
    }
}

/**
 * Perform the actual toggle operation
 */
function performToggle(identifier, enable) {
    if (!promptManager) {
        logger.warn('Prompt manager not available');
        return;
    }

    try {
        const prompt = promptManager.getPromptById(identifier);
        const activeCharacter = promptManager.activeCharacter;

        if (!prompt) {
            logger.warn(`Prompt not found: ${identifier}`);
            return;
        }

        // Get the prompt order entry
        const promptOrderEntry = promptManager.getPromptOrderEntry(activeCharacter, identifier);

        if (!promptOrderEntry) {
            logger.warn(`Prompt order entry not found: ${identifier}`);
            return;
        }

        // Set the enabled state
        promptOrderEntry.enabled = enable;

        // Clear token cache for this prompt
        if (promptManager.tokenHandler && promptManager.tokenHandler.getCounts) {
            const counts = promptManager.tokenHandler.getCounts();
            counts[identifier] = null;
        }

        // Re-render the prompt manager UI
        promptManager.render();

        // Save settings
        void saveToggleChanges(promptManager, [[identifier, enable]]).catch(error => logger.error('Error saving prompt state:', error));

        logger.debug(`Toggled prompt ${identifier} to ${enable ? 'enabled' : 'disabled'}`);
    } catch (error) {
        logger.error('Error performing toggle:', error);
    }
}

let lastCheck;
let checkQueue = Promise.resolve();
let revision = 0;
function invalidateTriggers() {
    revision++;
    lastCheck = null;
}
let messageTriggerHooksInitialized = false;

function scheduleMessageTriggerCheck(delay) {
    scheduleTrackedTimeout(checkMessageTriggers, delay, messageTriggerTimeouts);
}

function handleMessageSent() {
    scheduleMessageTriggerCheck(100);
}

function handleMessageReceived() {
    scheduleMessageTriggerCheck(100);
}

function handleChatChanged() {
    invalidateTriggers();
    scheduleMessageTriggerCheck(200);
}

function handleGenerationStarted() {
    return checkMessageTriggers();
}

/**
 * Initialize message-based trigger hooks
 * Listens for message events and evaluates triggers
 */
export function initMessageTriggerHooks() {
    if (messageTriggerHooksInitialized) {
        logger.warn('Message trigger hooks already initialized');
        return cleanupMessageTriggerHooks;
    }

    logger.info('Initializing message trigger hooks');

    // Listen for messages being sent/received
    eventSource.on(event_types.MESSAGE_SENT, handleMessageSent);

    eventSource.on(event_types.MESSAGE_RECEIVED, handleMessageReceived);

    // Also check on chat changed (new chat loaded)
    eventSource.on(event_types.CHAT_CHANGED, handleChatChanged);
    if (event_types.OAI_PRESET_CHANGED_AFTER) eventSource.on(event_types.OAI_PRESET_CHANGED_AFTER, handleChatChanged);

    // Check on generation started (for pre-generation triggers)
    eventSource.on(event_types.GENERATION_STARTED, handleGenerationStarted);

    messageTriggerHooksInitialized = true;
    logger.info('Message trigger hooks initialized');
    return cleanupMessageTriggerHooks;
}

export function cleanupMessageTriggerHooks() {
    eventSource.removeListener(event_types.MESSAGE_SENT, handleMessageSent);
    eventSource.removeListener(event_types.MESSAGE_RECEIVED, handleMessageReceived);
    eventSource.removeListener(event_types.CHAT_CHANGED, handleChatChanged);
    if (event_types.OAI_PRESET_CHANGED_AFTER) eventSource.removeListener(event_types.OAI_PRESET_CHANGED_AFTER, handleChatChanged);
    eventSource.removeListener(event_types.GENERATION_STARTED, handleGenerationStarted);
    clearTrackedTimeouts(messageTriggerTimeouts);
    invalidateTriggers();
    messageTriggerHooksInitialized = false;
}

/**
 * Check and apply message-based triggers
 */
export function checkMessageTriggers() {
    const token = revision;
    checkQueue = checkQueue.then(() => {
        if (token === revision) return runMessageTriggers(token);
    }).catch(error => logger.error('Error checking message triggers:', error));
    return checkQueue;
}

async function runMessageTriggers(token) {
    const count = getCurrentMessageCount();
    const preset = promptManager?.serviceSettings;
    const profile = promptManager?.activeCharacter?.id;
    const name = preset?.preset_settings_openai;
    const rows = getAllPromptsWithState();
    if (!rows.length) return;
    // Preserve manual overrides at the same count, but reevaluate edited rules.
    if (lastCheck?.count === count && lastCheck.preset === preset && lastCheck.profile === profile
        && lastCheck.name === name && lastCheck.rows.length === rows.length && rows.every((row, i) => {
            const old = lastCheck.rows[i];
            return row.identifier === old.identifier && row.name === old.name
                && row.ordered === old.ordered && row.content === old.content;
        })) return;

    lastCheck = null;
    const result = evaluateMessageTriggers(count, rows.filter(row => row.ordered !== false));
    const changes = [
        ...result.toDisable.map(identifier => ({ identifier, enabled: false })),
        ...result.toEnable.map(identifier => ({ identifier, enabled: true })),
    ];
    if (changes.length) {
        const actions = globalThis.NemoPromptRendering;
        if (!actions?.applyChanges) throw new Error('Prompt actions are unavailable.');
        const saved = await actions.applyChanges(changes, { interactive: false });
        if (token !== revision || saved.locked || saved.cancelled) return;
        if (saved.changed) showMessageTriggerToast(result.triggered, count);
    }
    lastCheck = { count, preset, profile, name, rows };
}

/**
 * Manually trigger a check (for UI buttons or testing)
 */
export function forceCheckMessageTriggers() {
    invalidateTriggers();
    return checkMessageTriggers();
}
