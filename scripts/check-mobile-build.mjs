import {readFile,readdir,access} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {join} from 'node:path';
const config=JSON.parse(await readFile('android/app/src/main/assets/capacitor.config.json','utf8'));
assert.equal(config.appName,'IdeaC');assert.equal(config.appId,'app.ideac.personal');assert.equal(config.server?.url,undefined,'APK must bundle assets, never load a PC URL');assert.equal(config.server?.cleartext,undefined);
async function scan(dir){for(const file of await readdir(dir,{withFileTypes:true})){const path=join(dir,file.name);if(file.isDirectory())await scan(path);else if(/\.(js|html|json)$/.test(file.name)){const source=await readFile(path,'utf8');assert(!source.includes('/api/local/'),'Local AI routes must be eliminated from native assets');assert(!/127\.0\.0\.1:8787|localhost:8787/.test(source),'No desktop backend dependency');assert(!/navigator\.serviceWorker\.register\(/.test(source),'No service worker in native WebView');}}}
for(const dir of ['dist-native','android/app/src/main/assets/public']){await scan(dir);await assert.rejects(access(join(dir,'sw.js')),'Native build must not ship a service worker');}
execFileSync(process.execPath,['scripts/check-secrets.mjs'],{stdio:'inherit',windowsHide:true});
console.log('Native assets: bundled locally, no local AI endpoint, no service worker, no server keys.');
