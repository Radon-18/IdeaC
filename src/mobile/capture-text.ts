/** The first line is a title; the rest belongs to the independent body. */
export function captureText(input:string):{title:string;body:string}{
 const [first='',...rest]=input.trim().replace(/\r\n?/g,'\n').split('\n');
 const title=first.slice(0,160).replace(/[\uD800-\uDBFF]$/,'');
 return {title,body:[first.slice(title.length),...rest].filter((line,i)=>i>0||line.length>0).join('\n').trim()};
}
export function mergeTags(tags:string[],text=''):string[]{
 return [...new Set([...tags,...text.split(/[,，#\n]/)].map(t=>t.trim().slice(0,40)).filter(Boolean))].slice(0,30);
}
