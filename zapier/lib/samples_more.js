'use strict';

/** Samples of the objects of docs/v1-contract.md §11. All data is fictional. */
const { card, contact } = require('./samples');

const activity = {
  id: 'ac1n2b3v4c5x6z7l8k9j0h',
  contactId: contact.id,
  type: 'note',
  description: 'Asked for a call on Monday.',
  actorName: 'João Souza',
  actorEmail: 'joao.souza@example.com',
  performedAt: '2026-12-10T12:00:00.000Z',
};

const linkedCard = {
  id: card.id,
  title: card.title,
  boardId: card.boardId,
  boardName: 'Sales',
  phaseName: card.phaseName,
  hasFullAccess: true,
  updatedAt: card.updatedAt,
};

const comment = {
  id: 'cm9i8u7y6t5r4e3w2q1a0s',
  cardId: card.id,
  content: 'The client approved the proposal.',
  type: 'user',
  authorName: 'João Souza',
  authorEmail: 'joao.souza@example.com',
  createdAt: '2026-12-10T12:00:00.000Z',
};

const board = {
  id: card.boardId,
  name: 'Sales',
  description: null,
  createdAt: '2026-01-10T12:00:00.000Z',
  updatedAt: '2026-12-10T12:00:00.000Z',
};

const boardStructure = {
  id: card.boardId,
  phases: [{ id: card.phaseId, name: card.phaseName, order: 2, isForm: false }],
  fields: [
    {
      slug: 'origem',
      label: 'Origem',
      type: 'select',
      phaseName: 'Lead',
      requiredOnCreate: false,
      options: ['Website', 'Instagram'],
    },
  ],
  tags: [{ id: card.tagIds[0], name: card.tagNames[0] }],
};

const tag = {
  id: card.tagIds[0],
  name: 'Hot lead',
  slug: 'hot-lead',
  color: '#3b82f6',
  boardId: card.boardId,
};

const conversation = {
  id: '1234',
  status: 'open',
  channelId: '7',
  unreadCount: 1,
  contactName: contact.name,
  contactEmail: contact.email,
  contactPhone: contact.phone,
  cardId: card.id,
  cardTitle: card.title,
  boardId: card.boardId,
  lastActivityAt: '2026-12-10T12:05:00.000Z',
  createdAt: '2026-12-10T12:00:00.000Z',
};

const chatMessage = {
  id: '98765',
  conversationId: conversation.id,
  content: 'Olá! Quero saber mais sobre o plano.',
  direction: 'incoming',
  private: false,
  status: 'sent',
  senderName: contact.name,
  attachments: [],
  createdAt: '2026-12-10T12:05:00.000Z',
};

const sentMessage = {
  conversationId: conversation.id,
  messageId: '98766',
  content: 'Olá, Maria! Segue a proposta.',
  status: 'sent',
  conversationStarted: false,
  cardId: null,
};

const product = {
  id: 'pd4r5t6y7u8i9o0p1a2s3d',
  name: 'Monthly plan',
  sku: 'PLAN-01',
  description: 'Service with monthly billing.',
  type: 'service',
  billingType: 'recurring',
  price: 500,
  salePrice: null,
  currency: 'BRL',
  active: true,
  categoryNames: ['Plans'],
};

const quote = {
  id: 'qt1z2x3c4v5b6n7m8l9k0j',
  number: '2026-0042',
  status: 'draft',
  items: [
    {
      productId: product.id,
      name: product.name,
      sku: product.sku,
      quantity: 3,
      periods: 1,
      unitPrice: 500,
      discountPercent: 0,
      total: 1500,
      notes: null,
    },
  ],
  subtotal: 1500,
  discountType: 'fixed',
  discountValue: 0,
  discountTotal: 0,
  total: 1500,
  currency: 'BRL',
  validUntil: '2026-12-31T12:00:00.000Z',
  notes: null,
  cardId: card.id,
  cardTitle: card.title,
  contactId: contact.id,
  contactName: contact.name,
  createdAt: '2026-12-10T12:00:00.000Z',
  updatedAt: '2026-12-10T12:00:00.000Z',
};

module.exports = {
  activity,
  linkedCard,
  comment,
  board,
  boardStructure,
  tag,
  conversation,
  chatMessage,
  sentMessage,
  product,
  quote,
};
