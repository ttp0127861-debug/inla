'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { TemplateError } = require('./engine');

const ASSET_NAME_RE = /^[A-Za-z0-9_-]{1,50}$/;
const ASSET_PATH_RE = /^[A-Za-z0-9_./-]{1,200}$/;
const MAX_ASSETS = 40;
const MIME_BY_EXT = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg' };
/** Template and assets (logo) ship inside the Lambda zip, under src/. Changing one means deploying a new zip. */
const TEMPLATES_DIR = path.join(__dirname, 'print-templates');

class TemplateNotFoundError extends Error {}

/** Source of template files read from a directory: `read(relPath)` returns a Buffer, or null when the file is missing. */
function dirSource(dir = TEMPLATES_DIR) {
  return {
    read(relPath) {
      try {
        return fs.readFileSync(path.join(dir, relPath));
      } catch (e) {
        if (e && (e.code === 'ENOENT' || e.code === 'EISDIR')) return null;
        throw e;
      }
    },
  };
}

function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function readOrThrow(source, relPath) {
  const bytes = source.read(relPath);
  if (!bytes) throw new TemplateNotFoundError(`file not found: ${relPath}`);
  return bytes;
}

function assertAssetPath(p) {
  if (typeof p !== 'string' || !ASSET_PATH_RE.test(p) || p.includes('..') || p.startsWith('/')) {
    throw new TemplateError('invalid asset path');
  }
}

/**
 * Load `${templateName}.json` and its $assets (as data URLs) from `source`.
 * Returns { template, digests }: the docDefinition template (without $assets, with `images` set) and the SHA-256 of
 * the template file and of every asset (they decide the printed file together with the data).
 */
function loadTemplateWithDigests({ source = dirSource(), templateName }) {
  const bytes = readOrThrow(source, `${templateName}.json`);
  const digests = { template: sha256(bytes), assets: {} };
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
      const asset = readOrThrow(source, assets[name]);
      digests.assets[name] = sha256(asset);
      images[name] = `data:${mime};base64,${asset.toString('base64')}`;
    }
    template.images = images;
  }
  return { template, digests };
}

function loadTemplate(args) {
  return loadTemplateWithDigests(args).template;
}

module.exports = {
  loadTemplate,
  loadTemplateWithDigests,
  dirSource,
  TemplateNotFoundError,
  TEMPLATES_DIR,
  MAX_ASSETS,
};
