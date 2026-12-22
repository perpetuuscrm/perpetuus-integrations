'use strict';

/**
 * Builds creates and searches from their inputs, sample and handler. The handler gets the API
 * client and the inputs; empty texts arrive as `undefined`, and a PerpetuusInputError becomes the
 * same InvalidInput error the older operations throw.
 */
const { createClient } = require('./client');
const { inputError, PerpetuusInputError } = require('./errors');

const blankToUndefined = (value) =>
  value === null || (typeof value === 'string' && !value.trim()) ? undefined : value;

const performWith = (handler) => async (z, bundle) => {
  const input = Object.fromEntries(
    Object.entries(bundle.inputData ?? {}).map(([key, value]) => [key, blankToUndefined(value)]),
  );
  try {
    return await handler(createClient(z), input, z);
  } catch (error) {
    if (error instanceof PerpetuusInputError) throw inputError(z, error.message);
    throw error;
  }
};

const ACRONYMS = { Id: 'ID', Ids: 'IDs', Url: 'URL', Sku: 'SKU', Pdf: 'PDF' };

/** `contactName` → `Contact Name`. */
const labelOf = (key) =>
  key
    .replace(/([A-Z])/g, ' $1')
    .trim()
    .split(' ')
    .map((word) => word[0].toUpperCase() + word.slice(1))
    .map((word) => ACRONYMS[word] ?? word)
    .join(' ');

/** Output fields from a sample. Lists of objects and maps are left for Zapier to expand. */
const outputFieldsOf = (sample) =>
  Object.entries(sample)
    .filter(([, value]) => value === null || typeof value !== 'object' || typeof value[0] === 'string')
    .map(([key, value]) => ({
      key,
      label: labelOf(key),
      ...(typeof value === 'number' ? { type: 'number' } : {}),
      ...(typeof value === 'boolean' ? { type: 'boolean' } : {}),
      ...(typeof value === 'string' ? { type: /At$/.test(key) ? 'datetime' : 'string' } : {}),
      ...(Array.isArray(value) ? { list: true } : {}),
    }));

const operation = ({ key, noun, label, description, inputFields, handler, sample, outputFields }) => ({
  key,
  noun,
  display: { label, description },
  operation: {
    inputFields,
    perform: performWith(handler),
    sample,
    outputFields: outputFields ?? outputFieldsOf(sample),
  },
});

const choices = (map) =>
  Object.entries(map).map(([value, label]) => ({ value, label, sample: value }));

module.exports = { choices, operation, outputFieldsOf, performWith };
