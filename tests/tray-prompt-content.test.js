import assert from 'node:assert/strict';
import test from 'node:test';
import { countTrayPromptBodies, readTrayPromptBody } from '../features/prompts/tray-prompt-content.js';

function stored(identifier, hash) {
    const sha256 = hash.repeat(64);
    return {
        identifier, content: '',
        nemoPromptBody: {
            schema: 2, index: 0, characters: 4, shell: '',
            ref: { sha256, path: `/user/files/nemo-prompts-${sha256}.json` },
        },
    };
}

test('preview reads verified stored text without hydrating the native prompt', async () => {
    const prompt = stored('cold', 'a');
    assert.equal(await readTrayPromptBody(prompt, {
        async readBody(entry) { assert.equal(entry, prompt); return 'test'; },
    }), 'test');
    assert.equal(prompt.content, '');
    assert.equal(await readTrayPromptBody({ content: '' }, null), '');
    await assert.rejects(readTrayPromptBody(prompt, null), /storage is unavailable/);
});

test('tray counts share a pack read and a missing pack does not hide unrelated counts', async () => {
    const prompts = [stored('cold-a', 'a'), stored('cold-b', 'a'), stored('missing', 'b'),
        { identifier: 'inline', content: 'abc' }, { identifier: 'empty', content: '' }];
    const calls = [], results = new Map();
    await countTrayPromptBodies(prompts, {
        tokenize: async text => text.length,
        isCurrent: () => true,
        onCount: (entry, tokens, error) => results.set(entry.identifier, [tokens, error?.message]),
        storage: {
            async readBodies(entries, visit) {
                calls.push(entries.map(entry => entry.identifier));
                if (entries[0].identifier === 'missing') throw new Error('Missing pack');
                for (const entry of entries) await visit(entry, 'test');
            },
        },
    });
    assert.deepEqual(calls, [['cold-a', 'cold-b'], ['missing']]);
    assert.deepEqual(results.get('cold-a'), [4, undefined]);
    assert.deepEqual(results.get('cold-b'), [4, undefined]);
    assert.deepEqual(results.get('missing'), [null, 'Missing pack']);
    assert.deepEqual(results.get('inline'), [3, undefined]);
    assert.deepEqual(results.get('empty'), [0, undefined]);
    assert.equal(prompts[0].content, '');
});

test('closing the tray stops queued counts and discards work that finishes late', async () => {
    let current = true, pending = 0;
    const results = [];
    const work = countTrayPromptBodies(Array.from({ length: 10 }, () => ({ content: 'sample' })), {
        async tokenize() { pending++; await Promise.resolve(); return 1; },
        isCurrent: () => current,
        onCount: (...result) => results.push(result),
    });
    current = false;
    await work;
    assert.equal(pending, 3);
    assert.deepEqual(results, []);
});
