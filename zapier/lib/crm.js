'use strict';

/**
 * Contact, card, task, board and segment operations of docs/v1-contract.md §11.
 * Ported from nodes/Perpetuus/shared/crm.ts of the n8n-nodes-perpetuus repository.
 */
const { MAX_PAGE_SIZE } = require('./constants');
const {
  compact,
  contactTypeToApi,
  isObject,
  relationId,
  relationList,
  str,
  toContact,
  toTask,
  unwrapList,
  unwrapOne,
} = require('./mappers');
const { cardFieldDefinitions, filledFields, getBoardStructure, getCard, paginate } = require('./operations');
const { PerpetuusInputError } = require('./errors');

const enc = encodeURIComponent;

/** Trims an ID and fails with a clear message instead of calling a broken URL. */
function requireId(value, message) {
  const id = String(value ?? '').trim();
  if (!id) throw new PerpetuusInputError(message);
  return id;
}

function requireChanges(data) {
  if (!Object.keys(data).length) {
    throw new PerpetuusInputError('Set at least one field to update.');
  }
}

/** Name of the user behind a membership (`{ user: { username, email } }`) or a plain user. */
function person(value) {
  const member = isObject(value) ? value : {};
  const user = isObject(member.user) ? member.user : member;
  return { name: str(user.name) ?? str(user.username), email: str(user.email) };
}

/**
 * Reads routes that page with `limit`/`offset` and answer a plain array (tasks, quotes).
 * `limit` undefined reads everything.
 */
async function paginateByOffset(client, path, query, limit) {
  const out = [];
  for (;;) {
    const size = limit === undefined ? MAX_PAGE_SIZE : Math.min(MAX_PAGE_SIZE, limit - out.length);
    if (size <= 0) break;
    const items = unwrapList(
      await client.request('GET', path, { query: { ...query, limit: size, offset: out.length } }),
    );
    out.push(...items);
    if (items.length < size) break;
  }
  return limit === undefined ? out : out.slice(0, limit);
}

// ─── Contacts ────────────────────────────────────────────────────────────────

/** GET /contacts/{id} */
async function getContact(client, contactId) {
  const id = requireId(contactId, 'Choose the contact.');
  return toContact(unwrapOne(await client.request('GET', `/contacts/${enc(id)}`)) ?? {});
}

/** PUT /contacts/{id}: only the fields that were filled in are sent. */
async function updateContact(client, input) {
  const id = requireId(input.contactId, 'Choose the contact to update.');
  const customFields = filledFields(input.customFields);
  const data = compact({
    name: input.name?.trim(),
    email: input.email?.trim(),
    phone: input.phone?.trim(),
    contact_type: contactTypeToApi(input.contactType),
    cpf: input.cpf,
    cnpj: input.cnpj,
    address: input.address,
    city: input.city,
    state: input.state,
    country: input.country,
    postal_code: input.postalCode,
    owner: input.ownerId,
    customFields,
  });
  requireChanges(data);
  await client.request('PUT', `/contacts/${enc(id)}`, { body: { data } });
  return await getContact(client, id);
}

/** DELETE /contacts/{id}: permanent. Perpetuus refuses a contact that still has cards. */
async function deleteContact(client, contactId) {
  const id = requireId(contactId, 'Choose the contact to delete.');
  await client.request('DELETE', `/contacts/${enc(id)}`);
  return { id, deleted: true };
}

/** DELETE /boards/{boardId}/cards/{cardId}: permanent. */
async function deleteCard(client, boardId, cardId) {
  const board = requireId(boardId, 'Choose the board of the card.');
  const id = requireId(cardId, 'Choose the card to delete.');
  await client.request('DELETE', `/boards/${enc(board)}/cards/${enc(id)}`);
  return { id, deleted: true };
}

function toContactActivity(raw, fallbackContactId) {
  const actor = person(raw.actor);
  return {
    id: String(raw.documentId ?? ''),
    contactId: relationId(raw.contact) ?? fallbackContactId ?? null,
    type: str(raw.activityType),
    description: str(raw.description),
    actorName: actor.name,
    actorEmail: actor.email,
    performedAt: str(raw.performedAt),
  };
}

/** The API cuts longer notes, so the connector rejects them instead of losing text. */
const MAX_NOTE_LENGTH = 5000;

/** POST /contact-activities/note */
async function addContactNote(client, input) {
  const contactId = requireId(input.contactId, 'Choose the contact.');
  const note = String(input.note ?? '').trim();
  if (!note) throw new PerpetuusInputError('The note is required.');
  if (note.length > MAX_NOTE_LENGTH) {
    throw new PerpetuusInputError(`The note can have up to ${MAX_NOTE_LENGTH} characters.`);
  }
  const response = await client.request('POST', '/contact-activities/note', {
    body: { contactId, note },
  });
  return toContactActivity(unwrapOne(response) ?? {}, contactId);
}

