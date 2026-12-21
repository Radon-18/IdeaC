type PreferencesStore={get:(o:{key:string})=>Promise<{value:string|null}>;set:(o:{key:string;value:string})=>Promise<void>;remove:(o:{key:string})=>Promise<void>};
export function nativeAuthStorage(preferences:PreferencesStore,legacy:Pick<Storage,'getItem'|'removeItem'>){
 return {
  async getItem(key:string){const saved=await preferences.get({key});if(saved.value!==null)return saved.value;const old=legacy.getItem(key);if(old!==null){await preferences.set({key,value:old});legacy.removeItem(key);}return old;},
  async setItem(key:string,value:string){await preferences.set({key,value});legacy.removeItem(key);},
  async removeItem(key:string){legacy.removeItem(key);await preferences.remove({key});}
 };
}
