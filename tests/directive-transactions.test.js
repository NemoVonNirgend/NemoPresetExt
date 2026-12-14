import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { Script } from 'node:vm';
import { installStateActions } from '../features/prompt-rendering/state-actions.js';
import { createDirectiveFacade } from '../features/prompt-performance/metadata-index.js';
import { metadataContent } from '../features/cold-prompts/format.js';

function load(name, globals, exports) {
    const source = readFileSync(new URL('../features/directives/' + name + '.js', import.meta.url), 'utf8')
        .replace(/^import\s+.*?;\r?$/gm, '').replace(/^export\s+/gm, '');
    const logger = { debug() {}, info() {}, warn() {}, error() {} };
    return new Script('(()=>{' + source + '\nreturn {' + exports + '}})()').runInNewContext({ logger, ...globals });
}

function fixture(rows) {
    const prompts = rows.map(([identifier, content]) => ({ identifier, name: identifier, content }));
    const order = rows.map(([identifier, , enabled = false]) => ({ identifier, enabled }));
    const stats = { views: 0, saves: 0, notices: 0, dialogs: 0, count: 5 };
    const pm = {
        serviceSettings: { prompts }, activeCharacter: { id: 1 },
        getPromptOrderForCharacter: () => order, isPromptToggleAllowed: () => true,
        saveServiceSettings: async () => { stats.saves++; return !stats.refuse; },
    };
    const rules = load('prompt-directive-rules', {}, 'parsePromptDirectives,validatePromptActivation,evaluateMessageTriggers,clearDirectiveCache');
    const api = load('prompt-directives', { rules, promptManager: pm, metadataContent, createDirectiveFacade },
        'getAllPromptsWithState,validatePromptActivation,parsePromptDirectives,evaluateMessageTriggers');
    const actions = installStateActions({
        manager: {}, getManager: () => pm, directivesEnabled: () => true,
        getAllPrompts() { stats.views++; return api.getAllPromptsWithState(); },
        validateActivation: api.validatePromptActivation, parseDirectives: api.parsePromptDirectives,
        showConflict(issues, id, done) { stats.dialogs++; done(false); },
    });
    const { checkMessageTriggers } = load('prompt-directive-hooks', {
        ...api, promptManager: pm, NemoPromptRendering: actions,
        getCurrentMessageCount: () => stats.count, showMessageTriggerToast() { stats.notices++; },
    }, 'checkMessageTriggers');
    return { pm, order, prompts, stats, actions, check: checkMessageTriggers, flags: () => order.map(e => e.enabled) };
}
const requires = '{{// @requires B\n@auto-enable-dependencies }}';
const timed = '{{// @enable-at-message 3 }}';

test('snapshot keeps transitive dependencies regardless of initial activation', async () => {
    for (const enabled of [true, false]) {
        const h = fixture([['A', requires, enabled], ['B', requires.replace('B', 'C'), true], ['C', 'body']]);
        const result = await h.actions.reconcile(['A']);
        assert.deepEqual(h.flags(), [true, true, true]);
        assert.equal(result.plan.changes.length, 2);
        assert.equal(h.stats.saves, 1);
    }
});

test('unordered ordinary dependency cannot satisfy an activation', async () => {
    const h = fixture([['A', requires], ['B', 'text']]);
    h.order.pop();
    await assert.rejects(h.actions.togglePrompt('A'), /unavailable dependency/);
    assert.deepEqual(h.flags(), [false]);
    assert.equal(h.stats.saves, 0);
});

test('paired message thresholds settle after the final boundary', async () => {
    const h = fixture([['A', '{{// @enable-at-message 2\n@disable-at-message 4 }}']]);
    for (let count = 1; count <= 8; count++) {
        h.stats.count = count;
        await h.check();
        assert.equal(h.order[0].enabled, count >= 2 && count < 4);
    }
    assert.equal(h.stats.saves, 2);
});

test('same count rechecks on preset, profile and directive changes', async () => {
    const h = fixture([['A', 'plain']]);
    await h.check();
    h.prompts[0].content = timed;
    await h.check();
    assert.equal(h.order[0].enabled, true);
    for (const change of [() => h.pm.activeCharacter.id++, () => { h.pm.serviceSettings = { prompts: h.prompts }; }]) {
        h.order[0].enabled = false;
        await h.check();
        assert.equal(h.order[0].enabled, false);
        change();
        await h.check();
        assert.equal(h.order[0].enabled, true);
    }
});

test('failed automatic save rolls back, retries and only announces after success', async () => {
    const h = fixture([['A', timed + requires], ['B', 'body']]);
    h.stats.refuse = true;
    await h.check();
    assert.deepEqual(h.flags(), [false, false]);
    assert.equal(h.stats.notices, 0);
    h.stats.refuse = false;
    await Promise.all([h.check(), h.check()]);
    assert.deepEqual(h.flags(), [true, true]);
    assert.equal(h.stats.saves, 2);
    assert.equal(h.stats.notices, 1);
});

test('unattended conflicts roll back the whole batch without a dialog', async () => {
    const h = fixture([['B', timed], ['A', timed + '{{// @exclusive-with B }}']]);
    await h.check();
    assert.deepEqual(h.flags(), [false, false]);
    assert.equal(h.stats.dialogs + h.stats.notices + h.stats.saves, 0);
});

test('bulk validation shares one state view and observes staged reverse conflicts', async () => {
    const h = fixture(Array.from({ length: 300 }, (_, i) => ['p' + i, i ? 'body' : '{{// @exclusive-with p299 }}']));
    const result = await h.actions.applyChanges(h.order.map(({ identifier }) => ({ identifier, enabled: true })));
    assert.equal(result.changed, 299);
    assert.equal(h.stats.views, 1);
    assert.equal(h.stats.dialogs, 1);
    assert.equal(h.stats.saves, 1);
    assert.equal(h.order.at(-1).enabled, false);
});
