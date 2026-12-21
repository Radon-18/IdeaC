import {test,expect} from 'vitest';
import {creditEvent,creditTransition,emptyCredit} from '../src/data/credit-alert';
test('only confirmed no-credit signals create an alert',()=>{
 expect(creditEvent('chat',undefined,new Error('AI 请求失败（HTTP 402），请检查服务配置、余额和限流。'))).toBe('empty');
 expect(creditEvent('balance',{available:false})).toBe('empty');expect(creditEvent('balance',{available:true})).toBe('funded');
 for(const message of ['每日调用额度已用完','HTTP 429','连接失败','HTTP 401','请检查余额和限流','余额查询失败（HTTP 503）'])expect(creditEvent('chat',undefined,new Error(message))).toBeNull();
 expect(creditEvent('chat',{available:false})).toBeNull();
});
test('one popup per empty episode; unread persists on dismissal until viewing; replenishing resets',()=>{
 const first=creditTransition(emptyCredit,'empty');expect(first).toMatchObject({empty:true,unread:true,popup:true});
 const dismissed=creditTransition(first,'dismiss');expect(dismissed.unread).toBe(true);expect(creditTransition(dismissed,'empty').popup).toBe(false);
 const read=creditTransition(dismissed,'read');expect(read.unread).toBe(false);expect(creditTransition(read,'empty')).toEqual(read);
 const funded=creditTransition(read,'funded');expect(funded).toEqual(emptyCredit);expect(creditTransition(funded,'empty').popup).toBe(true);
});
