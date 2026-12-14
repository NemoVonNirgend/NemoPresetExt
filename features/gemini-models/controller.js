import { createModelPicker } from '../model-picker/controller.js';

export const GEMINI_MODELS = Object.freeze([
    'gemini-4-carbon',
    'gemini-4-argon',
    'gemini-4-hydrogen',
    'gemini-4-neon',
    'gemini-3.8-flash',
]);

const PROVIDERS = Object.freeze([
    { selector: '#model_google_select', setting: 'google_model' },
    { selector: '#model_vertexai_select', setting: 'vertexai_model' },
]);

export function createGeminiModelsRuntime(options) {
    return createModelPicker(options, PROVIDERS, GEMINI_MODELS);
}
