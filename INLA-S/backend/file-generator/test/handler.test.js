'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createHandler } = require('../src/index');
const { fakeS3, repoTemplates, goodEvent, captureConsole } = require('./helpers');

process.env.TEMPLATES_BUCKET = 'tpl-bucket';
delete process.env.TEMPLATES_PREFIX;

const KEY_RE = /^quotations\/QUO-261209-247-032\/print\/[0-9a-f]{64}\.pdf$/;

function makeHandler(over = {}) {
  const s3 = fakeS3(over.objects || repoTemplates());
  const handler = createHandler({ getS3Client: () => s3, ...(over.deps || {}) });
  return { handler, s3 };
}

async function run(handler, event) {
  let result;
  const logs = await captureConsole(async () => {
    result = await handler(event);
  });
  return { result, ...logs };
}

test('lần đầu: sinh PDF, ghi lên key theo hash, trả objectKey và existed=false', async () => {
  const { handler, s3 } = makeHandler();
  const { result, logs, errors } = await run(handler, goodEvent());
  assert.equal(errors.length, 0);
  assert.equal(result.ok, true);
  assert.equal(result.existed, false);
  assert.match(result.objectKey, KEY_RE);
  assert.equal(s3.puts.length, 1);
  assert.equal(s3.puts[0].key, result.objectKey);
  assert.equal(s3.puts[0].contentType, 'application/pdf');
  assert.equal(s3.puts[0].tagging, 'kind=print', 'tag để lifecycle S3 tự xóa sau 7 ngày');
  assert.equal(s3.puts[0].body.subarray(0, 5).toString(), '%PDF-');
  assert.ok(s3.requested.includes('templates/BM02-QT01-BH.json'));
  assert.ok(s3.requested.includes('templates/assets/logo-laprint.png'), 'asset logo nạp từ S3');
  const done = JSON.parse(logs.find((l) => l.includes('file generated')));
  assert.equal(done.requestId, 'req-1');
  assert.equal(done.objectKey, result.objectKey);
  assert.equal(done.bytes, s3.puts[0].body.length);
});

test('bấm lại cùng nội dung: key đã có thì ghi log, không sinh và không ghi lại', async () => {
  const { handler, s3 } = makeHandler();
  const first = await run(handler, goodEvent());
  assert.equal(s3.puts.length, 1);
  const second = await run(handler, goodEvent({ requestId: 'req-2' }));
  assert.equal(second.result.ok, true);
  assert.equal(second.result.existed, true);
  assert.equal(second.result.objectKey, first.result.objectKey);
  assert.equal(s3.puts.length, 1, 'không ghi lại');
  assert.ok(second.logs.some((l) => l.includes('file already exists')));
  assert.equal(second.errors.length, 0);
});

test('giờ in (printedAt) không làm đổi key: giữ file của lần sinh đầu', async () => {
  const { handler, s3 } = makeHandler();
  const first = await run(handler, goodEvent());
  const later = goodEvent();
  later.data = { ...later.data, printedAt: '10/12/2026 08:00' };
  const second = await run(handler, later);
  assert.equal(second.result.existed, true);
  assert.equal(second.result.objectKey, first.result.objectKey);
  assert.equal(s3.puts.length, 1);
});

test('dữ liệu đổi (tên sản phẩm, thêm dòng) thì key đổi và sinh file mới', async () => {
  const { handler, s3 } = makeHandler();
  const first = await run(handler, goodEvent());
  const edited = goodEvent();
  edited.data = { ...edited.data, lines: [{ lineNumber: 1, productName: 'Tên khác' }] };
  const second = await run(handler, edited);
  assert.equal(second.result.existed, false);
  assert.notEqual(second.result.objectKey, first.result.objectKey);
  assert.equal(s3.puts.length, 2);
});

test('thứ tự khóa trong data không đổi key', async () => {
  const { handler } = makeHandler();
  const a = goodEvent();
  const b = goodEvent();
  b.data = { lines: a.data.lines, printedAt: a.data.printedAt, quotationCode: a.data.quotationCode };
  const first = await run(handler, a);
  const second = await run(handler, b);
  assert.equal(second.result.objectKey, first.result.objectKey);
  assert.equal(second.result.existed, true);
});

