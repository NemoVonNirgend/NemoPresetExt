import { isCold } from '../cold-prompts/format.js';

const PARALLEL_COUNTS = 3;

export async function readTrayPromptBody(prompt, storage = globalThis.NemoColdPrompts) {
    if (!prompt) throw new Error('The prompt is no longer in this preset.');
    if (!isCold(prompt)) return prompt.content ?? '';
    if (!storage) throw new Error('Nemo prompt storage is unavailable.');
    return storage.readBody(prompt);
}

/**
 * Count only prompts in the opened tray. Read each referenced pack once and
 * leave the active preset untouched. A failed pack must not block other cards.
 */
export async function countTrayPromptBodies(prompts, {
    tokenize, isCurrent, onCount, storage = globalThis.NemoColdPrompts,
}) {
    const packs = new Map();
    const jobs = [];

    async function count(prompt, content) {
        if (!isCurrent()) return;
        let tokens;
        try {
            tokens = content ? await tokenize(content) : 0;
            if (!Number.isFinite(tokens) || tokens < 0) throw new Error('The tokenizer returned no count.');
        } catch (error) {
            if (isCurrent()) onCount(prompt, null, error);
            return;
        }
        if (isCurrent()) onCount(prompt, tokens);
    }

    async function countPack(pack) {
        const pending = new Set(pack);
        try {
            if (!storage) throw new Error('Nemo prompt storage is unavailable.');
            await storage.readBodies(pack, async (prompt, content) => {
                await count(prompt, content);
                pending.delete(prompt);
            });
        } catch (error) {
            if (isCurrent()) for (const prompt of pending) onCount(prompt, null, error);
        }
    }

    for (const prompt of prompts) {
        try {
            if (!isCold(prompt)) {
                jobs.push(() => count(prompt, prompt.content));
                continue;
            }
            const key = prompt.nemoPromptBody.ref.sha256;
            if (!packs.has(key)) {
                const pack = [];
                packs.set(key, pack);
                jobs.push(() => countPack(pack));
            }
            packs.get(key).push(prompt);
        } catch (error) {
            if (isCurrent()) onCount(prompt, null, error);
        }
    }

    let next = 0;
    async function worker() {
        while (isCurrent() && next < jobs.length) await jobs[next++]();
    }
    await Promise.all(Array.from({ length: Math.min(jobs.length, PARALLEL_COUNTS) }, worker));
}
