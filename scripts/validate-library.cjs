// Run from the checkout root with Playwright and Chromium. No live ST or network.
const { chromium } = require('playwright');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const base = '/scripts/extensions/third-party/NemoPresetExt/';
const host = {
    '/scripts/extensions.js': 'export const getContext=()=>window.ctx,extension_settings=ctx.extensionSettings;',
    '/scripts/openai.js': 'export const promptManager=window.pm;',
    '/scripts/personas.js': 'export const autoSelectPersona=async name=>{window.persona=name;return true};',
    '/scripts/user.js': 'export const accountsEnabled=false,currentUser=null;',
    '/scripts/constants.js': 'export const debounce_timeout={standard:10};',
    '/scripts/utils.js': `export const debounce=f=>f,uuidv4=()=>crypto.randomUUID(),throttle=null,delay=null,
        debounceAsync=null,escapeHtml=s=>s,getSortableDelay=null,flashHighlight=null,isValidUrl=null,removeFromArray=null,onlyUnique=null;`,
    '/script.js': `export const eventSource=ctx.eventSource,saveSettingsDebounced=()=>{},selectCharacterById=async id=>{ctx.characterId=id};`,
    '/scripts/popup.js': `export const POPUP_TYPE={DISPLAY:4,CONFIRM:2,INPUT:3};
    export function callGenericPopup(node,type,unused,options={}){
        const dialog=document.createElement('dialog');dialog.className='popup';
        dialog.append(node);document.body.append(dialog);dialog.showModal();
        return new Promise(done=>{
            function finish(value){options.onClose?.();dialog.close();dialog.remove();done(value);}
            function btn(label,value){const b=document.createElement('button');b.textContent=label;
              b.onclick=()=>finish(value);dialog.append(b);return b;}
            if(type===2){btn(options.okButton,1);btn(options.cancelButton,0);}
            else btn('Close',0).className='popup-button-close';
        });
    }`,
};
async function run(browser) {
    const page = await browser.newPage({ viewport: { width: 1350, height: 860 } });
    const errors = [];
    page.on('pageerror', e => errors.push(String(e.stack)));
    page.setDefaultTimeout(3500);
    await page.route('**/*', r => {
        const url = new URL(r.request().url());
        const route = url.pathname;
        if (route === '/') return r.fulfill({ contentType: 'text/html', body: `<!DOCTYPE html><meta charset="UTF-8"><link rel="stylesheet" href="${base}styles.css">
            <style>body,dialog{background:#1a1c28;color:#e9edf4;font:15px Arial}dialog{border:0;max-width:92vw;max-height:93vh}
            input,textarea,select,button,.menu_button{font:inherit;background:#303344;color:inherit;padding:6px;border-radius:6px;border:1px solid #50556d}
            .fa-solid:before{content:"●"} .menu_button{cursor:pointer} .text_pole{width:100%}</style>
            <body data-nemo-prompt-ui="classic" data-nemo-prompt-skin="modern">
            <select data-preset-manager-for="openai"><option value="0">Alpha</option><option value="1">Beta</option></select>
            <select id="connection_profiles"><option value="local">Local</option></select>
            <select multiple id="world_info"><option>Atlas</option></select>` });
        if (host[route]) return r.fulfill({ contentType:'text/javascript', body: host[route] });
        if (route.startsWith(base) && /\.(js|html|css)$/.test(route)) {
            const file = route.slice(base.length);
            return r.fulfill({ path:file, contentType:file.endsWith('js') ? 'text/javascript' : file.endsWith('css') ? 'text/css' : 'text/html' });
        }
        if (route === '/api/characters/chats') {
            const {avatar_url}=r.request().postDataJSON();
            return r.fulfill({json:avatar_url==='C1.png'?[{}]:[{},{}]});
        }
        if (route === '/api/characters/get') return r.fulfill({json:{avatar:'C9.png',name:'Character 0009',chat_size:9,
            data:{creator:'Local',tags:['Day'],first_mes:'Hello',character_book:{entries:[]}}}});
        if (route === '/api/presets/save') return r.fulfill({json:{name:'Alpha'}});
        if (route.startsWith('/characters/') || route === '/thumbnail') {
            return r.fulfill({ contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 150"><path fill="#394359" d="M0 0h120v150H0z"/><g fill="#8394b3"><circle cx="60" cy="52" r="26"/><circle cx="60" cy="143" r="58"/></g></svg>' });
        }
        return r.abort();
    });
    await page.goto('https://library.test/');
    await page.evaluate(async base => {
        window.alerts=[];
        window.toastr={warning:m=>alerts.push(m),error:m=>alerts.push(m),success(){}};
        const events=new Map();
        document.querySelector('#connection_profiles').onchange=()=>setTimeout(()=>events.get('loaded')?.('Local'),10);
        window.ctx={
            characters:Array.from({length:5000},(_,i)=>({name:'Character '+String(i).padStart(4,'0'),avatar:'C'+i+'.png',
                chat_size:i, date_added:Date.now(), shallow:i===9, data:{creator:'Local',tags:[i%2?'Day':'Night'],
                    description:'A traveller on the northern coast.', first_mes:'Welcome!', alternate_greetings:['Good morning!']}})),
            getRequestHeaders:()=>({}),eventTypes:{CONNECTION_PROFILE_LOADED:'loaded',CHAT_CHANGED:'chat',CHARACTER_EDITED:'edit'},
            eventSource:{on:(t,f)=>events.set(t,f),removeListener:t=>events.delete(t),emit:(type,...args)=>events.get(type)?.(...args)},
            extensionSettings:{NemoPresetExt:{},connectionManager:{profiles:[{id:'local',name:'Local'}]}},
            saveSettingsDebounced(){},powerUserSettings:{personas:{pilot:'Pilot'}},getWorldInfoNames:()=>['Atlas'],mainApi:'openai',
        };
        const select=document.querySelector('select');
        const presets=['Alpha','Beta'].map((name,i)=>({temperature:i+0.3,
            chat_completion_source:'zai',openai_model:'inactive',zai_model:i?'glm-5.4':'glm-5.3',
            prompts:[{identifier:'test',name:'Main',content:name+' content'}],
            prompt_order:[{character_id:100001,order:[{identifier:'test',enabled:!!i}]}]}));
        window.pm={serviceSettings:{preset_settings_openai:'Alpha'},activeCharacter:{id:100001},
            getPromptOrderForCharacter:()=>presets[0].prompt_order[0].order,getPromptById:()=>({}),isPromptToggleAllowed:()=>true};
        window.NemoPromptRendering={applyChanges:async rows=>{window.applied=rows;}};
        window.NemoLore={settingsController:{selectPreset:id=>{window.story=id;}}};
        ctx.getPresetManager=()=>({
            getPresetList:()=>({presets,preset_names:{Alpha:0,Beta:1}}),
            async selectPreset(value){select.value=value;pm.serviceSettings.preset_settings_openai=select.selectedOptions[0].text;},
            async savePreset(name,preset){await fetch('/api/presets/save',{method:'POST',body:JSON.stringify({apiId:'openai',name,preset})});presets[0]=preset;},
        });
        window.catalog=presets;
        const {CharacterManagerUI}=await import(base+'features/character-manager/character-manager-ui.js');
        const {PresetNavigator}=await import(base+'archive/navigator.js');
        const {startHistory}=await import(base+'features/library/versions.js');
        const {trackLibraryUse,recordLibraryEdit}=await import(base+'features/library/browser.js');
        window.stopTracking=trackLibraryUse(true,true);
        window.stopHistory=startHistory(recordLibraryEdit);
        window.createNavigator=()=>new PresetNavigator('openai');
        window.c=new CharacterManagerUI();await c.open();
    },base);
    const btn = name => page.getByRole('button',{name,exact:true}).last().click();
    const count = sel => page.locator(sel).count();
    const state = fn => page.evaluate(fn);
    const snap = async name => {
        if (process.env.LIBRARY_SHOTS) await page.screenshot({path:process.env.LIBRARY_SHOTS+'/'+name+'.png'});
    };
    try {
        await page.waitForTimeout(120);
        const size = await count('.grid-item');
        assert(size>0 && size<120);
        await page.locator('.grid-item').first().click();
        await page.getByText('2 chats',{exact:true}).waitFor();
        await snap('desktop');
        await page.keyboard.press('ArrowRight');
        assert.equal(await state(()=>c.selectedCharacter.avatar),'C1.png');
        await page.getByText('1 chat',{exact:true}).waitFor();
        await btn('Pin');
        assert.equal(await state(()=>c.mainView.firstChild.dataset.id),'C1.png');
        await btn('Undo organization change');
        assert.equal(await state(()=>c.library.pins.size),0);
        await state(()=>{c.mainView.scrollTop=c.mainView.scrollHeight;});
        await page.waitForFunction(()=>c.mainView.lastChild.dataset.id==='C4999.png');
        assert(await count('.grid-item')<120);
        await state(()=>{c.metadata.folders.x={id:'x',parentId:'root',name:'Project'};c.saveMetadata();c.moveSelection(['C4999.png'],'x');});
        await page.locator('input[type=search]').fill('4999');
        assert.equal(await count('.grid-item'),0);
        await page.getByLabel('Everywhere').check();
        await page.getByText('Home / Project').first().waitFor();
        await page.locator('.grid-item').click();
        await btn('Move');
        await page.locator('.nl-picker button').first().click();
        await btn('Move');
        assert.equal(await state(()=>c.metadata.characters['C4999.png'].folderId),undefined);
        await btn('Undo organization change');
        assert.equal(await state(()=>c.metadata.characters['C4999.png'].folderId),'x');
        await page.locator('#char-manager-filter-btn').click();
        await page.getByLabel(/Include all tags/).fill('Day');
        await page.getByLabel(/Save as smart/).fill('Day crew');
        await btn('Apply');
        assert.equal(await state(()=>c.library.grid.items.length),2500);
        await btn('Reset search and filters');
        await btn('Unplayed');
        assert.equal(await state(()=>c.library.grid.items.length),1);
        assert.equal(await page.locator('.nl-count').innerText(),'1 item');
        await btn('Reset search and filters');
        await state(()=>{
            ctx.characterId=101;
            ctx.eventSource.emit('chat');
            ctx.eventSource.emit('edit',{detail:{character:ctx.characters[101]}});
        });
        await btn('Recently used');
        assert.deepEqual(await state(()=>c.library.grid.items.map(row=>row.id)),['C101.png']);
        assert(await state(()=>c.library.data.modified['C101.png']>0));
        await btn('Reset search and filters');
        await page.locator('#char-manager-filter-btn').click();
        await page.getByLabel('Embedded lorebook').selectOption('yes');
        await btn('Apply');
        await page.waitForFunction(()=>c.library.grid.items.length===1 && c.library.grid.items[0].id==='C9.png');
        await btn('Reset search and filters');
        await page.setViewportSize({width:390,height:790});
        await page.waitForTimeout(120);
        await snap('mobile');
        assert(await state(()=>c.library.root.scrollWidth<=c.library.root.clientWidth+1));
        await page.locator('.character').first().click();
        await btn('Toggle details');
        await btn('Character profile');
        await page.getByLabel('Offer this profile on load').check();
        await page.getByLabel('Connection',{exact:true}).selectOption('local');
        await page.getByLabel('Persona',{exact:true}).selectOption('pilot');
        await page.getByLabel('NemoLore story profile').selectOption('epic');
        await page.getByLabel('Also enable global lorebooks').selectOption('Atlas');
        await btn('Capture current switches');
        await page.getByText('Alpha · 1 switch',{exact:true}).waitFor();
        await btn('Save profile');
        await page.locator('#char-manager-load-btn').click();
        await btn('Load character only');
        await page.waitForFunction(()=>c.library.closed);
        assert.equal(await state(()=>window.story),undefined);
        await state(()=>c.open());
        await page.locator('.character').first().click();
        await page.locator('#char-manager-load-btn').click();
        await btn('Load and apply');
        await page.waitForFunction(()=>window.story==='epic');
        assert.deepEqual(await state(()=>[persona,applied[0].identifier,document.querySelector('#world_info').value]),['Pilot','test','Atlas']);
        await page.setViewportSize({width:1350,height:860});
        await state(async()=>{window.n=createNavigator();await n.open();});
        await page.locator('.preset').first().click();
        await page.locator('.nl-preview').getByText('glm-5.3',{exact:true}).waitFor();
        await snap('preset');
        await btn('Compare');
        await page.getByText('Beta content',{exact:true}).waitFor();
        const modelRow=page.locator('.nl-table tr.nl-changed').filter({hasText:'Model'});
        assert.deepEqual(await modelRow.locator('td').allTextContents(),['Model','glm-5.3','glm-5.4']);
        await page.getByText('1 prompt change',{exact:true}).waitFor();
        await btn('Close');
        await btn('History');
        await page.getByLabel('Restore point name').fill('Original');
        await btn('Save restore point');
        await page.getByText('Original',{exact:true}).waitFor();
        await page.getByText('1 restore point',{exact:true}).waitFor();
        await btn('Close');
        await state(async()=>{
            catalog[0].temperature=2;
            await ctx.getPresetManager().savePreset('Alpha',{...catalog[0],temperature:3,prompts:[{identifier:'test',name:'Main',content:'Changed'}]});
        });
        assert(await state(()=>n.library.data.modified.Alpha>0));
        await btn('History');
        await page.getByText('Before overwrite',{exact:true}).waitFor();
        await btn('Restore prompt');
        await btn('Review');
        await btn('Restore');
        await page.waitForFunction(()=>catalog[0].prompts[0].content==='Alpha content');
        assert.equal(await state(()=>catalog[0].temperature),3);
        await page.waitForTimeout(120);
        await btn('Restore');
        await page.getByText(/Replace Alpha with/).waitFor();
        await btn('Restore');
        await page.waitForFunction(()=>catalog[0].temperature===0.3);
        await state(()=>{stopTracking();stopHistory();});
        assert.deepEqual(await state(()=>alerts),[]);
        assert.deepEqual(errors,[]);
        console.log({passed:true,library:5000,initialCards:size,liveSillyTavern:false});
    } catch(e) {
        console.error(errors,await state(()=>[alerts,document.body.innerText.slice(-750)]));
        await snap('failure');
        throw e;
    }
}
(async()=>{
    const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',args:['--no-sandbox']});
    try {await run(browser);} finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