test('sửa template trên S3 (ETag đổi) thì key đổi và sinh lại', async () => {
  const objects = repoTemplates();
  const { handler, s3 } = makeHandler({ objects });
  const first = await run(handler, goodEvent());
  const tpl = JSON.parse(objects['templates/BM02-QT01-BH.json'].toString('utf8'));
  tpl.info = { title: 'đã sửa' };
  objects['templates/BM02-QT01-BH.json'] = JSON.stringify(tpl);
  const second = await run(handler, goodEvent());
  assert.equal(second.result.existed, false);
  assert.notEqual(second.result.objectKey, first.result.objectKey);
  assert.equal(s3.puts.length, 2);
});

test('sửa logo (asset) trên S3 cũng đổi key', async () => {
  const objects = repoTemplates();
  const { handler } = makeHandler({ objects });
  const first = await run(handler, goodEvent());
  objects['templates/assets/logo-laprint.png'] = Buffer.concat([objects['templates/assets/logo-laprint.png'], Buffer.from([0])]);
  const second = await run(handler, goodEvent());
  assert.notEqual(second.result.objectKey, first.result.objectKey);
});

test('khác báo giá hoặc khác template thì key khác', async () => {
  const { handler } = makeHandler();
  const base = await run(handler, goodEvent());
  const otherCode = await run(handler, goodEvent({ quotationCode: 'QUO-261209-247-033' }));
  assert.match(otherCode.result.objectKey, /^quotations\/QUO-261209-247-033\/print\//);
  const otherTemplate = await run(handler, goodEvent({ templateName: 'FORM-QA' }));
  assert.notEqual(otherTemplate.result.objectKey, base.result.objectKey);
});

test('TEMPLATES_PREFIX tuỳ chỉnh', async () => {
  process.env.TEMPLATES_PREFIX = 'custom/tpl';
  try {
    const objs = {};
    for (const [k, v] of Object.entries(repoTemplates())) objs[k.replace('templates/', 'custom/tpl/')] = v;
    const { handler } = makeHandler({ objects: objs });
    const { result } = await run(handler, goodEvent());
    assert.equal(result.ok, true);
  } finally {
    delete process.env.TEMPLATES_PREFIX;
  }
});

test('payload sai -> INVALID_PAYLOAD, không đọc S3, không ghi', async () => {
  const bad = [
    goodEvent({ templateName: '../etc' }),
    goodEvent({ quotationCode: undefined }),
    goodEvent({ quotationCode: 'QUO-1' }),
    goodEvent({ quotationCode: '../../x' }),
    goodEvent({ data: undefined }),
    null,
    undefined,
    'str',
  ];
  for (const ev of bad) {
    const { handler, s3 } = makeHandler();
    const { result, errors } = await run(handler, ev);
    assert.deepEqual(result, { ok: false, error: 'INVALID_PAYLOAD' }, JSON.stringify(ev));
    assert.equal(errors.length, 1);
    assert.equal(s3.requested.length, 0);
  }
});

test('template không tồn tại -> TEMPLATE_NOT_FOUND, không ghi', async () => {
  const { handler, s3 } = makeHandler({ objects: {} });
  const { result, errors } = await run(handler, goodEvent());
  assert.deepEqual(result, { ok: false, error: 'TEMPLATE_NOT_FOUND' });
  assert.equal(s3.puts.length, 0);
  assert.match(errors[0], /template not found/);
  assert.equal(JSON.parse(errors[0]).requestId, 'req-1');
});

test('template JSON hỏng -> TEMPLATE_INVALID, không ghi', async () => {
  const { handler, s3 } = makeHandler({ objects: { 'templates/BM02-QT01-BH.json': '{không phải json' } });
  const { result, errors } = await run(handler, goodEvent());
  assert.deepEqual(result, { ok: false, error: 'TEMPLATE_INVALID' });
  assert.equal(s3.puts.length, 0);
  assert.equal(errors.length, 1);
});

test('asset thiếu trên S3 -> TEMPLATE_NOT_FOUND, không ghi', async () => {
  const objs = repoTemplates();
  delete objs['templates/assets/logo-laprint.png'];
  const { handler, s3 } = makeHandler({ objects: objs });
  const { result } = await run(handler, goodEvent());
  assert.deepEqual(result, { ok: false, error: 'TEMPLATE_NOT_FOUND' });
  assert.equal(s3.puts.length, 0);
});

test('$assets với đường dẫn chứa .. bị từ chối', async () => {
  const tpl = JSON.stringify({ $assets: { x: '../secret.png' }, content: ['a'] });
  const { handler, s3 } = makeHandler({ objects: { 'templates/BM02-QT01-BH.json': tpl } });
  const { result } = await run(handler, goodEvent());
  assert.deepEqual(result, { ok: false, error: 'TEMPLATE_INVALID' });
  assert.deepEqual(s3.requested, ['templates/BM02-QT01-BH.json']);
});

test('template vượt giới hạn node -> TEMPLATE_INVALID, không ghi', async () => {
  const tpl = JSON.stringify({ content: [{ $each: 'lines', template: 'x' }] });
  const lines = Array.from({ length: 20001 }, () => ({}));
  const { handler, s3 } = makeHandler({ objects: { 'templates/BM02-QT01-BH.json': tpl } });
  const { result, errors } = await run(handler, goodEvent({ data: { lines } }));
  assert.deepEqual(result, { ok: false, error: 'TEMPLATE_INVALID' });
  assert.equal(s3.puts.length, 0);
  assert.match(errors[0], /too many nodes/);
});

test('render lỗi -> RENDER_FAILED, không ghi', async () => {
  const { handler, s3 } = makeHandler({ deps: { render: async () => { throw new Error('render'); } } });
  const { result } = await run(handler, goodEvent());
  assert.deepEqual(result, { ok: false, error: 'RENDER_FAILED' });
  assert.equal(s3.puts.length, 0);
});

test('kiểm tra tồn tại hoặc ghi lỗi (vd 403) -> STORAGE_FAILED, không coi là "chưa có"', async () => {
  const objects = repoTemplates();
  const s3 = fakeS3(objects);
  const realSend = s3.send.bind(s3);
  s3.send = async (cmd) => {
    if (cmd.constructor.name === 'HeadObjectCommand') {
      const e = new Error('Forbidden');
      e.name = 'Forbidden';
      e.$metadata = { httpStatusCode: 403 };
      throw e;
    }
    return realSend(cmd);
  };
  const forbidden = createHandler({ getS3Client: () => s3 });
  const first = await run(forbidden, goodEvent());
  assert.deepEqual(first.result, { ok: false, error: 'STORAGE_FAILED' });
  assert.equal(s3.puts.length, 0, '403 khi kiểm tra không được dẫn tới ghi');

  const s3b = fakeS3(repoTemplates());
  const send2 = s3b.send.bind(s3b);
  s3b.send = async (cmd) => {
    if (cmd.constructor.name === 'PutObjectCommand') throw new Error('put down');
    return send2(cmd);
  };
  const second = await run(createHandler({ getS3Client: () => s3b }), goodEvent());
  assert.deepEqual(second.result, { ok: false, error: 'STORAGE_FAILED' });
});

test('không log data', async () => {
  const { handler } = makeHandler();
  const { logs, errors } = await run(handler, goodEvent());
  for (const l of [...logs, ...errors]) {
    assert.doesNotMatch(l, /QT-2026-0001|Thùng carton/);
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
  ];
  for (const c of cases) {
    const { handler } = makeHandler(c);
    const { result, errors } = await run(handler, goodEvent());
    assert.equal(result.ok, false);
    assert.equal(typeof result.error, 'string');
    assert.ok(errors.length >= 1, JSON.stringify(Object.keys(c)));
  }
});

test('thiếu TEMPLATES_BUCKET -> lỗi có mã, không throw', async () => {
  const saved = process.env.TEMPLATES_BUCKET;
  delete process.env.TEMPLATES_BUCKET;
  try {
    const { handler, s3 } = makeHandler();
    const { result, errors } = await run(handler, goodEvent());
    assert.equal(result.ok, false);
    assert.equal(errors.length, 1);
    assert.equal(s3.puts.length, 0);
  } finally {
    process.env.TEMPLATES_BUCKET = saved;
  }
});
