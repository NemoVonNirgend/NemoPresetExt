import assert from 'node:assert/strict';
import test from 'node:test';
import { applyProviderModelCompatibility } from '../features/provider-models/controller.js';

test('new native OpenAI models keep the prompt and use the current output budget field', () => {
    const messages = [{ role: 'system', content: 'Stick to the preset.' }, { role: 'user', content: 'Hello.' }];
    for (const model of ['gpt-6.3-astra', 'gpt-6.2-astra', 'gpt-6.2-sol', 'gpt-6.1-sol']) {
        const request = {
            chat_completion_source: 'openai', model, messages,
            max_tokens: 4096, reasoning_effort: 'none', temperature: 0.7,
            top_p: 0.95, logprobs: 5, stop: ['END'], tools: [{ type: 'function' }], tool_choice: 'auto',
        };
        applyProviderModelCompatibility(request);
        assert.deepEqual(request, {
            chat_completion_source: 'openai', model, messages,
            max_completion_tokens: 4096, reasoning_effort: 'low',
        });
        assert.strictEqual(request.messages, messages);
    }
});

test('native Luna can use sampling and tools with none effort and retains a native completion budget', () => {
    const request = {
        chat_completion_source: 'openai', model: 'gpt-6-luna',
        max_completion_tokens: 444, reasoning_effort: 'none', top_p: 0.9,
        tools: [{ type: 'function' }], tool_choice: 'auto',
    };
    const expected = structuredClone(request);
    applyProviderModelCompatibility(request);
    assert.deepEqual(request, expected);
});

test('Fable and Opus keep tools available without forcing a call', () => {
    for (const model of ['claude-fable-5-2', 'claude-opus-5-5']) {
        const request = { chat_completion_source: 'claude', model, temperature: 0.8, tools: [{}], tool_choice: 'required' };
        applyProviderModelCompatibility(request);
        assert.deepEqual(request, { chat_completion_source: 'claude', model, tools: [{}], tool_choice: 'auto' });
    }
});

test('Haiku prefill and Helium continuations retain their content in the final user turn', () => {
    const messages = [{ role: 'assistant', content: 'Opening line.' }];
    const haiku = { chat_completion_source: 'claude', model: 'claude-haiku-5-5', messages, assistant_prefill: 'Keep going.' };
    applyProviderModelCompatibility(haiku);
    assert.deepEqual(haiku.messages, [...messages, { role: 'user', content: 'Keep going.' }]);
    assert.ok(!('assistant_prefill' in haiku));
    for (const source of ['makersuite', 'vertexai']) {
        const request = { chat_completion_source: source, model: 'gemini-helium', messages };
        applyProviderModelCompatibility(request);
        assert.deepEqual(request.messages, [{ role: 'user', content: 'Opening line.' }]);
        assert.equal(messages[0].role, 'assistant');
    }
});

test('MiniMax request compatibility uses the provider sampling defaults', () => {
    const request = { chat_completion_source: 'minimax', model: 'MiniMax-M4-Highspeed', temperature: 0.3, top_p: 0.5, max_tokens: 4096 };
    applyProviderModelCompatibility(request);
    assert.deepEqual(request, { chat_completion_source: 'minimax', model: 'MiniMax-M4-Highspeed', max_tokens: 4096 });
});

test('existing models and third-party endpoints retain their request settings', () => {
    for (const [source, model] of [
        ['openai', 'gpt-6-astra'], ['custom', 'gpt-6.3-astra'], ['openrouter', 'openai/gpt-6.2-sol'],
        ['claude', 'claude-opus-5'], ['minimax', 'MiniMax-M2.7'],
    ]) {
        const request = { chat_completion_source: source, model, temperature: 0.7, top_p: 0.8, max_tokens: 512 };
        const expected = structuredClone(request);
        applyProviderModelCompatibility(request);
        assert.deepEqual(request, expected);
    }
});
