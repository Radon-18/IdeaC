import {expect,test,vi} from 'vitest';
import {readAuthSession,callbackError} from '../src/mobile/auth-session';

test('expired invitation produces a useful message without reflecting tokens or URL contents',()=>{
 const url=new URL('https://example.test/auth/callback#error=access_denied&error_code=otp_expired&error_description=PRIVATE');
 expect(callbackError(url)).toContain('过期');
 expect(callbackError(url)).not.toContain('PRIVATE');
 expect(callbackError(new URL('https://example.test/'))).toBeNull();
});
test('a rejected session read finishes with an actionable error instead of an endless boot',async()=>{
 const auth={getSession:vi.fn().mockRejectedValue(new Error('fetch failed'))};
 expect(await readAuthSession(auth)).toMatchObject({user:null,error:expect.stringContaining('网络')});
});
test('normal SDK sessions keep the existing account identity',async()=>{
 const user={id:'existing-account'},auth={getSession:vi.fn().mockResolvedValue({data:{session:{user}},error:null})};
 expect(await readAuthSession(auth)).toEqual({user,error:null});
});
