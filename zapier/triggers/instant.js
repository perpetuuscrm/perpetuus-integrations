'use strict';

/**
 * Instant (REST Hook) versions of the card, phase, contact and task triggers, plus the
 * conversation, update and segment events.
 *
 * New keys, because Zapier treats a polling → hook change of an existing trigger as breaking:
 * Zaps built on the polling keys (`newCard`, `cardEnteredPhase`, `newContact`) keep working
 * on those (now hidden) triggers, and new Zaps use these. Same inputs and the same result
 * shape as the polling triggers (docs/v1-contract.md §5.7).
 */
const { createClient } = require('../lib/client');
const { boardField, phaseField } = require('../lib/fields');
const { pollCards, pollContacts } = require('../lib/polling');
const samples = require('../lib/samples');
const {
  WEBHOOK_EVENTS,
  fetchSamples,
  parseEnvelope,
  subscribe,
  toWebhookResult,
  unsubscribe,
  verifySignature,
} = require('../lib/webhooks');

function zapDescription(bundle, key) {
  const zap = bundle.meta && bundle.meta.zap;
  const name = zap && (zap.name || zap.id) ? ` ${zap.name || zap.id}` : '';
  return `Zapier${name ? `:${name}` : ''} (${key})`;
}

/** Fictional deliveries from `/webhook-subscriptions/samples`, mapped like real ones. */
async function samplesFor(client, event) {
  const results = [];
  for (const type of WEBHOOK_EVENTS[event]) {
    for (const data of await fetchSamples(client, type)) {
      const envelope = { id: `evt_sample_${type}`, type, timestamp: null, data };
      // Samples are fictional: ignore the board/phase filters so the user always sees fields.
      const result = toWebhookResult(event, envelope, {});
      if (result) results.push(result);
    }
  }
  return results.slice(0, 3);
}

function hookTrigger({ key, event, noun, label, description, inputFields, sample, outputFields, poll }) {
  const performSubscribe = async (z, bundle) => {
    const subscription = await subscribe(createClient(z), {
      url: bundle.targetUrl,
      event,
      boardId: bundle.inputData.boardId,
      origin: 'zapier',
      description: zapDescription(bundle, key),
    });
    // Zapier stores this object as bundle.subscribeData (id for unsubscribe, secret for HMAC).
    return { id: subscription.id, secret: subscription.secret, events: subscription.events, boardId: subscription.boardId };
  };

  const performUnsubscribe = async (z, bundle) =>
    unsubscribe(createClient(z), bundle.subscribeData && bundle.subscribeData.id);

  const perform = async (z, bundle) => {
    const secret = bundle.subscribeData && bundle.subscribeData.secret;
    const raw = bundle.rawRequest;
    if (secret && raw && typeof raw.content === 'string' && raw.content) {
      const check = verifySignature(secret, raw.headers || {}, raw.content);
      if (!check.ok) {
        z.console.log(`Perpetuus webhook ignored: ${check.reason}`);
        return [];
      }
    }
    const envelope = parseEnvelope(bundle.cleanedRequest);
    if (!envelope) return [];
    const result = toWebhookResult(event, envelope, bundle.inputData);
    return result ? [result] : [];
  };

  const performList = async (z, bundle) => {
    const client = createClient(z);
    // Real recent records first (same shape as the deliveries); the samples endpoint when the
    // account has none yet or the event has no list route (New Message).
    const recent = poll ? await poll(client, bundle.inputData) : [];
    return recent.length ? recent.slice(0, 3) : samplesFor(client, event);
  };

  return {
    key,
    noun,
    display: { label, description },
    operation: {
      type: 'hook',
      inputFields,
      performSubscribe,
      performUnsubscribe,
      perform,
      performList,
      sample,
      outputFields,
    },
  };
}

const newCardInstant = hookTrigger({
  key: 'newCardInstant',
  event: 'newCard',
  noun: 'Card',
  label: 'New Card',
  description: 'Triggers when a new card is created in a board.',
  inputFields: [boardField({ helpText: 'The board to watch for new cards.' })],
  sample: { ...samples.newCardEvent, webhookEventId: samples.newMessageEvent.webhookEventId },
  outputFields: [...samples.cardEventOutputFields, samples.webhookEventIdField],
  poll: (client, input) => pollCards(client, input, 'newCard'),
});