/** GET /contact-activities?contactId=, newest first (the route has no pagination). */
async function listContactActivities(client, input) {
  const contactId = requireId(input.contactId, 'Choose the contact.');
  const response = await client.request('GET', '/contact-activities', { query: { contactId } });
  return unwrapList(response)
    .slice(0, input.limit)
    .map((raw) => toContactActivity(raw, contactId));
}

/** GET /contacts/{id}/linked-cards, across every board. `boardId` is null without access. */
async function listContactCards(client, input) {
  const contactId = requireId(input.contactId, 'Choose the contact.');
  const response = await client.request('GET', `/contacts/${enc(contactId)}/linked-cards`);
  return unwrapList(response)
    .slice(0, input.limit)
    .map((raw) => ({
      id: String(raw.documentId ?? ''),
      title: str(raw.title),
      boardId: relationId(raw.board),
      boardName: isObject(raw.board) ? str(raw.board.name) : null,
      phaseName: isObject(raw.currentPhase) ? str(raw.currentPhase.name) : null,
      hasFullAccess: raw.hasFullAccess === true,
      updatedAt: str(raw.updatedAt),
    }));
}

// ─── Cards ───────────────────────────────────────────────────────────────────

/** PUT /boards/{boardId}/cards/{cardId} with only what changed, then GET. */
async function updateCard(client, input) {
  const boardId = requireId(input.boardId, 'Choose the board of the card.');
  const cardId = requireId(input.cardId, 'Choose the card to update.');
  const fields = compact(input.fields ?? {});
  const data = compact({
    title: input.title?.trim(),
    contact: input.contactId,
    value: input.value,
    dueDate: input.dueDate,
    description: input.description,
    assignees: input.assigneeIds,
  });
  if (Object.keys(fields).length) data.fields = fields;
  for (const key of input.clear ?? []) data[key] = key === 'assignees' ? [] : null;
  requireChanges(data);
  await client.request('PUT', `/boards/${enc(boardId)}/cards/${enc(cardId)}`, { body: { data } });
  return await getCard(client, boardId, cardId);
}

/** The API replaces `tags` on PUT, so: GET the current tags, drop the chosen ones, PUT, GET. */
async function removeCardTags(client, input) {
  const boardId = requireId(input.boardId, 'Choose the board of the card.');
  const cardId = requireId(input.cardId, 'Choose the card.');
  const unwanted = (input.tagIds ?? []).map((id) => String(id).trim()).filter(Boolean);
  if (!unwanted.length) throw new PerpetuusInputError('Choose at least one tag to remove.');
  const path = `/boards/${enc(boardId)}/cards/${enc(cardId)}`;
  const current = unwrapOne(await client.request('GET', path, { query: { populate: ['tags'] } }));
  const existing = relationList(current?.tags);
  const kept = existing.filter(
    (tag) => !unwanted.includes(String(tag.documentId)) && !unwanted.includes(String(tag.slug)),
  );
  if (kept.length !== existing.length) {
    await client.request('PUT', path, {
      body: { data: { tags: kept.map((tag) => String(tag.documentId)) } },
    });
  }
  return await getCard(client, boardId, cardId);
}

function toComment(raw, fallbackCardId) {
  const author = person(raw.author);
  return {
    id: String(raw.documentId ?? ''),
    cardId: relationId(raw.card) ?? fallbackCardId ?? null,
    content: str(raw.content),
    type: str(raw.type),
    authorName: author.name,
    authorEmail: author.email,
    createdAt: str(raw.createdAt),
  };
}

/** POST /comments */
async function addCardComment(client, input) {
  const cardId = requireId(input.cardId, 'Choose the card to comment on.');
  const content = String(input.content ?? '').trim();
  if (!content) throw new PerpetuusInputError('The comment is required.');
  const response = await client.request('POST', '/comments', {
    body: { data: { card: cardId, content, contentFormat: 'plain' } },
  });
  return toComment(unwrapOne(response) ?? {}, cardId);
}

/** GET /comments of one card, newest first. System entries (card history) are optional. */
async function listCardComments(client, input) {
  const cardId = requireId(input.cardId, 'Choose the card.');
  const out = [];
  for (;;) {
    const size =
      input.limit === undefined ? MAX_PAGE_SIZE : Math.min(MAX_PAGE_SIZE, input.limit - out.length);
    if (size <= 0) break;
    const items = unwrapList(
      await client.request('GET', '/comments', {
        query: {
          filters: {
            card: { documentId: cardId },
            ...(input.includeSystem ? {} : { type: 'user' }),
          },
          sort: 'createdAt:desc',
          limit: size,
          start: out.length,
        },
      }),
    );
    out.push(...items);
    if (items.length < size) break;
  }
  return out.map((raw) => toComment(raw, cardId));
}

