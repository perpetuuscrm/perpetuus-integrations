'use strict';

/**
 * Hidden triggers that feed the dynamic dropdowns (docs/v1-contract.md §8).
 * Each result has `id` plus the label key used in `dynamic: '<key>.id.<label>'`.
 */
const { createClient } = require('../lib/client');
const { DROPDOWN_PAGE_SIZE, MAX_PAGE_SIZE } = require('../lib/constants');
const { findConversations, listChannels, listTemplates } = require('../lib/conversations');
const { findTasks, listSegments, listTaskStatuses } = require('../lib/crm');
const { unwrapList } = require('../lib/mappers');
const { getBoardStructure, listBoardMembers } = require('../lib/operations');
const { findProducts, findQuotes } = require('../lib/quotes');

const enc = encodeURIComponent;

function currentPage(bundle) {
  const page = Number(bundle.meta?.page ?? 0);
  return Number.isFinite(page) && page > 0 ? page : 0;
}

function boardIdOf(bundle) {
  const value = String(bundle.inputData?.boardId ?? '').trim();
  // A board mapped from a previous step is not known while the Zap is being edited.
  return value && !value.includes('{{') ? value : '';
}

const hidden = (key, noun, description, perform, sample, extra = {}) => ({
  key,
  noun,
  display: { label: `List ${noun}s`, description, hidden: true },
  operation: { type: 'polling', perform, sample, ...extra },
});

// GET /boards?sort=name:asc, 100 per page
const boardList = hidden(
  'boardList',
  'Board',
  'Triggers when a board is added. Lists the boards for dropdowns.',
  async (z, bundle) => {
    const response = await createClient(z).request('GET', '/boards', {
      query: {
        sort: 'name:asc',
        pagination: { page: currentPage(bundle) + 1, pageSize: MAX_PAGE_SIZE },
      },
    });
    return unwrapList(response)
      .map((board) => ({ id: String(board.documentId ?? ''), name: String(board.name ?? board.documentId) }))
      .filter((board) => board.id);
  },
  { id: 'bd1a2b3c4d5e6f7a8b9c0d', name: 'Sales' },
  { canPaginate: true },
);

// GET /boards/{boardId}/structure?include=phases, ordered by phase order
const phaseList = hidden(
  'phaseList',
  'Phase',
  'Triggers when a phase is added to a board. Lists the phases for dropdowns.',
  async (z, bundle) => {
    const boardId = boardIdOf(bundle);
    if (!boardId || currentPage(bundle) > 0) return [];
    const structure = await getBoardStructure(createClient(z), boardId, ['phases']);
    return structure.phases.map((phase) => ({
      id: phase.id,
      name: phase.order === 0 ? `${phase.name} (form)` : phase.name,
      order: phase.order,
    }));
  },
  { id: 'ph9z8y7x6w5v4u3t2s1r0q', name: 'Proposal', order: 2 },
);

// GET /boards/{boardId}/structure?include=tags
const tagList = hidden(
  'tagList',
  'Tag',
  'Triggers when a tag is added to a board. Lists the tags for dropdowns.',
  async (z, bundle) => {
    const boardId = boardIdOf(bundle);
    if (!boardId || currentPage(bundle) > 0) return [];
    const structure = await getBoardStructure(createClient(z), boardId, ['tags']);
    return structure.tags.map((tag) => ({ id: tag.value, name: tag.name }));
  },
  { id: 'tg5e4d3c2b1a0f9e8d7c6b', name: 'Hot lead' },
);

// GET /boards/{boardId}/members
const memberList = hidden(
  'memberList',
  'Member',
  'Triggers when a member joins a board. Lists the board members for dropdowns.',
  async (z, bundle) => {
    const boardId = boardIdOf(bundle);
    if (!boardId || currentPage(bundle) > 0) return [];
    return listBoardMembers(createClient(z), boardId);
  },
  { id: 'mb6y5t4r3e2w1q0p9o8i7u', name: 'João Souza', email: 'joao.souza@example.com' },
);

// GET /contacts?sort=updatedAt:desc, 50 per page
const contactList = hidden(
  'contactList',
  'Contact',
  'Triggers when a contact is updated. Lists recent contacts for dropdowns.',
  async (z, bundle) => {
    const response = await createClient(z).request('GET', '/contacts', {
      query: {
        sort: 'updatedAt:desc',
        pagination: { page: currentPage(bundle) + 1, pageSize: DROPDOWN_PAGE_SIZE },
      },
    });
    return unwrapList(response)
      .map((contact) => {
        const name = String(contact.name ?? contact.documentId);
        return {
          id: String(contact.documentId ?? ''),
          name: contact.email ? `${name} (${String(contact.email)})` : name,
          email: contact.email ? String(contact.email) : null,
        };
      })
      .filter((contact) => contact.id);
  },
  { id: 'ct7h2k9q4w1e8r5t3y6u0i', name: 'Maria Silva (maria.silva@example.com)', email: 'maria.silva@example.com' },
  { canPaginate: true },
);

// GET /boards/{boardId}/cards?sort=updatedAt:desc, 50 per page
const cardList = hidden(
  'cardList',
  'Card',
  'Triggers when a card is updated. Lists recent cards of a board for dropdowns.',
  async (z, bundle) => {
    const boardId = boardIdOf(bundle);
    if (!boardId) return [];
    const response = await createClient(z).request('GET', `/boards/${enc(boardId)}/cards`, {
      query: {
        sort: 'updatedAt:desc',
        stats: 'false',
        populate: { currentPhase: true },
        pagination: { page: currentPage(bundle) + 1, pageSize: DROPDOWN_PAGE_SIZE },
      },
    });
    return unwrapList(response)
      .map((card) => ({
        id: String(card.documentId ?? ''),
        title: String(card.title ?? card.documentId),
        phaseName: card.currentPhase?.name ? String(card.currentPhase.name) : null,
      }))
      .filter((card) => card.id);
  },
  { id: 'cd3f8a1b6c9d2e7f4a0b5c', title: 'Maria Silva - Website', phaseName: 'Proposal' },
  { canPaginate: true },
);

