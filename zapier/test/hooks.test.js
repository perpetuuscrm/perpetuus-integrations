'use strict';

const crypto = require('crypto');

const { App, appTester, api, makeBundle, setup, rawCard, page } = require('./helpers');
const { verifySignature, toWebhookResult, parseEnvelope } = require('../lib/webhooks');
const { pollCards } = require('../lib/polling');

setup();

const op = (key) => App.triggers[key].operation;
const run = (key, method, inputData, extra) => appTester(op(key)[method], makeBundle(inputData, extra));

const cardData = (overrides = {}) => ({
  documentId: 'card1',
  title: 'Maria - Website',
  description: null,
  value: 1500.5,
  dueDate: null,
  board: { documentId: 'b1', name: 'Sales' },
  currentPhase: { documentId: 'ph1', name: 'Lead' },
  currentPhaseEnteredAt: '2026-11-16T12:00:00.000Z',
  contact: { documentId: 'ct1', name: 'Maria', email: 'maria@example.com', phone: '+5511999990000' },
  assignees: [],
  tags: [{ documentId: 'tg1', name: 'Hot', color: null }],
  fields: { origem: 'Website' },
  creationSource: 'api',
  createdAt: '2026-11-16T12:00:00.000Z',
  updatedAt: '2026-11-16T12:00:00.000Z',
  ...overrides,
});
const delivery = (type, data) => ({ id: 'evt_1', type, version: '1', timestamp: '2026-11-16T12:00:01.000Z', tenant: {}, data });
const signedRaw = (body, secret = 'whsec_x', ts = Math.floor(Date.now() / 1000)) => ({
  content: JSON.stringify(body),
  headers: {
    'Http-X-Perpetuus-Timestamp': String(ts),
    'Http-X-Perpetuus-Signature': `sha256=${crypto.createHmac('sha256', secret).update(`${ts}.${JSON.stringify(body)}`).digest('hex')}`,
  },
});

const CHANGE_KEYS = [
  'cardUpdated', 'cardFieldUpdated', 'cardTagsChanged', 'cardAssigneeChanged', 'contactUpdated', 'contactFieldUpdated',
  'taskCreated', 'taskUpdated', 'taskCompletedInstant', 'contactEnteredSegment', 'contactLeftSegment',
];

describe('instant triggers: definitions', () => {
  it('adds hook triggers with new keys and hides the polling ones (existing Zaps keep them)', () => {
    for (const key of ['newCardInstant', 'cardEnteredPhaseInstant', 'newContactInstant', 'newMessage', 'messageStatusUpdated', 'conversationCreated', ...CHANGE_KEYS]) {
      expect(op(key).type).toBe('hook');
      expect(App.triggers[key].display.hidden).toBeUndefined();
    }
    for (const key of ['newCard', 'cardEnteredPhase', 'newContact', 'taskCompleted']) {
      expect(op(key).type).toBe('polling');
      expect(App.triggers[key].display.hidden).toBe(true);
    }
  });
});

describe('performSubscribe / performUnsubscribe', () => {
  it('subscribes the target URL with the trigger events, board and zapier origin', async () => {
    let body;
    const scope = api()
      .post('/api/webhook-subscriptions', (b) => {
        body = b;
        return true;
      })
      .reply(201, { data: { id: 'sub1', url: 'https://hooks.zapier.com/x', events: ['card.created', 'card.phase_changed'], boardId: 'b1', secret: 'whsec_x' } });
    const data = await run('cardEnteredPhaseInstant', 'performSubscribe', { boardId: 'b1', phaseId: 'ph2' }, {
      targetUrl: 'https://hooks.zapier.com/x',
      meta: { zap: { id: 42, name: 'Leads' } },
    });
    expect(body).toEqual({
      url: 'https://hooks.zapier.com/x',
      events: ['card.created', 'card.phase_changed'],
      boardId: 'b1',
      origin: 'zapier',
      description: 'Zapier: Leads (cardEnteredPhaseInstant)',
    });
    expect(data).toEqual({ id: 'sub1', secret: 'whsec_x', events: ['card.created', 'card.phase_changed'], boardId: 'b1' });
    scope.done();
  });

  it('unsubscribes by id; a subscription already gone counts as deleted', async () => {
    const scope = api().delete('/api/webhook-subscriptions/sub1').reply(404, { error: { message: 'Webhook subscription not found' } });
    const result = await run('newContactInstant', 'performUnsubscribe', {}, { subscribeData: { id: 'sub1' } });
    expect(result).toEqual({ id: 'sub1', deleted: true });
    scope.done();
  });

  it('a missing chat:read scope fails with the canonical message', async () => {
    api().post('/api/webhook-subscriptions').reply(403, { error: { message: 'API key lacks scope chat:read for these events' } });
    await expect(run('newMessage', 'performSubscribe', {}, { targetUrl: 'https://hooks.zapier.com/x' })).rejects.toThrow('Perpetuus denied access');
  });
});

