import type {Settings} from '../domain';
import {mix,readableText,readableTone,validColor} from './colors';
export type CustomTheme=NonNullable<Settings['customTheme']>;
export type ThemePalette={name:string;note:string;mode:'light'|'dark';bg:string;surface:string;soft:string;ink:string;muted:string;accent:string;action:string;softAction:string;onAccent:string;line:string;glow:string;glow2:string;nodes:readonly string[]};
function palette(name:string,note:string,color:string,background:string):ThemePalette{
 const dark=readableText(background)==='#ffffff',surface=mix(background,dark?'#364456':'#ffffff',dark?.14:.75),ink=readableTone(dark?'#eaf0fa':'#263344',background);
 return {name,note,mode:dark?'dark':'light',bg:background,surface,soft:mix(background,color,dark?.18:.12),ink,muted:readableTone(mix(ink,background,.24),background),accent:color,onAccent:readableText(color),action:readableTone(color,surface),softAction:readableTone(color,mix(background,color,dark?.18:.12)),line:mix(background,ink,.22),glow:mix(background,color,dark?.28:.24),glow2:mix(background,color,dark?.12:.1),nodes:[mix(color,'#ffffff',.35),mix(color,'#74dacb',.5),mix(color,'#baa3ed',.5),mix(color,'#f5b4d0',.5),mix(color,'#efcf89',.5)]};
}
export const themes={
 mist:palette('青雾','清爽蓝白 · 简洁日常','#397ac8','#f3f8ff'),
 midnight:palette('深海','深邃藏蓝 · 安静专注','#68b9ff','#0b172b'),
 forest:palette('林间','沉稳墨绿 · 自然质感','#80c9a0','#11291f'),
 rose:palette('玫瑰','明亮玫粉 · 温柔鲜活','#c7457d','#fff1f6'),
 lavender:palette('暮紫','梦幻紫藤 · 自由想象','#8257c3','#f5edff'),
 apricot:palette('暖杏','温暖橙杏 · 轻快日常','#bd641f','#fff5e7')
};
export type ThemeId=keyof typeof themes|'custom';
export const defaultCustom:CustomTheme={color:'#4d83d1',background:'#f5f8ff'};
let cachedCustom:{key:string;value:ThemePalette}|undefined;
export function themeFor(id?:string,custom?:CustomTheme):ThemePalette{
 if(id==='custom'){
  const c=custom&&validColor(custom.color)&&validColor(custom.background)?custom:defaultCustom;
  const color=c.color.toLowerCase(),background=c.background.toLowerCase(),key=`${color}:${background}`;
  if(cachedCustom?.key!==key)cachedCustom={key,value:palette('自定义','按你的喜好调色',color,background)};
  return cachedCustom.value;
 }
 return id&&Object.hasOwn(themes,id)?themes[id as keyof typeof themes]:themes.mist;
}
export function applyTheme(id?:string,custom?:CustomTheme){
 const theme=themeFor(id,custom);document.documentElement.dataset.theme=id==='custom'||(id&&Object.hasOwn(themes,id))?id:'mist';
 document.documentElement.dataset.themeMode=theme.mode;document.documentElement.style.colorScheme=theme.mode;
 for(const key of ['bg','surface','soft','ink','muted','accent','action','softAction','onAccent','line','glow','glow2'] as const)document.documentElement.style.setProperty(`--theme-${key}`,theme[key]);
 document.querySelector('meta[name="theme-color"]')?.setAttribute('content',theme.bg);
}
