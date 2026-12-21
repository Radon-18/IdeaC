export type IdeaReference={id:string;title?:string};
/** Presentation only: original records and structured citations remain untouched. */
export function presentAIText(content:string,references:IdeaReference[]=[]){
 const urls:string[]=[];
 let text=content.replace(/<think\b[^>]*>[\s\S]*?(?:<\/think\s*>|$)/gi,'').replace(/https?:\/\/[^\s<>）)]+/g,url=>`\u0000URL${urls.push(url)-1}\u0000`);
 for(const ref of references){
  if(!/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(ref.id))continue;
  const prefix=ref.id.slice(0,8),ids=[ref.id,...(/[a-f]/i.test(prefix)?[prefix]:[])].join('|');
  text=text.replace(new RegExp(`[ \\t]*[（(]\\s*(?:ID\\s*[:：]\\s*)?(?:${ref.id}|${prefix})\\s*[）)]`,'gi'),'');
  text=text.replace(new RegExp(`(^|[^a-z0-9#])(?:${ids})(?=$|[^a-z0-9])`,'gi'),(_,before:string)=>before+(ref.title??'这个想法'));
 }
 return text.replace(/\u0000URL(\d+)\u0000/g,(_,index:string)=>urls[Number(index)]).trim();
}
