'use strict';

/** Quote and product operations of docs/v1-contract.md §11. */
const { paginateByOffset, requireId } = require('./crm');
const { compact, isObject, num, relationId, relationList, str, unwrapOne } = require('./mappers');
const { getCard, paginate } = require('./operations');
const { PerpetuusInputError } = require('./errors');

const enc = encodeURIComponent;

// ─── Products ────────────────────────────────────────────────────────────────

function toProduct(raw) {
  return {
    id: String(raw.documentId ?? ''),
    name: str(raw.name),
    sku: str(raw.sku),
    description: str(raw.description) ?? str(raw.shortDescription),
    type: str(raw.productType),
    billingType: str(raw.billingType),
    price: num(raw.price),
    salePrice: num(raw.salePrice),
    currency: str(raw.currency),
    active: raw.active !== false,
    categoryNames: relationList(raw.categories)
      .map((category) => str(category.name))
      .filter((name) => Boolean(name)),
  };
}

/** GET /products: the text matches the name and the SKU. */
async function findProducts(client, input) {
  const filters = {};
  if (input.query?.trim()) filters.name = input.query.trim();
  if (input.type) filters.productType = input.type;
  if (input.onlyActive) filters.active = true;
  const items = await paginate(client, '/products', { filters, sort: 'name:asc' }, input.limit);
  return items.map(toProduct);
}

/** POST /products */
async function createProduct(client, input) {
  const name = String(input.name ?? '').trim();
  const sku = String(input.sku ?? '').trim();
  if (!name || !sku) throw new PerpetuusInputError('The product name and SKU are required.');
  if (!Number.isFinite(input.price) || input.price < 0) {
    throw new PerpetuusInputError('The product price must be zero or more.');
  }
  const data = compact({
    name,
    sku,
    price: input.price,
    salePrice: input.salePrice,
    productType: input.type,
    billingType: input.billingType,
    description: input.description,
  });
  return toProduct(unwrapOne(await client.request('POST', '/products', { body: { data } })) ?? {});
}

// ─── Quotes ──────────────────────────────────────────────────────────────────

function toQuote(raw) {
  return {
    id: String(raw.documentId ?? ''),
    number: str(raw.number),
    status: str(raw.quoteStatus),
    items: relationList(raw.items).map((item) => ({
      productId: relationId(item.product),
      name: str(item.name),
      sku: str(item.sku),
      quantity: num(item.quantity),
      periods: num(item.periods),
      unitPrice: num(item.unitPrice),
      discountPercent: num(item.discountPercent),
      total: num(item.total),
      notes: str(item.notes),
    })),
    subtotal: num(raw.subtotal),
    discountType: str(raw.discountType),
    discountValue: num(raw.discountValue),
    discountTotal: num(raw.discountTotal),
    total: num(raw.total),
    currency: str(raw.currency),
    validUntil: str(raw.validUntil),
    notes: str(raw.notes),
    cardId: relationId(raw.card),
    cardTitle: isObject(raw.card) ? str(raw.card.title) : null,
    contactId: relationId(raw.contact),
    contactName: isObject(raw.contact) ? str(raw.contact.name) : null,
    createdAt: str(raw.createdAt),
    updatedAt: str(raw.updatedAt),
  };
}

/** GET /quotes/{id} */
async function getQuote(client, quoteId) {
  const id = requireId(quoteId, 'Provide the quote ID.');
  return toQuote(unwrapOne(await client.request('GET', `/quotes/${enc(id)}`)) ?? {});
}

/** GET /quotes, newest first. */
async function findQuotes(client, input) {
  const items = await paginateByOffset(
    client,
    '/quotes',
    {
      // This route takes plain values, not Strapi operators.
      filters: { card: input.cardId, contact: input.contactId, quoteStatus: input.status },
      sort: 'createdAt:desc',
    },
    input.limit,
  );
  return items.map(toQuote);
}

/** Fills the name, SKU and price of an item from its product when they were left empty. */
async function resolveQuoteItem(client, item, position) {
  const productId = item.productId?.trim();
  let { name, unitPrice } = item;
  let sku = null;
  if (productId) {
    const product = toProduct(
      unwrapOne(await client.request('GET', `/products/${enc(productId)}`)) ?? {},
    );
    name = name?.trim() || (product.name ?? undefined);
    // A sale price of 0 means there is no sale, as in the Perpetuus app.
    unitPrice = unitPrice ?? (product.salePrice || product.price) ?? undefined;
    sku = product.sku;
  }
  if (!name?.trim())
    throw new PerpetuusInputError(`Item ${position}: provide a name or a product.`);
  if (unitPrice === undefined || !Number.isFinite(unitPrice)) {
    throw new PerpetuusInputError(
      `Item ${position}: provide a unit price or a product with a price.`,
    );
  }
  return compact({
    product: productId,
    name: name.trim(),
    sku,
    quantity: item.quantity ?? 1,
    periods: item.periods ?? 1,
    unitPrice,
    discountPercent: item.discountPercent,
    notes: item.notes,
  });
}

/** POST /quotes, then GET. The number and the totals are calculated by Perpetuus. */
async function createQuote(client, input) {
  if (!input.items?.length) throw new PerpetuusInputError('Add at least one item to the quote.');
  const items = [];
  for (const [index, item] of input.items.entries()) {
    items.push(await resolveQuoteItem(client, item, index + 1));
  }
  let contactId = input.contactId;
  if (!contactId && input.boardId && input.cardId) {
    contactId = (await getCard(client, input.boardId, input.cardId)).contactId ?? undefined;
  }
  const response = await client.request('POST', '/quotes', {
    body: compact({
      items,
      card: input.cardId,
      contact: contactId,
      discountType: input.discountValue ? (input.discountType ?? 'fixed') : undefined,
      discountValue: input.discountValue,
      validUntil: input.validUntil,
      notes: input.notes,
      pdfTemplate: input.pdfTemplateId,
      updateCardValue: input.cardId ? input.updateCardValue : undefined,
    }),
  });
  const created = toQuote(unwrapOne(response) ?? {});
  if (!created.id) throw new PerpetuusInputError('Perpetuus did not return the created quote.');
  return await getQuote(client, created.id);
}

/** POST /quotes/{id}/activate: the other active quotes of the card go back to draft. */
async function activateQuote(client, quoteId) {
  const id = requireId(quoteId, 'Provide the quote ID.');
  await client.request('POST', `/quotes/${enc(id)}/activate`);
  return await getQuote(client, id);
}

/** Path of the PDF, read as binary by each platform. */
function quotePdfPath(quoteId) {
  return `/quotes/${enc(requireId(quoteId, 'Provide the quote ID.'))}/pdf`;
}

module.exports = {
  toProduct,
  findProducts,
  createProduct,
  toQuote,
  getQuote,
  findQuotes,
  createQuote,
  activateQuote,
  quotePdfPath,
};
