'use strict';

/**
 * Searches of docs/v1-contract.md §11. Zapier uses the first result unless the person chooses to
 * get all of them as line items, so every list puts the most useful record first.
 */
const { choices, operation } = require('../lib/action');
const { SEARCH_LIMIT } = require('../lib/constants');
const chat = require('../lib/conversations');
const { quoteOutputFields } = require('../creates/quotes');
const crm = require('../lib/crm');
const {
  assigneesField,
  boardField,
  cardField,
  channelField,
  contactField,
  conversationField,
  quoteField,
} = require('../lib/fields');
const { withPdf } = require('../lib/files');
const { getCard } = require('../lib/operations');
const quotes = require('../lib/quotes');
const samples = require('../lib/samples');
const more = require('../lib/samples_more');

const limit = SEARCH_LIMIT;
const plain = (key, label, extra = {}) => ({ key, label, type: 'string', required: false, ...extra });
const datetime = (key, label) => ({ key, label, type: 'datetime', required: false });

/** A search by ID that finds nothing returns an empty list, as Zapier expects. */
const emptyWhenNotFound = async (run) => {
  try {
    return [await run()];
  } catch (error) {
    if (String(error.message).includes('"status":404')) return [];
    throw error;
  }
};

const getContact = operation({
  key: 'getContact',
  noun: 'Contact',
  label: 'Get Contact by ID',
  description: 'Finds a contact by its Perpetuus ID.',
  inputFields: [contactField({ label: 'Contact ID', required: true, search: undefined })],
  handler: (client, input) => emptyWhenNotFound(() => crm.getContact(client, input.contactId)),
  sample: samples.contact,
  outputFields: samples.contactOutputFields,
});

const getCardById = operation({
  key: 'getCard',
  noun: 'Card',
  label: 'Get Card by ID',
  description: 'Finds a card by its Perpetuus ID.',
  inputFields: [boardField(), cardField({ label: 'Card ID', search: undefined, helpText: 'The card to read.' })],
  handler: (client, input) =>
    emptyWhenNotFound(() =>
      getCard(
        client,
        crm.requireId(input.boardId, 'Choose the board of the card.'),
        crm.requireId(input.cardId, 'Provide the card ID.'),
      ),
    ),
  sample: samples.card,
  outputFields: samples.cardOutputFields,
});

const findContactCards = operation({
  key: 'findContactCards',
  noun: 'Card',
  label: 'Find Cards of a Contact',
  description: 'Finds the cards of a contact in every board.',
  inputFields: [contactField({ required: true })],
  handler: (client, input) => crm.listContactCards(client, { ...input, limit }),
  sample: more.linkedCard,
});

const findContactActivities = operation({
  key: 'findContactActivities',
  noun: 'Activity',
  label: 'Find Activities of a Contact',
  description: 'Finds the notes and activities of a contact, newest first.',
  inputFields: [contactField({ required: true })],
  handler: (client, input) => crm.listContactActivities(client, { ...input, limit }),
  sample: more.activity,
});

const findCardComments = operation({
  key: 'findCardComments',
  noun: 'Comment',
  label: 'Find Comments of a Card',
  description: 'Finds the comments of a card, newest first.',
  inputFields: [
    boardField({ required: false, helpText: 'Only used to list the cards below.' }),
    cardField({ helpText: 'The card to read.' }),
  ],
  handler: (client, input) => crm.listCardComments(client, { cardId: input.cardId, limit }),
  sample: more.comment,
});

const findTask = operation({
  key: 'findTask',
  noun: 'Task',
  label: 'Find Task',
  description: 'Finds tasks by name, board, card, person, status or due date.',
  inputFields: [
    plain('query', 'Name Contains'),
    boardField({ required: false, helpText: 'Only tasks of this board.' }),
    cardField({ required: false, search: undefined, helpText: 'Only tasks of this card.' }),
    assigneesField({
      key: 'assigneeId',
      label: 'Assignee',
      list: false,
      helpText: 'Only tasks of this person. Choose the board first.',
    }),
    plain('status', 'Status', { helpText: 'Exact status, as configured in the board.' }),
    datetime('dueAfter', 'Due After'),
    datetime('dueBefore', 'Due Before'),
  ],
  handler: (client, input) => crm.findTasks(client, { ...input, limit }),
  sample: samples.task,
  outputFields: samples.taskOutputFields,
});