const cardEnteredPhaseInstant = hookTrigger({
  key: 'cardEnteredPhaseInstant',
  event: 'cardEnteredPhase',
  noun: 'Card',
  label: 'Card Entered Phase',
  description:
    'Triggers when a card enters a phase of a board, including the first phase of a new card.',
  inputFields: [
    boardField({ helpText: 'The board to watch.' }),
    phaseField({ helpText: 'Only trigger for this phase. Leave empty to trigger on any phase.' }),
  ],
  sample: {
    ...samples.cardEnteredPhaseEvent,
    previousPhaseId: 'ph1a2b3c4d5e6f7a8b9c0d1e',
    previousPhaseName: 'Lead',
    webhookEventId: samples.newMessageEvent.webhookEventId,
  },
  outputFields: samples.cardPhaseEventOutputFields,
  poll: (client, input) => pollCards(client, input, 'cardEnteredPhase'),
});

const newContactInstant = hookTrigger({
  key: 'newContactInstant',
  event: 'newContact',
  noun: 'Contact',
  label: 'New Contact',
  description: 'Triggers when a new contact is created.',
  inputFields: [],
  sample: { ...samples.newContactEvent, webhookEventId: samples.newMessageEvent.webhookEventId },
  outputFields: [...samples.contactEventOutputFields, samples.webhookEventIdField],
  poll: (client) => pollContacts(client),
});

const newMessage = hookTrigger({
  key: 'newMessage',
  event: 'newMessage',
  noun: 'Message',
  label: 'New Message',
  description:
    'Triggers when a customer sends a message in a conversation. The API key needs the chat:read scope.',
  inputFields: [
    boardField({
      required: false,
      helpText: 'Only messages of conversations linked to a card of this board. Leave empty for every message.',
    }),
  ],
  sample: samples.newMessageEvent,
  outputFields: samples.messageEventOutputFields,
});

const messageStatusUpdated = hookTrigger({
  key: 'messageStatusUpdated',
  event: 'messageStatusUpdated',
  noun: 'Message Status',
  label: 'Message Status Updated',
  description:
    'Triggers when a WhatsApp message you sent is delivered, read or fails (failed comes with the explained error). The API key needs the chat:read scope.',
  inputFields: [
    boardField({
      required: false,
      helpText: 'Only events of conversations linked to a card of this board. Leave empty for every event.',
    }),
  ],
  sample: samples.messageStatusEvent,
  outputFields: samples.messageStatusEventOutputFields,
});

const conversationCreated = hookTrigger({
  key: 'conversationCreated',
  event: 'conversationCreated',
  noun: 'Conversation',
  label: 'New Conversation',
  description:
    'Triggers when a conversation starts, with the card the board created (empty when none). The API key needs the chat:read scope.',
  inputFields: [
    boardField({
      required: false,
      helpText: 'Only conversations whose card is in this board. Leave empty for every conversation.',
    }),
  ],
  sample: samples.conversationCreatedEvent,
  outputFields: samples.conversationCreatedEventOutputFields,
});

const optionalBoard = (what) =>
  boardField({ required: false, helpText: `Only ${what} of this board. Leave empty to watch every board.` });
const changedFieldsInput = (choices) => ({
  key: 'changedFields',
  label: 'Changed Fields',
  list: true,
  required: false,
  choices,
  helpText: 'Only trigger when at least one of these fields changed. Leave empty for every update.',
});
const fieldSlugInput = (helpText) => ({ key: 'fieldSlug', label: 'Field', required: false, helpText });
const segmentInput = {
  key: 'segmentId',
  label: 'Segment',
  required: false,
  dynamic: 'segmentList.id.name',
  helpText:
    'Only this segment. Leave empty for every segment. Segments are recalculated on a schedule, so the trigger can take up to 6 hours.',
};

/** Update, task and segment triggers: every result comes from the webhook (no list route has the change). */
const changeTrigger = (event, noun, label, description, inputFields, key = event) =>
  hookTrigger({
    key,
    event,
    noun,
    label,
    description,
    inputFields,
    sample: samples.changeEvents[event],
    outputFields: samples.changeEventOutputFields[event],
  });

