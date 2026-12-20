import assert from 'node:assert/strict';
import test from 'node:test';
import { applyZaiThinking } from '../features/zai-models/controller.js';

const custom = {
    model: 'glm-5.4', chat_completion_source: 'custom', custom_url: 'https://api.z.ai/api/paas/v4',
    custom_include_body: '{"thinking":{"type":"disabled","clear_thinking":true},"foo":42,"reasoning_effort":"low"}',
};

test('native Z.ai requests always enable thinking for every managed model', () => {
    for (const model of ['glm-5.3', 'glm-5.4', 'glm-5.3-flash', 'glm-5.3-flashx']) {
        const request = { model, chat_completion_source: 'zai', include_reasoning: false };
        applyZaiThinking(request, 'max', JSON);
        assert.equal(request.include_reasoning, true);
    }
});

test('Custom Z.ai forwards supported effort values and preserves other parameters', () => {
    for (const custom_url of [custom.custom_url, 'https://api.z.ai/api/coding/paas/v4/']) {
        for (const [setting, expected] of Object.entries({ min: 'low', low: 'low', medium: 'high', high: 'high', max: 'max', auto: 'low' })) {
            const request = { ...custom, custom_url };
            applyZaiThinking(request, setting, JSON);
            assert.deepEqual(JSON.parse(request.custom_include_body), {
                thinking: { type: 'enabled', clear_thinking: true }, foo: 42, reasoning_effort: expected,
            });
        }
    }
});

test('other endpoints, models and malformed parameters remain unchanged', () => {
    for (const override of [{ model: 'glm-5.2' }, { chat_completion_source: 'openrouter' },
        { custom_url: 'https://api.z.ai.example/api/paas/v4' }, { custom_include_body: '{' }]) {
        const request = { ...custom, ...override };
        applyZaiThinking(request, 'high', JSON);
        assert.deepEqual(request, { ...custom, ...override });
    }
});

test('blank Custom parameters and YAML sequences follow host merge behavior', () => {
    const request = { ...custom, custom_include_body: '' };
    applyZaiThinking(request, 'max', JSON);
    assert.deepEqual(JSON.parse(request.custom_include_body), { thinking: { type: 'enabled' }, reasoning_effort: 'max' });
    request.custom_include_body = '[{"foo":1},{"foo":2}]';
    applyZaiThinking(request, 'auto', JSON);
    assert.deepEqual(JSON.parse(request.custom_include_body), { thinking: { type: 'enabled' }, foo: 2 });
});
