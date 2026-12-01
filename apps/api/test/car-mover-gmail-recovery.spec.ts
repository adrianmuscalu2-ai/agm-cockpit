import { randomUUID } from 'node:crypto';
import { CarMoverService, isActionableOfferMessage, parsePlatformOffer } from '../src/car-mover/car-mover.service';
import { OpportunityIntelligenceService } from '../src/opportunity-intelligence/opportunity-intelligence.service';

const ctx = { companyId: randomUUID(), userId: randomUUID(), requestId: randomUUID(), correlationId: randomUUID(), roles: ['PREMIUM_ACCESS'] };
const text = 'Transport offer\nOrder: FR-812\nFrom Munich to Strasbourg\nVehicle: BMW 3\n420 EUR\n390 km';
const fresh = () => ({ id: randomUUID(), companyId: ctx.companyId, channel: 'email', provider: 'gmail', direction: 'inbound', occurredAt: new Date(), subject: '', bodyText: text, fromAddress: 'offers@example.test', metadata: null });

describe('Car Mover recent Gmail recovery', () => {
  it('separates one-line route and vehicle from price and distance', () => {
    expect(parsePlatformOffer('ONLOGIST order DE-4471 from Berlin to Hamburg vehicle: VW Golf offer 480 EUR 292 km', 'gmail', 'offers@example.test')).toMatchObject({
      isOffer: true, pickupLabel: 'Berlin', destinationLabel: 'Hamburg', vehicleDescription: 'VW Golf', offeredAmount: '480', estimatedKm: 292,
    });
  });

  it.each(['1.234,56', '1,234.56', '1 234,56'])('normalizes EUR amount %s without truncation', (amount) => {
    expect(parsePlatformOffer(`Transport offer\nPickup: Berlin\nDelivery: Hamburg\nVehicle: VW Golf\n${amount} EUR`, 'gmail', 'offers@example.test')).toMatchObject({
      isOffer: true, pickupLabel: 'Berlin', destinationLabel: 'Hamburg', offeredAmount: '1234.56', currencyCode: 'EUR',
    });
  });

  it.each([
    'Newsletter from Berlin to Hamburg for 100 EUR',
    'Invoice for transport\nFrom Berlin to Hamburg\nVehicle: BMW\n400 EUR',
    '[AGM ALERT] transport\nFrom Berlin to Hamburg\nVehicle: BMW\n400 EUR',
    'Travel deal\nFrom Berlin to Hamburg\n100 EUR',
    'Transport offer\nFrom Berlin to Berlin\n100 EUR',
  ])('filters irrelevant or malformed offers', (input) => {
    expect(parsePlatformOffer(input, 'gmail', 'offers@example.test').isOffer).toBe(false);
  });

  it('preserves a transport offer whose payment terms mention invoicing', () => {
    expect(parsePlatformOffer(text + '\nInvoice after delivery', 'gmail', 'offers@example.test').isOffer).toBe(true);
  });

  it('excludes historical, held and anonymized messages before extraction', () => {
    const cutoff = new Date(Date.now() - 7 * 86400_000);
    expect(isActionableOfferMessage(fresh(), cutoff)).toBe(true);
    expect(isActionableOfferMessage({ ...fresh(), occurredAt: new Date('2026-08-14') }, cutoff)).toBe(false);
    for (const metadata of [{ legalHold: true }, { retentionHold: true }, { hold: 'HOLD' }, { anonymized: true }]) {
      expect(isActionableOfferMessage({ ...fresh(), metadata }, cutoff)).toBe(false);
    }
  });

  it('extracts once, deduplicates retries and keeps historical messages and offers untouched', async () => {
    const message = fresh();
    const historical = { ...fresh(), occurredAt: new Date('2026-08-14') };
    const held = { ...fresh(), metadata: { legalHold: true } };
    const offers: any[] = [];
    const findMessages = jest.fn(async (_args: any) => [message, historical, held]);
    const update = jest.fn();
    const create = jest.fn(async ({ data }) => {
      const offer = { id: randomUUID(), version: 0, status: 'NEW', ...data };
      offers.push(offer);
      return offer;
    });
    const db: any = {
      communicationMessage: { findMany: findMessages, findFirst: jest.fn(async () => message), count: jest.fn(async () => 1) },
      carMoverPlatformOffer: { findFirst: jest.fn(async () => offers[0] ?? null), findUnique: jest.fn(async () => null), create, update },
      operationalEventStream: { create: jest.fn(async () => ({ id: randomUUID() })) },
      operationalEvent: { create: jest.fn(async () => ({ eventId: randomUUID() })) },
      $executeRaw: jest.fn(async () => 1),
      $transaction: async (callback: any) => callback(db),
    };
    const service = new CarMoverService(db, { create: jest.fn(async () => ({ id: randomUUID() })) } as any);
    expect(await service.analyzeInboundOffers(ctx)).toMatchObject({ created: 1, duplicates: 0, reclassified: 0 });
    expect(await service.analyzeInboundOffers(ctx)).toMatchObject({ created: 0, duplicates: 1, reclassified: 0 });
    expect(create).toHaveBeenCalledTimes(1);
    expect(update).not.toHaveBeenCalled();
    expect(findMessages.mock.calls[0]).toEqual([expect.objectContaining({ where: expect.objectContaining({ companyId: ctx.companyId, direction: 'inbound', occurredAt: { gte: expect.any(Date) } }) })]);
  });

  it('does not import offers whose source is historical or held', async () => {
    const source = { ...fresh(), metadata: { legalHold: true } };
    const db: any = { carMoverPlatformOffer: { findMany: jest.fn(async () => [{ id: randomUUID(), sourceMessageId: source.id }]) }, communicationMessage: { findFirst: jest.fn(async () => source) } };
    const service = new OpportunityIntelligenceService(db, {} as any, {} as any, {} as any);
    const intake = jest.spyOn(service, 'intake');
    expect(await service.importExistingOffers(ctx)).toMatchObject({ scanned: 1, ingested: 0, duplicates: 0 });
    expect(intake).not.toHaveBeenCalled();
  });

  it('serializes normalized intake and preserves idempotent retries without duplicate audit', async () => {
    let saved: any;
    const tx: any = {
      $executeRaw: jest.fn(async () => 1),
      opportunityIntakeRecord: {
        findUnique: jest.fn(async () => saved ?? null),
        create: jest.fn(async ({ data }: any) => { saved = { id: randomUUID(), ...data }; return saved; }),
      },
      normalizedOpportunity: {
        findFirst: jest.fn(async () => null),
        create: jest.fn(async ({ data }: any) => ({ id: randomUUID(), ...data })),
      },
    };
    const db: any = { $transaction: async (callback: any) => callback(tx) };
    const audit = { create: jest.fn(async (_input: any, _ctx: any, _tx: any) => ({ id: randomUUID() })) };
    const service = new OpportunityIntelligenceService(db, {} as any, {} as any, audit as any);
    jest.spyOn(service as any, 'telemetry').mockResolvedValue(undefined);
    const input = { idempotencyKey: 'same-input', channel: 'email' as const, provider: 'gmail', pickupLocation: 'Berlin', deliveryLocation: 'Hamburg', priceAmount: 420, currencyCode: 'EUR', sourceTimestamp: new Date().toISOString() };
    const first = await service.intake(input, ctx);
    const retry = await service.intake(input, ctx);
    expect(first.deduplicated).toBe(false);
    expect(retry).toMatchObject({ intakeId: first.intakeId, normalizedOpportunityId: first.normalizedOpportunityId, deduplicated: true });
    expect(tx.$executeRaw).toHaveBeenCalledTimes(2);
    expect(tx.normalizedOpportunity.create).toHaveBeenCalledTimes(1);
    expect(tx.opportunityIntakeRecord.create).toHaveBeenCalledTimes(1);
    expect(audit.create).toHaveBeenCalledTimes(1);
    expect(audit.create.mock.calls[0]?.[2]).toBe(tx);
  });
});
