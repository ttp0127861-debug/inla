'use strict';

const { validatePayload } = require('./validate');
const { loadTemplateWithDigests, dirSource, TemplateNotFoundError } = require('./templates');
const { expandTemplate, TemplateError } = require('./engine');
const { createStorage, defaultGetLambdaClient, getConfig } = require('./storage');
const { renderPdf } = require('./render');
const { printHash, printObjectKey } = require('./hash');

function logError(msg, ctx, reason) {
  try {
    console.error(JSON.stringify({ msg, requestId: ctx.requestId, templateName: ctx.templateName, reason }));
  } catch {
    // logging must never throw
  }
}

function logInfo(msg, ctx, extra) {
  try {
    console.log(JSON.stringify({ msg, requestId: ctx.requestId, templateName: ctx.templateName, ...extra }));
  } catch {
    // logging must never throw
  }
}

function reasonOf(e) {
  return e && e.message ? String(e.message).slice(0, 300) : String(e).slice(0, 300);
}

/** Failure result for the caller (quotation): a stable `error` code, the detail only goes to the log. */
function failure(ctx, error, msg, reason) {
  logError(msg, ctx, reason);
  return { ok: false, error };
}

/**
 * Handler factory (deps injectable for tests): { getStorage, render, templateSource }.
 * Invoked synchronously by quotation. The key is `quotations/{code}/print/{hash}.pdf`, where the hash covers the
 * template name, the digests of the template and logo (they ship in the zip) and the data (not `printedAt`). If that key already exists the file is not
 * generated again. Template and logo are read from the zip; all S3 access (file exists / write) goes through the
 * s3 Lambda (this Lambda has no S3 permissions).
 * Never throws: returns `{ ok: true, objectKey, existed }` or `{ ok: false, error }`.
 */
function createHandler(deps = {}) {
  const getStorage =
    deps.getStorage || (() => createStorage({ client: defaultGetLambdaClient(), functionName: getConfig().functionName }));
  const render = deps.render || renderPdf;
  const templateSource = deps.templateSource || dirSource();

  return async function handler(event) {
    const ctx = {
      requestId: event && typeof event.requestId === 'string' ? event.requestId : undefined,
      templateName: event && typeof event.templateName === 'string' ? event.templateName.slice(0, 100) : undefined,
    };
    const started = Date.now();
    try {
      const v = validatePayload(event);
      if (!v.ok) return failure(ctx, 'INVALID_PAYLOAD', 'invalid payload', v.reason);
      const { templateName, quotationCode, data } = v.value;

      let storage;
      try {
        storage = getStorage();
      } catch (e) {
        return failure(ctx, 'INTERNAL', 'storage not configured', reasonOf(e));
      }

      let loaded;
      try {
        loaded = loadTemplateWithDigests({ source: templateSource, templateName });
      } catch (e) {
        if (e instanceof TemplateNotFoundError) return failure(ctx, 'TEMPLATE_NOT_FOUND', 'template not found', reasonOf(e));
        if (e instanceof TemplateError) return failure(ctx, 'TEMPLATE_INVALID', 'template load failed', reasonOf(e));
        return failure(ctx, 'INTERNAL', 'template read failed', reasonOf(e));
      }

      const objectKey = printObjectKey(quotationCode, printHash({ templateName, digests: loaded.digests, data }));

      try {
        if (await storage.exists(objectKey)) {
          logInfo('file already exists, not generated again', ctx, { objectKey, ms: Date.now() - started });
          return { ok: true, objectKey, existed: true };
        }
      } catch (e) {
        return failure(ctx, 'STORAGE_FAILED', 'existence check failed', reasonOf(e));
      }

      let docDef;
      try {
        docDef = expandTemplate(loaded.template, data);
      } catch (e) {
        return failure(ctx, 'TEMPLATE_INVALID', 'template expand failed', reasonOf(e));
      }

      let pdf;
      try {
        pdf = await render(docDef);
      } catch (e) {
        return failure(ctx, 'RENDER_FAILED', 'render failed', reasonOf(e));
      }

      try {
        await storage.putPdf(objectKey, pdf);
      } catch (e) {
        return failure(ctx, 'STORAGE_FAILED', 'put failed', reasonOf(e));
      }
      logInfo('file generated', ctx, { objectKey, bytes: pdf.length, ms: Date.now() - started });
      return { ok: true, objectKey, existed: false };
    } catch (e) {
      return failure(ctx, 'INTERNAL', 'unexpected error', reasonOf(e));
    }
  };
}

exports.createHandler = createHandler;
exports.handler = createHandler();
