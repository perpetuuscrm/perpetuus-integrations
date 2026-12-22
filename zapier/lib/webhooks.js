'use strict';

/**
 * REST Hook triggers on the Perpetuus outgoing webhooks (PRD-010, docs/v1-contract.md §5.7).
 * Ported from n8n-nodes-perpetuus: nodes/Perpetuus/shared/webhooks.ts.
 *
 * - performSubscribe: `POST /webhook-subscriptions` `{ url: bundle.targetUrl, events, boardId?,
 *   origin: 'zapier', description }`. Zapier keeps the response (id + signing secret) in
 *   `bundle.subscribeData`.
 * - perform: the delivery `{ id, type, timestamp, tenant, data }`, checked against
 *   `X-Perpetuus-Signature` when Zapier passes the raw request, then mapped to the same
 *   canonical result as the polling triggers (same `id` / `eventId` / `eventAt`).
 * - performUnsubscribe: `DELETE /webhook-subscriptions/{id}` (404 counts as deleted). The API
 *   also deletes the subscription when Zapier answers 410 Gone.
 */
const crypto = require('crypto');

const { isObject, toCard, toContact, toTask, unwrapList, unwrapOne } = require('./mappers');

const enc = encodeURIComponent;

/** API events behind each trigger. A new card counts as entering its first phase. */
const WEBHOOK_EVENTS = {
  newCard: ['card.created'],
  cardEnteredPhase: ['card.created', 'card.phase_changed'],
  newContact: ['contact.created'],
  newMessage: ['message.received'],
  messageStatusUpdated: ['message.status_updated'],
  conversationCreated: ['conversation.created'],
  cardUpdated: ['card.updated'],
  cardFieldUpdated: ['card.field_updated'],
  cardTagsChanged: ['card.tags_changed'],
  cardAssigneeChanged: ['card.assignee_changed'],
  contactUpdated: ['contact.updated'],
  contactFieldUpdated: ['contact.field_updated'],
  taskCreated: ['task.created'],
  taskUpdated: ['task.updated'],
  taskCompleted: ['task.completed'],
  contactEnteredSegment: ['segment.contact_entered'],
  contactLeftSegment: ['segment.contact_left'],
};

/** Contact and segment events belong to the organization: the API ignores a board filter. */
function acceptsBoard(event) {
  return !WEBHOOK_EVENTS[event].every((type) => /^(contact|segment)\./.test(type));
}

/** Deliveries older than this (by X-Perpetuus-Timestamp) are rejected as replays. */
const SIGNATURE_TOLERANCE_SECONDS = 300;

function str(value) {
  if (value === undefined || value === null || value === '') return null;
  return String(value);
}

function toSubscription(payload) {
  const raw = unwrapOne(payload) || {};
  return {
    id: String(raw.id ?? raw.documentId ?? ''),
    url: str(raw.url),
    events: Array.isArray(raw.events) ? raw.events.map(String) : [],
    boardId: str(raw.boardId),
    status: str(raw.status),
    secret: str(raw.secret),
  };
}

async function subscribe(client, { url, event, boardId, origin = 'zapier', description }) {
  const body = { url, events: WEBHOOK_EVENTS[event], origin };
  const board = String(boardId ?? '').trim();
  if (board && acceptsBoard(event)) body.boardId = board;
  if (description) body.description = String(description).slice(0, 500);
  const subscription = toSubscription(
    await client.request('POST', '/webhook-subscriptions', { body }),
  );
  if (!subscription.id) {
    throw new client.z.errors.Error('Perpetuus did not return the webhook subscription id.');
  }
  return subscription;
}

/** z.errors.Error keeps `{ message, code, status }` as JSON in `message`. */
function isNotFound(error) {
  const text = String((error && error.message) || '');
  try {
    const parsed = JSON.parse(text);
    return parsed.status === 404 || parsed.code === 'NotFound';
  } catch {
    return /^Not found in Perpetuus/.test(text);
  }
}

async function unsubscribe(client, id) {
  if (!id) return { deleted: false };
  try {
    await client.request('DELETE', `/webhook-subscriptions/${enc(id)}`);
  } catch (error) {
    if (!isNotFound(error)) throw error;
  }
  return { id, deleted: true };
}

/** Header lookup that also accepts Zapier's `Http-X-…` raw request header names. */
function headerValue(headers, name) {
  const wanted = name.toLowerCase();
  for (const [key, value] of Object.entries(headers || {})) {
    const normalized = key.toLowerCase().replace(/^http[-_]/, '').replace(/_/g, '-');
    if (normalized !== wanted) continue;
    return Array.isArray(value) ? str(value[0]) : str(value);
  }
  return null;
}

