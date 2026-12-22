'use strict';

const { choices, operation, outputFieldsOf } = require('../lib/action');
const { toNumber } = require('../lib/card_inputs');
const { boardField, cardField, contactField, quoteField } = require('../lib/fields');
const { withPdf } = require('../lib/files');
const quotes = require('../lib/quotes');
const more = require('../lib/samples_more');

const quoteOutputFields = [
  ...outputFieldsOf(more.quote),
  { key: 'pdf', label: 'PDF', type: 'file' },
];

const createQuote = operation({
  key: 'createQuote',
  noun: 'Quote',
  label: 'Create Quote',
  description: 'Creates a draft quote with one or more items.',
  inputFields: [
    boardField({ required: false, helpText: 'Board of the card below.' }),
    cardField({ required: false, helpText: 'Card the quote belongs to.' }),
    contactField({ helpText: 'Contact of the quote. Empty uses the contact of the card.' }),
    {
      key: 'items',
      label: 'Items',
      children: [
        {
          key: 'productId',
          label: 'Product',
          required: false,
          dynamic: 'productList.id.name',
          helpText: 'Product of the catalog. It fills in the name and the price left empty.',
        },
        { key: 'name', label: 'Name', type: 'string', required: false },
        { key: 'quantity', label: 'Quantity', type: 'number', required: false },
        { key: 'unitPrice', label: 'Unit Price', type: 'number', required: false },
        {
          key: 'periods',
          label: 'Periods',
          type: 'integer',
          required: false,
          helpText: 'Number of months or cycles, for recurring items.',
        },
        { key: 'discountPercent', label: 'Discount (%)', type: 'number', required: false },
        { key: 'itemNotes', label: 'Item Notes', type: 'string', required: false },
      ],
    },
    {
      key: 'discountType',
      label: 'Discount Type',
      required: false,
      choices: choices({ fixed: 'Fixed amount', percentage: 'Percentage' }),
      helpText: 'How to read the discount of the whole quote.',
    },
    { key: 'discountValue', label: 'Discount Value', type: 'number', required: false },
    { key: 'validUntil', label: 'Valid Until', type: 'datetime', required: false },
    { key: 'notes', label: 'Notes', type: 'text', required: false },
    {
      key: 'updateCardValue',
      label: 'Update Card Value',
      type: 'boolean',
      required: false,
      helpText: 'Set the value of the card to the total of the quote.',
    },
  ],
  handler: async (client, input, z) => {
    const blank = (value) => (String(value ?? '').trim() ? value : undefined);
    const items = (input.items ?? [])
      .map((item) => ({
        productId: blank(item.productId),
        name: blank(item.name),
        quantity: toNumber(item.quantity),
        unitPrice: toNumber(item.unitPrice),
        periods: toNumber(item.periods),
        discountPercent: toNumber(item.discountPercent),
        notes: blank(item.itemNotes),
      }))
      // Zapier sends an empty first line when no item was filled in.
      .filter((item) => Object.values(item).some((value) => value !== undefined));
    const quote = await quotes.createQuote(client, {
      ...input,
      items,
      discountValue: toNumber(input.discountValue),
      updateCardValue: input.updateCardValue === true || input.updateCardValue === 'true',
    });
    return withPdf(z, quote);
  },
  sample: more.quote,
  outputFields: quoteOutputFields,
});

const activateQuote = operation({
  key: 'activateQuote',
  noun: 'Quote',
  label: 'Activate Quote',
  description: 'Makes a draft the active quote of its card. The previous one goes back to draft.',
  inputFields: [quoteField()],
  handler: async (client, input, z) =>
    withPdf(z, await quotes.activateQuote(client, input.quoteId)),
  sample: more.quote,
  outputFields: quoteOutputFields,
});

module.exports = { createQuote, activateQuote, quoteOutputFields };
