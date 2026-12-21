import {expect,test} from 'vitest';
import {newPasswordError} from '../src/mobile/password-auth';
test('new passwords accept six letters and digits without requiring symbols or uppercase',()=>{
 expect(newPasswordError('abc123','abc123')).toBe('');
 expect(newPasswordError('ab123','ab123')).toContain('6');
 expect(newPasswordError('abcdef','abcdef')).toContain('字母和数字');
 expect(newPasswordError('123456','123456')).toContain('字母和数字');
 expect(newPasswordError('abc123','abc124')).toContain('不一致');
});
