'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ROOT = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(ROOT, file), 'utf8');
let n = 0;
function check(name, run) { run(); n++; console.log('PASS ' + name); }
async function checkAsync(name, run) { await run(); n++; console.log('PASS ' + name); }

async function main() {
    const scripts = [];
    function visit(dir) {
        for (const e of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
            const file = path.posix.join(dir, e.name);
            if (e.isDirectory() && !file.includes('node_modules') && !file.includes('.git')) visit(file);
            else if (e.isFile() && file.endsWith('.js')) scripts.push(file);
        }
    }
    visit('.');
    for (const file of scripts) check('syntax ' + file, () => new vm.Script(read(file), { filename: file }));
    const app = read('app.js'), mobile = read('mobile/mobile.html'), html = read('index.html'), sw = read('sw.js');
    const data = read('data.js'), i18n = read('i18n.js'), manifest = read('manifest.js');
    check('Pegasus worker version agrees with mobile and desktop loaders', () => {
        const version = sw.match(/PEGASUS_STORAGE_VERSION\s*=\s*'([0-9]+)'/)?.[1];
        assert.ok(version, 'Worker declares a storage version');
        const prefix = '3.36.' + version;
        assert.ok(mobile.includes('v=' + prefix));
        const desktop = [html, app].map(content => content.match(/swPath[^\n]*?\?v=([\d.]+)/)?.[1]);
        assert.ok(desktop.every(v => v && (v === prefix || v.startsWith(prefix + '.'))), 'Desktop loaders target the current worker version');
        assert.equal(desktop[0], desktop[1], 'Desktop worker registrations agree');
        assert.ok(mobile.includes('pegasus_mobile_theme_v1'));
        assert.ok(mobile.includes('setPegasusMobileTheme'));
    });
    check('Premium Pegasus banner preserves page arrows and local cache', () => {
        assert.ok(mobile.includes('src="pegasus-hero.webp"'));
        assert.ok(mobile.includes('class="header pegasus-premium-banner"'));
        assert.ok(mobile.includes('id="prevPage"'));
        assert.ok(mobile.includes('id="nextPage"'));
        assert.ok(mobile.includes('classList.toggle(\'pegasus-show-page\''));
        assert.ok(read('mobile/style.css').includes('height:clamp(74px,12dvh,112px)!important'));
        assert.ok(sw.includes("'./mobile/pegasus-hero.webp'"));
    });
    check('Applications Pegasus hero contains the compact local status without moving arrows', () => {
        assert.ok(mobile.includes('banner.appendChild(indicator)'));
        assert.ok(mobile.includes('dataset.pegasusInApplications!=="true"'));
        assert.ok(mobile.includes('id="prevPage"'));
        assert.ok(mobile.includes('id="nextPage"'));
        assert.ok(mobile.includes('class="pegasus-hero-art"'));
        const style=read('mobile/style.css');
        assert.ok(style.includes('Applications premium alignment v3'));
        assert.ok(style.includes('.pegasus-premium-banner > #sync-indicator'));
    });
    check('Mobile-only local-mode badge is hidden while internal status stays intact', () => {
        const style=read('mobile/style.css');
        assert.ok(style.includes('Pegasus Mobile: hide the redundant local-only status label'));
        assert.ok(style.includes('html body > #sync-indicator'));
        assert.ok(style.includes('html body #home #sync-indicator'));
        assert.ok(style.includes('display:none!important'));
        assert.ok(mobile.includes('id="sync-indicator"'));
        assert.ok(mobile.includes('function setSyncStatus(status)'));
        assert.ok(!read('style.css').includes('Pegasus Mobile: hide the redundant local-only status label'));
    });
    check('ghost navigation hides only inside Applications launcher', () => {
        const marker = '/* Only hide the nonfunctional ghost buttons inside our Applications launcher. */';
        const start = mobile.indexOf(marker);
        const end = mobile.indexOf('</script>', start);
        assert.ok(start >= 0 && end > start);
        const script = mobile.slice(start, end);
        const verify = (parentPath, parentOrigin='https://seemsfunny21.github.io', standalone=false) => {
            const windowObj = { location:{origin:'https://seemsfunny21.github.io'} };
            windowObj.parent = standalone ? windowObj : {location:{origin:parentOrigin, pathname:parentPath}};
            const documentObj = {documentElement:{dataset:{}}};
            vm.runInNewContext(script,{window:windowObj,document:documentObj});
            return documentObj.documentElement.dataset.pegasusInApplications === 'true';
        };
        assert.equal(verify('/applications/'),true);
        assert.equal(verify('/applications/index.html'),true);
        assert.equal(verify('/seemsfunny/'),false);
        assert.equal(verify('/applications/',undefined,true),false);
        assert.equal(verify('/applications/','https://another.example'),false);
        const css=read('mobile/style.css');
        assert.ok(css.includes('html[data-pegasus-in-applications="true"] #ghostNavOverlay'));
        assert.ok(css.includes('display: none !important'));
        const shell=read('mobile/shell-layout-mobile.js');
        assert.ok(shell.includes("dataset.pegasusInApplications === 'true'"));
        assert.ok(shell.includes('vh - 6'));
    });
    await checkAsync('Pegasus reset only removes its own worker and cache', async () => {
        const start=mobile.indexOf('async function hardResetSystem()');
        const end=mobile.indexOf('function exportData()',start);
        assert.ok(start>=0 && end>start);
        const fn=mobile.slice(start,end);
        const workerScopes=[
            'https://seemsfunny21.github.io/seemsfunny/',
            'https://seemsfunny21.github.io/applications/',
            'https://seemsfunny21.github.io/voltes/',
            'https://seemsfunny21.github.io/reminder/',
            'https://seemsfunny21.github.io/douleia/',
            'https://seemsfunny21.github.io/Parking/'
        ];
        const deleted=[],unregistered=[],redirects=[];
        const registrations=workerScopes.map(scope=>({scope,async unregister(){unregistered.push(scope);}}));
        const cachesApi={
            async keys(){return ['pegasus-permanent-local-v318','pegasus-permanent-local-v320','applications-shell-v11','podilasia-ui-v80','reminder-pwa-v19','dromologia-github-neon-v13','parking-shell-v14'];},
            async delete(key){deleted.push(key);return true;}
        };
        const ctx={
            confirm:()=>true,stopMobileSyncHeartbeat:()=>{},
            navigator:{serviceWorker:{async getRegistrations(){return registrations;}}},
            window:{isSecureContext:true,caches:cachesApi},
            caches:cachesApi,URL,Date,
            location:{href:'https://seemsfunny21.github.io/seemsfunny/mobile/mobile.html',pathname:'/seemsfunny/mobile/mobile.html',replace(url){redirects.push(url);}},
            console
        };
        await vm.runInNewContext(fn+'\nhardResetSystem()',ctx);
        assert.deepEqual(unregistered,[workerScopes[0]]);
        assert.equal(deleted.length,2);
        assert.ok(deleted.every(key=>key.startsWith('pegasus-')));
        assert.equal(redirects.length,1);
        // Aborting reset must leave all apps and all data untouched.
        const cancelled={...ctx,confirm:()=>false};
        await vm.runInNewContext(fn+'\nhardResetSystem()',cancelled);
        assert.equal(unregistered.length,1);
        assert.equal(deleted.length,2);
        assert.equal(redirects.length,1);
    });
    check('Pegasus backup controls are nonduplicate and accurately scoped',()=>{
        assert.equal((mobile.match(/PegasusMobileDataManager\.backupLocal\(\)/g)||[]).length,1);
        assert.equal((mobile.match(/id="pegasusRestoreLocalFile"/g)||[]).length,1);
        assert.ok(!mobile.includes('class="mini-card pegasus-data-card pegasus-data-card-all"'));
        assert.ok(!mobile.includes('Πλήρες τοπικό αντίγραφο & επαναφορά'));
        assert.ok(mobile.includes('Δεν περιλαμβάνει κωδικούς'));
    });
    check('safe desktop restore never clears all site storage', () => {
        assert.ok(!read('backup.js').includes('localStorage.clear()'));
        assert.ok(read('backup.js').includes('previousValues'));
    });
    check('legacy mobile restore delegates to safe merge', () => {
        const legacy = mobile.slice(mobile.indexOf('function importData(event)'), mobile.indexOf('(async function boot()'));
        assert.ok(legacy.includes('PegasusMobileDataManager.restoreLocal(event)'));
        assert.ok(!legacy.includes('localStorage.clear()'));
    });
    check('PWA rejects incomplete permanent downloads', () => {
        assert.ok(sw.includes('if (skipped === 0)'));
        assert.ok(sw.includes('status: skipped ?'));
        assert.ok(sw.includes('pruneRedundantPegasusCaches'));
    });
    const mapPart = data.slice(data.indexOf('window.videoMap = {'),data.indexOf('};',data.indexOf('window.videoMap = {')));
    const pairs = [...mapPart.matchAll(/"([^"]+)"\s*:\s*"([^"]+)"/g)];
    const exSection = data.slice(data.indexOf('window.exercisesDB = ['),data.indexOf('];',data.indexOf('window.exercisesDB = [')));
    const names = [...exSection.matchAll(/\bname:\s*"([^"]+)"/g)].map(x=>x[1]);
    check('all exercise videos exist',()=>{
        assert.equal(names.length,24);
        for(const [_,name,asset] of pairs)assert.ok(fs.existsSync(path.join(ROOT,'videos',asset+'.mp4')),name+': '+asset);
        assert.equal(pairs.length,24);
    });
    check('all preloaded media paths actually exist, with no speculative variants',()=>{
        const map = {};
        for(const [, name, asset] of pairs) map[name] = asset;
        const start = app.indexOf('function getPegasusKnownMediaUrls() {');
        const end = app.indexOf('\nwindow.PegasusPermanentStorage',start);
        assert.ok(start>=0&&end>start);
        const media = vm.runInNewContext(app.slice(start,end) + '\ngetPegasusKnownMediaUrls()', {window:{videoMap:map}});
        assert.equal(new Set(media).size,media.length);
        for(const asset of media) assert.ok(fs.existsSync(path.join(ROOT,asset)),asset+' not found');
        const actual = ['videos','images'].flatMap(folder=>fs.readdirSync(path.join(ROOT,folder)).map(file=>folder+'/'+file));
        assert.equal(media.length,actual.length);
        for(const asset of actual) assert.ok(media.includes(asset),'missing in offline manifest: '+asset);
    });
    check('service worker references only existing app shell files',()=>{
        const part=sw.slice(sw.indexOf('const ASSETS_TO_CACHE = ['),sw.indexOf('];',sw.indexOf('const ASSETS_TO_CACHE = [')));
        const list=[...part.matchAll(/['"]\.\/([^'"]+)['"]/g)].map(m=>m[1]);
        for(const file of list) assert.ok(fs.existsSync(path.join(ROOT,file.split('?')[0])),'missing shell: '+file);
    });
    const pairSection = i18n.slice(i18n.indexOf('const exercisePairs = ['),i18n.indexOf('];',i18n.indexOf('const exercisePairs = [')));
    const translated = [...pairSection.matchAll(/\[\s*['"]([^'"]+)['"]\s*,\s*['"]([^'"]+)['"]\s*\]/g)].map(x=>x[2]);
    check('all exercises have EN/GR translation',()=>{for(const name of names)assert.ok(translated.includes(name),name)});
    const fnStart = app.indexOf('function computePegasusElapsedTick(');
    const fnEnd = app.indexOf('\nfunction runPhase()',fnStart);
    const elapsed = vm.runInNewContext(app.slice(fnStart,fnEnd)+'\ncomputePegasusElapsedTick');
    check('monotonic timer holds fractional seconds',()=>{
        assert.deepEqual(JSON.parse(JSON.stringify(elapsed(1000,1500,1,0,45))),{advancedSeconds:0,carrySeconds:0.5});
        assert.deepEqual(JSON.parse(JSON.stringify(elapsed(1500,2000,1,0.5,45))),{advancedSeconds:1,carrySeconds:0});
    });
    check('timer catches up without completing extra phases',()=>{
        assert.equal(elapsed(0,12000,1,0,45).advancedSeconds,12);
        assert.equal(elapsed(0,120000,1,0,45).advancedSeconds,45);
        assert.equal(elapsed(0,110,10,0,45).advancedSeconds,1);
        assert.equal(elapsed(1000,100,1,0,45).advancedSeconds,0);
    });
    const weekStart=manifest.indexOf('window.PegasusWeekClock = Object.freeze(');
    const weekEnd=manifest.indexOf('/* Shared weekly progress rollover',weekStart);
    const clockWindow={};
    vm.runInNewContext(manifest.slice(weekStart,weekEnd),{window:clockWindow,Intl,Date});
    const date=iso=>new Date(iso);
    check('Greek DST Sunday-to-Monday rollover',()=>{
        assert.equal(clockWindow.PegasusWeekClock.dateKey(date('2026-10-25T21:59:59Z')),'2026-10-25');
        assert.equal(clockWindow.PegasusWeekClock.dateKey(date('2026-10-25T22:00:00Z')),'2026-10-26');
        assert.equal(clockWindow.PegasusWeekClock.weekKey(date('2026-10-25T22:00:00Z')),'2026-10-26');
    });
    function restoreEnv(initial={},failedKey=null) {
        const store=new Map(Object.entries(initial));let filePromise=null,downloadClicks=0,reloads=0,failOnce=true;
        const storage={
            get length(){return store.size;},key(i){return [...store.keys()][i]??null;},
            getItem(k){return store.has(k)?store.get(k):null;},
            setItem(k,v){if(k===failedKey&&failOnce){failOnce=false;throw new Error('Simulated QuotaExceededError');}store.set(k,String(v));},
            removeItem(k){store.delete(k);}
        };
        const win={PegasusManifest:{workout:{}},location:{reload(){reloads++;}}};
        const doc={body:{appendChild(){}},createElement(){return {click(){downloadClicks++;},remove(){}}}};
        class FileReader {readAsText(file){filePromise=Promise.resolve(this.onload({target:{result:file.text}}));}}
        const sandbox={
            window:win,localStorage:storage,document:doc,FileReader,indexedDB:{},
            Blob,URL:{createObjectURL(){return 'blob:mock';},revokeObjectURL(){}},
            confirm:()=>true,alert(){},setTimeout:()=>{},console:{log(){},warn(){},error(){}},
            Date,JSON,Object,Map
        };
        vm.runInNewContext(read('backup.js'),sandbox);
        return {store,win,get clicks(){return downloadClicks;},get reloads(){return reloads;},
            async restore(value){
                win.importPegasusData({target:{files:[{size:200,text:JSON.stringify(value)}]}});
                await filePromise;
            }
        };
    }
    await checkAsync('valid backup merges without erasing unrelated data',async()=>{
        const ctx=restoreEnv({pegasus_weight:'74',pegasus_weekly_history:'keep',other_app:'unchanged'});
        await ctx.restore({localStorage:{pegasus_weight:'80',pegasus_rest_time:'90'}});
        assert.equal(ctx.store.get('pegasus_weight'),'80');
        assert.equal(ctx.store.get('pegasus_weekly_history'),'keep');
        assert.equal(ctx.store.get('other_app'),'unchanged');
        assert.equal(ctx.clicks,1);assert.equal(ctx.reloads,1);
    });
    await checkAsync('failed backup write rolls back all touched keys',async()=>{
        const ctx=restoreEnv({pegasus_weight:'74',pegasus_weekly_history:'keep',other_app:'unchanged'},'pegasus_rest_time');
        await ctx.restore({localStorage:{pegasus_weight:'80',pegasus_rest_time:'90'}});
        assert.equal(ctx.store.get('pegasus_weight'),'74');
        assert.equal(ctx.store.has('pegasus_rest_time'),false);
        assert.equal(ctx.store.get('pegasus_weekly_history'),'keep');
        assert.equal(ctx.store.get('other_app'),'unchanged');
        assert.equal(ctx.reloads,0);
    });
    await checkAsync('invalid backup cannot touch existing data',async()=>{
        const ctx=restoreEnv({pegasus_weight:'74'});
        await ctx.restore({localStorage:{arbitrary_key:'123'}});
        assert.equal(ctx.store.get('pegasus_weight'),'74');
        assert.equal(ctx.clicks,0);assert.equal(ctx.reloads,0);
    });
    check('existing gallery photos are never overwritten during restore', () => {
        const restore=read('backup.js');
        assert.ok(restore.includes('photos.get(photo.id)'));
        assert.ok(restore.includes('photos.add(photo)'));
        assert.ok(!restore.includes('photos.put(photo)'));
        assert.ok(!restore.includes('indexedDB.deleteDatabase('));
    });
    check('loader marks offline ready only when all assets succeeded', () => {
        const storageVersion = sw.match(/PEGASUS_STORAGE_VERSION\s*=\s*'([0-9]+)'/)?.[1];
        assert.ok(storageVersion);
        assert.ok(app.includes("readyKey: 'pegasus_permanent_assets_ready_v"+storageVersion+"'"));
        assert.ok(app.includes('const offlineVerified = this.total > 0 && this.ok >= this.total && this.skipped === 0'));
        assert.ok(app.includes("marker.skipped > 0 || marker.ok < marker.total"));
    });
    check('set counters are capped and workout finish cannot run twice',()=>{
        assert.ok(app.includes('window.__pegasusFinishingSession'));
        assert.ok(app.includes('Math.min(maxSets, previousDone + 1)'));
        assert.ok(app.includes('if (done > previousDone)'));
    });
    await checkAsync('network still works when Cache Storage rejects',async()=>{
        const handlers={};
        const ctx={
            URL,Request,Response,Headers,Blob,
            console:{warn(){},log(){}},
            self:{location:{origin:'https://example.test',href:'https://example.test/pegasus/sw.js'},addEventListener(type,fn){handlers[type]=fn;},clients:{async matchAll(){return[];}}},
            caches:{async open(){throw new Error('Cache unavailable')},async keys(){return[];}},
            fetch:async()=>new Response('live-file',{status:200,headers:{'Content-Type':'application/javascript'}})
        };
        vm.createContext(ctx);vm.runInContext(sw,ctx);
        let result=null;
        handlers.fetch({
            request:new Request('https://example.test/pegasus/app.js'),
            respondWith(promise){result=promise;},
            waitUntil(){}
        });
        assert.ok(result,'SW must intercept the request');
        const response=await result;
        assert.equal(response.status,200);
        assert.equal(await response.text(),'live-file');
    });
    check('close-grip uses its dedicated video with a tested fallback', () => {
        assert.ok(mapPart.includes('"Lat Pulldowns Close": "latpulldownsclose"'));
        assert.ok(app.includes('function fallbackPegasusCloseVideo('));
        assert.ok(app.includes('monitorPegasusCloseVideo(vid, src, label)'));
        assert.ok(app.includes("const fallback = 'videos/latpulldowns.mp4'"));
    });
    check('close-grip fallback is activated only if decoding fails or times out', () => {
        const start=app.indexOf('function getPegasusPlayableVideoSrc(');
        const end=app.indexOf('function attachPegasusVideoReadyHandlers(', start);
        assert.ok(start>=0 && end>start);
        const timers=[];
        const win={};
        const ctx={
            window:win,
            console:{warn(){}},
            normalizePegasusVideoSrc:s=>s,
            getPegasusSelectedVideoSrc:vid=>vid.src,
            loadPegasusVideoLocalFirst:async(vid,src)=>{vid.src=src;vid.load();},
            stopPegasusVideoWaiter(){},
            markPegasusVideoActuallyReady(){},
            setTimeout:fn=>{timers.push(fn);return timers.length;}
        };
        vm.createContext(ctx);
        vm.runInContext(app.slice(start,end),ctx);
        function fakeVideo(readyState,error){
            return {
                src:'videos/latpulldownsclose.mp4',
                readyState,error,
                getAttribute(){return this.src;},
                pause(){},
                load(){this.loads=(this.loads||0)+1},
                play(){return Promise.resolve();},
                addEventListener(){}
            };
        }
        const label={style:{},textContent:''};
        const good=fakeVideo(3,null);
        ctx.monitorPegasusCloseVideo(good,good.src,label);
        timers.pop()();
        assert.equal(good.src,'videos/latpulldownsclose.mp4');
        const bad=fakeVideo(0,{code:4});
        ctx.monitorPegasusCloseVideo(bad,bad.src,label);
        timers.pop()();
        assert.equal(bad.src,'videos/latpulldowns.mp4');
        assert.equal(win.__pegasusCloseVideoUnavailable,true);
        assert.equal(ctx.getPegasusPlayableVideoSrc('Lat Pulldowns Close','videos/latpulldownsclose.mp4'),'videos/latpulldowns.mp4');
        assert.equal(ctx.getPegasusPlayableVideoSrc('Lat Pulldowns','videos/latpulldowns.mp4'),'videos/latpulldowns.mp4');
        assert.equal(bad.loads,1);
    });
    check('malformed browser JSON does not crash or silently erase the original value', () => {
        const start=manifest.indexOf('window.PegasusSafeStorage =');
        const end=manifest.indexOf('window.PegasusManifest =',start);
        assert.ok(start>=0&&end>start);
        const raw=new Map([['pegasus_daily_progress','{malformed']]);
        const ctx={
            window:{},console:{error(){},warn(){}},
            localStorage:{getItem:k=>raw.get(k)??null,setItem(k,v){raw.set(k,String(v))}}
        };
        vm.createContext(ctx);
        vm.runInContext(manifest.slice(start,end),ctx);
        const saved=ctx.window.PegasusSafeStorage.readJSON('pegasus_daily_progress',{});
        assert.equal(typeof saved,'object');
        assert.equal(Object.keys(saved).length,0);
        assert.equal(raw.get('pegasus_daily_progress'),'{malformed');
    });
    check('storage quota failures warn once and leave old data intact', () => {
        const start=manifest.indexOf('window.PegasusSafeStorage =');
        const end=manifest.indexOf('window.PegasusManifest =',start);
        let warnings=0, errors=0;
        const ctx={
            window:{alert(){warnings++}},
            console:{error(){errors++},warn(){}},
            localStorage:{getItem:()=>null,setItem(){throw new Error('QuotaExceededError')}}
        };
        vm.createContext(ctx);
        vm.runInContext(manifest.slice(start,end),ctx);
        assert.equal(ctx.window.PegasusSafeStorage.write('pegasus_weight','80',true),false);
        assert.equal(ctx.window.PegasusSafeStorage.write('pegasus_weight','80',true),false);
        assert.equal(warnings,1);
        assert.ok(errors>=2);
    });
    check('diagnostic logging cannot recursively crash when storage is full', () => {
        const start=app.indexOf('window.pegasusLogs =');
        const end=app.indexOf("window.addEventListener('error'",start);
        assert.ok(start>=0 && end>start);
        const messages=[];
        const mockConsole={error(...args){messages.push(args)},warn(...args){messages.push(args)}};
        const ctx={
            window:{PegasusSafeStorage:{readJSON:()=>[]}},
            console:mockConsole,
            localStorage:{setItem(){throw new Error('QuotaExceededError')}},
            P_M:{system:{}},Date
        };
        vm.createContext(ctx);
        vm.runInContext(app.slice(start,end),ctx);
        assert.doesNotThrow(()=>vm.runInContext("console.error('broken');console.warn('error')",ctx));
        assert.equal(messages.length,2);
    });
    await checkAsync('offline weather service cannot interrupt PEGASUS',async()=>{
        const weather=read('weather.js');
        const memory=new Map([['pegasus_weather_code','61']]);
        const ctx={
            window:{PegasusSafeStorage:{write(){return true;}}},
            localStorage:{getItem:k=>memory.get(k)||null},
            document:{addEventListener(){},querySelector:()=>({textContent:'',innerText:''})},
            console:{warn(){},log(){}},
            fetch:async()=>{throw new Error('Network unavailable')},
            Date,AbortSignal
        };
        vm.createContext(ctx);vm.runInContext(weather,ctx);
        await ctx.window.updateWeatherUI();
        assert.equal(memory.get('pegasus_weather_code'),'61');
        assert.equal(ctx.window.isRaining(),true);
    });
    check('optional reporting failure does not prevent workout completion UI',()=>{
        assert.ok(app.includes("console.error('PEGASUS: optional reporting failed"));
        const reporting=read('reporting.js');
        assert.ok(reporting.includes("PEGASUS EMAIL: storage unavailable"));
        assert.ok(reporting.includes("PEGASUS EMAIL: EmailJS did not load"));
    });
    // Phase 2: social vault PIN hashing, legacy migration and SRI pinning.
    await checkAsync('social PIN migrates from plaintext to salted hash and still unlocks', async () => {
        const social = read('mobile/social-mobile.js');
        const makeVault = (initialPin) => {
            const store = new Map(initialPin ? [['pegasus_master_pin', initialPin]] : []);
            const el = () => ({ value: '', innerHTML: '', style: {}, focus() {} });
            const elements = {};
            ['socialPinInput','socialLockScreen','socialSecureArea','pinError',
             'social-content','addSocialForm','btnAddSocial','newSocialName','btnSortSocial']
                .forEach(id => { elements[id] = el(); });
            const alerts = [];
            const ctx = {
                window: {
                    crypto: require('node:crypto').webcrypto,
                    PegasusSafeStorage: { readJSON: (k, fb) => { try { const v = JSON.parse(store.get(k)); return v == null ? fb : v; } catch (_) { return fb; } } },
                    PegasusMobileSafe: { escapeJsString: v => JSON.stringify(String(v)) }
                },
                document: { addEventListener() {}, getElementById: id => elements[id] || null },
                localStorage: {
                    getItem: k => store.has(k) ? store.get(k) : null,
                    setItem: (k, v) => store.set(k, String(v))
                },
                alert: msg => alerts.push(String(msg)),
                btoa, atob, TextEncoder, setTimeout, console
            };
            vm.createContext(ctx); vm.runInContext(social, ctx);
            return { store, elements, alerts, social: ctx.window.PegasusSocial };
        };

        // Legacy plaintext: wrong PIN must not migrate or unlock.
        let v = makeVault('1234');
        v.elements.socialPinInput.value = '9999';
        await v.social.verifyPin();
        assert.equal(v.store.get('pegasus_master_pin'), '1234', 'wrong PIN must not migrate');
        assert.equal(v.elements.pinError.style.display, 'block');
        assert.notEqual(v.elements.socialSecureArea.style.display, 'block');

        // Legacy plaintext: correct PIN unlocks and migrates to a hash.
        v.elements.socialPinInput.value = '1234';
        await v.social.verifyPin();
        const migrated = v.store.get('pegasus_master_pin');
        assert.ok(migrated.startsWith('pbkdf2-sha256$'), 'PIN stored as PBKDF2 hash');
        assert.ok(!migrated.includes('1234'), 'plaintext PIN no longer stored');
        assert.equal(v.elements.socialSecureArea.style.display, 'block');
        assert.equal(v.elements.socialPinInput.value, '');

        // Hashed PIN: same PIN unlocks again, wrong PIN is rejected.
        v.social.lockVault();
        v.elements.socialPinInput.value = '0000';
        await v.social.verifyPin();
        assert.equal(v.elements.pinError.style.display, 'block');
        v.elements.socialPinInput.value = '1234';
        await v.social.verifyPin();
        assert.equal(v.elements.socialSecureArea.style.display, 'block');
        assert.equal(v.store.get('pegasus_master_pin'), migrated, 'hash is stable across unlocks');

        // First-time setup stores a hash, never the plaintext PIN.
        v = makeVault(null);
        v.elements.socialPinInput.value = '12';
        await v.social.verifyPin();
        assert.equal(v.store.has('pegasus_master_pin'), false, 'short PIN is not stored');
        v.elements.socialPinInput.value = '5678';
        await v.social.verifyPin();
        assert.ok(v.store.get('pegasus_master_pin').startsWith('pbkdf2-sha256$'));
        assert.equal(v.elements.socialSecureArea.style.display, 'block');
    });
    check('EmailJS CDN is pinned with SRI on desktop and mobile', () => {
        const sri = 'https://cdn.jsdelivr.net/npm/@emailjs/browser@3.12.1/dist/email.min.js" integrity="sha384-';
        assert.ok(html.includes(sri), 'desktop EmailJS SRI');
        assert.ok(mobile.includes(sri), 'mobile EmailJS SRI');
        assert.ok(!html.includes('@emailjs/browser@3/dist'), 'no floating EmailJS version on desktop');
        assert.ok(!mobile.includes('@emailjs/browser@3/dist'), 'no floating EmailJS version on mobile');
    });
    check('offline fallback cache excludes dead modules and covers the app shell', () => {
        assert.ok(!app.includes("'./mobile/biometrics-mobile.js'"), 'dead biometrics module not cached');
        assert.ok(app.includes("'./mobile/shell-layout-mobile.js'"), 'shell layout in fallback cache');
        assert.ok(app.includes("'./mobile/pegasus-hero.webp'"), 'hero in fallback cache');
        assert.ok(!sw.includes('biometrics-mobile'), 'dead biometrics module not in SW cache');
        assert.ok(!sw.includes('cloudSync'), 'legacy cloudSync not in SW cache');
    });
    check('legacy cloudSync removed and not referenced by loaded entry points or cache', () => {
        assert.ok(!fs.existsSync(path.join(ROOT, 'cloudSync.js')), 'cloudSync.js deleted from repository');
        for (const [name, content] of [['index.html', html], ['mobile/mobile.html', mobile], ['sw.js', sw], ['app.js', app]]) {
            assert.ok(!content.includes('cloudSync.js'), name + ' does not load cloudSync.js');
        }
    });
    check('package.json test script runs the safety regression suite', () => {
        const pkg = JSON.parse(read('package.json'));
        assert.equal(pkg.private, true);
        assert.equal(pkg.scripts.test, 'node tests/safety-regression.cjs');
        assert.ok(!pkg.dependencies || !Object.keys(pkg.dependencies).length, 'no runtime dependencies added');
        assert.ok(read('.gitignore').includes('node_modules/'));
    });
    // Evaluate SW in a mock service worker, without network or the user's browser data.
    await checkAsync('PWA failed downloads are not marked complete',async()=>{
        const cached=new Map();
        const cache={async match(r){return cached.get(r.url)||null;},async put(r,response){cached.set(r.url,response);},async keys(){return [...cached.keys()].map(url=>new Request(url));}};
        const calls=[];
        const context={
            URL,Request,Response,Headers,Blob,console:{warn(){},log(){}},
            self:{location:{origin:'https://example.test',href:'https://example.test/pegasus/sw.js'},addEventListener(){},clients:{async matchAll(){return[];}}},
            caches:{async open(){return cache;},async keys(){return ['pegasus-permanent-local-v310'];},async delete(){}},
            fetch:async()=>{throw new Error('No external network')}
        };
        vm.createContext(context);vm.runInContext(sw,context);
        vm.runInContext("cacheOnePermanentAsset=async()=>({ok:false,skipped:true,size:0});",context);
        await vm.runInContext("runPermanentLocalDownload()",context);
        const metaKey=[...cached.keys()].find(x=>x.includes('__pegasus_permanent_cache_meta__'));
        assert.ok(metaKey,'Partial audit metadata is persisted for the retry window');
        const partialMeta=await cached.get(metaKey).clone().json();
        assert.ok(partialMeta.skipped>0,'Skipped assets must not report offline-ready metadata');
        assert.ok(partialMeta.ok<partialMeta.total,'Partial download must not look complete');
        cached.delete(metaKey); // simulate the six-hour retry window having passed
        vm.runInContext("cacheOnePermanentAsset=async()=>({ok:true,cached:true,size:0});",context);
        await vm.runInContext("runPermanentLocalDownload()",context);
        assert.equal([...cached.keys()].some(x=>x.includes('__pegasus_permanent_cache_meta__')),true);
        // The next app opening must reuse the saved completion marker and
        // perform zero per-asset network/cache download attempts.
        vm.runInContext("globalThis.__downloadAttempts=0;cacheOnePermanentAsset=async()=>{globalThis.__downloadAttempts++;return {ok:true,size:0}};",context);
        await vm.runInContext("runPermanentLocalDownload()",context);
        assert.equal(context.__downloadAttempts,0,'Completed preload was unexpectedly restarted');
    });
    console.log(n+' safety regression checks passed');
}
main().catch(err=>{console.error(err);process.exitCode=1;});
