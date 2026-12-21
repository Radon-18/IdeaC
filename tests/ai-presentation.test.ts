import {test,expect} from 'vitest';
import {presentAIText} from '../supabase/functions/_shared/ai-presentation';
const refs=[{id:'aabb1234-0000-4000-8000-000000000001',title:'模拟乐器'},{id:'bbcc5678-0000-4000-8000-000000000002',title:'乐器音色'}];
test('briefs hide internal short and full IDs while keeping the idea names',()=>{
 expect(presentAIText('模拟乐器（aabb1234）和乐器音色 (bbcc5678) 可以结合。',refs)).toBe('模拟乐器和乐器音色 可以结合。');
 expect(presentAIText('看看 aabb1234-0000-4000-8000-000000000001。',refs)).toBe('看看 模拟乐器。');
});
test('ordinary dates, quantities, hex colors and URLs are preserved',()=>{
 const text='2026-11-08（20261108），先做 3 个，颜色 #bbcc5678；https://example.test/aabb1234。';
 expect(presentAIText(text,refs)).toBe(text);
});
test('explicit model reasoning markup is not shown and final advice remains',()=>{
 expect(presentAIText('<think>先决定要怎么分析</think>先画一张草图。',refs)).toBe('先画一张草图。');
 expect(presentAIText('建议先画草图。<think>尚未结束的内部段落',refs)).toBe('建议先画草图。');
});
