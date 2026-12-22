'use strict';

/**
 * Static samples and output field labels of the canonical objects (docs/v1-contract.md §4).
 * All data is fictional.
 */

const contact = {
  id: 'ct7h2k9q4w1e8r5t3y6u0i',
  name: 'Maria Silva',
  email: 'maria.silva@example.com',
  phone: '+5511999990000',
  whatsappUserId: 'BR.13491208655302741918',
  whatsappUsername: null,
  contactType: 'person',
  cpf: null,
  cnpj: null,
  address: 'Rua Exemplo, 100',
  city: 'São Paulo',
  state: 'SP',
  country: 'Brasil',
  postalCode: '01000-000',
  customFields: { origem: 'Website' },
  createdAt: '2026-11-16T12:00:00.000Z',
  updatedAt: '2026-11-16T12:30:00.000Z',
};

const upsertedContact = {
  ...contact,
  created: true,
  matchedBy: null,
  otherMatchIds: [],
};

const card = {
  id: 'cd3f8a1b6c9d2e7f4a0b5c',
  title: 'Maria Silva - Website',
  boardId: 'bd1a2b3c4d5e6f7a8b9c0d',
  phaseId: 'ph9z8y7x6w5v4u3t2s1r0q',
  phaseName: 'Proposal',
  phaseEnteredAt: '2026-11-16T13:00:00.000Z',
  contactId: 'ct7h2k9q4w1e8r5t3y6u0i',
  contactName: 'Maria Silva',
  contactEmail: 'maria.silva@example.com',
  contactPhone: '+5511999990000',
  contactWhatsappUserId: 'BR.13491208655302741918',
  contactWhatsappUsername: null,
  value: 1500.5,
  dueDate: '2026-11-30T18:00:00.000Z',
  description: 'Lead from the website form.',
  tagIds: ['tg5e4d3c2b1a0f9e8d7c6b'],
  tagNames: ['Hot lead'],
  fields: { origem: 'Website', valor_proposta: 1500 },
  createdAt: '2026-11-16T12:45:00.000Z',
  updatedAt: '2026-11-16T13:00:00.000Z',
};

const task = {
  id: 'tk2w4e6r8t0y1u3i5o7p9a',
  name: 'Send the proposal',
  description: 'Email the signed proposal to the client.',
  type: 'follow-up',
  priority: 'high',
  status: 'Done',
  dueDate: '2026-11-17T15:00:00.000Z',
  completedAt: '2026-11-16T14:00:00.000Z',
  cardId: 'cd3f8a1b6c9d2e7f4a0b5c',
  cardTitle: 'Maria Silva - Website',
  assigneeIds: ['mb6y5t4r3e2w1q0p9o8i7u'],
  createdAt: '2026-11-16T12:50:00.000Z',
  updatedAt: '2026-11-16T14:00:00.000Z',
};

const newCardEvent = { ...card, cardId: card.id, eventId: card.id, eventAt: card.createdAt };
const cardEnteredPhaseEvent = {
  ...card,
  cardId: card.id,
  eventId: `${card.id}:${card.phaseId}:${card.phaseEnteredAt}`,
  eventAt: card.phaseEnteredAt,
};
cardEnteredPhaseEvent.id = cardEnteredPhaseEvent.eventId;
const newContactEvent = {
  ...contact,
  contactId: contact.id,
  eventId: contact.id,
  eventAt: contact.createdAt,
};
const taskCompletedEvent = {
  ...task,
  id: `${task.id}:${task.completedAt}`,
  taskId: task.id,
  eventId: `${task.id}:${task.completedAt}`,
  eventAt: task.completedAt,
};

const message = {
  id: '98765',
  content: 'Olá! Quero saber mais sobre o plano.',
  messageType: 'incoming',
  sentAt: '2026-11-16T13:10:00.000Z',
  senderId: '321',
  senderName: 'Maria Silva',
  senderType: 'contact',
  attachments: [],
  conversationId: '1234',
  conversationStatus: 'open',
  inboxId: '7',
  contactId: contact.id,
  contactName: contact.name,
  contactEmail: contact.email,
  contactPhone: contact.phone,
  contactWhatsappUserId: contact.whatsappUserId,
  contactWhatsappUsername: contact.whatsappUsername,
  cardId: card.id,
  cardTitle: card.title,
  boardId: card.boardId,
  phaseId: card.phaseId,
  phaseName: card.phaseName,
  interactiveReplyId: null,
  interactiveReplyTitle: null,
  interactiveReplyType: null,
  interactiveReplySource: null,
};
const newMessageEvent = {
  ...message,
  messageId: message.id,
  eventId: message.id,
  eventAt: message.sentAt,
  webhookEventId: 'evt_8f14e45f-ceea-4e7a-9c5b-2a1d3c4b5a69',
};

