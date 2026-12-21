import { mkdir,readFile,writeFile,rename } from 'node:fs/promises';
import { join } from 'node:path';
import { dayInShanghai } from '../supabase/functions/_shared/jobs.ts';
import type { LocalJournal,LocalResult } from './local-api.ts';
export class FileJournal implements LocalJournal {
 constructor(private directory:string){}
 private async read(name:string){try{return await readFile(join(this.directory,name),'utf8');}catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return null;throw e;}}
 private async write(name:string,value:unknown){await mkdir(this.directory,{recursive:true});const path=join(this.directory,name);await writeFile(`${path}.tmp`,JSON.stringify(value),{encoding:'utf8',mode:0o600});await rename(`${path}.tmp`,path);}
 async get(id:string){if(!/^[0-9a-f-]{36}$/i.test(id))throw new Error('Invalid request ID');const value=await this.read(`${id}.json`);return value?JSON.parse(value) as LocalResult:undefined;}
 async put(id:string,result:LocalResult){if(!/^[0-9a-f-]{36}$/i.test(id))throw new Error('Invalid request ID');await this.write(`${id}.json`,result);}
 private async usage(){const text=await this.read('budget.json');const old=text?JSON.parse(text) as {day:string;calls:number}:null;const day=dayInShanghai();const calls=old?.day===day?old.calls:0;if(!Number.isInteger(calls)||calls<0)throw new Error('本机预算文件损坏，请检查');return {day,calls};}
 async available(limit:number){return (await this.usage()).calls<limit;}
 async reserve(limit:number){const {day,calls}=await this.usage();if(calls>=limit)return false;await this.write('budget.json',{day,calls:calls+1});return true;}
}
