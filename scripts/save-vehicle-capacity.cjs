const {chromium}=require('playwright');
const fs=require('node:fs');
const assert=require('node:assert/strict');
// Owner explicitly supplied these values and selected 8 m3 as the working volume.
const payload={
 contractVersion:'agma.vehicle-capacity.v1',source:'USER_DECLARED',vehicleIdentifier:null,
 payloadCapacityKg:1200,cargoLengthM:2.54,cargoWidthM:1.8,cargoHeightM:1.9,
 geometricVolumeM3:8.6868,workingCargoVolumeM3:8,
 workingVolumeBasis:'USER_SELECTED_ALLOWANCE_FOR_TROLLEY_NETS_AND_EQUIPMENT',
 equipmentWeightKg:null,currentCargoWeightKg:null,currentOccupiedVolumeM3:null,
 remainingPayloadKg:null,remainingVolumeM3:null,
 summary:'Vehicul: sarcina utila declarata 1200 kg; compartiment 2,54 x 1,80 x 1,90 m; volum de lucru ales de utilizator 8 m3, cu rezerva pentru carut, plase si echipamente. Volum geometric 8,6868 m3. Greutatea echipamentelor si incarcatura existenta nu sunt cunoscute; capacitatea ramasa nu este calculata. Volumul singur nu confirma potrivirea obiectelor sau accesul prin usi.',
};
(async()=>{const b=await chromium.connectOverCDP('http://127.0.0.1:9223');try{
 const p=b.contexts()[0].pages()[0];
 const result=await p.evaluate(async payload=>{
  const token=sessionStorage.getItem('agm.auth.accessToken');if(!token)throw Error('AGM_AUTH_REQUIRED');
  const call=async(path,body)=>{const response=await fetch('https://api.agmcockpit.com/api/v1'+path,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body)});const json=await response.json();if(!response.ok)throw Error('ARCHIVE_HTTP_'+response.status);return json.data;};
  const query={query:'capacitate incarcare vehicul',category:'PROFILE',requestSurface:'ANDROID'};
  const previous=await call('/shared-archive/query',query);
  const existing=previous.find(r=>r.namespace==='agma.vehicle-capacity.v1');
  let saved=existing;
  if(existing&&JSON.stringify(existing.payload)!==JSON.stringify(payload))throw Error('EXISTING_VEHICLE_PROFILE_REQUIRES_REVISION');
  if(!saved)saved=await call('/shared-archive/records',{recordId:crypto.randomUUID(),category:'PROFILE',namespace:'agma.vehicle-capacity.v1',title:'Capacitate incarcare vehicul - 1200 kg / 8 m3',payload,searchText:'capacitate incarcare vehicul masina duba profil volum sarcina utila Clicktrans MyHammer '+payload.summary,syncPolicy:'SYNC_ALLOWED',persistence:'USER_APPROVED_PERSISTENT',sourceSurface:'ANDROID',userApprovedAt:new Date().toISOString(),approvalEvidence:'User requested vehicle capacity storage: 1.2 t, 2.54 x 1.8 x 1.9 m; trolley/nets reduce space; final instruction: use 8 m3.'});
  const check=(await call('/shared-archive/query',query)).find(r=>r.id===saved.id);if(!check)throw Error('VEHICLE_PROFILE_READBACK_FAILED');
  return {recordId:check.id,namespace:check.namespace,payload:check.payload,observedAt:check.observedAt,created:!existing};
 },payload);
 assert.deepEqual(result.payload,payload);
 fs.mkdirSync('evidence/agma-vehicle-capacity-20261130',{recursive:true});
 fs.writeFileSync('evidence/agma-vehicle-capacity-20261130/saved-profile.json',JSON.stringify({status:'PASS',...result},null,2));
 console.log(JSON.stringify({status:'PASS',recordId:result.recordId,payloadCapacityKg:result.payload.payloadCapacityKg,workingCargoVolumeM3:result.payload.workingCargoVolumeM3,readBackVerified:true}));
}finally{await b.close()}})().catch(e=>{console.error(e.message);process.exitCode=1;});
