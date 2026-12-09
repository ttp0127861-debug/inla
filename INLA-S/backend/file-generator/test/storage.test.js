'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createStorage, getConfig, StorageError, SOURCE } = require('../src/storage');

/** LambdaClient giả: ghi lại event gửi sang s3 và trả kết quả dựng sẵn. */
function fakeLambda(reply) {
  const calls = [];
  return {
    calls,
    async send(cmd) {
      const input = cmd.input;
      calls.push({ name: input.FunctionName, type: input.InvocationType, event: JSON.parse(Buffer.from(input.Payload).toString('utf8')) });
      const r = typeof reply === 'function' ? reply(calls[calls.length - 1].event) : reply;
      if (r && r.functionError) return { FunctionError: 'Unhandled', Payload: Buffer.from('{}') };
      return { Payload: Buffer.from(r === undefined ? '' : JSON.stringify(r)) };
    },
  };
}

const KEY = 'quotations/QUO-261209-247-032/print/' + 'a'.repeat(64) + '.pdf';

test('getObject: gọi s3 đồng bộ với nguồn inla.file-generator, giải mã base64 và trả ETag', async () => {
  const client = fakeLambda({ ok: true, found: true, bodyBase64: Buffer.from('xin chào').toString('base64'), etag: '"e1"' });
  const storage = createStorage({ client, functionName: 's3-fn' });
  const obj = await storage.getObject('templates/a.json');
  assert.equal(obj.bytes.toString('utf8'), 'xin chào');
  assert.equal(obj.etag, '"e1"');
  assert.deepEqual(client.calls[0], {
    name: 's3-fn',
    type: 'RequestResponse',
    event: { source: SOURCE, action: 'readTemplateObject', objectKey: 'templates/a.json' },
  });
});

test('getObject: found=false -> null', async () => {
  const storage = createStorage({ client: fakeLambda({ ok: true, found: false }), functionName: 'f' });
  assert.equal(await storage.getObject('templates/x.json'), null);
});

test('exists: true/false theo kết quả của s3', async () => {
  const yes = createStorage({ client: fakeLambda({ ok: true, exists: true }), functionName: 'f' });
  const no = createStorage({ client: fakeLambda({ ok: true, exists: false }), functionName: 'f' });
  assert.equal(await yes.exists(KEY), true);
  assert.equal(await no.exists(KEY), false);
});

test('putPdf: gửi PDF dạng base64 qua action putGeneratedObject', async () => {
  const client = fakeLambda({ ok: true, bytes: 8 });
  const storage = createStorage({ client, functionName: 'f' });
  await storage.putPdf(KEY, Buffer.from('%PDF-1.7'));
  const ev = client.calls[0].event;
  assert.equal(ev.action, 'putGeneratedObject');
  assert.equal(ev.objectKey, KEY);
  assert.equal(Buffer.from(ev.bodyBase64, 'base64').toString(), '%PDF-1.7');
});

test('FunctionError, ok=false hoặc payload hỏng -> StorageError (không coi là "không có")', async () => {
  const bad = [{ functionError: true }, { ok: false, error: 'VALIDATION_ERROR' }, undefined];
  for (const reply of bad) {
    const storage = createStorage({ client: fakeLambda(reply), functionName: 'f' });
    await assert.rejects(storage.exists(KEY), StorageError, JSON.stringify(reply));
  }
});

test('getConfig: cần S3_LAMBDA_NAME', () => {
  assert.deepEqual(getConfig({ S3_LAMBDA_NAME: ' s3-fn ' }), { functionName: 's3-fn' });
  assert.throws(() => getConfig({}), /S3_LAMBDA_NAME/);
});
