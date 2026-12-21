export type IdeaFileFormat='zip'|'html'|'docx';
export function defaultExportName(titles:string[]){return titles.length>1?`${titles[0]}等${titles.length}个想法`:titles[0]||'我的想法';}
export function exportName(custom:string,format:IdeaFileFormat,fallback:string){
 const clean=(value:string)=>Array.from(value.replace(/\.(zip|html|docx)$/i,'').replace(/[<>:"/\\|?*\u0000-\u001f\u007f]/g,'_').replace(/\s+/g,' ').replace(/^[. ]+|[. ]+$/g,'')).slice(0,80).join('').replace(/[. ]+$/g,'');
 let name=clean(custom.trim()||fallback)||'我的想法';if(/^(con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i.test(name))name='想法-'+name;
 return `${name}.${format}`;
}
