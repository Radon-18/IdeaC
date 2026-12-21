import {useEffect,useState} from 'react';
import {readViewMode,writeViewMode,VIEW_MODE_KEY,type ViewMode} from '../data/view-mode';
export function useViewMode(){
 const [viewMode,setMode]=useState<ViewMode>(readViewMode);
 useEffect(()=>{const update=(e:StorageEvent)=>{if(e.key===VIEW_MODE_KEY)setMode(readViewMode());};window.addEventListener('storage',update);return()=>window.removeEventListener('storage',update);},[]);
 return {viewMode,setViewMode:(mode:ViewMode)=>{setMode(mode);return writeViewMode(mode);}};
}
