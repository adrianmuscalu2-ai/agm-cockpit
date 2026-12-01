import { ConfigService } from '@nestjs/config';
import { GmailCommunicationProvider } from '../src/communications/providers/gmail.provider';

describe('Gmail recent transport intake', () => {
  const encoded = (text: string) => Buffer.from(text).toString('base64url');

  function fixture(payload: unknown) {
    const provider = new GmailCommunicationProvider(new ConfigService({
      GMAIL_ACCESS_TOKEN: 'synthetic', GMAIL_FROM_ADDRESS: 'agm@example.invalid',
    }));
    const gmail = jest.spyOn(provider as never, 'gmail' as never).mockImplementation((async (route: string) =>
      new Response(JSON.stringify(route.startsWith('/messages?')
        ? { messages: [{ id: 'recent' }] }
        : { id: 'recent', internalDate: String(Date.now()), payload }), { status: 200 })) as never);
    return { provider, gmail };
  }

  it('reads HTML-only transport offers through the normal sync entry point', async () => {
    const { provider, gmail } = fixture({ mimeType: 'text/html', body: { data: encoded(
      '<style>hidden</style><p>Vehicle transport offer</p><p>From Munich to Berlin</p><p>Price: 420 EUR</p><script>hidden()</script>',
    ) } });
    const messages = await provider.readRecent(10, async ids => ids);
    expect(messages).toHaveLength(1);
    expect(messages[0].bodyText).toContain('From Munich to Berlin');
    expect(messages[0].bodyText).toContain('420 EUR');
    expect(messages[0].bodyText).not.toContain('hidden');
    expect(gmail.mock.calls[0][0]).toContain('newer_than%3A14d');
  });

  it('uses the message body without classifying text attachments as offers', async () => {
    const { provider } = fixture({ mimeType: 'multipart/mixed', parts: [
      { mimeType: 'text/html', body: { data: encoded('<p>Monthly newsletter</p>') } },
      { mimeType: 'text/plain', filename: 'old-offer.txt', body: { data: encoded('Vehicle transport From Munich to Berlin 420 EUR') } },
    ] });
    const [message] = await provider.readRecent(10, async ids => ids);
    expect(message.bodyText).toBe('Monthly newsletter');
  });

  it('preserves plain text preference in multipart alternatives', async () => {
    const { provider } = fixture({ mimeType: 'multipart/alternative', parts: [
      { mimeType: 'text/plain', body: { data: encoded('Transport offer 420 EUR') } },
      { mimeType: 'text/html', body: { data: encoded('<p>Transport offer 420 EUR</p>') } },
    ] });
    const [message] = await provider.readRecent(10, async ids => ids);
    expect(message.bodyText).toBe('Transport offer 420 EUR');
  });

  it('never fetches message content excluded by replay suppression', async () => {
    const { provider, gmail } = fixture({});
    expect(await provider.readRecent(10, async () => [])).toEqual([]);
    expect(gmail).toHaveBeenCalledTimes(1);
  });
});
