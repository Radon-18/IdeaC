import {expect,test} from 'vitest';
import {themeFor,themes} from '../src/theme/presets';
import {contrastRatio} from '../src/theme/colors';
import {payloadSchemas,defaultSettings} from '../src/domain';
test('presets include distinct dark blue, dark green, pink and light choices',()=>{
 expect(Object.keys(themes)).toHaveLength(6);
 expect(themeFor('midnight').mode).toBe('dark');
 expect(themeFor('forest').mode).toBe('dark');
 expect(themeFor('rose').mode).toBe('light');
 expect(new Set(Object.values(themes).map(t=>t.bg)).size).toBe(6);
});
test.each(['#ffffff','#000000','#ffff00','#00ff00','#444444','#f70080'])('custom %s stays exact while labels and action text remain readable',color=>{
 for(const background of ['#ffffff','#090f20','#f70080','#777777']){
  const t=themeFor('custom',{color,background});
  expect(t.accent).toBe(color);expect(t.bg).toBe(background);
  expect(contrastRatio(t.accent,t.onAccent)).toBeGreaterThanOrEqual(4.5);
  expect(contrastRatio(t.surface,t.ink)).toBeGreaterThanOrEqual(4.5);
  expect(contrastRatio(t.bg,t.muted)).toBeGreaterThanOrEqual(4.5);
  expect(contrastRatio(t.surface,t.action)).toBeGreaterThanOrEqual(4.5);
 }
});
test('custom settings validate colors and roundtrip while legacy settings still parse',()=>{
 const value={...defaultSettings,theme:'custom',customTheme:{color:'#ef528e',background:'#161524'}};
 expect(payloadSchemas.settings.parse(value)).toEqual(value);
 expect(payloadSchemas.settings.safeParse({...value,customTheme:{color:'red',background:'#ffffff'}}).success).toBe(false);
 expect(payloadSchemas.settings.parse(defaultSettings)).toEqual(defaultSettings);
 expect(themeFor('toString')).toEqual(themeFor('mist'));
});
test('text on tinted controls stays readable in preset and custom palettes',()=>{
 for(const t of [...Object.values(themes),themeFor('custom',{color:'#ffff00',background:'#777777'}),themeFor('custom',{color:'#ef528e',background:'#101b2e'})]){
  expect(contrastRatio(t.soft,t.softAction)).toBeGreaterThanOrEqual(4.5);
 }
});
