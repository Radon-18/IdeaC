import {ChevronDown,type LucideIcon} from 'lucide-react';
import type {ReactNode} from 'react';

export function SettingsGroup({title,icon:Icon,children,initiallyOpen}:{title:string;icon:LucideIcon;children:ReactNode;initiallyOpen?:boolean}){
 return <details className="settings-group" open={initiallyOpen}>
  <summary aria-label={title}><span className="settings-group-icon"><Icon size={20}/></span><span className="settings-group-title"><b>{title}</b></span><ChevronDown size={18}/></summary>
  <div className="settings-group-content">{children}</div>
 </details>;
}
