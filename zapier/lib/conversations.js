'use strict';

/**
 * Conversation and WhatsApp message operations of docs/v1-contract.md §11.
 * Conversation and inbox IDs are numbers; contacts and cards keep their documentId.
 */
const { requireId } = require('./crm');
const { isObject, num, relationId, str, unwrapList, unwrapOne } = require('./mappers');
const { PerpetuusInputError } = require('./errors');

// ─── Output ──────────────────────────────────────────────────────────────────

/** Unix seconds (number or digits) or an ISO date → ISO date. */
function toIso(value) {
  const text = str(value);
  if (!text) return null;
  const date = /^\d+(\.\d+)?$/.test(text) ? new Date(Number(text) * 1000) : new Date(text);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

const DIRECTIONS = {
  0: 'incoming',
  1: 'outgoing',
  2: 'activity',
  3: 'outgoing',
  template: 'outgoing',
};

function toMessage(raw, conversationId) {
  const direction = str(raw.message_type);
  return {
    id: str(raw.id) ?? '',
    conversationId: str(raw.conversation_id) ?? conversationId ?? null,
    content: str(raw.content),
    direction: direction === null ? null : (DIRECTIONS[direction] ?? direction),
    private: raw.private === true,
    status: str(raw.status),
    senderName: isObject(raw.sender) ? str(raw.sender.name) : null,
    attachments: (Array.isArray(raw.attachments) ? raw.attachments : [])
      .filter(isObject)
      .map((file) => ({ type: str(file.file_type), url: str(file.data_url) })),
    createdAt: toIso(raw.created_at),
  };
}

/** `card` comes only from the enriched list. */
function toConversation(raw, card) {
  const contact = isObject(raw.contact) ? raw.contact : {};
  const linked = isObject(card) ? card : isObject(raw.linkedCard) ? raw.linkedCard : undefined;
  return {
    id: str(raw.id) ?? '',
    status: str(raw.status),
    channelId: str(raw.inbox_id),
    unreadCount: num(raw.unread_count),
    contactName: str(contact.name),
    contactEmail: str(contact.email),
    contactPhone: str(contact.phone_number),
    cardId: linked ? relationId(linked) : null,
    cardTitle: linked ? str(linked.title) : null,
    boardId: linked ? relationId(linked.board) : null,
    lastActivityAt: toIso(raw.last_activity_at),
    createdAt: toIso(raw.created_at),
  };
}

/** Conversation IDs go in the URL: only digits are accepted. */
function conversationPath(conversationId) {
  const id = requireId(conversationId, 'Provide the conversation ID.');
  if (!/^\d+$/.test(id)) {
    throw new PerpetuusInputError('The conversation ID is a number, such as 1234.');
  }
  return `/chat/conversations/${id}`;
}

function channelNumber(channelId) {
  const id = Number(requireId(channelId, 'Choose the WhatsApp channel.'));
  if (!Number.isInteger(id) || id <= 0) {
    throw new PerpetuusInputError('The channel ID is a number. Choose the channel from the list.');
  }
  return id;
}

// ─── Conversations ───────────────────────────────────────────────────────────

/** GET /chat/conversations/{id} */
async function getConversation(client, conversationId) {
  const path = conversationPath(conversationId);
  return toConversation(unwrapOne(await client.request('GET', path)) ?? {});
}

/**
 * GET /chat/conversations-enriched (with the linked card), page by page; or, for one contact,
 * GET /chat/contacts/{contactId}/conversations.
 */
async function findConversations(client, input) {
  const status = input.status || 'all';
  if (input.contactId) {
    const all = await contactConversations(client, input.contactId);
    return all
      .map((raw) => toConversation(raw))
      .filter((item) => status === 'all' || item.status === status)
      .filter((item) => !input.channelId || item.channelId === String(input.channelId))
      .slice(0, input.limit);
  }
  const out = [];
  for (let page = 1; input.limit === undefined || out.length < input.limit; page++) {
    const response = await client.request('GET', '/chat/conversations-enriched', {
      query: { status, inbox_id: input.channelId, filter: input.filter, page },
    });
    for (const item of unwrapList(response)) {
      if (isObject(item.conversation)) out.push(toConversation(item.conversation, item.card));
    }
    // A page can be empty after the filter and still have more pages behind it.
    if (response?.meta?.hasMore !== true) break;
  }
  return out.slice(0, input.limit);
}

async function contactConversations(client, contactId) {
  const id = requireId(contactId, 'Choose the contact.');
  const response = await client.request(
    'GET',
    `/chat/contacts/${encodeURIComponent(id)}/conversations`,
  );
  return Array.isArray(response?.payload) ? response.payload.filter(isObject) : [];
}

const CONVERSATION_STATUSES = ['open', 'pending', 'resolved', 'snoozed'];

/** POST /chat/conversations/{id}/status, which also updates the linked card, then GET. */
async function updateConversationStatus(client, input) {
  const path = conversationPath(input.conversationId);
  if (!CONVERSATION_STATUSES.includes(input.status)) {
    throw new PerpetuusInputError(
      `The status must be one of: ${CONVERSATION_STATUSES.join(', ')}.`,
    );
  }
  await client.request('POST', `${path}/status`, { body: { status: input.status } });
  return await getConversation(client, input.conversationId);
}

/**
 * GET /chat/conversations/{id}/messages: the last `limit` messages, oldest first. The API
 * answers about 20 per page and goes back in time with `before`.
 */
async function listMessages(client, input) {
  const path = `${conversationPath(input.conversationId)}/messages`;
  const byId = new Map();
  let before;
  while (input.limit === undefined || byId.size < input.limit) {
    const response = await client.request('GET', path, { query: { before } });
    const page = (Array.isArray(response?.payload) ? response.payload : []).filter(isObject);
    const ids = page.map((raw) => Number(raw.id)).filter((id) => Number.isFinite(id));
    if (!ids.length) break;
    for (const raw of page) {
      const message = toMessage(raw, String(input.conversationId).trim());
      if (input.includeActivity || message.direction !== 'activity')
        byId.set(Number(raw.id), message);
    }
    const oldest = Math.min(...ids);
    if (before !== undefined && oldest >= before) break;
    before = oldest;
  }
  const sorted = [...byId.entries()].sort(([a], [b]) => a - b).map(([, message]) => message);
  return input.limit === undefined ? sorted : sorted.slice(-input.limit);
}

// ─── Channels and templates ──────────────────────────────────────────────────

/** GET /chat-channels: WhatsApp channels already connected to an inbox. */
async function listChannels(client) {
  const response = await client.request('GET', '/chat-channels', {
    query: { channelKind: 'conversational' },
  });
  return unwrapList(response)
    .filter((raw) => raw.channelType === 'whatsapp' && num(raw.chatwootInboxId))
    .map((raw) => ({
      id: String(raw.chatwootInboxId),
      name: String(raw.name ?? raw.chatwootInboxId),
      documentId: String(raw.documentId ?? ''),
      provider: str(raw.provider),
    }));
}

/** Parts of a template that need a value the connector does not ask for. */
function unsupportedPart(raw, header, buttons) {
  const format = String(header?.format ?? '').toUpperCase();
  const local = String(raw.category ?? '') === 'LOCAL';
  if (!local && ['DOCUMENT', 'LOCATION'].includes(format)) return `a ${format.toLowerCase()} header`;
  if (/{{/.test(String(header?.text ?? ''))) return 'a variable in the header';
  const list = (Array.isArray(buttons?.buttons) ? buttons.buttons : []).filter(isObject);
  if (list.some((button) => /{{/.test(String(button.url ?? '')) || button.type === 'COPY_CODE')) {
    return 'a variable in a button';
  }
  return null;
}

function toMessageTemplate(raw) {
  const components = (Array.isArray(raw.components) ? raw.components : []).filter(isObject);
  const find = (type) =>
    components.find((component) => String(component.type).toUpperCase() === type);
  const body = str(find('BODY')?.text) ?? '';
  const name = String(raw.name ?? '');
  const language = String(raw.language ?? '');
  return {
    key: `${name}|${language}`,
    name,
    language,
    category: String(raw.category ?? ''),
    body,
    headerFormat: str(find('HEADER')?.format)?.toUpperCase() ?? null,
    unsupported: unsupportedPart(raw, find('HEADER'), find('BUTTONS')),
    variables: [...new Set([...body.matchAll(/{{\s*([^{}]+?)\s*}}/g)].map((match) => match[1]))],
  };
}

/** GET /chat-channels/{documentId}/templates: only the ones that can be sent now. */
async function listTemplates(client, channelId) {
  const id = String(channelNumber(channelId));
  const channel = (await listChannels(client)).find((entry) => entry.id === id);
  if (!channel) throw new PerpetuusInputError(`WhatsApp channel ${id} was not found.`);
  const response = await client.request(
    'GET',
    `/chat-channels/${encodeURIComponent(channel.documentId)}/templates`,
  );
  return unwrapList(response)
    .filter((raw) => ['APPROVED', 'ACTIVE'].includes(String(raw.status).toUpperCase()))
    .map(toMessageTemplate);
}

/** Accepts the variables as a list (in order) or as `{ "1": "Ana" }`. */
function templateValues(template, input) {
  const out = {};
  const missing = [];
  template.variables.forEach((variable, index) => {
    const raw = Array.isArray(input) ? input[index] : input?.[variable];
    const value = raw === undefined || raw === null ? '' : String(raw).trim();
    if (value) out[variable] = value;
    else missing.push(`{{${variable}}}`);
  });
  if (missing.length) {
    throw new PerpetuusInputError(
      `Template "${template.name}" needs a value for ${missing.join(', ')}. Text: ${template.body}`,
    );
  }
  return out;
}

/** Builds the payload of an approved template, the only message allowed after 24 hours. */
function buildTemplateMessage(template, variables, mediaUrl) {
  if (template.unsupported) {
    throw new PerpetuusInputError(
      `Template "${template.name}" has ${template.unsupported}, which this integration cannot fill. Choose another template.`,
    );
  }
  const values = templateValues(template, variables);
  const processed = { body: values };
  const isMedia = template.headerFormat === 'IMAGE' || template.headerFormat === 'VIDEO';
  // LOCAL templates (WhatsApp Light) already carry their own media.
  if (isMedia && template.category !== 'LOCAL') {
    if (!/^https:\/\//i.test(mediaUrl?.trim() ?? '')) {
      throw new PerpetuusInputError(
        `Template "${template.name}" has an ${template.headerFormat} header. Provide a public https:// media URL.`,
      );
    }
    processed.header = {
      media_type: template.headerFormat?.toLowerCase(),
      media_url: mediaUrl?.trim(),
    };
  }
  return {
    content: template.body.replace(/{{\s*([^{}]+?)\s*}}/g, (match, key) => values[key] ?? match),
    template_params: {
      name: template.name,
      category: template.category,
      language: template.language,
      processed_params: processed,
    },
  };
}

// ─── Sending ─────────────────────────────────────────────────────────────────

/** The latest conversation of the contact in the channel, so messages stay in one thread. */
async function latestConversationId(client, contactId, channelId) {
  const ids = (await contactConversations(client, contactId))
    .filter((raw) => Number(raw.inbox_id) === channelId)
    .map((raw) => ({ id: Number(raw.id), activity: num(raw.last_activity_at) ?? 0 }))
    .filter((entry) => Number.isInteger(entry.id) && entry.id > 0)
    .sort((a, b) => b.activity - a.activity || b.id - a.id);
  return ids.length ? String(ids[0].id) : null;
}

async function send(client, target, message) {
  let conversationId = String(target.conversationId ?? '').trim();
  if (!conversationId) {
    const contactId = requireId(target.contactId, 'Choose a contact or provide a conversation ID.');
    const inboxId = channelNumber(target.channelId);
    const existing = await latestConversationId(client, contactId, inboxId);
    if (!existing) {
      // POST /chat/conversations/start creates the conversation with its first message.
      const started = await client.request('POST', '/chat/conversations/start', {
        body: {
          contactDocumentId: contactId,
          inboxId,
          message: message.template_params ? message : message.content,
        },
      });
      const conversation = isObject(started?.conversation) ? started.conversation : {};
      return {
        conversationId: str(conversation.id) ?? '',
        messageId: null,
        content: message.content,
        status: null,
        conversationStarted: true,
        cardId: str(started?.cardDocumentId),
      };
    }
    conversationId = existing;
  }
  const sent = toMessage(
    unwrapOne(
      await client.request('POST', `${conversationPath(conversationId)}/messages`, {
        body: message,
      }),
    ) ?? {},
    conversationId,
  );
  return {
    conversationId,
    messageId: sent.id || null,
    content: message.content,
    status: sent.status,
    conversationStarted: false,
    cardId: null,
  };
}

/** Free text. On official WhatsApp it is only delivered within 24 hours of the last reply. */
async function sendText(client, input) {
  const content = String(input.text ?? '').trim();
  if (!content) throw new PerpetuusInputError('The message text is required.');
  return await send(client, input, { content });
}

async function sendTemplate(client, input) {
  const wanted = requireId(input.template, 'Choose the template.');
  let channelId = input.channelId;
  if (input.conversationId) {
    channelId = (await getConversation(client, input.conversationId)).channelId ?? channelId;
  }
  const templates = await listTemplates(client, channelId ?? '');
  const matches = templates.filter((entry) => entry.key === wanted || entry.name === wanted);
  if (!matches.length) {
    throw new PerpetuusInputError(`Template "${wanted}" is not approved in this channel.`);
  }
  if (matches.length > 1) {
    throw new PerpetuusInputError(
      `Template "${wanted}" exists in several languages. Use one of: ${matches.map((entry) => entry.key).join(', ')}.`,
    );
  }
  const message = buildTemplateMessage(matches[0], input.variables, input.mediaUrl);
  return await send(client, { ...input, channelId }, { ...message });
}

/** A private note: only the team sees it, nothing is sent to the contact. */
async function addConversationNote(client, input) {
  const path = conversationPath(input.conversationId);
  const content = String(input.note ?? '').trim();
  if (!content) throw new PerpetuusInputError('The note is required.');
  const response = await client.request('POST', `${path}/messages`, {
    body: { content, private: true },
  });
  return toMessage(unwrapOne(response) ?? {}, String(input.conversationId).trim());
}

// ─── Files ───────────────────────────────────────────────────────────────────

function attachmentsPath(conversationId) {
  return `${conversationPath(conversationId)}/messages/attachments`;
}

/** multipart/form-data body, built by hand because the package has no dependencies. */
function buildAttachmentBody(file, caption, boundary) {
  // Quotes and line breaks in a file name would let it change the headers of the part.
  const fileName = file.fileName.replace(/[\r\n"\\]/g, '_') || 'file';
  const mimeType = /^[\w.+-]+\/[\w.+-]+$/.test(file.mimeType)
    ? file.mimeType
    : 'application/octet-stream';
  const parts = [];
  if (caption?.trim()) {
    parts.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="content"\r\n\r\n${caption.trim()}\r\n`,
      ),
    );
  }
  parts.push(
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="attachments"; filename="${fileName}"\r\nContent-Type: ${mimeType}\r\n\r\n`,
    ),
    file.data,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  );
  return { body: Buffer.concat(parts), contentType: `multipart/form-data; boundary=${boundary}` };
}

module.exports = {
  toMessage,
  toConversation,
  getConversation,
  findConversations,
  CONVERSATION_STATUSES,
  updateConversationStatus,
  listMessages,
  listChannels,
  toMessageTemplate,
  listTemplates,
  templateValues,
  buildTemplateMessage,
  sendText,
  sendTemplate,
  addConversationNote,
  attachmentsPath,
  buildAttachmentBody,
};