const findConversation = operation({
  key: 'findConversation',
  noun: 'Conversation',
  label: 'Find Conversation',
  description: 'Finds WhatsApp conversations, by contact, status or channel.',
  inputFields: [
    contactField({ search: undefined, helpText: 'Only conversations of this contact.' }),
    plain('status', 'Status', {
      choices: choices({
        all: 'Any',
        open: 'Open',
        pending: 'Pending',
        resolved: 'Resolved',
        snoozed: 'Snoozed',
      }),
      helpText: 'Empty finds any status.',
    }),
    channelField({ helpText: 'Only conversations of this WhatsApp number.' }),
  ],
  handler: (client, input) => chat.findConversations(client, { ...input, limit }),
  sample: more.conversation,
});

const findMessages = operation({
  key: 'findMessages',
  noun: 'Message',
  label: 'Find Messages of a Conversation',
  description: 'Finds the latest messages of a conversation, newest first.',
  inputFields: [conversationField()],
  handler: async (client, input) =>
    (await chat.listMessages(client, { conversationId: input.conversationId, limit })).reverse(),
  sample: more.chatMessage,
});

const findQuote = operation({
  key: 'findQuote',
  noun: 'Quote',
  label: 'Find Quote',
  description: 'Finds quotes by ID, card, contact or status, newest first.',
  inputFields: [
    quoteField({
      required: false,
      search: undefined,
      helpText: 'When set, the other filters are ignored.',
    }),
    boardField({ required: false, helpText: 'Only used to list the cards below.' }),
    cardField({ required: false, helpText: 'Only quotes of this card.' }),
    contactField({ helpText: 'Only quotes of this contact.' }),
    plain('status', 'Status', {
      choices: choices({ draft: 'Draft', active: 'Active', won: 'Won', lost: 'Lost' }),
    }),
  ],
  handler: async (client, input, z) => {
    const found = input.quoteId
      ? await emptyWhenNotFound(() => quotes.getQuote(client, input.quoteId))
      : await quotes.findQuotes(client, { ...input, limit });
    return found.map((quote) => withPdf(z, quote));
  },
  sample: more.quote,
  outputFields: quoteOutputFields,
});

const findProduct = operation({
  key: 'findProduct',
  noun: 'Product',
  label: 'Find Product',
  description: 'Finds active products by name or SKU.',
  inputFields: [plain('query', 'Name or SKU Contains')],
  handler: (client, input) =>
    quotes.findProducts(client, { query: input.query, onlyActive: true, limit }),
  sample: more.product,
});

const findBoard = operation({
  key: 'findBoard',
  noun: 'Board',
  label: 'Find Board',
  description: 'Finds boards by name.',
  inputFields: [plain('query', 'Name Contains')],
  handler: (client, input) => crm.findBoards(client, { query: input.query, limit }),
  sample: more.board,
});

const getBoardStructure = operation({
  key: 'getBoardStructure',
  noun: 'Board',
  label: 'Get Board Structure',
  description: 'Finds the phases, custom fields and tags of a board.',
  inputFields: [boardField()],
  handler: (client, input) =>
    emptyWhenNotFound(() => crm.describeBoard(client, input.boardId)),
  sample: more.boardStructure,
});

const getBoardReport = operation({
  key: 'getBoardReport',
  noun: 'Report',
  label: 'Get Board Report',
  description: 'Finds the numbers of a board in a period, by default the last 15 days.',
  inputFields: [boardField(), datetime('from', 'From'), datetime('to', 'To')],
  handler: (client, input) =>
    emptyWhenNotFound(async () => ({
      id: input.boardId,
      ...(await crm.getBoardReport(client, input)),
    })),
  sample: { id: samples.card.boardId },
});

const findSegmentContacts = operation({
  key: 'findSegmentContacts',
  noun: 'Contact',
  label: 'Find Contacts in Segment',
  description: 'Finds the contacts that are in a segment now.',
  inputFields: [
    {
      key: 'segmentId',
      label: 'Segment',
      required: true,
      dynamic: 'segmentList.id.name',
    },
  ],
  handler: (client, input) => crm.getSegmentContacts(client, { ...input, limit }),
  sample: samples.contact,
  outputFields: samples.contactOutputFields,
});

module.exports = {
  getContact,
  getCard: getCardById,
  findContactCards,
  findContactActivities,
  findCardComments,
  findTask,
  findConversation,
  findMessages,
  findQuote,
  findProduct,
  findBoard,
  getBoardStructure,
  getBoardReport,
  findSegmentContacts,
};
