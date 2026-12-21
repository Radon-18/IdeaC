export type ViewMode='minimal'|'classic';
export const VIEW_MODE_KEY='ideac:view-mode';
export function readViewMode():ViewMode{try{return localStorage.getItem(VIEW_MODE_KEY)==='classic'?'classic':'minimal';}catch{return 'minimal';}}
export function writeViewMode(mode:ViewMode){try{localStorage.setItem(VIEW_MODE_KEY,mode);return true;}catch{return false;}}
