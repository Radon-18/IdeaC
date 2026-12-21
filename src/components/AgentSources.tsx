import {ExternalLink} from 'lucide-react';
import {isPublicSource} from '../../supabase/functions/_shared/public-products-contract';
import type {Source} from '../domain';
import './agent-sources.css';

export function AgentSources({sources}:{sources?:Source[]}){
 const links=sources?.filter(s=>isPublicSource(s.url));
 if(!links?.length)return null;
 return <details className="agent-sources">
  <summary>{links.length} 条来源</summary>
  {links.map(s=><a key={s.url} href={s.url} target="_blank" rel="noopener noreferrer">
   <span>{s.title}<small>{new URL(s.url).hostname.replace(/^www\./,'')} · {new Date(s.queriedAt).toLocaleDateString('zh-CN')}{s.confidence==='unverified'?' · 待核实':''}</small></span>
   <ExternalLink size={14} aria-hidden="true"/>
  </a>)}
 </details>;
}
