import { PermissionGuardianService } from '../src/permission-guardian/permission-guardian.service';
describe('Explicitly approved local reminder scopes',()=>{
 it.each([['LOCAL_REMINDER_NOTIFICATION','android.permission.POST_NOTIFICATIONS'],['LOCAL_REMINDER_SCHEDULE','android.permission.SCHEDULE_EXACT_ALARM']])('%s preserves execution authority checks',async(capability,scope)=>{
  const journal={create:jest.fn(async({data}:any)=>data)};
  const service=new PermissionGuardianService({authorityAuditJournal:journal,$transaction:async(work:any)=>work({authorityAuditJournal:journal})} as any);
  const ctx={companyId:'company',userId:'user',roles:['PREMIUM_ACCESS'],correlationId:'12345678-1234-1234-1234-123456789abc'} as any;
  const input={requestedCapability:capability,requestedPermissionOrScope:scope,requestor:'test',reason:'explicit reminder',risk:'LOW',evidence:'synthetic-os-state'} as any;
  expect((await service.evaluate(ctx,{...input,phase:'REQUEST',currentAuthority:'NOT_PROVEN'})).authorityGranted).toBe(true);
  expect((await service.evaluate(ctx,{...input,phase:'EXECUTION',currentAuthority:'NOT_PROVEN'})).authorityGranted).toBe(false);
  expect((await service.evaluate(ctx,{...input,phase:'EXECUTION',currentAuthority:'AUTHORIZED'})).authorityGranted).toBe(true);
  expect((await service.evaluate(ctx,{...input,phase:'EXECUTION',currentAuthority:'AUTHORIZED',requestedPermissionOrScope:'android.permission.READ_SMS'})).authorityGranted).toBe(false);
 });
});