describe('perform (delivery)', () => {
  it('returns the same result as the polling trigger, with webhookEventId', async () => {
    const body = delivery('card.created', cardData());
    const [result] = await run('newCardInstant', 'perform', { boardId: 'b1' }, {
      cleanedRequest: body,
      rawRequest: signedRaw(body),
      subscribeData: { id: 'sub1', secret: 'whsec_x' },
    });
    // The polling trigger fed with the same card (as GET /boards/{id}/cards returns it).
    const raw = rawCard({ fieldData: undefined, fields: { origem: 'Website' }, board: { documentId: 'b1' }, value: 1500.5 });
    const fakeClient = { z: null, request: async () => page([raw]) };
    const [polled] = await pollCards(fakeClient, { boardId: 'b1' }, 'newCard');
    expect(result).toEqual({ ...polled, webhookEventId: 'evt_1' });
    expect(result).toMatchObject({ id: 'card1', cardId: 'card1', eventId: 'card1' });
  });

  it('drops deliveries with a bad signature, pings and other phases', async () => {
    const body = delivery('card.phase_changed', cardData({ toPhase: { documentId: 'ph2', name: 'Won' }, fromPhase: { documentId: 'ph1', name: 'Lead' } }));
    const bad = await run('cardEnteredPhaseInstant', 'perform', { boardId: 'b1' }, {
      cleanedRequest: body,
      rawRequest: signedRaw(body, 'whsec_other'),
      subscribeData: { id: 'sub1', secret: 'whsec_x' },
    });
    expect(bad).toEqual([]);
    const ping = { id: 'evt_2', type: 'ping', data: { test: true } };
    expect(await run('newContactInstant', 'perform', {}, { cleanedRequest: ping, rawRequest: signedRaw(ping), subscribeData: { secret: 'whsec_x' } })).toEqual([]);
    const otherPhase = await run('cardEnteredPhaseInstant', 'perform', { boardId: 'b1', phaseId: 'ph9' }, { cleanedRequest: body });
    expect(otherPhase).toEqual([]);
    const [moved] = await run('cardEnteredPhaseInstant', 'perform', { boardId: 'b1', phaseId: 'ph2' }, { cleanedRequest: body });
    expect(moved).toMatchObject({ phaseId: 'ph2', phaseName: 'Won', previousPhaseId: 'ph1', id: 'card1:ph2:2026-11-16T12:00:00.000Z' });
  });
});

describe('performList', () => {
  it('uses real recent records when there are any', async () => {
    const scope = api().get(/\/api\/contacts/).reply(200, page([{ documentId: 'ct1', name: 'Maria', createdAt: '2026-11-16T12:00:00.000Z' }]));
    const results = await run('newContactInstant', 'performList', {});
    expect(results[0]).toMatchObject({ id: 'ct1', contactId: 'ct1' });
    scope.done();
  });

  it('falls back to /webhook-subscriptions/samples (always for New Message)', async () => {
    const scope = api()
      .get('/api/webhook-subscriptions/samples')
      .query({ event: 'message.received' })
      .reply(200, { data: [{ message: { id: 98765, content: 'Olá', createdAt: '2026-11-19T19:04:00.000Z' }, conversation: { id: 1234 }, contact: null, card: null }] });
    const [result] = await run('newMessage', 'performList', {});
    expect(result).toMatchObject({ id: '98765', messageId: '98765', content: 'Olá', conversationId: '1234' });
    scope.done();
  });
});

