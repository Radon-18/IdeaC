import {it,expect} from 'vitest';
import {exportName,defaultExportName} from '../src/data/export-name';
it('uses the selected title by default and a readable name for multiple ideas',()=>{
 expect(defaultExportName(['阳台花园'])).toBe('阳台花园');expect(defaultExportName(['阳台花园','咖啡记录'])).toBe('阳台花园等2个想法');
 expect(defaultExportName([])).toBe('我的想法');
});
it('preserves a custom name while removing paths, reserved names and duplicate extensions',()=>{
 expect(exportName('周末计划.docx','docx','我的想法')).toBe('周末计划.docx');
 expect(exportName(' ../私人:计划/草稿 ','zip','我的想法')).toBe('_私人_计划_草稿.zip');
 expect(exportName('  ','html','花园')).toBe('花园.html');expect(exportName('CON','docx','花园')).toBe('想法-CON.docx');
 expect(exportName('花'.repeat(200),'docx','花园').length).toBeLessThan(100);
});