const messageStatusEvent = {
  id: '98770:failed',
  messageId: '98770',
  status: 'failed',
  direction: 'outgoing',
  occurredAt: '2026-11-19T19:05:00.000Z',
  errorCode: 131047,
  errorTitle: 'Re-engagement message',
  errorRaw: '131047: Re-engagement message',
  errorCategory: 'janela_24h',
  errorFault: 'usuario',
  errorRetryable: false,
  errorCause: 'A última mensagem do contato foi há mais de 24 horas, e fora dessa janela o WhatsApp só aceita template aprovado.',
  errorFix: 'Envie um template aprovado para reabrir a conversa. Mensagem de texto livre só depois que o contato responder.',
  errorKnown: true,
  conversationId: '1234',
  inboxId: '7',
  contactId: contact.id,
  contactName: contact.name,
  contactEmail: contact.email,
  contactPhone: contact.phone,
  contactWhatsappUserId: contact.whatsappUserId,
  contactWhatsappUsername: contact.whatsappUsername,
  cardId: card.id,
  cardTitle: card.title,
  boardId: card.boardId,
  phaseId: card.phaseId,
  phaseName: card.phaseName,
  eventId: '98770:failed',
  eventAt: '2026-11-19T19:05:00.000Z',
  webhookEventId: 'evt_8c3d1f2a-6b4e-4a7d-9e10-2f5c7b9a1d34',
};

const conversationCreatedEvent = {
  id: '1234',
  conversationId: '1234',
  displayId: '42',
  status: 'open',
  channel: 'whatsapp',
  inboxId: '7',
  inboxName: 'WhatsApp Vendas',
  createdAt: '2026-11-19T19:04:00.000Z',
  contactId: contact.id,
  contactName: contact.name,
  contactEmail: contact.email,
  contactPhone: contact.phone,
  contactWhatsappUserId: contact.whatsappUserId,
  contactWhatsappUsername: contact.whatsappUsername,
  cardId: card.id,
  cardTitle: card.title,
  boardId: card.boardId,
  phaseId: card.phaseId,
  phaseName: card.phaseName,
  trackingSource: 'ad',
  trackingSourceId: '120210000000000000',
  trackingSourceType: 'ad',
  trackingSourceUrl: 'https://fb.me/exemplo',
  trackingCtwaClid: 'ARAkExemploDeCtwaClid',
  eventId: '1234',
  eventAt: '2026-11-19T19:04:00.000Z',
  webhookEventId: 'evt_4a9e2b7c-1d3f-4e5a-8b6c-0d2e4f6a8b10',
};

const EVENT_ID = 'evt_1c7d9e3b-5a2f-4b8c-9d61-7e0f3a2b4c5d';
const EVENT_AT = '2026-12-10T12:00:00.000Z';
/** Result of the update, task and segment triggers: `id` is the delivery, not the record. */
const changeEvent = (entity, entityKey, extra) => ({
  ...entity,
  [entityKey]: entity.id,
  ...extra,
  id: EVENT_ID,
  eventId: EVENT_ID,
  eventAt: EVENT_AT,
  webhookEventId: EVENT_ID,
});
const openTask = { ...task, status: 'pending', completedAt: null };
const segment = { segmentId: 'sg6h7j8k9l0q1w2e3r4t5y', segmentName: 'Customers of São Paulo' };
const cityChange = { slug: 'city', source: 'native', oldValue: 'Campinas', newValue: 'São Paulo' };
const changeEvents = {
  cardUpdated: changeEvent(card, 'cardId', { changedFields: ['title', 'value'] }),
  cardFieldUpdated: changeEvent(card, 'cardId', {
    fieldSlug: 'origem',
    fieldSource: 'custom',
    oldValue: 'Referral',
    newValue: 'Website',
  }),
  cardTagsChanged: changeEvent(card, 'cardId', {
    addedTagIds: card.tagIds,
    addedTagNames: card.tagNames,
    removedTagIds: ['tg0a9s8d7f6g5h4j3k2l1z'],
    removedTagNames: ['Cold lead'],
  }),
  cardAssigneeChanged: changeEvent(card, 'cardId', {
    addedAssigneeIds: task.assigneeIds,
    addedAssigneeEmails: ['joao.souza@example.com'],
    removedAssigneeIds: [],
    removedAssigneeEmails: [],
  }),
  contactUpdated: changeEvent(contact, 'contactId', { changedFields: ['city'], changes: [cityChange] }),
  contactFieldUpdated: changeEvent(contact, 'contactId', {
    fieldSlug: cityChange.slug,
    fieldSource: cityChange.source,
    oldValue: cityChange.oldValue,
    newValue: cityChange.newValue,
  }),
  taskCreated: changeEvent(openTask, 'taskId', { boardId: card.boardId }),
  taskUpdated: changeEvent(openTask, 'taskId', { boardId: card.boardId, changedFields: ['dueDate'] }),
  taskCompleted: changeEvent(task, 'taskId', { boardId: card.boardId }),
  contactEnteredSegment: changeEvent(contact, 'contactId', segment),
  contactLeftSegment: changeEvent(contact, 'contactId', segment),
};