describe('conversation triggers (message status, new conversation)', () => {
  const statusData = (message) => ({
    message,
    conversation: { id: '1234', inboxId: '7' },
    contact: { documentId: 'ct1', name: 'Maria', email: null, phone: '+55' },
    card: { documentId: 'card1', title: 'Maria', board: { documentId: 'b1', name: 'Sales' }, currentPhase: { documentId: 'ph1', name: 'Lead' } },
    occurredAt: '2026-12-08T12:00:00.000Z',
  });
  const failed = {
    id: '98770',
    direction: 'outgoing',
    status: 'failed',
    error: {
      code: 131047,
      title: 'Re-engagement message',
      raw: '131047: Re-engagement message',
      explanation: { locale: 'pt-BR', known: true, category: 'janela_24h', fault: 'usuario', retryable: false, cause: 'Janela de 24h.', fix: 'Envie um template.' },
    },
  };

  it('subscribes to their own events, board optional', async () => {
    const bodies = [];
    const scope = api()
      .post('/api/webhook-subscriptions', (b) => { bodies.push(b); return true; })
      .times(2)
      .reply(200, { data: { id: 'sub9', secret: 'whsec_9' } });
    await run('messageStatusUpdated', 'performSubscribe', { boardId: 'b1' }, { targetUrl: 'https://hooks.zapier.com/x' });
    await run('conversationCreated', 'performSubscribe', {}, { targetUrl: 'https://hooks.zapier.com/y' });
    expect(bodies[0]).toMatchObject({ events: ['message.status_updated'], boardId: 'b1', origin: 'zapier' });
    expect(bodies[1]).toMatchObject({ events: ['conversation.created'], origin: 'zapier' });
    expect(bodies[1]).not.toHaveProperty('boardId');
    scope.done();
  });

  it('Message Status Updated: failed carries the explained error; id is message:status', async () => {
    const body = delivery('message.status_updated', statusData(failed));
    const [result] = await run('messageStatusUpdated', 'perform', { boardId: 'b1' }, { cleanedRequest: body });
    expect(result).toMatchObject({
      id: '98770:failed',
      eventId: '98770:failed',
      messageId: '98770',
      status: 'failed',
      errorCode: 131047,
      errorCategory: 'janela_24h',
      errorFault: 'usuario',
      errorRetryable: false,
      errorKnown: true,
      errorCause: 'Janela de 24h.',
      errorFix: 'Envie um template.',
      conversationId: '1234',
      cardId: 'card1',
      boardId: 'b1',
      eventAt: '2026-12-08T12:00:00.000Z',
      webhookEventId: 'evt_1',
    });
    expect(await run('messageStatusUpdated', 'perform', { boardId: 'other' }, { cleanedRequest: body })).toEqual([]);
    const [delivered] = await run(
      'messageStatusUpdated',
      'perform',
      {},
      { cleanedRequest: delivery('message.status_updated', statusData({ id: '98770', direction: 'outgoing', status: 'delivered', error: null })) },
    );
    expect(delivered).toMatchObject({ id: '98770:delivered', status: 'delivered', errorCode: null, errorCause: null });
  });

  it('New Conversation: with a card, without a card, and the board filter', async () => {
    const conversation = { id: '1234', displayId: '42', status: 'open', channel: 'whatsapp', inbox: { id: '7', name: 'Vendas' }, createdAt: '2026-12-08T11:00:00.000Z' };
    const withCard = delivery('conversation.created', {
      conversation,
      contact: { documentId: 'ct1', name: 'Maria', email: null, phone: '+55' },
      card: { documentId: 'card1', title: 'Maria', board: { documentId: 'b1', name: 'Sales' }, currentPhase: { documentId: 'ph1', name: 'Lead' } },
      tracking: { source: 'ad', sourceId: '1202', sourceType: 'ad', sourceUrl: 'https://fb.me/x', ctwaClid: 'ARA1' },
    });
    const [result] = await run('conversationCreated', 'perform', { boardId: 'b1' }, { cleanedRequest: withCard });
    expect(result).toMatchObject({
      id: '1234',
      conversationId: '1234',
      displayId: '42',
      channel: 'whatsapp',
      inboxName: 'Vendas',
      cardId: 'card1',
      boardId: 'b1',
      trackingCtwaClid: 'ARA1',
      eventAt: '2026-12-08T11:00:00.000Z',
    });
    const noCard = delivery('conversation.created', { conversation, contact: null, card: null, tracking: null });
    const [bare] = await run('conversationCreated', 'perform', {}, { cleanedRequest: noCard });
    expect(bare).toMatchObject({ id: '1234', cardId: null, boardId: null, trackingSource: null });
    expect(await run('conversationCreated', 'perform', { boardId: 'b1' }, { cleanedRequest: noCard })).toEqual([]);
  });

  it('performList uses the samples endpoint and the sample matches the output fields', async () => {
    const scope = api()
      .get('/api/webhook-subscriptions/samples')
      .query({ event: 'message.status_updated' })
      .reply(200, { data: [statusData(failed)] });
    const [result] = await run('messageStatusUpdated', 'performList', {});
    expect(result).toMatchObject({ id: '98770:failed', messageId: '98770', errorCategory: 'janela_24h' });
    scope.done();
    for (const key of ['messageStatusUpdated', 'conversationCreated']) {
      const fields = op(key).outputFields.map((f) => f.key);
      for (const sampleKey of Object.keys(op(key).sample)) expect(fields).toContain(sampleKey);
    }
  });
});

