import { ConflictException, NotFoundException } from '@nestjs/common';
import { DataRightsService } from '../src/data-rights/data-rights.service';
import { mkdtemp,readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

describe('DataRightsService end-to-end workflow',()=>{
  const ctx={userId:'11111111-1111-1111-1111-111111111111',companyId:'22222222-2222-2222-2222-222222222222',roles:['USER'],requestId:'r',correlationId:'c'};
  const empty=()=>jest.fn().mockResolvedValue([]);
  const deletionTx = () => ({
    $executeRaw: jest.fn(),
    agmSharedArchiveRecord: { updateMany: jest.fn(), count: jest.fn().mockResolvedValue(0) },
    communicationMessage: { findMany: empty(), findFirst: jest.fn(), count: jest.fn().mockResolvedValue(0), updateMany: jest.fn() },
    communicationConversation: { findMany: empty(), findFirst: jest.fn(), count: jest.fn().mockResolvedValue(0) },
    subjectDataIndex: { findMany: empty() },
    authSession: { deleteMany: jest.fn() }, userRole: { deleteMany: jest.fn() },
    evidenceMetadata: { updateMany: jest.fn() }, user: { update: jest.fn() }, dataSubjectRequest: { update: jest.fn() },
  });
  function base(overrides:any={}){
    const request={findFirst:jest.fn().mockResolvedValue(null),findMany:empty(),create:jest.fn().mockResolvedValue({id:'request-1'}),update:jest.fn().mockResolvedValue({})};
    return {dataSubjectRequest:request,user:{findFirst:jest.fn().mockResolvedValue({id:ctx.userId,companyId:ctx.companyId,email:'fixture@example.invalid'}),update:jest.fn()},authSession:{findMany:empty(),updateMany:jest.fn(),deleteMany:jest.fn()},preDepartureSession:{findMany:empty()},incidentReport:{findMany:empty()},communicationMessage:{findMany:empty(),updateMany:jest.fn()},transportJob:{findMany:empty()},transportJobStateHistory:{findMany:empty()},financialLedger:{findMany:empty()},evidenceMetadata:{findMany:empty(),updateMany:jest.fn()},operationalEventStream:{findMany:empty()},operationalEvent:{findMany:empty()},carMoverJob:{findMany:empty()},auditEvent:{findMany:empty()},agmSharedArchiveRecord:{findMany:empty(),updateMany:jest.fn(),count:jest.fn().mockResolvedValue(0)},userRole:{deleteMany:jest.fn()},$transaction:jest.fn(async(fn:any)=>fn(overrides.tx??deletionTx())),...overrides};
  }

  it('executes access/export with an exhaustive subject manifest and proof hash',async()=>{
    const prisma:any=base();const result=await new DataRightsService(prisma).exportSelf(ctx);
    expect(result.schemaVersion).toBe('agm-data-export.v2');
    expect(Object.keys(result.data)).toEqual(expect.arrayContaining(['sessions','communications','transportStateActions','financialEntries','evidenceUploaded','operationalStreams','operationalEvents','auditEvents']));
    expect(prisma.dataSubjectRequest.update).toHaveBeenCalledWith(expect.objectContaining({data:expect.objectContaining({status:'COMPLETED',exportSha256:expect.stringMatching(/^[a-f0-9]{64}$/)})}));
  });

  it('returns not found and journals failure for a missing subject',async()=>{
    const prisma:any=base();prisma.user.findFirst.mockResolvedValue(null);
    await expect(new DataRightsService(prisma).exportSelf(ctx)).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.dataSubjectRequest.update).toHaveBeenCalledWith(expect.objectContaining({data:expect.objectContaining({status:'FAILED'})}));
  });

  it('rejects a duplicate active request',async()=>{
    const prisma:any=base();prisma.dataSubjectRequest.findFirst.mockResolvedValue({id:'active'});
    await expect(new DataRightsService(prisma).exportSelf(ctx)).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.dataSubjectRequest.create).not.toHaveBeenCalled();
  });

  it('rectifies only supported profile fields and logs field names, not values',async()=>{
    const prisma:any=base();const result=await new DataRightsService(prisma).rectifySelf(ctx,{displayName:'Updated',phoneNumber:null});
    expect(result.changedFields).toEqual(['displayName','phoneNumber']);
    expect(prisma.dataSubjectRequest.update).toHaveBeenCalledWith(expect.objectContaining({data:expect.objectContaining({metadata:{changedFields:['displayName','phoneNumber'],auditContent:'FIELD_NAMES_ONLY'}})}));
  });

  it('restricts processing and revokes active sessions',async()=>{
    const prisma:any=base();const result=await new DataRightsService(prisma).restrictSelf(ctx,'accuracy dispute');
    expect(result.status).toBe('RESTRICTED');expect(prisma.authSession.updateMany).toHaveBeenCalled();expect(prisma.user.update).toHaveBeenCalledWith(expect.objectContaining({data:expect.objectContaining({personalDataStatus:'ProcessingRestricted'})}));
  });

  it('does not anonymize records subject to a legal hold',async()=>{
    const prisma:any=base();prisma.user.findFirst.mockResolvedValue({id:ctx.userId,legalRetentionReason:'statutory',retentionUntil:null});
    const result=await new DataRightsService(prisma).deleteSelf(ctx);
    expect(result.status).toBe('RESTRICTED');expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('deletes/anonymizes direct and linked content in one transaction',async()=>{
    const tx = deletionTx();
    const prisma:any=base({tx});await expect(new DataRightsService(prisma).deleteSelf(ctx)).resolves.toEqual(expect.objectContaining({status:'COMPLETED'}));
    expect(tx.communicationMessage.updateMany).toHaveBeenCalledWith(expect.objectContaining({data:expect.objectContaining({bodyText:'[deleted]'})}));expect(tx.evidenceMetadata.updateMany).toHaveBeenCalled();
  });

  it('keeps indexed non-Gmail communications in the ordinary account flow', async () => {
    const tx = deletionTx();
    tx.subjectDataIndex.findMany.mockResolvedValue([{
      companyId: ctx.companyId, sourceTable: 'CommunicationMessage', recordId: 'fixture-whatsapp', locator: null,
    }]);
    tx.communicationMessage.findFirst.mockResolvedValue({ id: 'fixture-whatsapp' });
    await expect(new DataRightsService(base({ tx })).deleteSelf(ctx)).resolves.toMatchObject({ status: 'COMPLETED' });
    expect(tx.communicationMessage.findFirst).toHaveBeenCalledWith({
      where: { id: 'fixture-whatsapp', companyId: ctx.companyId, NOT: { provider: 'gmail', channel: 'email' } },
      select: { id: true },
    });
    expect(tx.communicationMessage.updateMany).toHaveBeenCalled();
  });

  it('does not anonymize linked Gmail without a replay key', async () => {
    const previous = process.env.DSAR_SUPPRESSION_LEDGER_KEY;
    delete process.env.DSAR_SUPPRESSION_LEDGER_KEY;
    const tx = {
      ...deletionTx(),
      carMoverPlatformOffer: { count: jest.fn().mockResolvedValue(0) },
    };
    tx.communicationMessage.findMany.mockResolvedValue([{
      id: 'fixture-email', conversationId: 'fixture-conversation', createdByUserId: ctx.userId,
      fromAddress: 'sender@example.invalid', toAddress: 'fixture@example.invalid',
      subject: 'Fixture', bodyText: 'Synthetic fixture', providerMessageId: 'gmail-id', metadata: null,
    }]);
    tx.communicationConversation.count.mockResolvedValue(1);
    try {
      await expect(new DataRightsService(base({ tx })).deleteSelf(ctx)).rejects.toThrow('SUPPRESSION_LEDGER_KEY_MISSING');
      expect(tx.communicationMessage.updateMany).not.toHaveBeenCalled();
      expect(tx.user.update).not.toHaveBeenCalled();
    } finally {
      if (previous !== undefined) process.env.DSAR_SUPPRESSION_LEDGER_KEY = previous;
    }
  });

  it('writes PREPARED and APPLIED pseudonymized ledger events when the gate is required',async()=>{
    const dir=await mkdtemp(join(tmpdir(),'agm-dsar-service-ledger-'));process.env.DSAR_SUPPRESSION_LEDGER_REQUIRED='true';process.env.DSAR_SUPPRESSION_LEDGER_PATH=join(dir,'ledger.jsonl');process.env.DSAR_SUPPRESSION_LEDGER_KEY=Buffer.alloc(32,9).toString('base64');
    try{const prisma:any=base();await new DataRightsService(prisma).deleteSelf(ctx);const lines=(await readFile(process.env.DSAR_SUPPRESSION_LEDGER_PATH,'utf8')).trim().split(/\r?\n/).map(line=>JSON.parse(line));expect(lines.map((row:any)=>row.status)).toEqual(['PREPARED','APPLIED']);expect(JSON.stringify(lines)).not.toContain(ctx.userId);expect(JSON.stringify(lines)).not.toContain(ctx.companyId);}finally{delete process.env.DSAR_SUPPRESSION_LEDGER_REQUIRED;delete process.env.DSAR_SUPPRESSION_LEDGER_PATH;delete process.env.DSAR_SUPPRESSION_LEDGER_KEY;}
  });

  it('records a retryable partial failure and resumes an authorized failed deletion',async()=>{
    const failingTx=jest.fn().mockRejectedValueOnce(new Error('DB_PARTIAL_FAILURE'));
    const prisma:any=base({$transaction:failingTx});
    await expect(new DataRightsService(prisma).deleteSelf(ctx)).rejects.toThrow('DB_PARTIAL_FAILURE');
    expect(prisma.dataSubjectRequest.update).toHaveBeenCalledWith(expect.objectContaining({data:expect.objectContaining({status:'FAILED'})}));
    const tx = deletionTx();
    prisma.$transaction=jest.fn(async(fn:any)=>fn(tx));prisma.dataSubjectRequest.findFirst.mockResolvedValue({id:'request-1',metadata:{completedSteps:[]}});
    await expect(new DataRightsService(prisma).retryDelete(ctx,'request-1')).resolves.toEqual(expect.objectContaining({status:'COMPLETED'}));
  });
});
