'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createHandler } = require('../src/index');
const { fakeS3, repoTemplates, presignedUrl, goodEvent, captureConsole } = require('./helpers');

process.env.TEMPLATES_BUCKET = 'tpl-bucket';
delete process.env.TEMPLATES_PREFIX;

function fakeFetch(status = 200, body = '') {
  const calls = [];
  const fn = async (url, init) => {
    calls.push({ url, init });
    return { ok: status >= 200 && status < 300, status, text: async () => body };
  };
  fn.calls = calls;
  return fn;
}

function makeHandler(over = {}) {
  const s3 = fakeS3(over.objects || repoTemplates());
  const fetch = over.fetch || fakeFetch();
  const handler = createHandler({ getS3Client: () => s3, fetch, ...(over.deps || {}) });
  return { handler, s3, fetch };
}

test('thành công: PUT PDF với Content-Type đúng, log file generated, không trả gì', async () => {
  const { handler, fetch, s3 } = makeHandler();
  let ret = 'x';
  const { logs, errors } = await captureConsole(async () => {
    ret = await handler(goodEvent());
  });
  assert.equal(ret, undefined);
  assert.equal(errors.length, 0);
  assert.equal(fetch.calls.length, 1);
  const { url, init } = fetch.calls[0];
  assert.match(url, /^https:\/\//);
  assert.equal(init.method, 'PUT');
  assert.equal(init.headers['Content-Type'], 'application/pdf');
  assert.equal(init.body.subarray(0, 5).toString(), '%PDF-');
  assert.ok(s3.requested.includes('templates/BM02-QT01-BH.json'));
  assert.ok(s3.requested.includes('templates/assets/logo-laprint.png'), 'asset logo nạp từ S3');
  const done = JSON.parse(logs.find((l) => l.includes('file generated')));
  assert.equal(done.requestId, 'req-1');
  assert.equal(done.templateName, 'BM02-QT01-BH');
  assert.equal(done.bytes, init.body.length);
});

test('TEMPLATES_PREFIX tuỳ chỉnh', async () => {
  process.env.TEMPLATES_PREFIX = 'custom/tpl';
  try {
    const objs = {};
    for (const [k, v] of Object.entries(repoTemplates())) objs[k.replace('templates/', 'custom/tpl/')] = v;
    const { handler, fetch } = makeHandler({ objects: objs });
    await captureConsole(() => handler(goodEvent()));
    assert.equal(fetch.calls.length, 1);
  } finally {
    delete process.env.TEMPLATES_PREFIX;
  }
});

test('payload sai -> log lỗi, không đọc S3, không PUT', async () => {
  const bad = [
    goodEvent({ templateName: '../etc' }),
    goodEvent({ data: undefined }),
    goodEvent({ putUrl: 'http://x/y' }),
    goodEvent({ putUrl: presignedUrl({ signedAt: new Date(Date.now() - 1e7), expires: 60 }) }),
    goodEvent({ contentType: undefined }),
    null,
    undefined,
    'str',
  ];
  for (const ev of bad) {
    const { handler, fetch, s3 } = makeHandler();
    const { errors } = await captureConsole(() => handler(ev));
    assert.equal(errors.length, 1, JSON.stringify(ev));
    assert.equal(fetch.calls.length, 0);
    assert.equal(s3.requested.length, 0);
  }
});

test('template không tồn tại -> log, không PUT', async () => {
  const { handler, fetch } = makeHandler({ objects: {} });
  const { errors } = await captureConsole(() => handler(goodEvent()));
  assert.equal(fetch.calls.length, 0);
  assert.match(errors[0], /template not found/);
  assert.equal(JSON.parse(errors[0]).requestId, 'req-1');
});

test('template JSON hỏng -> log, không PUT', async () => {
  const { handler, fetch } = makeHandler({ objects: { 'templates/BM02-QT01-BH.json': '{không phải json' } });
  const { errors } = await captureConsole(() => handler(goodEvent()));
  assert.equal(fetch.calls.length, 0);
  assert.equal(errors.length, 1);
});

test('asset thiếu trên S3 -> log, không PUT', async () => {
  const objs = repoTemplates();
  delete objs['templates/assets/logo-laprint.png'];
  const { handler, fetch } = makeHandler({ objects: objs });
  const { errors } = await captureConsole(() => handler(goodEvent()));
  assert.equal(fetch.calls.length, 0);
  assert.equal(errors.length, 1);
});

test('$assets với đường dẫn chứa .. bị từ chối', async () => {
  const tpl = JSON.stringify({ $assets: { x: '../secret.png' }, content: ['a'] });
  const { handler, fetch, s3 } = makeHandler({ objects: { 'templates/BM02-QT01-BH.json': tpl } });
  const { errors } = await captureConsole(() => handler(goodEvent()));
  assert.equal(fetch.calls.length, 0);
  assert.equal(errors.length, 1);
  assert.deepEqual(s3.requested, ['templates/BM02-QT01-BH.json']);
});

test('PUT 403 -> log status + body cắt 300, không throw, không lộ chữ ký', async () => {
  const { handler } = makeHandler({ fetch: fakeFetch(403, 'E'.repeat(1000)) });
  let threw = false;
  const { errors } = await captureConsole(async () => {
    try {
      await handler(goodEvent());
    } catch {
      threw = true;
    }
  });
  assert.equal(threw, false);
  assert.equal(errors.length, 1);
  assert.match(errors[0], /status=403/);
  assert.ok(errors[0].length < 600);
  assert.doesNotMatch(errors[0], /SECRETSIG/);
});

test('không log data hay chữ ký putUrl', async () => {
  const { handler } = makeHandler();
  const { logs, errors } = await captureConsole(() => handler(goodEvent()));
  for (const l of [...logs, ...errors]) {
    assert.doesNotMatch(l, /SECRETSIG|QT-2026-0001|Thùng carton/);
  }
});

test('không bao giờ throw khi mọi phụ thuộc ném lỗi', async () => {
  const boom = () => {
    throw new Error('boom');
  };
  const cases = [
    { deps: { getS3Client: boom } },
    { deps: { getS3Client: () => ({ send: async () => { throw new Error('s3 down'); } }) } },
    { deps: { render: async () => { throw new Error('render'); } } },
    { deps: { render: boom } },
    { fetch: async () => { throw new Error('network'); } },
    { fetch: async () => ({ ok: false, status: 500, text: async () => { throw new Error('body'); } }) },
    { deps: { now: boom } },
  ];
  for (const c of cases) {
    const { handler } = makeHandler(c);
    let ret = 'x';
    const { errors } = await captureConsole(async () => {
      ret = await handler(goodEvent());
    });
    assert.equal(ret, undefined);
    assert.ok(errors.length >= 1, JSON.stringify(Object.keys(c)));
  }
});

test('thiếu TEMPLATES_BUCKET -> log, không throw', async () => {
  const saved = process.env.TEMPLATES_BUCKET;
  delete process.env.TEMPLATES_BUCKET;
  try {
    const { handler, fetch } = makeHandler();
    const { errors } = await captureConsole(() => handler(goodEvent()));
    assert.equal(errors.length, 1);
    assert.equal(fetch.calls.length, 0);
  } finally {
    process.env.TEMPLATES_BUCKET = saved;
  }
});

test('template vượt giới hạn node -> log, không PUT', async () => {
  const tpl = JSON.stringify({ content: [{ $each: 'lines', template: 'x' }] });
  const lines = Array.from({ length: 20001 }, () => ({}));
  const { handler, fetch } = makeHandler({ objects: { 'templates/BM02-QT01-BH.json': tpl } });
  const { errors } = await captureConsole(() => handler(goodEvent({ data: { lines } })));
  assert.equal(fetch.calls.length, 0);
  assert.match(errors[0], /too many nodes/);
});
