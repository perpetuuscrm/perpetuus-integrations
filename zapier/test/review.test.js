'use strict';

const { deleteCard, deleteContact, updateContact } = require('../lib/crm');
const { buildTemplateMessage, toMessageTemplate } = require('../lib/conversations');
const { createQuote } = require('../lib/quotes');
const { paginate } = require('../lib/operations');

function client(answer) {
  const calls = [];
  return { calls, request: async (method, path, options = {}) => { calls.push({ method, path, ...options }); return answer(method, path, options); } };
}

it('Update Contact never sends a blank custom field', async () => {
  const c = client(() => ({ documentId: 'ct1' }));
  await updateContact(c, { contactId: 'ct1', name: 'Ana', customFields: { origem: '', score: 0, vip: null } });
  expect(c.calls[0].body.data).toEqual({ name: 'Ana', customFields: { score: 0 } });
});

it('a quote item ignores a sale price of 0', async () => {
  const c = client((method, path) => (path.startsWith('/products') ? { documentId: 'p1', name: 'Plan', price: 100, salePrice: 0 } : { documentId: 'q1' }));
  await createQuote(c, { items: [{ productId: 'p1' }] });
  const post = c.calls.find((call) => call.method === 'POST');
  expect((post.body.data ?? post.body).items[0].unitPrice).toBe(100);
});

it('pagination returns every record once when the limit is not a multiple of 100', async () => {
  const all = Array.from({ length: 300 }, (_, i) => ({ documentId: String(i) }));
  const c = client((method, path, { query }) => {
    const { page, pageSize } = query.pagination;
    return { data: all.slice((page - 1) * pageSize, page * pageSize), meta: { pagination: { page, pageSize, pageCount: Math.ceil(300 / pageSize) } } };
  });
  expect((await paginate(c, '/contacts', {}, 150)).map((r) => r.documentId)).toEqual(all.slice(0, 150).map((r) => r.documentId));
});

it.each([
  [[{ type: 'HEADER', format: 'DOCUMENT' }], /document header/],
  [[{ type: 'HEADER', format: 'TEXT', text: 'Hi {{1}}' }], /variable in the header/],
  [[{ type: 'BUTTONS', buttons: [{ type: 'URL', url: 'https://x.com/{{1}}' }] }], /variable in a button/],
])('refuses a template it cannot fill: %j', (parts, message) => {
  const template = toMessageTemplate({ name: 't', language: 'pt_BR', category: 'UTILITY', components: [{ type: 'BODY', text: 'Olá' }, ...parts] });
  expect(() => buildTemplateMessage(template, {})).toThrow(message);
});

it('still sends templates with fixed header and buttons', () => {
  const template = toMessageTemplate({
    name: 't', language: 'pt_BR', category: 'UTILITY',
    components: [{ type: 'HEADER', format: 'TEXT', text: 'Oi' }, { type: 'BODY', text: 'Olá {{1}}' }, { type: 'BUTTONS', buttons: [{ type: 'URL', url: 'https://x.com' }] }],
  });
  expect(buildTemplateMessage(template, ['Ana']).content).toBe('Olá Ana');
});

it('deletes one record by ID, and never calls the API without one', async () => {
  const c = client(() => ({}));
  expect(await deleteCard(c, 'b1', 'k1')).toEqual({ id: 'k1', deleted: true });
  expect(await deleteContact(c, 'ct1')).toEqual({ id: 'ct1', deleted: true });
  expect(c.calls.map((call) => [call.method, call.path])).toEqual([['DELETE', '/boards/b1/cards/k1'], ['DELETE', '/contacts/ct1']]);
  await expect(deleteCard(c, 'b1', undefined)).rejects.toThrow('Choose the card');
  await expect(deleteContact(c, ' ')).rejects.toThrow('Choose the contact');
  expect(c.calls).toHaveLength(2);
});