function verifySignature(secret, headers, rawBody, nowSeconds = Math.floor(Date.now() / 1000)) {
  const signature = headerValue(headers, 'x-perpetuus-signature');
  const timestamp = headerValue(headers, 'x-perpetuus-timestamp');
  if (!signature || !timestamp) return { ok: false, reason: 'missing signature headers' };
  const ts = Number(timestamp);
  if (!Number.isFinite(ts)) return { ok: false, reason: 'invalid timestamp' };
  if (Math.abs(nowSeconds - ts) > SIGNATURE_TOLERANCE_SECONDS) {
    return { ok: false, reason: 'timestamp outside the tolerance window' };
  }
  const expected = Buffer.from(
    `sha256=${crypto.createHmac('sha256', secret).update(`${timestamp}.${rawBody}`, 'utf8').digest('hex')}`,
  );
  const received = Buffer.from(signature);
  if (expected.length !== received.length || !crypto.timingSafeEqual(expected, received)) {
    return { ok: false, reason: 'signature mismatch' };
  }
  return { ok: true };
}

function parseEnvelope(body) {
  if (!isObject(body) || typeof body.type !== 'string') return undefined;
  return {
    id: String(body.id ?? ''),
    type: body.type,
    timestamp: str(body.timestamp),
    data: isObject(body.data) ? body.data : {},
  };
}

/** Flat output of New Message (`message.received`). */
function toMessage(data) {
  const message = isObject(data.message) ? data.message : {};
  const sender = isObject(message.sender) ? message.sender : {};
  const conversation = isObject(data.conversation) ? data.conversation : {};
  const contact = isObject(data.contact) ? data.contact : {};
  const card = isObject(data.card) ? data.card : {};
  const board = isObject(card.board) ? card.board : {};
  const phase = isObject(card.currentPhase) ? card.currentPhase : {};
  const interactive = isObject(data.interactiveReply) ? data.interactiveReply : {};
  return {
    id: str(message.id),
    content: typeof message.content === 'string' ? message.content : '',
    messageType: str(message.messageType),
    sentAt: str(message.createdAt),
    senderId: str(sender.id),
    senderName: str(sender.name),
    senderType: str(sender.type),
    attachments: (Array.isArray(message.attachments) ? message.attachments : [])
      .filter(isObject)
      .map((a) => ({ id: str(a.id), fileType: str(a.fileType), url: str(a.url) })),
    conversationId: str(conversation.id),
    conversationStatus: str(conversation.status),
    inboxId: str(conversation.inboxId),
    contactId: str(contact.documentId),
    contactName: str(contact.name),
    contactEmail: str(contact.email),
    contactPhone: str(contact.phone),
    contactWhatsappUserId: str(contact.whatsappUserId),
    contactWhatsappUsername: str(contact.whatsappUsername),
    cardId: str(card.documentId),
    cardTitle: str(card.title),
    boardId: str(board.documentId),
    phaseId: str(phase.documentId),
    phaseName: str(phase.name),
    interactiveReplyId: str(interactive.id),
    interactiveReplyTitle: str(interactive.title),
    interactiveReplyType: str(interactive.type),
    interactiveReplySource: str(interactive.source),
  };
}

/** Contact and Card keys shared by the conversation events (same keys as New Message). */
function contactAndCard(data) {
  const contact = isObject(data.contact) ? data.contact : {};
  const card = isObject(data.card) ? data.card : {};
  const board = isObject(card.board) ? card.board : {};
  const phase = isObject(card.currentPhase) ? card.currentPhase : {};
  return {
    contactId: str(contact.documentId),
    contactName: str(contact.name),
    contactEmail: str(contact.email),
    contactPhone: str(contact.phone),
    contactWhatsappUserId: str(contact.whatsappUserId),
    contactWhatsappUsername: str(contact.whatsappUsername),
    cardId: str(card.documentId),
    cardTitle: str(card.title),
    boardId: str(board.documentId),
    phaseId: str(phase.documentId),
    phaseName: str(phase.name),
  };
}

const bool = (value) => (typeof value === 'boolean' ? value : null);

/**
 * Flat output of Message Status Updated (`message.status_updated`). The `error*` keys are null
 * unless the status is `failed`; `errorCause` / `errorFix` are the Perpetuus explanation (pt-BR).
 */
