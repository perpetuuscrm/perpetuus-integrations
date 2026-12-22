'use strict';

/** Files in and out of Perpetuus: Send File and the PDF of a quote. */
const { randomBytes } = require('node:crypto');

const { attachmentsPath, buildAttachmentBody, toMessage } = require('./conversations');
const { PerpetuusInputError, toPerpetuusError } = require('./errors');
const { isObject } = require('./mappers');
const { quotePdfPath } = require('./quotes');

/** Limit of the API. */
const MAX_FILE_BYTES = 50 * 1024 * 1024;

function fileNameOf(url, disposition) {
  const named = /filename\*?=(?:UTF-8'')?"?([^";]+)/i.exec(disposition ?? '')?.[1];
  const last = named ?? new URL(url).pathname.split('/').pop();
  try {
    return decodeURIComponent(last || 'file');
  } catch {
    return last || 'file';
  }
}

async function sendFile(client, input) {
  const { z } = client;
  const path = attachmentsPath(input.conversationId);
  const url = String(input.file ?? '').trim();
  if (!/^https:\/\//i.test(url)) {
    throw new PerpetuusInputError('Provide the file, or an https:// address of it.');
  }
  // An absolute URL gets no API key (lib/middleware.js).
  const download = await z.request({ url, raw: true, skipThrowForStatus: true });
  if (download.status >= 400) {
    throw new PerpetuusInputError(`Could not download the file (HTTP ${download.status}).`);
  }
  const data = await download.buffer();
  if (data.length > MAX_FILE_BYTES) throw new PerpetuusInputError('The file can have up to 50 MB.');
  const { body, contentType } = buildAttachmentBody(
    {
      data,
      fileName: input.fileName ?? fileNameOf(url, download.headers.get('content-disposition')),
      mimeType: String(download.headers.get('content-type') ?? '').split(';')[0].trim(),
    },
    input.caption,
    `----perpetuus${randomBytes(12).toString('hex')}`,
  );
  const response = await z.request({
    method: 'POST',
    url: path,
    body,
    headers: { 'Content-Type': contentType },
    skipThrowForStatus: true,
  });
  if (response.status >= 400) {
    throw toPerpetuusError(z, response.status, response.data, response.headers);
  }
  return toMessage(isObject(response.data) ? response.data : {}, String(input.conversationId).trim());
}

/** Hydrator: runs only when a later step uses the PDF. */
async function quotePdf(z, bundle) {
  const { quoteId } = bundle.inputData;
  const response = z.request({
    url: quotePdfPath(quoteId),
    raw: true,
    headers: { Accept: 'application/pdf' },
  });
  return z.stashFile(response, undefined, `quote-${quoteId}.pdf`, 'application/pdf');
}

const withPdf = (z, quote) => ({
  ...quote,
  pdf: z.dehydrateFile(quotePdf, { quoteId: quote.id }),
});

module.exports = { hydrators: { quotePdf }, sendFile, withPdf };
