'use strict';

const { createClient } = require('../lib/client');
const { cardCustomFields, collectFields, toNumber } = require('../lib/card_inputs');
const {
  assigneesField,
  boardField,
  contactField,
  descriptionField,
  dueDateField,
  phaseField,
  tagsField,
} = require('../lib/fields');
const { createCard } = require('../lib/operations');
const samples = require('../lib/samples');

const perform = (z, bundle) => {
  const input = bundle.inputData;
  return createCard(createClient(z), {
    boardId: input.boardId,
    title: input.title,
    phaseId: input.phaseId,
    contactId: input.contactId,
    tagIds: input.tagIds,
    value: toNumber(input.value),
    dueDate: input.dueDate,
    description: input.description,
    assigneeIds: input.assigneeIds,
    fields: collectFields(input),
  });
};

module.exports = {
  key: 'createCard',
  noun: 'Card',
  display: {
    label: 'Create Card',
    description: 'Creates a new card in a board, optionally linked to a contact.',
  },
  operation: {
    inputFields: [
      boardField({ altersDynamicFields: true, helpText: 'The board to create the card in.' }),
      {
        key: 'title',
        label: 'Title',
        type: 'string',
        required: true,
        helpText: 'Card title. It is saved as the `name` field of the board form.',
      },
      phaseField({
        helpText:
          'Phase to place the card in. Cards start in the first workflow phase; when another phase is chosen, the card is moved right after it is created.',
      }),
      contactField({ helpText: 'Contact to link to the card.' }),
      tagsField(),
      {
        key: 'value',
        label: 'Value',
        type: 'number',
        required: false,
        helpText: 'Deal value of the card, such as 1500.50.',
      },
      dueDateField(),
      descriptionField(),
      assigneesField(),
      {
        key: 'fields',
        label: 'Other Custom Fields',
        dict: true,
        required: false,
        helpText:
          'Custom fields by slug, for fields not listed above (for example when the board comes from a previous step).',
      },
      cardCustomFields(),
    ],
    perform,
    sample: samples.card,
    outputFields: [...samples.cardOutputFields, { key: 'warning', label: 'Warning' }],
  },
};
