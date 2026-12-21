import {useStore} from '../state';
export function ViewModePicker(){
 const {viewMode,setViewMode,notify}=useStore();
 return <fieldset className="view-mode-picker"><legend>首页模式</legend><div>{([['minimal','极简'],['classic','星图']] as const).map(([mode,label])=><button type="button" key={mode} aria-pressed={viewMode===mode} onClick={()=>{if(!setViewMode(mode))notify('本次已切换，但设备暂时无法记住选择。');}}>{label}</button>)}</div></fieldset>;
}
