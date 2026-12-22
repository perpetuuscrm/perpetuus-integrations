'use strict';

const nock = require('nock');
const { App, appTester, api, makeBundle, expectError, setup, rawCard, ORIGIN } = require('./helpers');

setup();

const create = (key, inputData) =>
  appTester(App.creates[key].operation.perform, makeBundle(inputData));
const search = (key, inputData) =>
  appTester(App.searches[key].operation.perform, makeBundle(inputData));

const CHANNEL = { documentId: 'ch1', name: 'Vendas', channelType: 'whatsapp', chatwootInboxId: 7 };
const TEMPLATE = {
  name: 'welcome',
  language: 'pt_BR',
  category: 'MARKETING',
  status: 'APPROVED',
  components: [{ type: 'BODY', text: 'Oi {{1}}, sou {{2}}' }],
};
const mockTemplates = () => {
  api().get('/api/chat-channels?channelKind=conversational').reply(200, { data: [CHANNEL] });
  api().get('/api/chat-channels/ch1/templates').reply(200, { data: [TEMPLATE] });
};

describe('App', () => {
  it('only deletes cards and contacts, with a visible warning', () => {
    const keys = [...Object.keys(App.creates), ...Object.keys(App.searches)];
    expect(keys.filter((key) => /delete/i.test(key)).sort()).toEqual(['deleteCard', 'deleteContact']);
    for (const key of ['deleteCard', 'deleteContact']) {
      expect(App.creates[key].operation.inputFields[0]).toMatchObject({ type: 'copy', helpText: expect.stringContaining('cannot be undone') });
    }
  });

  it('points every dropdown and search button to an operation that exists', () => {
    const fields = [...Object.values(App.creates), ...Object.values(App.searches)]
      .flatMap((operation) => operation.operation.inputFields)
      .flatMap((field) => [field, ...(field.children ?? [])]);
    for (const field of fields) {
      if (field.dynamic) expect(App.triggers).toHaveProperty(field.dynamic.split('.')[0]);
      if (field.search) expect(App.searches).toHaveProperty(field.search.split('.')[0]);
    }
  });
});

describe('CRM actions', () => {
  it('Update Card sends only the filled fields, with a zero value', async () => {
    let body;
    api()
      .put('/api/boards/b1/cards/card1', (sent) => {
        body = sent;
        return true;
      })
      .reply(200, {});
    api().get(/\/api\/boards\/b1\/cards\/card1/).reply(200, { data: rawCard() });
    const result = await create('updateCard', {
      boardId: 'b1',
      cardId: 'card1',
      title: '',
      value: '0',
      fields__origem: 'Site',
      fields__vazio: '',
      clear: ['dueDate'],
    });
    expect(body).toEqual({ data: { value: 0, fields: { origem: 'Site' }, dueDate: null } });
    expect(result.id).toBe('card1');
  });

  it('turns an invalid input into InvalidInput without calling the API', async () => {
    const { message, code } = await expectError(() => create('updateContact', { contactId: 'ct1', name: ' ' }));
    expect(message).toBe('Set at least one field to update.');
    expect(code).toBe('InvalidInput');
  });

  it('API Request wraps a list and refuses other hosts', async () => {
    api().get('/api/boards').reply(200, [{ documentId: 'b1' }]);
    expect(await create('apiRequest', { method: 'GET', path: '/boards' })).toEqual({
      data: [{ documentId: 'b1' }],
    });
    const { message } = await expectError(() =>
      create('apiRequest', { method: 'GET', path: 'https://evil.example/x' }),
    );
    expect(message).toMatch(/Provide a path/);
  });
});

