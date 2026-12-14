import { test } from 'node:test';
import assert from 'node:assert/strict';
import { characterInfo, comparePrompts, matches, metrics, restorePrompt, summarize, trail } from '../features/library/model.js';
import { decodeVersion, encodeVersion, installBackups, savedPreset } from '../features/library/history.js';

const library = () => ({
    temperature: 0.7, top_p: 0.8, proxy_password: 'private',
    prompts: [
        { identifier: 'a', name: '=== Header ===', content: '12345678' },
        { identifier: 'b', name: 'Second', content: '', nemoPromptBody: { characters: 40, ref: 'hash' } },
    ],
    prompt_order: [
        { character_id: 1, order: [{ identifier: 'a', enabled: true }, { identifier: 'b', enabled: false }] },
        { character_id: 2, order: [{ identifier: 'b', enabled: true }] },
    ],
});

test('folder paths identify equal names and terminate on malformed links', () => {
    const folders = { a: { id:'a', name:'Part', parentId:'b' }, b: { id:'b', name:'Part', parentId:'a' } };
    assert.deepEqual(trail(folders, 'a').map(f => f.id), ['root','b','a']);
    assert.equal(trail(folders, 'missing').length, 1);
});

test('character conditions combine native and card tags, creator, dates, greetings and token bounds', () => {
    const now = Date.now();
    const info = characterInfo({ name:'Rain', date_added:now, date_modified:now, chat_size:0, date_last_chat:0,
        data:{creator:'Rin', tags:['Blue'], description:'abcdefgh', alternate_greetings:['Hi'], character_book:{} } }, ['City']);
    const filter = { include:'blue, city', exclude:'forest', creator:'RI', unplayed:true, embedded:'yes',
        greetings:'yes', days:'1', edited:'1', min:'2', max:'2', pinned:true, starred:true };
    assert(matches(info,filter,true,true,now));
    for (const override of [{ include:'night' },{ exclude:'blue' },{ min:'3' },{ max:'1' },{ greetings:'no' },{ embedded:'no' }]) {
        assert(!matches(info,{...filter,...override},true,true,now));
    }
    assert(!matches(info,filter,false,true,now));
    assert(!matches(info,filter,true,true,now+2*86400000));
    assert(!matches({...info,last:now},filter,true,true,now));
    assert(!matches({...info,chats:10},filter,true,true,now));
});

test('unknown shallow fields do not masquerade as false or zero', () => {
    const info = characterInfo({ shallow:true, data:{creator:'Rin'} });
    assert(matches(info,{creator:'Rin'}));
    for (const filter of [{embedded:'no'},{greetings:'no'},{max:'500'},{unplayed:true}]) assert(!matches(info,filter));
});

test('metadata estimates select the correct order and use cold character counts', () => {
    const data = library();
    assert.equal(summarize(data,1).tokens,2);
    assert.equal(summarize(data,'2').tokens,10);
    assert.equal(metrics(data,1)['Active prompts'],1);
    assert.equal(metrics(data,1)['Top P'],0.8);
    assert.deepEqual(summarize(data,1).sections,['=== Header ===']);
});

test('library metrics select the saved provider model when several model fields are populated', () => {
    const models = {
        openai_model: 'openai-test', zai_model: 'glm-5.3', claude_model: 'claude-test',
        custom_model: 'custom-test', google_model: 'studio-test', vertexai_model: 'vertex-test',
        openrouter_model: 'vendor/model', azure_openai_model: 'azure-test',
    };
    for (const [source, expected] of Object.entries({
        openai: 'openai-test', zai: 'glm-5.3', claude: 'claude-test', custom: 'custom-test',
        makersuite: 'studio-test', vertexai: 'vertex-test', openrouter: 'vendor/model', azure_openai: 'azure-test',
    })) {
        const info = metrics({ ...models, chat_completion_source: source });
        assert.equal(info.Provider, source);
        assert.equal(info.Model, expected, source);
    }
});

test('a change to just the active model is visible in a preset comparison', () => {
    const left = { chat_completion_source: 'zai', openai_model: 'inactive', zai_model: 'glm-5.3' };
    const right = { ...left, zai_model: 'glm-5.4' };
    assert.deepEqual([metrics(left).Model, metrics(right).Model], ['glm-5.3', 'glm-5.4']);
});

