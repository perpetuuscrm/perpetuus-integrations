'use strict';

/** Contact, card, task, board and product actions, plus the free API request. */
const { choices, operation } = require('../lib/action');
const { cardCustomFields, collectFields, toNumber } = require('../lib/card_inputs');
const crm = require('../lib/crm');
const {
  assigneesField,
  boardField,
  cardField,
  contactField,
  descriptionField,
  dueDateField,
  tagsField,
  taskField,
} = require('../lib/fields');
const { isObject } = require('../lib/mappers');
const { toList } = require('../lib/operations');
const { createProduct } = require('../lib/quotes');
const samples = require('../lib/samples');
const more = require('../lib/samples_more');

const KEEP = 'Leave empty to keep the current value.';
const plain = (key, label, extra = {}) => ({ key, label, type: 'string', required: false, ...extra });

const PRIORITIES = choices({ low: 'Low', medium: 'Medium', high: 'High', urgent: 'Urgent' });
const TASK_TYPES = choices({
  reminder: 'Reminder',
  'follow-up': 'Follow-up',
  action: 'Action',
  other: 'Other',
});

const updateContact = operation({
  key: 'updateContact',
  noun: 'Contact',
  label: 'Update Contact',
  description: 'Updates a contact by its ID, changing only the fields you fill in.',
  inputFields: [
    contactField({ required: true, helpText: `The contact to update. ${KEEP}` }),
    plain('name', 'Name'),
    plain('email', 'Email'),
    plain('phone', 'Phone'),
    plain('contactType', 'Contact Type', {
      choices: choices({ person: 'Person', company: 'Company' }),
    }),
    plain('cpf', 'CPF'),
    plain('cnpj', 'CNPJ'),
    plain('address', 'Address'),
    plain('city', 'City'),
    plain('state', 'State'),
    plain('country', 'Country'),
    plain('postalCode', 'Postal Code'),
    plain('ownerId', 'Owner ID', {
      helpText: 'Member ID of the person responsible for the contact.',
    }),
    {
      key: 'customFields',
      label: 'Custom Fields',
      dict: true,
      required: false,
      helpText: 'Contact custom fields by key, as configured in Perpetuus.',
    },
  ],
  handler: (client, input) => crm.updateContact(client, input),
  sample: samples.contact,
  outputFields: samples.contactOutputFields,
});

const addContactNote = operation({
  key: 'addContactNote',
  noun: 'Note',
  label: 'Add Note to Contact',
  description: 'Adds a note to the timeline of a contact.',
  inputFields: [
    contactField({ required: true, helpText: 'The contact that receives the note.' }),
    { key: 'note', label: 'Note', type: 'text', required: true, helpText: 'Up to 5,000 characters.' },
  ],
  handler: (client, input) => crm.addContactNote(client, input),
  sample: more.activity,
});

/** Zapier asks for a visible warning on every action that deletes data. */
const irreversible = (text) => ({ key: 'warning', type: 'copy', helpText: `**This cannot be undone.** ${text}` });

const deleteContact = operation({
  key: 'deleteContact',
  noun: 'Contact',
  label: 'Delete Contact',
  description: 'Deletes a contact permanently.',
  inputFields: [
    irreversible('The contact is deleted from Perpetuus as soon as this step runs. A contact that still has cards is not deleted.'),
    contactField({ required: true, helpText: 'The contact to delete.' }),
  ],
  handler: (client, input) => crm.deleteContact(client, input.contactId),
  sample: { id: samples.contact.id, deleted: true },
});

const deleteCard = operation({
  key: 'deleteCard',
  noun: 'Card',
  label: 'Delete Card',
  description: 'Deletes a card permanently.',
  inputFields: [
    irreversible('The card is deleted from Perpetuus as soon as this step runs.'),
    boardField({ helpText: 'The board of the card.' }),
    cardField(),
  ],
  handler: (client, input) => crm.deleteCard(client, input.boardId, input.cardId),
  sample: { id: samples.card.id, deleted: true },
});

const updateCard = operation({
  key: 'updateCard',
  noun: 'Card',
  label: 'Update Card',
  description: 'Updates the title, value, dates, people, contact or custom fields of a card.',
  inputFields: [
    boardField({ altersDynamicFields: true, helpText: 'The board of the card.' }),
    cardField(),
    plain('title', 'Title', { helpText: KEEP }),
    { key: 'value', label: 'Value', type: 'number', required: false, helpText: KEEP },
    dueDateField(),
    descriptionField({ helpText: KEEP }),
    contactField({ helpText: 'Contact to link to the card.' }),
    assigneesField({ helpText: 'Replaces the people responsible for the card.' }),
    plain('clear', 'Fields to Clear', {
      list: true,
      choices: choices({
        assignees: 'Assignees',
        description: 'Description',
        dueDate: 'Due Date',
        value: 'Value',
      }),
      helpText: 'Fields to leave empty. They win over the values above.',
    }),
    {
      key: 'fields',
      label: 'Other Custom Fields',
      dict: true,
      required: false,
      helpText: 'Custom fields by slug, for fields not listed below.',
    },
    cardCustomFields({ optional: true }),
  ],
  handler: (client, input) =>
    crm.updateCard(client, {
      ...input,
      value: toNumber(input.value),
      assigneeIds: toList(input.assigneeIds),
      clear: toList(input.clear),
      fields: Object.fromEntries(
        Object.entries(collectFields(input)).filter(
          ([, value]) => value !== '' && !(Array.isArray(value) && !value.length),
        ),
      ),
    }),
  sample: samples.card,
  outputFields: samples.cardOutputFields,
});