function toMessageStatus(data) {
  const message = isObject(data.message) ? data.message : {};
  const error = isObject(message.error) ? message.error : {};
  const explanation = isObject(error.explanation) ? error.explanation : {};
  const conversation = isObject(data.conversation) ? data.conversation : {};
  return {
    id: str(message.id),
    status: str(message.status),
    direction: str(message.direction),
    occurredAt: str(data.occurredAt),
    errorCode: typeof error.code === 'number' ? error.code : null,
    errorTitle: str(error.title),
    errorRaw: str(error.raw),
    errorCategory: str(explanation.category),
    errorFault: str(explanation.fault),
    errorRetryable: bool(explanation.retryable),
    errorCause: str(explanation.cause),
    errorFix: str(explanation.fix),
    errorKnown: bool(explanation.known),
    conversationId: str(conversation.id),
    inboxId: str(conversation.inboxId),
    ...contactAndCard(data),
  };
}

/**
 * Flat output of New Conversation (`conversation.created`). The card keys are null when the
 * board did not create a card; the tracking keys are null unless the conversation came from an ad.
 */
function toConversation(data) {
  const conversation = isObject(data.conversation) ? data.conversation : {};
  const inbox = isObject(conversation.inbox) ? conversation.inbox : {};
  const tracking = isObject(data.tracking) ? data.tracking : {};
  return {
    id: str(conversation.id),
    displayId: str(conversation.displayId),
    status: str(conversation.status),
    channel: str(conversation.channel),
    inboxId: str(inbox.id),
    inboxName: str(inbox.name),
    createdAt: str(conversation.createdAt),
    ...contactAndCard(data),
    trackingSource: str(tracking.source),
    trackingSourceId: str(tracking.sourceId),
    trackingSourceType: str(tracking.sourceType),
    trackingSourceUrl: str(tracking.sourceUrl),
    trackingCtwaClid: str(tracking.ctwaClid),
  };
}

/** Zapier result: same shape as lib/polling.js `toResult`, plus webhookEventId. */
function toResult(entity, entityKey, eventId, eventAt, envelope, extra = {}) {
  return {
    ...entity,
    ...(entityKey ? { [entityKey]: entity.id } : {}),
    ...extra,
    id: eventId,
    eventId,
    eventAt,
    webhookEventId: envelope.id || null,
  };
}

const list = (value) => (Array.isArray(value) ? value : []).filter(isObject);
const pluck = (value, key) => list(value).map((item) => str(item[key])).filter(Boolean);
const strings = (value) => (Array.isArray(value) ? value.map(String) : []);

/** Flat keys that say what changed, on top of the card, contact or task. */
function changeKeys(event, data) {
  const field = isObject(data.field) ? data.field : {};
  const segment = isObject(data.segment) ? data.segment : {};
  const board = isObject(data.board) ? data.board : {};
  switch (event) {
    case 'cardUpdated':
      return { changedFields: strings(data.changedFields) };
    case 'contactUpdated':
      return { changedFields: strings(data.changedFields), changes: list(data.changes) };
    case 'cardFieldUpdated':
    case 'contactFieldUpdated':
      return {
        fieldSlug: str(field.slug),
        fieldSource: str(field.source),
        oldValue: field.oldValue ?? null,
        newValue: field.newValue ?? null,
      };
    case 'cardTagsChanged':
      return {
        addedTagIds: pluck(data.addedTags, 'documentId'),
        addedTagNames: pluck(data.addedTags, 'name'),
        removedTagIds: pluck(data.removedTags, 'documentId'),
        removedTagNames: pluck(data.removedTags, 'name'),
      };
    case 'cardAssigneeChanged':
      return {
        addedAssigneeIds: pluck(data.addedAssignees, 'documentId'),
        addedAssigneeEmails: pluck(data.addedAssignees, 'email'),
        removedAssigneeIds: pluck(data.removedAssignees, 'documentId'),
        removedAssigneeEmails: pluck(data.removedAssignees, 'email'),
      };
    case 'taskCreated':
    case 'taskCompleted':
      return { boardId: str(board.documentId) };
    case 'taskUpdated':
      return { boardId: str(board.documentId), changedFields: strings(data.changedFields) };
    case 'contactEnteredSegment':
    case 'contactLeftSegment':
      return { segmentId: str(segment.documentId), segmentName: str(segment.name) };
    default:
      return {};
  }
}

/**
 * Result of the update, task and segment triggers. The same record changes many times, so the
 * event is identified by the delivery envelope, not by the record.
 */