const contactOutputFields = [
  { key: 'id', label: 'Contact ID', type: 'string' },
  { key: 'name', label: 'Name' },
  { key: 'email', label: 'Email' },
  { key: 'phone', label: 'Phone' },
  { key: 'whatsappUserId', label: 'WhatsApp ID (BSUID)' },
  { key: 'whatsappUsername', label: 'WhatsApp Username' },
  { key: 'contactType', label: 'Contact Type' },
  { key: 'cpf', label: 'CPF' },
  { key: 'cnpj', label: 'CNPJ' },
  { key: 'address', label: 'Address' },
  { key: 'city', label: 'City' },
  { key: 'state', label: 'State' },
  { key: 'country', label: 'Country' },
  { key: 'postalCode', label: 'Postal Code' },
  { key: 'createdAt', label: 'Created At', type: 'datetime' },
  { key: 'updatedAt', label: 'Updated At', type: 'datetime' },
];

const upsertedContactOutputFields = [
  ...contactOutputFields,
  { key: 'created', label: 'Created', type: 'boolean' },
  { key: 'matchedBy', label: 'Matched By' },
  { key: 'otherMatchIds', label: 'Other Matching Contact IDs', list: true },
];

const cardOutputFields = [
  { key: 'id', label: 'Card ID', type: 'string' },
  { key: 'title', label: 'Title' },
  { key: 'boardId', label: 'Board ID' },
  { key: 'phaseId', label: 'Phase ID' },
  { key: 'phaseName', label: 'Phase Name' },
  { key: 'phaseEnteredAt', label: 'Phase Entered At' },
  { key: 'contactId', label: 'Contact ID' },
  { key: 'contactName', label: 'Contact Name' },
  { key: 'contactEmail', label: 'Contact Email' },
  { key: 'contactPhone', label: 'Contact Phone' },
  { key: 'contactWhatsappUserId', label: 'Contact WhatsApp ID (BSUID)' },
  { key: 'contactWhatsappUsername', label: 'Contact WhatsApp Username' },
  { key: 'value', label: 'Value', type: 'number' },
  { key: 'dueDate', label: 'Due Date' },
  { key: 'description', label: 'Description' },
  { key: 'tagIds', label: 'Tag IDs', list: true },
  { key: 'tagNames', label: 'Tag Names', list: true },
  { key: 'createdAt', label: 'Created At', type: 'datetime' },
  { key: 'updatedAt', label: 'Updated At', type: 'datetime' },
];

const taskOutputFields = [
  { key: 'id', label: 'Task ID', type: 'string' },
  { key: 'name', label: 'Name' },
  { key: 'description', label: 'Description' },
  { key: 'type', label: 'Type' },
  { key: 'priority', label: 'Priority' },
  { key: 'status', label: 'Status' },
  { key: 'dueDate', label: 'Due Date' },
  { key: 'completedAt', label: 'Completed At' },
  { key: 'cardId', label: 'Card ID' },
  { key: 'cardTitle', label: 'Card Title' },
  { key: 'assigneeIds', label: 'Assignee IDs', list: true },
  { key: 'createdAt', label: 'Created At', type: 'datetime' },
  { key: 'updatedAt', label: 'Updated At', type: 'datetime' },
];

/** Trigger results: `id` is the event id, the entity id goes in cardId/contactId/taskId. */
const eventOutputFields = (entityKey, entityLabel) => [
  { key: 'id', label: 'Event ID', type: 'string' },
  { key: entityKey, label: entityLabel, type: 'string' },
  { key: 'eventId', label: 'Event ID (Deduplication Key)', type: 'string' },
  { key: 'eventAt', label: 'Event At', type: 'datetime' },
];