describe('verifySignature', () => {
  it('accepts Http- prefixed headers and rejects stale timestamps', () => {
    const body = { id: 'evt_1', type: 'ping' };
    const raw = signedRaw(body, 'whsec_x', 1_800_000_000);
    expect(verifySignature('whsec_x', raw.headers, raw.content, 1_800_000_010)).toEqual({ ok: true });
    expect(verifySignature('whsec_x', raw.headers, raw.content, 1_800_000_400).ok).toBe(false);
  });

  it('New Contact maps contact_type like the polling trigger', () => {
    const result = toWebhookResult('newContact', parseEnvelope(delivery('contact.created', { documentId: 'ct1', contact_type: 'empresa', createdAt: 'x' })));
    expect(result).toMatchObject({ id: 'ct1', contactId: 'ct1', contactType: 'company', eventAt: 'x' });
  });

  it('New Contact carries the WhatsApp ID; a contact without phone keeps phone null', () => {
    const result = toWebhookResult('newContact', parseEnvelope(delivery('contact.created', {
      documentId: 'ct2', name: 'Ana', phone: null, whatsappUserId: 'BR.13491208655302741918', whatsappUsername: 'ana',
    })));
    expect(result).toMatchObject({ contactId: 'ct2', phone: null, whatsappUserId: 'BR.13491208655302741918', whatsappUsername: 'ana' });
  });

  it('New Message maps interactiveReply and the contact WhatsApp ID; plain messages get nulls', () => {
    const base = {
      message: { id: 'm1', content: 'Plano Pro', messageType: 'incoming', createdAt: '2026-12-09T12:00:00.000Z' },
      conversation: { id: '10', status: 'open', inboxId: '2' },
      contact: { documentId: 'ct2', name: 'Ana', email: null, phone: null, whatsappUserId: 'BR.13491208655302741918', whatsappUsername: null },
      card: null,
    };
    const tapped = toWebhookResult('newMessage', parseEnvelope(delivery('message.received', {
      ...base, interactiveReply: { id: 'plano_pro', title: 'Plano Pro', type: 'list_reply', source: null },
    })));
    expect(tapped).toMatchObject({
      contactPhone: null,
      contactWhatsappUserId: 'BR.13491208655302741918',
      contactWhatsappUsername: null,
      interactiveReplyId: 'plano_pro',
      interactiveReplyTitle: 'Plano Pro',
      interactiveReplyType: 'list_reply',
      interactiveReplySource: null,
    });
    const plain = toWebhookResult('newMessage', parseEnvelope(delivery('message.received', { ...base, interactiveReply: null })));
    expect(plain).toMatchObject({ interactiveReplyId: null, interactiveReplyTitle: null, interactiveReplyType: null });
  });
});

