export const validColor=(value:string)=>/^#[0-9a-f]{6}$/i.test(value);
const rgb=(hex:string)=>[1,3,5].map(at=>parseInt(hex.slice(at,at+2),16));
export function mix(a:string,b:string,amount:number){return '#'+rgb(a).map((n,i)=>Math.round(n+(rgb(b)[i]-n)*amount).toString(16).padStart(2,'0')).join('');}
function luminance(hex:string){const c=rgb(hex).map(n=>{const s=n/255;return s<=.04045?s/12.92:((s+.055)/1.055)**2.4;});return c[0]*.2126+c[1]*.7152+c[2]*.0722;}
export function contrastRatio(a:string,b:string){const x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);}
export function readableText(bg:string){return contrastRatio(bg,'#ffffff')>contrastRatio(bg,'#000000')?'#ffffff':'#000000';}
export function readableTone(color:string,bg:string){
 const target=readableText(bg);for(let n=0;n<=100;n++){const result=mix(color,target,n/100);if(contrastRatio(result,bg)>=4.6)return result;}return target;
}
