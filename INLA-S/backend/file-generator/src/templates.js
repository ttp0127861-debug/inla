'use strict';

const { TemplateError } = require('./engine');

const ASSET_NAME_RE = /^[A-Za-z0-9_-]{1,50}$/;
const ASSET_PATH_RE = /^[A-Za-z0-9_./-]{1,200}$/;
const MAX_ASSETS = 20;
const MIME_BY_EXT = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg' };
/** Template và asset nằm dưới prefix này trong bucket; Lambda s3 chỉ đọc dưới `templates/`. */
const TEMPLATES_PREFIX = 'templates/';

class TemplateNotFoundError extends Error {}

/** Bytes và ETag của object; thiếu thì ném TemplateNotFoundError. `storage` xem storage.js. */
async function getObject(storage, key) {
  const obj = await storage.getObject(key);
  if (!obj) throw new TemplateNotFoundError(`object not found: ${key}`);
  return obj;
}

function assertAssetPath(p) {
  if (typeof p !== 'string' || !ASSET_PATH_RE.test(p) || p.includes('..') || p.startsWith('/')) {
    throw new TemplateError('invalid asset path');
  }
}

/**
 * Load `${prefix}${templateName}.json` and its $assets (as data URLs).
 * Returns { template, etags }: the docDefinition template (without $assets, with `images` set) and the S3 ETags of
 * the template file and of every asset (they decide the printed file together with the data).
 */
async function loadTemplateWithEtags({ storage, templateName }) {
  const prefix = TEMPLATES_PREFIX;
  const main = await getObject(storage, `${prefix}${templateName}.json`);
  const bytes = main.bytes;
  const etags = { template: main.etag, assets: {} };
  let template;
  try {
    template = JSON.parse(bytes.toString('utf8'));
  } catch {
    throw new TemplateError('template is not valid JSON');
  }
  if (template === null || typeof template !== 'object' || Array.isArray(template)) {
    throw new TemplateError('template must be a JSON object');
  }

  const assets = template.$assets;
  delete template.$assets;
  if (assets !== undefined) {
    if (assets === null || typeof assets !== 'object' || Array.isArray(assets)) {
      throw new TemplateError('$assets must be an object');
    }
    const names = Object.keys(assets);
    if (names.length > MAX_ASSETS) throw new TemplateError('too many $assets');
    const images = Object.assign({}, template.images);
    for (const name of names) {
      if (!ASSET_NAME_RE.test(name)) throw new TemplateError('invalid asset name');
      assertAssetPath(assets[name]);
      const ext = assets[name].split('.').pop().toLowerCase();
      const mime = MIME_BY_EXT[ext];
      if (!mime) throw new TemplateError('unsupported asset type (png/jpg only)');
      const asset = await getObject(storage, `${prefix}${assets[name]}`);
      etags.assets[name] = asset.etag;
      images[name] = `data:${mime};base64,${asset.bytes.toString('base64')}`;
    }
    template.images = images;
  }
  return { template, etags };
}

async function loadTemplate(args) {
  return (await loadTemplateWithEtags(args)).template;
}

module.exports = {
  loadTemplate,
  loadTemplateWithEtags,
  TemplateNotFoundError,
  TEMPLATES_PREFIX,
  MAX_ASSETS,
};