// ─── Tasks ───────────────────────────────────────────────────────────────────

/** GET /tasks/{id} */
async function getTask(client, taskId) {
  const id = requireId(taskId, 'Provide the task ID.');
  return toTask(unwrapOne(await client.request('GET', `/tasks/${enc(id)}`)) ?? {});
}

/** GET /tasks, earliest due date first. */
async function findTasks(client, input) {
  const filters = {};
  // The route compares this value with the boards the user can open: no $eq here.
  if (input.boardId) filters.board = { documentId: input.boardId };
  if (input.cardId) filters.card = { documentId: { $eq: input.cardId } };
  if (input.assigneeId) filters.assignees = { documentId: { $eq: input.assigneeId } };
  if (input.query?.trim()) filters.name = { $containsi: input.query.trim() };
  if (input.status?.trim()) filters.taskStatus = { $eq: input.status.trim() };
  if (input.priority) filters.priority = { $eq: input.priority };
  if (input.dueAfter || input.dueBefore) {
    filters.dueDate = { $gte: input.dueAfter, $lte: input.dueBefore };
  }
  if (input.onlyOpen) filters.completedAt = { $null: true };
  const items = await paginateByOffset(
    client,
    '/tasks',
    { filters, sort: ['dueDate:asc', 'id:asc'] },
    input.limit,
  );
  return items.map((raw) => toTask(raw));
}

/** PUT /tasks/{id}: only the fields that were filled in are sent. */
async function updateTask(client, input) {
  const id = requireId(input.taskId, 'Provide the task ID.');
  const data = compact({
    name: input.name?.trim(),
    description: input.description,
    dueDate: input.dueDate,
    type: input.type,
    priority: input.priority,
    taskStatus: input.status?.trim(),
    assignees: input.assigneeIds,
  });
  requireChanges(data);
  const response = await client.request('PUT', `/tasks/${enc(id)}`, { body: { data } });
  return toTask(unwrapOne(response) ?? {});
}

/** Same list the API uses to stamp `completedAt` (task-status.ts in the backend). */
const COMPLETED_STATUSES = [
  'complete',
  'completed',
  'concluido',
  'concluida',
  'finalizado',
  'finalizada',
  'encerrado',
  'encerrada',
  'done',
  'feito',
  'feita',
];

