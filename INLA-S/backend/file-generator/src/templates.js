'use strict';

const { GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } = require('@aws-sdk/client-s3');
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

function isNotFound(e) {
  return Boolean(
    e && (e.name === 'NoSuchKey' || e.name === 'NotFound' || e.Code === 'NoSuchKey' || e.$metadata?.httpStatusCode === 404)
  );
}

/** Bytes and ETag of an object. */
async function getObject(client, bucket, key) {
  let res;
  try {
    res = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
  } catch (e) {
    if (isNotFound(e)) throw new TemplateNotFoundError(`object not found: ${key}`);
    throw e;
  }
  return { bytes: Buffer.from(await res.Body.transformToByteArray()), etag: String(res.ETag || '') };
}

/** True when the object exists; false only on 404 (the role has s3:ListBucket, so a missing key is 404, not 403). */
async function objectExists(client, bucket, key) {
  try {
    await client.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
    return true;
  } catch (e) {
    if (isNotFound(e)) return false;
    throw e;
  }
}

/** Tag used by the S3 lifecycle rule (terraform/api/quotation_attachments.tf) to expire print files. */
const PRINT_TAG = 'kind=print';

async function putPdf(client, bucket, key, body) {
  await client.send(
    new PutObjectCommand({ Bucket: bucket, Key: key, Body: body, ContentType: 'application/pdf', Tagging: PRINT_TAG }),
  );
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
async function loadTemplateWithEtags({ client, bucket, prefix, templateName }) {
  const main = await getObject(client, bucket, `${prefix}${templateName}.json`);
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
      const asset = await getObject(client, bucket, `${prefix}${assets[name]}`);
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
  objectExists,
  putPdf,
  getConfig,
  defaultGetS3Client,
  TemplateNotFoundError,
  MAX_ASSETS,
};
