import {readFileSync, readdirSync, existsSync, lstatSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {parseEnv} from 'node:util';
import {join} from 'node:path';

// Only filenames and counts may reach stdout. Never show the matched value.
const sensitive=/(?:KEY|SECRET|PASSWORD|TOKEN|PRIVATE_AI_OWNER_ID|BALANCE_VIEWER_ID|PUBLIC_AI_ACCOUNT|DATABASE_URL|DB_URL)$/i;
const values=new Set();
function collect(env){
 for(const [key,value] of Object.entries(env)) {
  if(sensitive.test(key)&&!/(ANON_KEY|PUBLISHABLE_KEY|PUBLIC_KEY)$/.test(key)&&value?.length>=8)values.add(value);
 }
}
collect(process.env);
for(const path of [...readdirSync('.').filter(f=>/^\.env($|\.)/.test(f)&&!f.endsWith('.example')),'.cache/daily-brief-20261029/notification-secrets.env']){
 if(existsSync(path)&&lstatSync(path).isFile())collect(parseEnv(readFileSync(path,'utf8')));
}
const git=(args,input)=>execFileSync('git',args,{input,stdio:['pipe','pipe','ignore'],windowsHide:true,maxBuffer:96*1024*1024});
if(git(['rev-parse','--show-prefix']).toString().trim())throw Error('Run in the repository root');
const listed=(...args)=>git(['ls-files','-z',...args]).toString().split('\0').filter(Boolean);
const candidates=new Set(listed('--cached','--others','--exclude-standard'));
const exposed=new Set();
const forbidden=/(?:^|\/)(?:\.env(?:\..*)?|\.codex|\.wrangler|\.cache|\.local-runtime|\.npmrc|local\.properties|google-services\.json|GoogleService-Info\.plist|.*\.(?:env|pem|p12|pfx|key|keystore|jks|mobileprovision|mobileconfig|ipa|apk|aab|sqlite|db|bak))(?:\/|$)/i;
const credential=/\b(?:sk-(?:proj-)?[a-zA-Z0-9_-]{20,}|sb_secret_[\w-]{16,}|gh[pousr]_[a-zA-Z0-9]{30,}|github_pat_[\w]{35,}|tvly-[\w-]{20,}|eyJ[\w-]{8,}\.eyJ[\w-]{10,}\.[\w-]{16,})|-----BEGIN (?:[A-Z]+ )*PRIVATE KEY-----/;
function inspect(path,bytes){
 const example=/^\.env(?:\.server)?\.example$/.test(path);
 if(!example&&forbidden.test(path))exposed.add(path);
 const text=bytes.toString('utf8');
 if(example&&Object.entries(parseEnv(text)).some(([k,v])=>sensitive.test(k)&&v.trim()))exposed.add(path);
 if(credential.test(text)||Array.from(values).some(value=>bytes.includes(Buffer.from(value))))exposed.add(path);
}
function addBuild(dir){
 if(!existsSync(dir))return;
 if(lstatSync(dir).isSymbolicLink())throw Error('Cannot scan linked output');
 for(const entry of readdirSync(dir,{withFileTypes:true})){
  const path=join(dir,entry.name);
  if(entry.isDirectory())addBuild(path);
  else candidates.add(path);
 }
}
for(const path of ['dist','dist-native','android/app/src/main/assets/public','ios/App/App/public'])addBuild(path);
for(const path of candidates){
 if(!existsSync(path))continue;
 if(!lstatSync(path).isFile()){exposed.add(path);continue;}
 inspect(path.replaceAll('\\','/'),readFileSync(path));
}
// The index can differ from disk. Read only object IDs obtained from Git.
const staged=listed('--stage').map(row=>{
 const [mode,sha]=row.split(' ');
 const path=row.slice(row.indexOf('\t')+1);
 if(!['100644','100755'].includes(mode)||!/^[a-f0-9]{40,64}$/.test(sha))throw Error('Unreviewed Git entry');
 return {sha,path};
});
if(staged.length){
 const batch=git(['cat-file','--batch'],staged.map(s=>s.sha+'\n').join(''));
 let offset=0;
 for(const {sha,path} of staged){
  const end=batch.indexOf(10,offset);
  const [id,type,length]=batch.subarray(offset,end).toString().split(' ');
  if(id!==sha||type!=='blob'||!/^\d+$/.test(length)||end<0||end+Number(length)+2>batch.length)throw Error('Incomplete Git batch');
  inspect(path,batch.subarray(end+1,end+1+Number(length)));
  offset=end+Number(length)+2;
 }
}
const expected=['.env.server.local','.env.local','.local-runtime/check.json','private.p12','.wrangler/state.json','.codex/config.toml'];
const ignored=git(['check-ignore','--no-index','-z','--stdin'],expected.join('\0')+'\0').toString().split('\0').filter(Boolean);
if(ignored.length!==expected.length)throw Error('Missing local file exclusions');
console.log(JSON.stringify({files:candidates.size,staged:staged.length,configuredValues:values.size,failed:[...exposed]}));
if(exposed.size)process.exitCode=1;
