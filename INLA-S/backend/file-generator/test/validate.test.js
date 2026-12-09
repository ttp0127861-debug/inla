'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { validatePayload, checkPutUrl, redactUrl, TEMPLATE_NAME_RE, SUPPORTED_CONTENT_TYPES, MAX_DATA_JSON_CHARS } = require('../src/validate');
const { goodEvent, presignedUrl } = require('./helpers');

const schema = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'payload.schema.json'), 'utf8'));

test('payload hợp lệ', () => {
  const r = validatePayload(goodEvent());
  assert.equal(r.ok, true);
  assert.equal(r.value.templateName, 'BM02-QT01-BH');
});

for (const field of ['templateName', 'data', 'putUrl', 'contentType']) {
  test(`thiếu ${field}`, () => {
    const ev = goodEvent();
    delete ev[field];
    assert.equal(validatePayload(ev).ok, false);
  });
}

test('sai kiểu từng trường', () => {
  for (const over of [{ templateName: 5 }, { data: 'x' }, { data: [] }, { data: null }, { putUrl: 5 }, { contentType: 5 }, { contentType: 'text/html' }]) {
    assert.equal(validatePayload(goodEvent(over)).ok, false, JSON.stringify(over));
  }
  assert.equal(validatePayload(null).ok, false);
  assert.equal(validatePayload('x').ok, false);
});

test('templateName sai định dạng', () => {
  for (const n of ['', '../x', 'a/b', 'a b', 'a.json', 'x'.repeat(101), 'tên']) {
    assert.equal(validatePayload(goodEvent({ templateName: n })).ok, false, n);
  }
  assert.equal(validatePayload(goodEvent({ templateName: 'x'.repeat(100) })).ok, true);
});

test('putUrl http, không phải URL, hết hạn, thiếu tham số ký', () => {
  assert.equal(validatePayload(goodEvent({ putUrl: 'http://b.s3.amazonaws.com/x?X-Amz-Date=20260101T000000Z&X-Amz-Expires=300' })).ok, false);
  assert.equal(validatePayload(goodEvent({ putUrl: 'khong-phai-url' })).ok, false);
  const old = presignedUrl({ signedAt: new Date(Date.now() - 600_000), expires: 300 });
  assert.match(checkPutUrl(old, Date.now()), /expired/);
  assert.equal(validatePayload(goodEvent({ putUrl: old })).ok, false);
  assert.equal(checkPutUrl('https://b.s3.amazonaws.com/x', Date.now()) !== null, true);
  assert.equal(checkPutUrl(presignedUrl({ expires: 300 }), Date.now()), null);
});

test('data quá lớn', () => {
  assert.equal(validatePayload(goodEvent({ data: { big: 'x'.repeat(MAX_DATA_JSON_CHARS) } })).ok, false);
});

test('redactUrl bỏ query', () => {
  assert.equal(redactUrl(presignedUrl()), 'https://bucket.s3.amazonaws.com/out/x.pdf');
  assert.doesNotMatch(redactUrl(presignedUrl()), /SECRETSIG/);
});

test('payload.schema.json khớp validator', () => {
  assert.deepEqual([...schema.required].sort(), ['contentType', 'data', 'putUrl', 'templateName']);
  assert.equal(schema.properties.templateName.pattern, TEMPLATE_NAME_RE.source);
  assert.deepEqual(schema.properties.contentType.enum, SUPPORTED_CONTENT_TYPES);
  assert.equal(schema.properties.data.type, 'object');
  assert.equal(schema.properties.requestId.type, 'string');
  assert.match('https://x', new RegExp(schema.properties.putUrl.pattern));
  assert.doesNotMatch('http://x', new RegExp(schema.properties.putUrl.pattern));
  // Mẫu hợp lệ theo schema cũng hợp lệ theo validator và ngược lại cho templateName.
  const re = new RegExp(schema.properties.templateName.pattern);
  for (const n of ['BM02-QT01-BH', 'a_b-1', '', 'a b', 'x'.repeat(101)]) {
    assert.equal(re.test(n), validatePayload(goodEvent({ templateName: n })).ok, n);
  }
});
