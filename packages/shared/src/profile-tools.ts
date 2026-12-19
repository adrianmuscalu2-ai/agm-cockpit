export const profileProtocol = 'agma.profile.v1' as const;
export const profileOperations = ['OWNER_NAME','OWNER_COMPANY','OWNER_VEHICLE','OWNER_PHONE','OWNER_EMAIL','OWNER_ADDRESS','OWNER_LANGUAGE','LIST_CONTACTS','COUNT_CONTACTS','CONTACT_CARD','LIST_APPS','OPEN_APP'] as const;
export type ProfileQuery = {operation:typeof profileOperations[number]; target:string|null};
export type ProfileProposal = {protocol:typeof profileProtocol; id:string; expiresAtEpochMs:number; query:ProfileQuery};
export function profileQuery(value:unknown):ProfileQuery|null {
 if(!value||typeof value!=='object'||Object.keys(value).sort().join()!=='operation,target')return null;
 const {operation,target}=value as ProfileQuery;
 if(!profileOperations.includes(operation))return null;
 if(operation==='CONTACT_CARD'||operation==='OPEN_APP'){
  if(typeof target!=='string'||!target.trim()||target.length>120||/[\p{Cc}\p{Cf}<>:/\\]/u.test(target))return null;
  return {operation,target:target.trim()};
 }
 return target===null?{operation,target}:null;
}
export function validProfileProposal(value:unknown,now=Date.now()):value is ProfileProposal {
 if(!value||typeof value!=='object'||Object.keys(value).sort().join()!=='expiresAtEpochMs,id,protocol,query')return false;
 const p=value as ProfileProposal;
 return p.protocol===profileProtocol&&typeof p.id==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(p.id)&&Number.isSafeInteger(p.expiresAtEpochMs)&&p.expiresAtEpochMs>now&&p.expiresAtEpochMs<=now+120000&&!!profileQuery(p.query);
}