// GET /boards/{boardId}: task statuses are free text configured per board
const taskStatusList = hidden(
  'taskStatusList',
  'Task Status',
  'Triggers when a task status is added to a board. Lists the statuses for dropdowns.',
  async (z, bundle) => {
    const boardId = boardIdOf(bundle);
    if (!boardId || currentPage(bundle) > 0) return [];
    const statuses = await listTaskStatuses(createClient(z), boardId);
    return statuses.map((status) => ({ id: status, name: status }));
  },
  { id: 'pending', name: 'pending' },
);

// GET /chat-channels: `id` is the number the conversation routes use
const channelList = hidden(
  'channelList',
  'Channel',
  'Triggers when a WhatsApp channel is added. Lists the channels for dropdowns.',
  async (z, bundle) => {
    if (currentPage(bundle) > 0) return [];
    const channels = await listChannels(createClient(z));
    return channels.map((channel) => ({ id: channel.id, name: channel.name }));
  },
  { id: '7', name: 'WhatsApp Vendas' },
);

// GET /chat-channels/{documentId}/templates, approved only
const templateList = hidden(
  'templateList',
  'Template',
  'Triggers when a WhatsApp template is approved. Lists the templates for dropdowns.',
  async (z, bundle) => {
    const channelId = String(bundle.inputData?.channelId ?? '').trim();
    if (!channelId || channelId.includes('{{') || currentPage(bundle) > 0) return [];
    const templates = await listTemplates(createClient(z), channelId);
    return templates.map((template) => ({
      id: template.key,
      name: `${template.name} (${template.language})`,
    }));
  },
  { id: 'welcome|pt_BR', name: 'welcome (pt_BR)' },
);

// GET /products, active only
const productList = hidden(
  'productList',
  'Product',
  'Triggers when a product is added. Lists the products for dropdowns.',
  async (z, bundle) => {
    if (currentPage(bundle) > 0) return [];
    const products = await findProducts(createClient(z), { onlyActive: true, limit: 200 });
    return products.map((product) => ({
      id: product.id,
      name: product.sku ? `${product.name} (${product.sku})` : String(product.name),
    }));
  },
  { id: 'pd4r5t6y7u8i9o0p1a2s3d', name: 'Monthly plan (PLAN-01)' },
);

// GET /segments
const segmentList = hidden(
  'segmentList',
  'Segment',
  'Triggers when a segment is added. Lists the segments for dropdowns.',
  async (z, bundle) => {
    if (currentPage(bundle) > 0) return [];
    const segments = await listSegments(createClient(z));
    return segments.map((segment) => ({ id: segment.value, name: segment.name }));
  },
  { id: 'sg6h7j8k9l0q1w2e3r4t5y', name: 'Customers of São Paulo' },
);

// GET /tasks, earliest due date first
const taskList = hidden(
  'taskList',
  'Task Option',
  'Triggers when a task is added. Lists the tasks for dropdowns.',
  async (z, bundle) => {
    if (currentPage(bundle) > 0) return [];
    const tasks = await findTasks(createClient(z), {
      boardId: boardIdOf(bundle) || undefined,
      onlyOpen: true,
      limit: MAX_PAGE_SIZE,
    });
    return tasks.map((task) => ({
      id: task.id,
      name: task.cardTitle ? `${task.name} (${task.cardTitle})` : String(task.name),
    }));
  },
  { id: 'tk2w4e6r8t0y1u3i5o7p9a', name: 'Send the proposal (Maria Silva - Website)' },
);

// GET /chat/conversations-enriched, open ones
const conversationList = hidden(
  'conversationList',
  'Conversation Option',
  'Triggers when a conversation is opened. Lists the open conversations for dropdowns.',
  async (z, bundle) => {
    if (currentPage(bundle) > 0) return [];
    const conversations = await findConversations(createClient(z), {
      status: 'open',
      limit: DROPDOWN_PAGE_SIZE,
    });
    return conversations.map((conversation) => ({
      id: conversation.id,
      name: `${conversation.contactName ?? conversation.contactPhone ?? 'Contact'} (${conversation.id})`,
    }));
  },
  { id: '1234', name: 'Maria Silva (1234)' },
);

// GET /quotes, newest first
const quoteList = hidden(
  'quoteList',
  'Quote Option',
  'Triggers when a quote is added. Lists the quotes for dropdowns.',
  async (z, bundle) => {
    if (currentPage(bundle) > 0) return [];
    const quotes = await findQuotes(createClient(z), { limit: DROPDOWN_PAGE_SIZE });
    return quotes.map((quote) => ({
      id: quote.id,
      name: [quote.number, quote.cardTitle ?? quote.contactName].filter(Boolean).join(' - '),
    }));
  },
  { id: 'qt1z2x3c4v5b6n7m8l9k0j', name: '2026-0042 - Maria Silva - Website' },
);

module.exports = {
  boardList,
  phaseList,
  tagList,
  memberList,
  contactList,
  cardList,
  taskStatusList,
  channelList,
  templateList,
  productList,
  segmentList,
  taskList,
  conversationList,
  quoteList,
};
