'use strict';

/** Custom field inputs shared by Create Card and Update Card. */
const { createClient } = require('./client');
const { CUSTOM_FIELD_PREFIX } = require('./constants');
const { cardFieldDefinitions, getBoardStructure } = require('./operations');

/** Board field type → Zapier input field shape. */
function zapierFieldShape(field) {
  const choices = field.options.map((option) => ({
    value: option.value,
    label: option.name,
    sample: option.value,
  }));
  switch (field.type) {
    case 'number':
    case 'currency':
      return { type: 'number' };
    case 'date':
    case 'datetime':
      return { type: 'datetime' };
    case 'switch':
    case 'checkbox':
      return { type: 'boolean' };
    case 'select':
    case 'radio':
      return choices.length ? { type: 'string', choices } : { type: 'string' };
    case 'multiselect':
      return choices.length ? { type: 'string', list: true, choices } : { type: 'string', list: true };
    case 'text_list':
    case 'url_list':
    case 'file':
      return { type: 'string', list: true };
    case 'textarea':
    case 'long_text':
      return { type: 'text' };
    default:
      return { type: 'string' };
  }
}

/**
 * Dynamic inputs: one `fields__<slug>` input per custom field of the selected board. An update
 * (`optional`) never asks for the required fields again.
 */
const cardCustomFields = ({ optional = false } = {}) => async (z, bundle) => {
  const boardId = String(bundle.inputData.boardId ?? '').trim();
  if (!boardId || boardId.includes('{{')) return [];
  let structure;
  try {
    structure = await getBoardStructure(createClient(z), boardId, ['phases', 'fields']);
  } catch (error) {
    // A board mapped from a previous step or deleted meanwhile: no dynamic fields.
    if (String(error.message).includes('"status":404')) return [];
    throw error;
  }
  return cardFieldDefinitions(structure).map((field) => ({
    key: `${CUSTOM_FIELD_PREFIX}${field.slug}`,
    label: field.label,
    required: !optional && field.requiredOnCreate,
    helpText: `Custom field \`${field.slug}\` of the phase "${field.phaseName}".`,
    ...zapierFieldShape(field),
  }));
};

/** Collects `fields` (dict) and the `fields__<slug>` inputs into one slug → value map. */
function collectFields(inputData) {
  const fields = {};
  if (inputData.fields && typeof inputData.fields === 'object' && !Array.isArray(inputData.fields)) {
    Object.assign(fields, inputData.fields);
  }
  for (const [key, value] of Object.entries(inputData)) {
    if (key.startsWith(CUSTOM_FIELD_PREFIX)) fields[key.slice(CUSTOM_FIELD_PREFIX.length)] = value;
  }
  return fields;
}

function toNumber(value) {
  if (value === undefined || value === null || value === '') return undefined;
  const parsed = typeof value === 'number' ? value : Number(String(value).replace(',', '.'));
  return Number.isFinite(parsed) ? parsed : undefined;
}

module.exports = { cardCustomFields, collectFields, toNumber };
