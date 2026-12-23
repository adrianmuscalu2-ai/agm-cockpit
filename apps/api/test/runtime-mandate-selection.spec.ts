import { AuthorityControlPlaneService } from '../src/authority-control-plane/authority-control-plane.service';

describe.each(['it','es','sv'])('linguist mandate %s', lang => {
  const agentId='premium-linguist-'+lang;
  const inspector='premium.release-inspector';
  const duty={agentId,id:'d',mode:'OPERATIONAL_DUTY',mandateKey:'operational-duty:'+agentId};
  const read={agentId,id:'r',mode:'READ_ONLY',mandateKey:'operational-linguist-'+lang+'-v1'};
  async function observe(rows: typeof duty[], validated=true, executionId='d', transfer=true, extra='') {
    const occurredAt=new Date(Date.now()-10000);
    const signal={occurredAt,lifecycle:'COMPLETED',evidenceRef:'event',outputRef:'result',evidenceHash:'hash'};
    const validation={actorId:inspector,mandateId:'v',eventId:'check',outcome:'PASS',occurredAt:new Date(),safeMetadata:{
      agentId,validatorId:inspector,validatorMandateId:'v',targetMandateId:executionId,executionEventId:'exec',
      executionEvidenceRef:'event',executionOutputRef:'result',result:'PASS',outputRef:'validated'}};
    const service=Object.create(AuthorityControlPlaneService.prototype);
    service.dashboard=async()=>({nodes:[{canonicalId:agentId,currentFunction:'translate',kind:'AGENT',runtimePresence:'PRESENT'}],incidentPipeline:{open:0}});
    service.prisma={
      authorityMandate:{findMany:async()=>[...rows,{agentId:inspector,id:'v'}]},
      agentRuntimeEvent:{findMany:async()=>[...(extra?[{...signal,agentId,eventId:'baseline',mandateId:'r',lifecycle:extra,occurredAt:new Date(Date.now()-4000)}]:[]),{...signal,agentId,eventId:'exec',mandateId:executionId},{...signal,agentId:inspector,eventId:'primary',mandateId:'v'},{...signal,agentId:'premium.architecture-inspector',eventId:'secondary',mandateId:'v2'}]},
      authorityAuditJournal:{findMany:async({where}:any)=>where.eventType==='AGENT_ACCOUNTABILITY_VALIDATED'?(validated?[validation]:[]):(transfer?[{eventType:'INSPECTOR_MANDATE_TRANSFERRED',occurredAt}]:[])},
      authorityFailoverState:{findUnique:async()=>({activeProviderId:'premium.architecture-inspector'})}
    };
    return (await service.agentAccountability({companyId:'test'},true)).agents[0];
  }
  it('uses the operational mandate regardless of grant order',async()=>{
    for(const rows of [[read,duty],[duty,read]]) expect(await observe(rows)).toMatchObject({mandateId:'d',status:'ACTIVE'});
  });
  it('blocks a later critical-continuous execution under a read grant',async()=>{
    expect((await observe([read,duty],true,'d',true,'COMPLETED')).status).not.toBe('ACTIVE');
  });
  it('reports the exact mandate used for an operational result',async()=>{
    expect(await observe([read,duty])).toMatchObject({
      status:'ACTIVE',mandateMode:'OPERATIONAL_DUTY',mandateKey:duty.mandateKey,executionMandateId:'d',executionEventId:'exec'});
  });
  it('never hides a later failure',async()=>{
    expect((await observe([read,duty],true,'d',true,'FAILED')).status).not.toBe('ACTIVE');
  });
  it('retains the independent control gate',async()=>expect((await observe([duty],true,'d',false)).status).toBe('CONTROL COVERAGE LOST'));
  it('rejects the #402 matching read-only execution and validation even with fresh evidence',async()=>{
    expect((await observe([read,duty],true,'r')).status).not.toBe('ACTIVE');
  });
  it('rejects a duty key issued for a different identity',async()=>{
    expect((await observe([{...duty,mandateKey:'operational-duty:other'},read])).mandateId).toBeNull();
  });
  it('rejects a read grant alone',async()=>expect((await observe([read])).mandateId).toBeNull());
  it('requires independent validation',async()=>expect((await observe([duty],false)).status).not.toBe('ACTIVE'));
  it('rejects mismatched execution',async()=>expect((await observe([duty],true,'r')).status).not.toBe('ACTIVE'));
});
describe('continuous duty mandate selection',()=>{
  const ids=['agm.authority.control-plane','agm.guardian.secrets','premium-linguist-it','premium-linguist-es','premium-linguist-sv'];
  async function run(missing:boolean) {
    const service=Object.create(AuthorityControlPlaneService.prototype);
    const rows=ids.filter(id=>!missing||id!==ids[2]).map(agentId=>({agentId,mode:'OPERATIONAL_DUTY',mandateKey:'operational-duty:'+agentId}));
    service.prisma={authorityMandate:{findMany:async()=>[{agentId:ids[2],mode:'READ_ONLY'},...rows,{agentId:'premium.architecture-inspector'}]}};
    const execute=jest.fn().mockResolvedValue([]);
    service.operationalDuties={execute};
    service.validateOperationalDutyResults=jest.fn();
    service.dashboard=jest.fn();
    await service.executeCriticalContinuousDuties('test');
    return execute;
  }
  it('passes only operational grants',async()=>{
    const execute=await run(false);
    expect(execute).toHaveBeenCalledTimes(1);
    expect(execute.mock.calls[0][1].every((row:any)=>row.mode==='OPERATIONAL_DUTY')).toBe(true);
  });
  it('does not execute when a required duty is absent',async()=>expect(await run(true)).not.toHaveBeenCalled());
});