const cardUpdated = changeTrigger(
  'cardUpdated',
  'Card',
  'Card Updated',
  'Triggers when the title, description, value, due date, phase, contact, assignees or tags of a card change.',
  [
    optionalBoard('cards'),
    changedFieldsInput({
      title: 'Title',
      description: 'Description',
      value: 'Value',
      dueDate: 'Due Date',
      currentPhase: 'Phase',
      contact: 'Contact',
      assignees: 'Assignees',
      tags: 'Tags',
    }),
  ],
);
const cardFieldUpdated = changeTrigger(
  'cardFieldUpdated',
  'Card Field',
  'Card Field Updated',
  'Triggers when a custom field, the title, the description or the due date of a card changes, with the old and new value.',
  [
    optionalBoard('cards'),
    fieldSlugInput('Only this field: the slug of a custom field, `title`, `description` or `dueDate`. Leave empty for every field.'),
  ],
);
const cardTagsChanged = changeTrigger(
  'cardTagsChanged',
  'Card Tag',
  'Card Tags Changed',
  'Triggers when tags are added to or removed from a card.',
  [optionalBoard('cards')],
);
const cardAssigneeChanged = changeTrigger(
  'cardAssigneeChanged',
  'Card Assignee',
  'Card Assignee Changed',
  'Triggers when someone is added to or removed from the assignees of a card.',
  [optionalBoard('cards')],
);
const contactUpdated = changeTrigger(
  'contactUpdated',
  'Contact',
  'Contact Updated',
  'Triggers when one or more fields of a contact change.',
  [],
);
const contactFieldUpdated = changeTrigger(
  'contactFieldUpdated',
  'Contact Field',
  'Contact Field Updated',
  'Triggers when a contact field changes, once per field, with the old and new value.',
  [
    fieldSlugInput(
      'Only this field: `name`, `email`, `phone`, `contact_type`, `cpf`, `cnpj`, `address`, `city`, `state`, `country`, `postal_code`, `birthdate`, `first_buy_date` or the key of a custom field. Leave empty for every field.',
    ),
  ],
);
const taskCreated = changeTrigger('taskCreated', 'Task', 'New Task', 'Triggers when a new task is created.', [
  optionalBoard('tasks'),
]);
const taskUpdated = changeTrigger(
  'taskUpdated',
  'Task',
  'Task Updated',
  'Triggers when a task changes, except for its completion.',
  [
    optionalBoard('tasks'),
    changedFieldsInput({
      name: 'Name',
      description: 'Description',
      dueDate: 'Due Date',
      type: 'Type',
      priority: 'Priority',
      taskStatus: 'Status',
      recurrence: 'Recurrence',
      card: 'Card',
      assignees: 'Assignees',
    }),
  ],
);
// New key: `taskCompleted` is the polling trigger, kept hidden for the Zaps that already use it.
const taskCompletedInstant = changeTrigger(
  'taskCompleted',
  'Task',
  'Task Completed',
  'Triggers when a task moves to a completed status.',
  [optionalBoard('tasks')],
  'taskCompletedInstant',
);
const contactEnteredSegment = changeTrigger(
  'contactEnteredSegment',
  'Segment Contact',
  'Contact Entered Segment',
  'Triggers when a segment is recalculated and now includes the contact.',
  [segmentInput],
);
const contactLeftSegment = changeTrigger(
  'contactLeftSegment',
  'Segment Contact',
  'Contact Left Segment',
  'Triggers when a segment is recalculated and no longer includes the contact.',
  [segmentInput],
);

module.exports = {
  cardUpdated,
  cardFieldUpdated,
  cardTagsChanged,
  cardAssigneeChanged,
  contactUpdated,
  contactFieldUpdated,
  taskCreated,
  taskUpdated,
  taskCompletedInstant,
  contactEnteredSegment,
  contactLeftSegment,
  newCardInstant,
  cardEnteredPhaseInstant,
  newContactInstant,
  newMessage,
  messageStatusUpdated,
  conversationCreated,
  hookTrigger,
};