const withoutId = (fields) => fields.filter((field) => field.key !== 'id');

const messageOutputFields = [
  { key: 'content', label: 'Message Content' },
  { key: 'messageType', label: 'Message Type' },
  { key: 'sentAt', label: 'Sent At', type: 'datetime' },
  { key: 'senderId', label: 'Sender ID' },
  { key: 'senderName', label: 'Sender Name' },
  { key: 'senderType', label: 'Sender Type' },
  { key: 'conversationId', label: 'Conversation ID' },
  { key: 'conversationStatus', label: 'Conversation Status' },
  { key: 'inboxId', label: 'Inbox ID' },
  { key: 'contactId', label: 'Contact ID' },
  { key: 'contactName', label: 'Contact Name' },
  { key: 'contactEmail', label: 'Contact Email' },
  { key: 'contactPhone', label: 'Contact Phone' },
  { key: 'contactWhatsappUserId', label: 'Contact WhatsApp ID (BSUID)' },
  { key: 'contactWhatsappUsername', label: 'Contact WhatsApp Username' },
  { key: 'cardId', label: 'Card ID' },
  { key: 'cardTitle', label: 'Card Title' },
  { key: 'boardId', label: 'Board ID' },
  { key: 'phaseId', label: 'Phase ID' },
  { key: 'phaseName', label: 'Phase Name' },
  { key: 'interactiveReplyId', label: 'Tapped Button or List Option ID' },
  { key: 'interactiveReplyTitle', label: 'Tapped Button or List Option Title' },
  { key: 'interactiveReplyType', label: 'Interactive Reply Type (button_reply, list_reply)' },
  { key: 'interactiveReplySource', label: 'Interactive Reply Source (template)' },
];

const messageStatusOutputFields = [
  { key: 'status', label: 'Status (delivered, read, failed)' },
  { key: 'direction', label: 'Direction' },
  { key: 'occurredAt', label: 'Occurred At', type: 'datetime' },
  { key: 'errorCode', label: 'Error Code (Meta)', type: 'integer' },
  { key: 'errorTitle', label: 'Error Title (Meta)' },
  { key: 'errorRaw', label: 'Error Text (Meta)' },
  { key: 'errorCategory', label: 'Error Category' },
  { key: 'errorFault', label: 'Error Fault (who can fix it)' },
  { key: 'errorRetryable', label: 'Error Retryable', type: 'boolean' },
  { key: 'errorCause', label: 'Error Cause (Portuguese)' },
  { key: 'errorFix', label: 'Error Fix (Portuguese)' },
  { key: 'errorKnown', label: 'Error Known by Perpetuus', type: 'boolean' },
  { key: 'conversationId', label: 'Conversation ID' },
  { key: 'inboxId', label: 'Inbox ID' },
  ...messageOutputFields.filter((field) =>
    ['contactId', 'contactName', 'contactEmail', 'contactPhone', 'contactWhatsappUserId', 'contactWhatsappUsername', 'cardId', 'cardTitle', 'boardId', 'phaseId', 'phaseName'].includes(field.key),
  ),
];

const conversationCreatedOutputFields = [
  { key: 'displayId', label: 'Conversation Number' },
  { key: 'status', label: 'Status' },
  { key: 'channel', label: 'Channel' },
  { key: 'inboxId', label: 'Inbox ID' },
  { key: 'inboxName', label: 'Inbox Name' },
  { key: 'createdAt', label: 'Created At', type: 'datetime' },
  ...messageOutputFields.filter((field) =>
    ['contactId', 'contactName', 'contactEmail', 'contactPhone', 'contactWhatsappUserId', 'contactWhatsappUsername', 'cardId', 'cardTitle', 'boardId', 'phaseId', 'phaseName'].includes(field.key),
  ),
  { key: 'trackingSource', label: 'Tracking Source' },
  { key: 'trackingSourceId', label: 'Tracking Source ID (Ad)' },
  { key: 'trackingSourceType', label: 'Tracking Source Type' },
  { key: 'trackingSourceUrl', label: 'Tracking Source URL' },
  { key: 'trackingCtwaClid', label: 'Click-to-WhatsApp Click ID' },
];

/** Extra field of the instant triggers: the id of the webhook delivery envelope (`evt_…`). */
const webhookEventIdField = { key: 'webhookEventId', label: 'Webhook Event ID', type: 'string' };

