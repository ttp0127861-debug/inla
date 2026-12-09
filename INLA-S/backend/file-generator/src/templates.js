'use strict';

const { GetObjectCommand, S3Client } = require('@aws-sdk/client-s3');
const { TemplateError } = require('./engine');

const ASSET_NAME_RE = /^[A-Za-z0-9_-]{1,50}$/;
const ASSET_PATH_RE = /^[A-Za-z0-9_./-]{1,200}$/;
const MAX_ASSETS = 20;
const MIME_BY_EXT = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg' };

class TemplateNotFoundError extends Error {}

let defaultClient;
function defaultGetS3Client() {
  if (!defaultClient) defaultClient = new S3Client({});
  return defaultClient;
}

function getConfig(env = process.env) {
  const bucket = env.TEMPLATES_BUCKET;
  if (!bucket) throw new Error('TEMPLATES_BUCKET is not set');
  let prefix = env.TEMPLATES_PREFIX === undefined || env.TEMPLATES_PREFIX === '' ? 'templates/' : env.TEMPLATES_PREFIX;
  if (!prefix.endsWith('/')) prefix += '/';
  return { bucket, prefix };
}

async function getObjectBytes(client, bucket, key) {
  let res;
  try {
    res = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
  } catch (e) {
    if (e && (e.name === 'NoSuchKey' || e.Code === 'NoSuchKey' || e.$metadata?.httpStatusCode === 404)) {
      throw new TemplateNotFoundError(`object not found: ${key}`);
    }
    throw e;
  }
  return Buffer.from(await res.Body.transformToByteArray());
}

function assertAssetPath(p) {
  if (typeof p !== 'string' || !ASSET_PATH_RE.test(p) || p.includes('..') || p.startsWith('/')) {
    throw new TemplateError('invalid asset path');
  }
}

/**
 * Load `${prefix}${templateName}.json` and its $assets (as data URLs).
 * Returns the docDefinition template (without $assets) with `images` set.
 */
async function loadTemplate({ client, bucket, prefix, templateName }) {
  const bytes = await getObjectBytes(client, bucket, `${prefix}${templateName}.json`);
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
      const buf = await getObjectBytes(client, bucket, `${prefix}${assets[name]}`);
      images[name] = `data:${mime};base64,${buf.toString('base64')}`;
    }
    template.images = images;
  }
  return template;
}

module.exports = {
  loadTemplate,
  getConfig,
  defaultGetS3Client,
  TemplateNotFoundError,
  MAX_ASSETS,
};
