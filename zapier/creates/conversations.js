'use strict';

/** WhatsApp messages and conversation actions (scope chat:write). */
const { choices, operation } = require('../lib/action');
const { createClient } = require('../lib/client');
const chat = require('../lib/conversations');
const { PerpetuusInputError } = require('../lib/errors');
const { channelField, contactField, conversationField } = require('../lib/fields');
const { sendFile } = require('../lib/files');
const { toList } = require('../lib/operations');
const more = require('../lib/samples_more');

const VARIABLE_PREFIX = 'variables__';

const targetFields = (channelHelp) => [
  contactField({
    helpText:
      'Who receives it. Uses the latest conversation of the contact in the channel, or starts one. Leave empty to reply in a conversation instead.',
  }),
  channelField({ helpText: channelHelp }),
  conversationField({
    required: false,
    helpText: 'Reply in this conversation, for example the one from the New Message trigger.',
  }),
];

/** Both filled in would leave the recipient ambiguous. */
function targetOf(input) {
  if (input.conversationId && input.contactId) {
    throw new PerpetuusInputError('Choose a contact or a conversation, not both.');
  }
  return {
    conversationId: input.conversationId,
    contactId: input.contactId,
    channelId: input.channelId,
  };
}

const sendMessage = operation({
  key: 'sendMessage',
  noun: 'Message',
  label: 'Send WhatsApp Message',
  description:
    'Sends a text on WhatsApp. Official WhatsApp only delivers it within 24 hours of the last message of the contact.',
  inputFields: [
    ...targetFields('WhatsApp number that sends the message. Required with a contact.'),
    { key: 'text', label: 'Text', type: 'text', required: true },
  ],
  handler: (client, input) => chat.sendText(client, { ...targetOf(input), text: input.text }),
  sample: more.sentMessage,
});

/** Dynamic inputs: one per placeholder of the chosen template. */
const templateVariables = async (z, bundle) => {
  const { channelId, template } = bundle.inputData;
  const known = (value) => value && !String(value).includes('{{');
  const list = [
    {
      key: 'variables',
      label: 'Variables',
      list: true,
      required: false,
      helpText: 'Values for the placeholders of the template, in the order they appear in the text.',
    },
  ];
  if (!known(channelId) || !known(template)) return list;
  const templates = await chat.listTemplates(createClient(z), channelId);
  const found = templates.find((entry) => entry.key === template || entry.name === template);
  if (!found) return list;
  return found.variables.map((variable) => ({
    key: `${VARIABLE_PREFIX}${variable}`,
    label: `Variable ${variable}`,
    required: true,
    helpText: `Placeholder ${variable} of the template: ${found.body.replace(/{{\s*([^{}]+?)\s*}}/g, '[$1]')}`,
  }));
};

function collectVariables(input) {
  const entries = Object.entries(input).filter(([key]) => key.startsWith(VARIABLE_PREFIX));
  if (!entries.length) return Array.isArray(input.variables) ? input.variables : toList(input.variables);
  return Object.fromEntries(entries.map(([key, value]) => [key.slice(VARIABLE_PREFIX.length), value]));
}

const sendTemplate = operation({
  key: 'sendTemplate',
  noun: 'Message',
  label: 'Send WhatsApp Template',
  description: 'Sends an approved WhatsApp template, which can start a conversation at any time.',
  inputFields: [
    ...targetFields(
      'WhatsApp number the template belongs to. A conversation always uses its own channel.',
    ),
    {
      key: 'template',
      label: 'Template',
      required: true,
      dynamic: 'templateList.id.name',
      altersDynamicFields: true,
      helpText: 'Approved template of the channel. Choose the channel first.',
    },
    templateVariables,
    {
      key: 'mediaUrl',
      label: 'Header Media URL',
      type: 'string',
      required: false,
      helpText: 'Public HTTPS address of the image or video, for templates with a media header.',
    },
  ],
  handler: (client, input) =>
    chat.sendTemplate(client, {
      ...targetOf(input),
      template: input.template,
      variables: collectVariables(input),
      mediaUrl: input.mediaUrl,
    }),
  sample: more.sentMessage,
});

const sendFileAction = operation({
  key: 'sendFile',
  noun: 'Message',
  label: 'Send WhatsApp File',
  description: 'Sends an image, audio, video or document in a conversation.',
  inputFields: [
    conversationField({ helpText: 'The conversation that receives the file.' }),
    {
      key: 'file',
      label: 'File',
      type: 'file',
      required: true,
      helpText: 'Image, audio, video, PDF, text or Office file, up to 50 MB.',
    },
    {
      key: 'fileName',
      label: 'File Name',
      type: 'string',
      required: false,
      helpText: 'Name with extension, such as `proposal.pdf`. Empty uses the name of the file.',
    },
    { key: 'caption', label: 'Caption', type: 'string', required: false },
  ],
  handler: (client, input) => sendFile(client, input),
  sample: { ...more.chatMessage, direction: 'outgoing' },
});

const addConversationNote = operation({
  key: 'addConversationNote',
  noun: 'Note',
  label: 'Add Internal Note to Conversation',
  description: 'Adds a private note to a conversation. The contact does not see it.',
  inputFields: [conversationField(), { key: 'note', label: 'Note', type: 'text', required: true }],
  handler: (client, input) => chat.addConversationNote(client, input),
  sample: { ...more.chatMessage, direction: 'outgoing', private: true },
});

const updateConversationStatus = operation({
  key: 'updateConversationStatus',
  noun: 'Conversation',
  label: 'Update Conversation Status',
  description: 'Opens, resolves, snoozes or marks a conversation as pending.',
  inputFields: [
    conversationField(),
    {
      key: 'status',
      label: 'Status',
      required: true,
      choices: choices({
        open: 'Open',
        pending: 'Pending',
        resolved: 'Resolved',
        snoozed: 'Snoozed (until the next message)',
      }),
    },
  ],
  handler: (client, input) => chat.updateConversationStatus(client, input),
  sample: more.conversation,
});

module.exports = {
  sendMessage,
  sendTemplate,
  sendFile: sendFileAction,
  addConversationNote,
  updateConversationStatus,
};