test('missing provider models never borrow another provider’s value, and legacy presets keep their model', () => {
    const incomplete = { chat_completion_source: 'custom', openai_model: 'inactive' };
    assert.equal(metrics(incomplete).Model, undefined);
    assert.equal(metrics({ ...incomplete, model: 'explicit' }).Model, 'explicit');
    assert.equal(metrics({ ...incomplete, model: 'generic', custom_model: 'specific' }).Model, 'specific');
    assert.equal(metrics({ chat_completion_source: 'openrouter', openrouter_model: 'OR_Website' }).Model, null);
    assert.equal(metrics({ model: 'local', openai_model: 'other' }).Model, 'local');
    assert.equal(metrics({ openai_model: 'legacy' }).Model, 'legacy');
});

test('prompt comparison detects switches, order, text, additions and removals', () => {
    const left = library(), right = library();
    right.prompts[0].content='new';
    right.prompt_order[0].order.reverse();
    right.prompt_order[0].order[0].enabled=true;
    assert.deepEqual(comparePrompts(left,right,1).map(c=>c.reasons), [['Edited','1 → 2'],['Enabled','2 → 1']]);
    right.prompts[1].identifier='c';
    assert.deepEqual(comparePrompts(left,right,1).slice(1).map(c=>c.reasons), [['Removed'],['Added']]);
});

test('restore one prompt preserves current settings and positions and inserts missing rows disabled', () => {
    const old = library(), current = library();
    current.temperature=0.9;
    current.prompts[0].content='new';
    const result = restorePrompt(current,old,'a');
    assert.equal(result.temperature,0.9);
    assert.equal(result.prompts[0].content,old.prompts[0].content);
    assert.equal(current.prompts[0].content,'new');
    current.prompts.shift();
    current.prompt_order[0].order.shift();
    const inserted = restorePrompt(current,old,'a');
    assert.deepEqual(inserted.prompt_order[0].order[0], { identifier:'a',enabled:false });
    assert.equal(inserted.prompt_order[1].order.length,1);
    assert.throws(()=>restorePrompt(current,old,'gone'));
});

test('versions reuse unchanged blocks, preserve descriptors and exclude credentials', async () => {
    const a=library(), b=library();
    b.prompts[0].content='changed';
    const first=await encodeVersion(a), next=await encodeVersion(b);
    assert.equal(first.ids[0],next.ids[0]);
    assert.equal(first.ids[2],next.ids[2]);
    assert.notEqual(first.ids[1],next.ids[1]);
    assert(![...first.blocks.values()].join('').includes('private'));
    const parts=first.ids.map(k=>first.blocks.get(k));
    assert.deepEqual(decodeVersion(first,parts,{proxy_password:'current'}),{...a,proxy_password:'current'});
    assert.throws(()=>decodeVersion(first,parts.slice(1),{}));
});

test('modification tracking waits for a successful native save and ignores failures and cleanup', async () => {
    const edits = [];
    const host = { fetch: async () => ({ ok: false }) };
    const options = { method:'POST', body:JSON.stringify({ apiId:'openai', name:'Library' }) };
    const stop = installBackups(host, async () => {}, assert.fail, (...args) => edits.push(args));
    await host.fetch('/api/presets/save', options);
    stop();
    assert.deepEqual(edits, []);
    const response = { ok:true };
    host.fetch = async () => response;
    const release = installBackups(host, async () => {}, assert.fail, (...args) => edits.push(args));
    assert.equal(await host.fetch('/api/presets/save', options), response);
    release();
    await host.fetch('/api/presets/save', options);
    assert.deepEqual(edits, [['openai','Library']]);
});

test('backup observes only matching writes, waits, and releases the host on failure and cleanup', async () => {
    const log=[];
    const original=async()=>{log.push('save');return 1;};
    const host={fetch:original};
    const cleanup=installBackups(host,async(api,name)=>{
        await Promise.resolve();
        log.push([api,name]);
        throw Error('quota');
    },()=>log.push('warn'));
    const options={method:'POST',body:JSON.stringify({apiId:'openai',name:'Library'})};
    await host.fetch('/api/presets/save-other',options);
    await host.fetch('/api/presets/save',{...options,method:'GET'});
    await host.fetch('/api/presets/save',{...options,body:'{"apiId":"context","name":"a"}'});
    assert.equal(await host.fetch('/api/presets/save',options),1);
    assert.deepEqual(log,['save','save','save',['openai','Library'],'warn','save']);
    cleanup();
    assert.equal(host.fetch,original);
});

test('preset lookups support keyed and numeric host catalogs without borrowing another API', () => {
    const ctx={getPresetManager:api=>({getPresetList:()=>({presets:[api],preset_names:api==='openai'?{ A:0 }:['A']})})};
    assert.equal(savedPreset(ctx,'openai','A'),'openai');
    assert.equal(savedPreset(ctx,'novel','A'),'novel');
    assert.equal(savedPreset(ctx,'novel','missing'),undefined);
});
