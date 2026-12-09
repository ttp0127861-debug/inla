'use strict';

const { LambdaClient, InvokeCommand } = require('@aws-sdk/client-lambda');

/** Nguồn của event gửi sang Lambda s3 (xem backend/s3/src/handlers/internal.js). */
const SOURCE = 'inla.file-generator';

class StorageError extends Error {}

let defaultClient;
function defaultGetLambdaClient() {
  if (!defaultClient) defaultClient = new LambdaClient({});
  return defaultClient;
}

/** Tên Lambda s3 từ biến môi trường `S3_LAMBDA_NAME`. */
function getConfig(env = process.env) {
  const functionName = (env.S3_LAMBDA_NAME || '').trim();
  if (!functionName) throw new Error('S3_LAMBDA_NAME is not set');
  return { functionName };
}

/**
 * Lưu trữ qua Lambda s3: file-generator KHÔNG có quyền và KHÔNG gọi S3 trực tiếp.
 * `client` chỉ cần có `send(command)` (LambdaClient). Mọi lỗi (FunctionError, payload hỏng, ok=false) ném StorageError.
 */
function createStorage({ client, functionName }) {
  async function call(action, payload) {
    const output = await client.send(
      new InvokeCommand({
        FunctionName: functionName,
        InvocationType: 'RequestResponse',
        Payload: Buffer.from(JSON.stringify({ source: SOURCE, action, ...payload })),
      })
    );
    if (output.FunctionError) throw new StorageError(`s3 lambda failed for ${action}`);
    const text = Buffer.from(output.Payload || []).toString('utf8');
    let result;
    try {
      result = text ? JSON.parse(text) : null;
    } catch {
      result = null;
    }
    if (!result || result.ok !== true) {
      throw new StorageError(`s3 lambda rejected ${action}: ${result && result.error ? result.error : 'no result'}`);
    }
    return result;
  }

  return {
    /** Bytes và ETag của object dưới `templates/`; null nếu không có. */
    async getObject(key) {
      const r = await call('readTemplateObject', { objectKey: key });
      if (!r.found) return null;
      return { bytes: Buffer.from(r.bodyBase64, 'base64'), etag: String(r.etag || '') };
    },
    /** File in đã có trên S3 chưa. */
    async exists(key) {
      return (await call('generatedObjectExists', { objectKey: key })).exists === true;
    },
    /** Ghi PDF lên key; Lambda s3 gắn tag kind=app-generated. */
    async putPdf(key, body) {
      await call('putGeneratedObject', { objectKey: key, bodyBase64: Buffer.from(body).toString('base64') });
    },
  };
}

module.exports = { createStorage, defaultGetLambdaClient, getConfig, StorageError, SOURCE };
