import {useEffect,useRef} from 'react';
import {Capacitor} from '@capacitor/core';
import {cloud} from '../cloud';

// A single back path shared by the Android bridge and executable browser tests.
export function useNativeShell(returnHome:()=>boolean,dismissPending:()=>boolean){
 const latest=useRef({returnHome,dismissPending});latest.current={returnHome,dismissPending};
 useEffect(()=>{
  const back=async()=>{
   const dialogs=[...document.querySelectorAll<HTMLDialogElement>('dialog[open]')];
   if(dialogs.length){dialogs.at(-1)!.dispatchEvent(new Event('cancel',{cancelable:true}));return;}
   if(latest.current.dismissPending())return;
   if(!window.dispatchEvent(new Event('ideac:dismiss',{cancelable:true})))return;
   if(latest.current.returnHome())return;
   if(Capacitor.getPlatform()==='android'){const {App}=await import('@capacitor/app');await App.minimizeApp();}
  };
  window.addEventListener('ideac:native-back',back);
  let disposed=false;const cleanups:(()=>Promise<void>)[]=[];
  if(Capacitor.isNativePlatform())void import('@capacitor/app').then(async({App})=>{
   const listeners=[await App.addListener('appStateChange',({isActive})=>{
    window.dispatchEvent(new CustomEvent('ideac:activity',{detail:isActive}));
    if(isActive){cloud.client?.auth.startAutoRefresh();window.dispatchEvent(new Event('online'));}
    else cloud.client?.auth.stopAutoRefresh();
   })];
   if(Capacitor.getPlatform()==='android')listeners.push(await App.addListener('backButton',()=>window.dispatchEvent(new Event('ideac:native-back'))));
   for(const listener of listeners){if(disposed)await listener.remove();else cleanups.push(()=>listener.remove());}
  });
  return()=>{disposed=true;window.removeEventListener('ideac:native-back',back);for(const cleanup of cleanups)void cleanup();};
 },[]);
}
