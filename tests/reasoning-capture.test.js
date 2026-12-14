import test from 'node:test';
import assert from 'node:assert/strict';
import { captureReasoningFromMessage, NemoNetReasoningParser } from '../reasoning/reasoning-capture-core.js';

test('Unicode case expansion does not shift reasoning boundaries in either parser', () => {
    for (const native of [false, true]) {
        const tail = 'İntro <THINK>İİ</THINK>Visible.';
        const parser = new NemoNetReasoningParser({}, {
            getNativeParser: () => native ? () => ({ reasoning: 'İstanbul', content: tail }) : null,
        });
        const message = { mes: '<think>İstanbul</think>' + tail, extra: {} };
        captureReasoningFromMessage(message, parser);
        assert.equal(message.mes, 'İntro Visible.');
        assert.equal(message.extra.reasoning, 'İstanbul\n\nİİ');
    }
});

test('inline, escaped and unfinished examples stay visible alongside actual reasoning', () => {
    for (const example of ['`<think>sample</think>`', '``<think>`sample`</think>``',
        '\\<think>sample</think>', '`<think>sample</think>']) {
        const message = { mes: '<think>real</think>Use ' + example, extra: { reasoning: 'earlier' } };
        captureReasoningFromMessage(message, new NemoNetReasoningParser());
        assert.equal(message.mes, 'Use ' + example);
        assert.equal(message.extra.reasoning, 'earlier\n\nreal');
    }
});