describe('update, task and segment triggers', () => {
  const contactData = { documentId: 'ct1', name: 'Maria', contact_type: 'person', customFields: {}, updatedAt: '2026-11-16T12:00:00.000Z' };
  const taskData = {
    documentId: 'tk1',
    name: 'Call',
    taskStatus: 'pending',
    card: { documentId: 'card1', title: 'Maria' },
    board: { documentId: 'b1', name: 'Sales' },
    assignees: [{ documentId: 'mb1', username: 'joao', email: 'j@example.com' }],
  };
  const perform = (key, type, data, inputData = {}) =>
    run(key, 'perform', inputData, { subscribeData: { id: 'sub1' }, cleanedRequest: delivery(type, data) });

  it('the static sample has the keys of a real result, and every sample key is labelled', async () => {
    const field = { slug: 'origem', source: 'custom', oldValue: 'a', newValue: 'b' };
    const ref = [{ documentId: 'x1', name: 'X', email: 'x@example.com' }];
    const segment = { documentId: 'sg1', name: 'VIP' };
    const cases = {
      cardUpdated: ['card.updated', cardData({ changedFields: ['title'] })],
      cardFieldUpdated: ['card.field_updated', cardData({ field })],
      cardTagsChanged: ['card.tags_changed', cardData({ addedTags: ref, removedTags: ref })],
      cardAssigneeChanged: ['card.assignee_changed', cardData({ addedAssignees: ref, removedAssignees: ref })],
      contactUpdated: ['contact.updated', { ...contactData, changedFields: ['city'], changes: [field] }],
      contactFieldUpdated: ['contact.field_updated', { ...contactData, field }],
      taskCreated: ['task.created', taskData],
      taskUpdated: ['task.updated', { ...taskData, changedFields: ['name'] }],
      taskCompletedInstant: ['task.completed', taskData],
      contactEnteredSegment: ['segment.contact_entered', { ...contactData, segment }],
      contactLeftSegment: ['segment.contact_left', { ...contactData, segment }],
    };
    expect(Object.keys(cases)).toEqual(CHANGE_KEYS);
    for (const [key, [type, data]] of Object.entries(cases)) {
      const [result] = await perform(key, type, data);
      expect(Object.keys(op(key).sample).sort()).toEqual(Object.keys(result).sort());
      expect(result).toMatchObject({ id: 'evt_1', eventId: 'evt_1', eventAt: '2026-11-16T12:00:01.000Z', webhookEventId: 'evt_1' });
      const labelled = op(key).outputFields.map((f) => f.key.split('[]')[0]);
      const free = ['fields', 'customFields'];
      expect(Object.keys(result).filter((k) => !labelled.includes(k) && !free.includes(k))).toEqual([]);
    }
  });

  it('filters by board, changed field, field slug and segment', async () => {
    const updated = cardData({ changedFields: ['title', 'value'] });
    expect(await perform('cardUpdated', 'card.updated', updated, { boardId: 'b1', changedFields: ['value'] })).toHaveLength(1);
    expect(await perform('cardUpdated', 'card.updated', updated, { changedFields: ['tags'] })).toHaveLength(0);
    expect(await perform('cardUpdated', 'card.updated', updated, { boardId: 'other' })).toHaveLength(0);
    const field = { slug: 'score', source: 'custom', oldValue: null, newValue: 0 };
    expect(await perform('cardFieldUpdated', 'card.field_updated', cardData({ field }), { fieldSlug: 'score' })).toMatchObject([
      { cardId: 'card1', oldValue: null, newValue: 0 },
    ]);
    expect(await perform('cardFieldUpdated', 'card.field_updated', cardData({ field }), { fieldSlug: 'origem' })).toHaveLength(0);
    expect(await perform('taskCreated', 'task.created', taskData, { boardId: 'b1' })).toMatchObject([{ taskId: 'tk1', boardId: 'b1' }]);
    expect(await perform('taskCreated', 'task.created', { ...taskData, board: null }, { boardId: 'b1' })).toHaveLength(0);
    const segment = { documentId: 'sg1', name: 'VIP' };
    expect(await perform('contactEnteredSegment', 'segment.contact_entered', { ...contactData, segment }, { segmentId: 'sg1' })).toMatchObject([
      { contactId: 'ct1', segmentId: 'sg1', segmentName: 'VIP' },
    ]);
    expect(await perform('contactEnteredSegment', 'segment.contact_entered', { ...contactData, segment }, { segmentId: 'sg2' })).toHaveLength(0);
  });

  it('performList uses the fictional samples of the event', async () => {
    const scope = api().get('/api/webhook-subscriptions/samples').query({ event: 'task.completed' }).reply(200, { data: [taskData] });
    const [result] = await run('taskCompletedInstant', 'performList', { boardId: 'b1' });
    expect(result).toMatchObject({ id: 'evt_sample_task.completed', taskId: 'tk1' });
    scope.done();
  });
});