function isCompletedStatus(status) {
  const normalized = String(status ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
  return COMPLETED_STATUSES.includes(normalized);
}

/** GET /boards/{id}: task statuses are free text configured per board. */
async function listTaskStatuses(client, boardId) {
  const board = unwrapOne(await client.request('GET', `/boards/${enc(boardId)}`)) ?? {};
  return Array.isArray(board.taskStatuses)
    ? board.taskStatuses.map((status) => String(status))
    : [];
}

/**
 * PUT /tasks/{id} with a completed status. With a board, uses the name that board gives to
 * it (for example "Concluído"); otherwise the default `completed`.
 */
async function completeTask(client, input) {
  const taskId = requireId(input.taskId, 'Provide the task ID.');
  let status = 'completed';
  if (input.boardId) {
    const statuses = await listTaskStatuses(client, input.boardId);
    status = statuses.find(isCompletedStatus) ?? status;
  }
  return await updateTask(client, { taskId, status });
}

// ─── Boards ──────────────────────────────────────────────────────────────────

/** GET /boards, by name. */
async function findBoards(client, input) {
  const query = { sort: 'name:asc' };
  if (input.query?.trim()) query.filters = { name: { $containsi: input.query.trim() } };
  const items = await paginate(client, '/boards', query, input.limit);
  return items.map((raw) => ({
    id: String(raw.documentId ?? ''),
    name: str(raw.name),
    description: str(raw.description),
    createdAt: str(raw.createdAt),
    updatedAt: str(raw.updatedAt),
  }));
}

/** GET /boards/{id}/structure: phases, custom fields and tags of a board in one object. */
async function describeBoard(client, boardId) {
  const id = requireId(boardId, 'Choose the board.');
  const structure = await getBoardStructure(client, id);
  return {
    id,
    phases: structure.phases.map((phase) => ({
      id: phase.id,
      name: phase.name,
      order: phase.order,
      isForm: phase.order === 0,
    })),
    fields: cardFieldDefinitions(structure).map((field) => ({
      slug: field.slug,
      label: field.label,
      type: field.type,
      phaseName: field.phaseName,
      requiredOnCreate: field.requiredOnCreate,
      options: field.options.map((option) => option.value),
    })),
    tags: structure.tags.map((tag) => ({ id: tag.value, name: tag.name })),
  };
}

/** GET /boards/{boardId}/report: funnel numbers. The API defaults to the last 15 days. */
async function getBoardReport(client, input) {
  const id = requireId(input.boardId, 'Choose the board.');
  const response = await client.request('GET', `/boards/${enc(id)}/report`, {
    query: { from: input.from, to: input.to },
  });
  return unwrapOne(response) ?? {};
}

/** POST /boards/{boardId}/tags */
async function createTag(client, input) {
  const id = requireId(input.boardId, 'Choose the board.');
  const name = String(input.name ?? '').trim();
  if (!name) throw new PerpetuusInputError('The tag name is required.');
  const raw =
    unwrapOne(
      await client.request('POST', `/boards/${enc(id)}/tags`, {
        body: { data: compact({ name, color: input.color }) },
      }),
    ) ?? {};
  return {
    id: String(raw.documentId ?? ''),
    name: str(raw.name),
    slug: str(raw.slug),
    color: str(raw.color),
    boardId: id,
  };
}

// ─── Segments ────────────────────────────────────────────────────────────────

/** GET /segments, by name. */
async function listSegments(client, search) {
  const items = await paginate(
    client,
    '/segments',
    { search: search?.trim(), sort: 'name:asc' },
    200,
  );
  return items
    .map((raw) => ({
      name: String(raw.name ?? raw.documentId),
      value: String(raw.documentId ?? ''),
    }))
    .filter((option) => option.value);
}

/** POST /segments/{id}/resolve (a read: the filters live in the saved segment). */
async function getSegmentContacts(client, input) {
  const id = requireId(input.segmentId, 'Choose the segment.');
  const out = [];
  // The page size stays fixed: changing it between pages would skip or repeat contacts.
  const pageSize = Math.min(MAX_PAGE_SIZE, input.limit ?? MAX_PAGE_SIZE);
  for (
    let page = 1;
    pageSize > 0 && (input.limit === undefined || out.length < input.limit);
    page++
  ) {
    const body = unwrapOne(
      await client.request('POST', `/segments/${enc(id)}/resolve`, { body: { page, pageSize } }),
    );
    const items = Array.isArray(body?.contacts) ? body.contacts.filter(isObject) : [];
    out.push(...items);
    if (items.length < pageSize) break;
  }
  return out.slice(0, input.limit).map(toContact);
}

// ─── Any other route ─────────────────────────────────────────────────────────

const API_REQUEST_METHODS = ['GET', 'POST', 'PUT', 'PATCH'];

/**
 * Calls any route of the public API. The path is always relative to the base URL of the
 * credential, so the API key never goes to another host.
 */
async function apiRequest(client, input) {
  const method = String(input.method ?? 'GET').toUpperCase();
  if (!API_REQUEST_METHODS.includes(method)) {
    throw new PerpetuusInputError(`Use one of these methods: ${API_REQUEST_METHODS.join(', ')}.`);
  }
  const path = String(input.path ?? '').trim();
  if (!path || /^[a-z][a-z0-9+.-]*:/i.test(path) || path.startsWith('//') || path.includes('\\')) {
    throw new PerpetuusInputError('Provide a path of the Perpetuus API, such as /boards.');
  }
  if (
    path
      .split(/[?#]/)[0]
      .split('/')
      .some((part) => /^(\.|%2e){1,2}$/i.test(part))
  ) {
    throw new PerpetuusInputError('The path cannot contain "." or ".." segments.');
  }
  if (/[?#]/.test(path)) {
    throw new PerpetuusInputError('Send query parameters in the query field, not in the path.');
  }
  const relative = path.replace(/^\/+/, '/').replace(/^\/?api\//, '/');
  return await client.request(method, relative.startsWith('/') ? relative : `/${relative}`, {
    query: input.query,
    body: method === 'GET' ? undefined : input.body,
  });
}

module.exports = {
  deleteCard,
  deleteContact,
  requireId,
  paginateByOffset,
  getContact,
  updateContact,
  toContactActivity,
  MAX_NOTE_LENGTH,
  addContactNote,
  listContactActivities,
  listContactCards,
  updateCard,
  removeCardTags,
  toComment,
  addCardComment,
  listCardComments,
  getTask,
  findTasks,
  updateTask,
  isCompletedStatus,
  listTaskStatuses,
  completeTask,
  findBoards,
  describeBoard,
  getBoardReport,
  createTag,
  listSegments,
  getSegmentContacts,
  API_REQUEST_METHODS,
  apiRequest,
};
