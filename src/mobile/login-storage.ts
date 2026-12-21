type LoginStorage=Pick<Storage,'getItem'|'setItem'|'removeItem'>;
// Probe a fresh disposable key without touching any existing session.
export function canSaveLogin(storage?:LoginStorage):boolean{
 const key=`ideac-storage-check-${crypto.randomUUID()}`;
 try{storage??=globalThis.localStorage;storage.setItem(key,key);return storage.getItem(key)===key;}
 catch{return false;}
 finally{try{storage?.removeItem(key);}catch{/* Storage unavailable. */}}
}
