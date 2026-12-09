'use strict';

const { validatePayload, redactUrl } = require('./validate');
const { expandTemplate } = require('./engine');
const { loadTemplate, getConfig, defaultGetS3Client, TemplateNotFoundError } = require('./templates');
const { renderPdf } = require('./render');

function logError(msg, ctx, reason) {
  try {
    console.error(JSON.stringify({ msg, requestId: ctx.requestId, templateName: ctx.templateName, reason }));
  } catch {
    // logging must never throw
  }
}

function reasonOf(e) {
  return e && e.message ? String(e.message).slice(0, 300) : String(e).slice(0, 300);
}

/**
 * Handler factory (deps injectable for tests): { getS3Client, fetch, now, render }.
 * The handler never throws and returns nothing.
 */
function createHandler(deps = {}) {
  const getS3Client = deps.getS3Client || defaultGetS3Client;
  const doFetch = deps.fetch || ((...a) => fetch(...a));
  const now = deps.now || Date.now;
  const render = deps.render || renderPdf;

  return async function handler(event) {
    const ctx = {
      requestId: event && typeof event.requestId === 'string' ? event.requestId : undefined,
      templateName: event && typeof event.templateName === 'string' ? event.templateName.slice(0, 100) : undefined,
    };
    const started = Date.now();
    try {
      const v = validatePayload(event, now());
      if (!v.ok) return logError('invalid payload', ctx, v.reason);
      const { templateName, data, putUrl, contentType } = v.value;

      let docDef;
      try {
        const { bucket, prefix } = getConfig();
        const template = await loadTemplate({ client: getS3Client(), bucket, prefix, templateName });
        docDef = expandTemplate(template, data);
      } catch (e) {
        const msg = e instanceof TemplateNotFoundError ? 'template not found' : 'template load/expand failed';
        return logError(msg, ctx, reasonOf(e));
      }

      let pdf;
      try {
        pdf = await render(docDef);
      } catch (e) {
        return logError('render failed', ctx, reasonOf(e));
      }

      let res;
      try {
        res = await doFetch(putUrl, { method: 'PUT', headers: { 'Content-Type': contentType }, body: pdf });
      } catch (e) {
        return logError('put failed', ctx, `${redactUrl(putUrl)}: ${reasonOf(e)}`);
      }
      if (!res.ok) {
        let body = '';
        try {
          body = (await res.text()).slice(0, 300);
        } catch {
          // ignore
        }
        return logError('put rejected', ctx, `${redactUrl(putUrl)} status=${res.status} body=${body}`);
      }
      console.log(JSON.stringify({
        msg: 'file generated',
        requestId: ctx.requestId,
        templateName,
        bytes: pdf.length,
        ms: Date.now() - started,
      }));
    } catch (e) {
      logError('unexpected error', ctx, reasonOf(e));
    }
    return undefined;
  };
}

exports.createHandler = createHandler;
exports.handler = createHandler();
