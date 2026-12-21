import {execFileSync, spawnSync} from 'node:child_process';
import {mkdtempSync, writeFileSync, mkdirSync, copyFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {test,expect} from 'vitest';

function check(files: Record<string,string>, staged=false) {
 const cwd=mkdtempSync(join(tmpdir(),'ideac-audit-'));
 try {
  const git=(...args:string[])=>execFileSync('git',args,{cwd,stdio:'ignore'});
  git('init','-q');
  copyFileSync('.gitignore',join(cwd,'.gitignore'));
  mkdirSync(join(cwd,'dist'));
  for (const [name,value] of Object.entries(files)) writeFileSync(join(cwd,name),value);
  if(staged){
   git('add','--force','app.js');
   writeFileSync(join(cwd,'app.js'),'clean content');
  }
  const result=spawnSync(process.execPath,[resolve('scripts/check-secrets.mjs')],{cwd,encoding:'utf8'});
  return {status:result.status,log:result.stdout+result.stderr};
 } finally {rmSync(cwd,{recursive:true,force:true});}
}
test('public trees allow empty examples and offline builds',()=>{
 expect(check({'.env.example':'VITE_SUPABASE_URL=\n','dist/main.js':'offline'}).status).toBe(0);
});
test('a community token in output fails the scan without printing it',()=>{
 const value='fictional-' + 'credential'.repeat(3);
 const result=check({'.env.server.local':'PUBLIC_AI_TOKEN='+value,'dist/main.js':value});
 expect(result.log).not.toContain(value);
 expect(result.status).toBe(1);
});
test('a staged secret cannot be hidden by a clean working copy',()=>{
 const value='temporary-' + 'value'.repeat(6);
 const result=check({'.env.server.local':'DEEPSEEK_API_KEY='+value,'app.js':value},true);
 expect(result.log).not.toContain(value);
 expect(result.status).toBe(1);
});
test('unconfigured provider tokens in source are caught by pattern',()=>{
 const fake=['sk','abcdef1234567890'.repeat(2)].join('-');
 const result=check({'app.js':fake});
 expect(result.log).not.toContain(fake);
 expect(result.status).toBe(1);
});
test('non-empty server credentials in example files fail the scan',()=>{
 expect(check({'.env.server.example':'PUBLIC_AI_TOKEN=not-a-real-example'}).status).toBe(1);
});