const changedFieldsField = { key: 'changedFields', label: 'Changed Fields', list: true };
const fieldChangeFields = [
  { key: 'fieldSlug', label: 'Changed Field' },
  { key: 'fieldSource', label: 'Field Source (native, custom)' },
  { key: 'oldValue', label: 'Old Value' },
  { key: 'newValue', label: 'New Value' },
];
const segmentFields = [
  { key: 'segmentId', label: 'Segment ID' },
  { key: 'segmentName', label: 'Segment Name' },
];
const taskBoardField = { key: 'boardId', label: 'Board ID' };
const changeOutputFields = (entityKey, entityLabel, entityFields, extra) => [
  ...eventOutputFields(entityKey, entityLabel),
  ...extra,
  ...entityFields.filter((field) => field.key !== 'id' && field.key !== entityKey),
  webhookEventIdField,
];
const cardChange = (extra) => changeOutputFields('cardId', 'Card ID', cardOutputFields, extra);
const contactChange = (extra) => changeOutputFields('contactId', 'Contact ID', contactOutputFields, extra);
const taskChange = (extra) => changeOutputFields('taskId', 'Task ID', taskOutputFields, extra);
const changeEventOutputFields = {
  cardUpdated: cardChange([changedFieldsField]),
  cardFieldUpdated: cardChange(fieldChangeFields),
  cardTagsChanged: cardChange([
    { key: 'addedTagIds', label: 'Added Tag IDs', list: true },
    { key: 'addedTagNames', label: 'Added Tag Names', list: true },
    { key: 'removedTagIds', label: 'Removed Tag IDs', list: true },
    { key: 'removedTagNames', label: 'Removed Tag Names', list: true },
  ]),
  cardAssigneeChanged: cardChange([
    { key: 'addedAssigneeIds', label: 'Added Assignee IDs', list: true },
    { key: 'addedAssigneeEmails', label: 'Added Assignee Emails', list: true },
    { key: 'removedAssigneeIds', label: 'Removed Assignee IDs', list: true },
    { key: 'removedAssigneeEmails', label: 'Removed Assignee Emails', list: true },
  ]),
  contactUpdated: contactChange([
    changedFieldsField,
    { key: 'changes[]slug', label: 'Changes Field' },
    { key: 'changes[]source', label: 'Changes Field Source' },
    { key: 'changes[]oldValue', label: 'Changes Old Value' },
    { key: 'changes[]newValue', label: 'Changes New Value' },
  ]),
  contactFieldUpdated: contactChange(fieldChangeFields),
  taskCreated: taskChange([taskBoardField]),
  taskUpdated: taskChange([taskBoardField, changedFieldsField]),
  taskCompleted: taskChange([taskBoardField]),
  contactEnteredSegment: contactChange(segmentFields),
  contactLeftSegment: contactChange(segmentFields),
};

module.exports = {
  changeEvents,
  changeEventOutputFields,
  contact,
  upsertedContact,
  card,
  task,
  newCardEvent,
  cardEnteredPhaseEvent,
  newContactEvent,
  taskCompletedEvent,
  contactOutputFields,
  upsertedContactOutputFields,
  cardOutputFields,
  taskOutputFields,
  newMessageEvent,
  messageStatusEvent,
  conversationCreatedEvent,
  messageOutputFields,
  webhookEventIdField,
  cardEventOutputFields: [
    ...eventOutputFields('cardId', 'Card ID'),
    ...withoutId(cardOutputFields).filter((field) => field.key !== 'cardId'),
  ],
  cardPhaseEventOutputFields: [
    ...eventOutputFields('cardId', 'Card ID'),
    ...withoutId(cardOutputFields).filter((field) => field.key !== 'cardId'),
    { key: 'previousPhaseId', label: 'Previous Phase ID' },
    { key: 'previousPhaseName', label: 'Previous Phase Name' },
    webhookEventIdField,
  ],
  messageEventOutputFields: [
    ...eventOutputFields('messageId', 'Message ID'),
    ...messageOutputFields,
    webhookEventIdField,
  ],
  messageStatusEventOutputFields: [
    ...eventOutputFields('messageId', 'Message ID'),
    ...messageStatusOutputFields,
    webhookEventIdField,
  ],
  conversationCreatedEventOutputFields: [
    ...eventOutputFields('conversationId', 'Conversation ID'),
    ...conversationCreatedOutputFields,
    webhookEventIdField,
  ],
  contactEventOutputFields: [
    ...eventOutputFields('contactId', 'Contact ID'),
    ...withoutId(contactOutputFields),
  ],
  taskEventOutputFields: [
    ...eventOutputFields('taskId', 'Task ID'),
    ...withoutId(taskOutputFields),
  ],
};
