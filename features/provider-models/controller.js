import { forceFinalUserRole } from '../final-user-role/controller.js';
import { createModelPicker } from '../model-picker/controller.js';

const OPENAI_MODELS = [
    'gpt-6.3-astra',
    'gpt-6.2-sol',
    'gpt-6.2-astra',
    'gpt-6.1-sol',
    'gpt-6.1-terra',
    'gpt-6-sol',
    'gpt-6-luna',
];
const CLAUDE_MODELS = [
    'claude-fable-5-2',
    'claude-opus-5-5',
    'claude-sonnet-5-5',
    'claude-haiku-5-5',
];
const MINIMAX_MODELS = [
    'MiniMax-M4',
    'MiniMax-M4-Highspeed',
    'MiniMax-M3.1-Flash',
    'MiniMax-M3',
];
const COHERE_MODELS = [
    'command-a-plus-05-2026',
    'command-a-reasoning-08-2025',
];
const PROVIDERS = [
    { selector: '#model_openai_select', setting: 'openai_model', modelIds: OPENAI_MODELS },
    { selector: '#model_claude_select', setting: 'claude_model', modelIds: CLAUDE_MODELS },
    { selector: '#model_minimax_select', setting: 'minimax_model', modelIds: MINIMAX_MODELS },
    { selector: '#model_cohere_select', setting: 'cohere_model', modelIds: COHERE_MODELS },
];

export function createProviderModelsPicker(options) {
    return createModelPicker(options, PROVIDERS);
}

const ALWAYS_REASONING = new Set(['gpt-6.3-astra', 'gpt-6.2-astra', 'gpt-6.2-sol', 'gpt-6.1-sol']);
const TOOLS_WITHOUT_REASONING = new Set(['gpt-6-sol', 'gpt-6-luna']);

export function applyProviderModelCompatibility(request) {
    const source = request?.chat_completion_source;
    const model = request?.model;
    if (source === 'openai' && OPENAI_MODELS.includes(model)) {
        request.max_completion_tokens ??= request.max_tokens;
        delete request.max_tokens;

        // Older stock builds send settings that these models reject. With
        // Auto, each model defaults to a reasoning effort above none.
        if (ALWAYS_REASONING.has(model) && ['none', 'minimal'].includes(request.reasoning_effort)) {
            request.reasoning_effort = 'low';
        }
        if (request.reasoning_effort !== 'none') {
            for (const key of ['temperature', 'top_p', 'logprobs', 'top_logprobs']) delete request[key];
        }
        for (const key of ['stop', 'frequency_penalty', 'presence_penalty', 'logit_bias']) delete request[key];

        // Most GPT-6 models expose function calling only through Responses.
        if (!TOOLS_WITHOUT_REASONING.has(model) || request.reasoning_effort !== 'none') {
            delete request.tools;
            delete request.tool_choice;
        }
    }

    if (source === 'minimax' && MINIMAX_MODELS.includes(model)) {
        delete request.temperature;
        delete request.top_p;
    }

    if (source === 'claude' && CLAUDE_MODELS.includes(model)) {
        for (const key of ['temperature', 'top_p', 'top_k']) delete request[key];
        if ((model === 'claude-fable-5-2' || model === 'claude-opus-5-5')
            && Array.isArray(request.tools) && (request.tool_choice === 'required' || request.tool_choice?.function)) {
            request.tool_choice = 'auto';
        }
        if (model === 'claude-haiku-5-5' && (request.assistant_prefill || request.messages?.at(-1)?.role === 'assistant')) {
            forceFinalUserRole(request);
        }
    }

    if ((source === 'makersuite' || source === 'vertexai') && model === 'gemini-helium'
        && request.messages?.at(-1)?.role === 'assistant') {
        forceFinalUserRole(request);
    }
}