const removeCardTags = operation({
  key: 'removeCardTags',
  noun: 'Card',
  label: 'Remove Tags From Card',
  description: 'Removes tags from a card and keeps the others.',
  inputFields: [
    boardField({ helpText: 'The board of the card.' }),
    cardField(),
    tagsField({ required: true, helpText: 'Tags to remove from the card.' }),
  ],
  handler: (client, input) =>
    crm.removeCardTags(client, { ...input, tagIds: toList(input.tagIds) ?? [] }),
  sample: samples.card,
  outputFields: samples.cardOutputFields,
});

const addCardComment = operation({
  key: 'addCardComment',
  noun: 'Comment',
  label: 'Add Comment to Card',
  description: 'Adds a comment to a card.',
  inputFields: [
    boardField({ required: false, helpText: 'Only used to list the cards below.' }),
    cardField({ helpText: 'The card to comment on.' }),
    { key: 'content', label: 'Comment', type: 'text', required: true },
  ],
  handler: (client, input) => crm.addCardComment(client, input),
  sample: more.comment,
});

const statusField = {
  key: 'status',
  label: 'Status',
  required: false,
  dynamic: 'taskStatusList.id.name',
  helpText: 'Task status of the board. Choose the board first, or type the status exactly.',
};

const updateTask = operation({
  key: 'updateTask',
  noun: 'Task',
  label: 'Update Task',
  description: 'Updates a task, changing only the fields you fill in.',
  inputFields: [
    taskField(),
    plain('name', 'Name', { helpText: KEEP }),
    descriptionField({ helpText: KEEP }),
    dueDateField(),
    plain('type', 'Type', { choices: TASK_TYPES }),
    plain('priority', 'Priority', { choices: PRIORITIES }),
    boardField({ required: false, helpText: 'Only used to list the statuses and people below.' }),
    statusField,
    assigneesField({ helpText: 'Replaces the people responsible for the task.' }),
  ],
  handler: (client, input) =>
    crm.updateTask(client, { ...input, assigneeIds: toList(input.assigneeIds) }),
  sample: samples.task,
  outputFields: samples.taskOutputFields,
});

const completeTask = operation({
  key: 'completeTask',
  noun: 'Task',
  label: 'Complete Task',
  description: 'Marks a task as completed.',
  inputFields: [
    taskField(),
    boardField({
      required: false,
      helpText:
        'Choose it when the board has its own statuses, so the task gets the one that means completed.',
    }),
  ],
  handler: (client, input) => crm.completeTask(client, input),
  sample: samples.task,
  outputFields: samples.taskOutputFields,
});

const createTag = operation({
  key: 'createTag',
  noun: 'Tag',
  label: 'Create Tag',
  description: 'Creates a tag in a board.',
  inputFields: [
    boardField(),
    plain('name', 'Name', { required: true }),
    plain('color', 'Color', { helpText: 'Hexadecimal color, such as `#3b82f6`.' }),
  ],
  handler: (client, input) => crm.createTag(client, input),
  sample: more.tag,
});

const createProductAction = operation({
  key: 'createProduct',
  noun: 'Product',
  label: 'Create Product',
  description: 'Creates a product in the catalog.',
  inputFields: [
    plain('name', 'Name', { required: true }),
    plain('sku', 'SKU', { required: true, helpText: 'Code of the product, unique in your account.' }),
    { key: 'price', label: 'Price', type: 'number', required: true },
    { key: 'salePrice', label: 'Sale Price', type: 'number', required: false },
    plain('type', 'Type', {
      choices: choices({ service: 'Service', physical: 'Physical', digital: 'Digital' }),
    }),
    plain('billingType', 'Billing Type', {
      choices: choices({ one_time: 'One time', recurring: 'Recurring' }),
    }),
    descriptionField(),
  ],
  handler: (client, input) =>
    createProduct(client, {
      ...input,
      price: toNumber(input.price),
      salePrice: toNumber(input.salePrice),
    }),
  sample: more.product,
});

const apiRequest = operation({
  key: 'apiRequest',
  noun: 'API Request',
  label: 'API Request',
  description: 'Calls any route of the Perpetuus API, for what has no action yet.',
  inputFields: [
    {
      key: 'method',
      label: 'Method',
      required: true,
      default: 'GET',
      choices: choices({ GET: 'GET', POST: 'POST', PUT: 'PUT', PATCH: 'PATCH' }),
    },
    plain('path', 'Path', {
      required: true,
      helpText:
        'Path of the route without the address, such as `/boards`. See the [API docs](https://docs.perpetuus.com.br/docs/api).',
    }),
    { key: 'query', label: 'Query Parameters', dict: true, required: false },
    {
      key: 'body',
      label: 'Body',
      type: 'text',
      required: false,
      helpText: 'JSON body for POST, PUT and PATCH.',
    },
  ],
  handler: async (client, input) => {
    let body;
    if (input.body !== undefined) {
      try {
        body = JSON.parse(input.body);
      } catch {
        throw new client.z.errors.Error('The body is not valid JSON.', 'InvalidInput', 400);
      }
    }
    const response = await crm.apiRequest(client, {
      method: input.method,
      path: input.path,
      query: input.query,
      body,
    });
    // Actions must return one object: a list goes in `data`.
    return isObject(response) ? response : { data: response };
  },
  sample: { data: [{ documentId: samples.card.boardId, name: 'Sales' }] },
  outputFields: [],
});

module.exports = {
  updateContact,
  addContactNote,
  deleteContact,
  deleteCard,
  updateCard,
  removeCardTags,
  addCardComment,
  updateTask,
  completeTask,
  createTag,
  createProduct: createProductAction,
  apiRequest,
};
