import {describe,it,expect,vi} from 'vitest';
import {sendLoginCode,verifyLoginCode} from '../src/mobile/email-auth';
describe('private account email OTP',()=>{
 it('requests an invited account code without an external browser redirect',async()=>{
  const auth={signInWithOtp:vi.fn().mockResolvedValue({error:null})};
  await sendLoginCode(auth,' person@example.com ');
  expect(auth.signInWithOtp).toHaveBeenCalledWith({email:'person@example.com',options:{shouldCreateUser:false}});
 });
 it('verifies the email token on the current installation',async()=>{
  const auth={verifyOtp:vi.fn().mockResolvedValue({error:null})};
  await verifyLoginCode(auth,' person@example.com ','123456');
  expect(auth.verifyOtp).toHaveBeenCalledWith({email:'person@example.com',token:'123456',type:'email'});
 });
 it('rejects incomplete codes locally and surfaces server errors',async()=>{
  const auth={verifyOtp:vi.fn().mockResolvedValue({error:new Error('验证码已过期')})};
  await expect(verifyLoginCode(auth,'a@b.com','12')).rejects.toThrow('验证码');expect(auth.verifyOtp).not.toHaveBeenCalled();
  await expect(verifyLoginCode(auth,'a@b.com','123456')).rejects.toThrow('验证码已过期');
 });
});