function toChangeResult(event, envelope, { board, changedFields, fieldSlug, segmentId }) {
  const { type, data } = envelope;
  let entity;
  let entityKey = 'contactId';
  if (type.startsWith('card.')) {
    entity = toCard(data, board ?? undefined);
    entityKey = 'cardId';
  } else if (type.startsWith('task.')) {
    entity = toTask(data);
    entityKey = 'taskId';
  } else {
    entity = toContact(data);
  }
  const extra = changeKeys(event, data);
  const slug = str(String(fieldSlug ?? '').trim());
  const segment = str(String(segmentId ?? '').trim());
  const wanted = strings(changedFields).filter(Boolean);

  if (board && acceptsBoard(event) && (extra.boardId ?? entity.boardId ?? null) !== board) return undefined;
  if (slug && extra.fieldSlug !== slug) return undefined;
  if (segment && extra.segmentId !== segment) return undefined;
  if (wanted.length && !strings(extra.changedFields).some((field) => wanted.includes(field))) return undefined;
  return toResult(entity, entityKey, envelope.id || entity.id, envelope.timestamp ?? entity.updatedAt, envelope, extra);
}

/**
 * The result for one delivery, or undefined when it does not match the trigger (ping, other
 * event, or one left out by the board, phase, field or segment filter).
 */
function toWebhookResult(event, envelope, { boardId, phaseId, changedFields, fieldSlug, segmentId } = {}) {
  if (!WEBHOOK_EVENTS[event] || !WEBHOOK_EVENTS[event].includes(envelope.type)) return undefined;
  const data = envelope.data;
  const board = str(String(boardId ?? '').trim());
  const phase = str(String(phaseId ?? '').trim());

  if (event === 'newContact') {
    const contact = toContact(data);
    return toResult(contact, 'contactId', contact.id, contact.createdAt ?? envelope.timestamp, envelope);
  }

  if (event === 'newMessage') {
    const message = toMessage(data);
    if (board && message.boardId !== board) return undefined;
    const eventId = message.id ?? envelope.id;
    return toResult(message, 'messageId', eventId, message.sentAt ?? envelope.timestamp, envelope);
  }

  if (event === 'messageStatusUpdated') {
    const status = toMessageStatus(data);
    if (board && status.boardId !== board) return undefined;
    const eventId = `${status.id ?? envelope.id}:${status.status ?? ''}`;
    return toResult(status, 'messageId', eventId, status.occurredAt ?? envelope.timestamp, envelope);
  }

  if (event === 'conversationCreated') {
    const conversation = toConversation(data);
    if (board && conversation.boardId !== board) return undefined;
    const eventId = conversation.id ?? envelope.id;
    return toResult(conversation, 'conversationId', eventId, conversation.createdAt ?? envelope.timestamp, envelope);
  }

  if (event !== 'newCard' && event !== 'cardEnteredPhase') {
    return toChangeResult(event, envelope, { board, changedFields, fieldSlug, segmentId });
  }

  const card = toCard(data, board ?? undefined);
  if (board && card.boardId && card.boardId !== board) return undefined;

  if (event === 'newCard') {
    return toResult(card, 'cardId', card.id, card.createdAt ?? envelope.timestamp, envelope);
  }

  // cardEnteredPhase: the phase entered is `toPhase` on a move, the current phase on create.
  const moved = envelope.type === 'card.phase_changed';
  const entered = moved && isObject(data.toPhase) ? data.toPhase : undefined;
  if (entered) {
    card.phaseId = str(entered.documentId) ?? card.phaseId;
    card.phaseName = str(entered.name) ?? card.phaseName;
  }
  if (phase && card.phaseId !== phase) return undefined;
  const eventAt = card.phaseEnteredAt ?? envelope.timestamp;
  const from = moved && isObject(data.fromPhase) ? data.fromPhase : {};
  return toResult(card, 'cardId', `${card.id}:${card.phaseId ?? ''}:${eventAt}`, eventAt, envelope, {
    previousPhaseId: str(from.documentId),
    previousPhaseName: str(from.name),
  });
}

/** `GET /webhook-subscriptions/samples?event=…`: the `data` of a fictional delivery. */
async function fetchSamples(client, type) {
  return unwrapList(
    await client.request('GET', '/webhook-subscriptions/samples', { query: { event: type } }),
  );
}

module.exports = {
  WEBHOOK_EVENTS,
  acceptsBoard,
  SIGNATURE_TOLERANCE_SECONDS,
  subscribe,
  unsubscribe,
  headerValue,
  verifySignature,
  parseEnvelope,
  toMessage,
  toMessageStatus,
  toConversation,
  toWebhookResult,
  fetchSamples,
};
