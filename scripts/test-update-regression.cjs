// scripts/test-update-regression.cjs
const fs=require('node:fs'), fsp=require('node:fs/promises'), path=require('node:path'), os=require('node:os'), crypto=require('node:crypto'), assert=require('node:assert/strict'), {EventEmitter}=require('node:events');
const ts=require(path.resolve('node_modules/typescript'));
const {publicKey,privateKey}=crypto.generateKeyPairSync('ed25519');
const config={releaseRoot:'https://github.com/shigh-dev/MetaBase-Releases/releases',publicKey:publicKey.export({format:'der',type:'spki'}).toString('base64'),product:'af.metabase.app',stable:/^(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})$/,artifact:v=>'metabase-'+v+'-setup.exe'};
const contractPath='src/shared/contracts/update/update.ts';
function compile(file, deps={}) {
 const src=fs.readFileSync(file,'utf8');
 const out=ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const m={exports:{}};new Function('require','module','exports',out)(name=>name in deps?deps[name]:require(name),m,m.exports);return m.exports;
}
const mod=(name,deps)=>compile('src/main/modules/update/'+name+'.ts',deps);
const contracts=compile(contractPath);
const state=mod('update.state',{'../../../shared/contracts/update/update':contracts});
const integrity=mod('update.integrity',{'./update.config':config});
const fixture=Buffer.from('MetaBase signed installer fixture');
function release(v='1.0.1'){return {app:config.product,arch:process.arch,version:v,size:fixture.length,sha512:crypto.createHash('sha512').update(fixture).digest('base64'),notes:'test',date:new Date().toISOString()}}
function signed(r=release()){const payload=JSON.stringify(r);return JSON.stringify({payload,signature:crypto.sign(null,Buffer.from(payload),privateKey).toString('base64')})}
let chromiumCalls=0;
const electron={app:{getVersion:()=> '1.0.1',getPath:()=>os.tmpdir()},net:{request(opts){
 assert.equal(opts.redirect,'manual');chromiumCalls++;
 const req=new EventEmitter();req.abort=()=>{req.emit('abort');req.emit('close')};req.followRedirect=()=>{};
 req.end=()=>queueMicrotask(()=>{req.emit('redirect',302,'GET','https://release-assets.githubusercontent.com/asset',{});const r=new EventEmitter();r.statusCode=200;req.emit('response',r);r.emit('data',Buffer.from(signed()));r.emit('end');req.emit('close')});return req;
}}};
const transport=mod('update.transport',{'electron':electron,'./update.state':state});
const releaseMod=mod('update.release',{'electron-updater':{Provider:class{}},'./update.config':config,'./update.integrity':integrity,'./update.transport':transport,'./update.state':state});
const full=mod('update.download',{'electron':electron,'./update.config':config,'./update.integrity':integrity,'./update.release':releaseMod,'./update.transport':transport,'./update.state':state});
let count=0; async function test(name,run){await run();count++;console.log('PASS '+name)}
const realFetch=global.fetch;
async function main(){
 await test('same, newer, older numeric comparison',async()=>{assert.equal(releaseMod.compareVersion('1.0.1','1.0.1'),0);assert.ok(releaseMod.compareVersion('1.0.10','1.0.2')>0);assert.ok(releaseMod.compareVersion('1.0.0','1.0.1')<0)});
 await test('signed manifest via two redirects',async()=>{let n=0;global.fetch=async()=>++n===1?new Response(null,{status:302,headers:{location:'/shigh-dev/MetaBase-Releases/releases/download/v1.0.1/metabase-update.json'}}):n===2?new Response(null,{status:302,headers:{location:'https://release-assets.githubusercontent.com/a'}}):new Response(signed());assert.equal((await releaseMod.getSignedRelease()).version,'1.0.1');assert.equal(n,3)});
 await test('HTTP redirect blocked',async()=>{global.fetch=async()=>new Response(null,{status:302,headers:{location:'http://github.com/a'}});await assert.rejects(()=>releaseMod.getSignedRelease(),e=>e.code==='UPDATE_INVALID')});
 await test('untrusted host blocked',async()=>{global.fetch=async()=>new Response(null,{status:302,headers:{location:'https://evil.example/a'}});await assert.rejects(()=>releaseMod.getSignedRelease(),e=>e.code==='UPDATE_INVALID')});
 await test('redirect loop blocked',async()=>{global.fetch=async()=>new Response(null,{status:302,headers:{location:'https://github.com/loop'}});await assert.rejects(()=>releaseMod.getSignedRelease(),e=>e.code==='UPDATE_INVALID')});
 await test('404 correctly classified',async()=>{global.fetch=async()=>new Response(null,{status:404});await assert.rejects(()=>releaseMod.getSignedRelease(),e=>e.code==='UPDATE_MISSING')});
 await test('oversized manifest blocked',async()=>{global.fetch=async()=>new Response('x'.repeat(32769));await assert.rejects(()=>releaseMod.getSignedRelease(),e=>e.code==='UPDATE_INVALID')});
 await test('signature tamper blocked without fallback',async()=>{let n=chromiumCalls;global.fetch=async()=>new Response(signed().replace('test','evil'));await assert.rejects(()=>releaseMod.getSignedRelease(),e=>e.code==='UPDATE_INVALID');assert.equal(chromiumCalls,n)});
 await test('wrong architecture rejected',async()=>{global.fetch=async()=>new Response(signed({...release(),arch:process.arch==='arm64'?'x64':'arm64'}));await assert.rejects(()=>releaseMod.getSignedRelease(),e=>e.code==='UPDATE_INVALID')});
 await test('Node connection failure uses Chromium fallback',async()=>{let before=chromiumCalls;global.fetch=async()=>{throw Object.assign(Error('fetch failed'),{cause:{code:'ECONNRESET'}})};assert.equal((await releaseMod.getSignedRelease()).version,'1.0.1');assert.equal(chromiumCalls,before+1)});
 await test('HTTP 503 uses Chromium fallback',async()=>{global.fetch=async()=>new Response(null,{status:503});assert.equal((await releaseMod.getSignedRelease()).version,'1.0.1')});
 await test('provider stays pinned to verified manifest',async()=>{const P=releaseMod.providerFor(release('1.0.2')),p=new P(null,null,{});const i=await p.getLatestVersion();assert.equal(i.version,'1.0.2');assert.equal(p.resolveFiles(i)[0].url.pathname.endsWith('/v1.0.2/metabase-1.0.2-setup.exe'),true);i.version='1.0.3';assert.throws(()=>p.resolveFiles(i),e=>e.code==='UPDATE_INVALID')});
 await test('full download verifies signed hash and size',async()=>{global.fetch=async()=>new Response(fixture);const d=await full.downloadFull(release('1.0.2'),new AbortController().signal,()=>{});assert.deepEqual(fs.readFileSync(d.path),fixture);await d.cleanup();assert.ok(!fs.existsSync(d.path))});
 await test('full download rejects altered file',async()=>{global.fetch=async()=>new Response(Buffer.alloc(fixture.length,1));await assert.rejects(()=>full.downloadFull(release(),new AbortController().signal,()=>{}),e=>e.code==='UPDATE_INVALID')});
 await test('full download rejects oversized file',async()=>{global.fetch=async()=>new Response(Buffer.alloc(fixture.length+1));await assert.rejects(()=>full.downloadFull(release(),new AbortController().signal,()=>{}),e=>e.code==='UPDATE_INVALID')});
 await test('cancel before full download',async()=>{const c=new AbortController();c.abort();await assert.rejects(()=>full.downloadFull(release(),c.signal,()=>{}))});
 await test('error categories isolated',async()=>{assert.equal(state.failure(new Error('something internal')),'UPDATE_INTERNAL');assert.equal(state.failure(Object.assign(Error('disk'),{code:'ENOSPC'})),'UPDATE_STORAGE');assert.equal(state.failure(Object.assign(Error('bad cert'),{code:'ERR_UPDATER_INVALID_SIGNATURE'})),'UPDATE_INVALID');assert.equal(state.failure(new state.UpdateFault('UPDATE_REMOTE','HTTP_503')),'UPDATE_REMOTE')});
 class Token{cancelled=false;cancel(){this.cancelled=true;this.onCancel?.()}}
 class Engine extends EventEmitter{installerPath='/fake/metabase-1.0.2-setup.exe';async checkForUpdates(){return {isUpdateAvailable:true,updateInfo:{version:'1.0.2'}}}async downloadUpdate(token){if(this.mode==='cancel')return new Promise((resolve,reject)=>token.onCancel=()=>reject(Error('cancelled')));return [this.installerPath]}}
 class RpcFault extends Error{}
 let mode='normal', next='1.0.2', launched=0;
 function runtime(){class E extends Engine{mode=mode}
  return mod('update.runtime',{'electron':electron,'electron-updater':{NsisUpdater:E,CancellationToken:Token},'../../platform/ipc/rpc-router':{RpcFault},'./update.release':{...releaseMod,getSignedRelease:async()=>release(next)},'./update.state':state,'./update.integrity':{verifyInstaller:async()=>{}},'./update.install':{prepareInstall:async(_id,check,launch)=>{await check();await launch()},launchVerifiedInstaller:async()=>{launched++}},'./update.access':{authorizeUpdate:async()=>{}},'./update.config':config,'./update.download':full}).updateRuntime
 }
 async function wait(r,phase){for(let i=0;i<100;i++){if(r.status().phase===phase)return;await new Promise(x=>setImmediate(x))}throw Error('phase not reached '+JSON.stringify(r.status()))}
 await test('current version does not enter downloader',async()=>{next='1.0.1';let r=runtime();r.check();await wait(r,'current');assert.throws(()=>r.download())});
 await test('older release does not downgrade',async()=>{next='1.0.0';let r=runtime();r.check();await wait(r,'current');assert.throws(()=>r.download())});
 await test('new release download and explicit installation',async()=>{next='1.0.2';mode='normal';let r=runtime();r.check();await wait(r,'available');r.download();await wait(r,'ready');await r.install({senderId:1});assert.equal(launched,1)});
 await test('cancel returns to available',async()=>{next='1.0.2';mode='cancel';let r=runtime();r.check();await wait(r,'available');r.download();await new Promise(x=>setImmediate(x));r.cancel();await wait(r,'available');assert.equal(r.status().percent,0)});
 console.log('TOTAL PASS '+count);
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>{global.fetch=realFetch});