describe('WhatsApp', () => {
  it('replies in a conversation', async () => {
    api().post('/api/chat/conversations/12/messages', { content: 'Oi' }).reply(200, { id: 9 });
    expect(await create('sendMessage', { conversationId: '12', text: 'Oi' })).toMatchObject({
      conversationId: '12',
      messageId: '9',
    });
  });

  it('refuses a contact and a conversation together', async () => {
    const { message } = await expectError(() =>
      create('sendMessage', { conversationId: '12', contactId: 'ct1', text: 'Oi' }),
    );
    expect(message).toMatch(/not both/);
  });

  it('asks one input per placeholder and sends the template', async () => {
    mockTemplates();
    const templateFields = App.creates.sendTemplate.operation.inputFields.find(
      (field) => typeof field === 'function',
    );
    const inputData = { contactId: 'ct1', channelId: '7', template: 'welcome|pt_BR' };
    const fields = await appTester(templateFields, makeBundle(inputData));
    expect(fields.map((field) => field.key)).toEqual(['variables__1', 'variables__2']);

    mockTemplates();
    api().get('/api/chat/contacts/ct1/conversations').reply(200, { payload: [] });
    let body;
    api()
      .post('/api/chat/conversations/start', (sent) => {
        body = sent;
        return true;
      })
      .reply(200, { conversation: { id: 55 }, cardDocumentId: 'card9' });
    const result = await create('sendTemplate', { ...inputData, variables__1: 'Ana', variables__2: 'Leo' });
    expect(body).toMatchObject({
      inboxId: 7,
      message: {
        content: 'Oi Ana, sou Leo',
        template_params: { processed_params: { body: { 1: 'Ana', 2: 'Leo' } } },
      },
    });
    expect(result).toMatchObject({ conversationId: '55', conversationStarted: true });
  });

  it('sends a file without giving the API key to the site it comes from', async () => {
    let headers;
    nock('https://files.example.com')
      .get('/a/proposta.pdf')
      .reply(200, function reply() {
        headers = this.req.headers;
        return 'PDF';
      }, { 'Content-Type': 'application/pdf' });
    let body;
    api()
      .post('/api/chat/conversations/12/messages/attachments', (sent) => {
        body = sent;
        return true;
      })
      .matchHeader('content-type', /^multipart\/form-data; boundary=/)
      .reply(200, { id: 10 });
    const result = await create('sendFile', {
      conversationId: '12',
      file: 'https://files.example.com/a/proposta.pdf',
      caption: 'Segue',
    });
    expect(headers).not.toHaveProperty('authorization');
    expect(String(body)).toContain('filename="proposta.pdf"');
    expect(result.id).toBe('10');
  });
});

describe('Quotes', () => {
  it('ignores the empty item line and returns the PDF as a file', async () => {
    let body;
    api()
      .post('/api/quotes', (sent) => {
        body = sent;
        return true;
      })
      .reply(200, { documentId: 'q1' });
    api().get('/api/quotes/q1').reply(200, { documentId: 'q1', total: '20.00' });
    const quote = await create('createQuote', {
      items: [{ name: '', quantity: '' }, { name: 'Setup', quantity: '2', unitPrice: '10', itemNotes: 'x' }],
    });
    expect(body.items).toEqual([
      { name: 'Setup', quantity: 2, periods: 1, unitPrice: 10, notes: 'x' },
    ]);
    expect(quote.total).toBe(20);
    expect(quote.pdf).toMatch(/^hydrate\|\|\|/);
  });
});

describe('Searches', () => {
  it('returns nothing for an ID that does not exist', async () => {
    api().get('/api/contacts/nope').reply(404, { error: { status: 404, message: 'Contact not found' } });
    expect(await search('getContact', { contactId: 'nope' })).toEqual([]);
  });

  it('keeps other errors', async () => {
    api().get('/api/contacts/ct1').reply(403, { error: { status: 403, message: 'PAT sem escopo crm:read' } });
    const { code } = await expectError(() => search('getContact', { contactId: 'ct1' }));
    expect(code).toBe('MissingScope');
  });

  it('returns messages newest first', async () => {
    nock(ORIGIN)
      .get('/api/chat/conversations/12/messages')
      .reply(200, { payload: [{ id: 1, message_type: 0 }, { id: 2, message_type: 1 }] });
    nock(ORIGIN).get('/api/chat/conversations/12/messages?before=1').reply(200, { payload: [] });
    const messages = await search('findMessages', { conversationId: '12' });
    expect(messages.map((message) => message.id)).toEqual(['2', '1']);
  });
});
