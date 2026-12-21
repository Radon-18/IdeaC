import {test,expect} from 'vitest';
import webpush from 'web-push';
import {safePushEndpoint,newDeviceToken,deviceDigest,subscriptionSchema} from '../supabase/functions/_shared/brief-push';
test('push endpoints exclude private hosts, insecure transport and misleading suffixes',()=>{
 for(const url of ['http://fcm.googleapis.com/x','https://127.0.0.1/x','https://fcm.googleapis.com.evil.invalid/x','https://evil.push.apple.com.evil.invalid/x','https://user:password@fcm.googleapis.com/x','https://fcm.googleapis.com:8080/x'])expect(safePushEndpoint(url)).toBe(false);
 for(const url of ['https://fcm.googleapis.com/fcm/send/example','https://web.push.apple.com/example','https://updates.push.services.mozilla.com/wpush/v2/example'])expect(safePushEndpoint(url)).toBe(true);
});
test('android device tokens are scoped opaque credentials and are stored by hash server-side',async()=>{
 const a=newDeviceToken(),b=newDeviceToken();expect(a).toMatch(/^ideac_brief_[A-Za-z0-9_-]{43}$/);expect(a).not.toBe(b);expect(await deviceDigest(a)).toMatch(/^[a-f0-9]{64}$/);expect(await deviceDigest(a)).not.toBe(await deviceDigest(b));
});
test('generated VAPID keys and encrypted web push requests stay server-side',()=>{
 const vapid=webpush.generateVAPIDKeys();expect(vapid.publicKey).toHaveLength(87);const subscription={endpoint:'https://web.push.apple.com/fixture',keys:{p256dh:vapid.publicKey,auth:Buffer.alloc(16,1).toString('base64url')}};expect(subscriptionSchema.parse(subscription)).toEqual(subscription);
 const details=webpush.generateRequestDetails(subscription,JSON.stringify({body:'仅用于测试的私密内容'}),{vapidDetails:{subject:'https://demo.example.test',...vapid},TTL:60});expect(details.body?.toString()).not.toContain('私密内容');expect(details.headers['Content-Encoding']).toBe('aes128gcm');
});
