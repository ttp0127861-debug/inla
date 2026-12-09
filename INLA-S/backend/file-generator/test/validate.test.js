'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { validatePayload, TEMPLATE_NAME_RE, QUOTATION_CODE_RE, MAX_DATA_JSON_CHARS } = require('../src/validate');
const { goodEvent } = require('./helpers');

const schema = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'payload.schema.json'), 'utf8'));

test('payload hợp lệ', () => {
  const r = validatePayload(goodEvent());
  assert.equal(r.ok, true);
  assert.equal(r.value.templateName, 'BM02-QT01-BH');
  assert.equal(r.value.quotationCode, 'QUO-261209-247-032');
});

for (const field of ['templateName', 'quotationCode', 'data']) {
  test(`thiếu ${field}`, () => {
    const ev = goodEvent();
    delete ev[field];
    assert.equal(validatePayload(ev).ok, false);
  });
}

test('sai kiểu từng trường', () => {
  for (const over of [{ templateName: 5 }, { quotationCode: 5 }, { data: 'x' }, { data: [] }, { data: null }]) {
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

test('quotationCode sai định dạng (chặn đường dẫn trong key S3)', () => {
  for (const c of ['', 'QUO-1', '../../x', 'QUO-261209-247-032/../x', 'quo-261209-247-032', 'QUO-261209-247-0321', 'QUO-261209-247-032 ']) {
    assert.equal(validatePayload(goodEvent({ quotationCode: c })).ok, false, c);
  }
  for (const c of ['QUO-261209-247-032', 'QUO-261209-247-03', 'QUO-261209-247-999']) {
    assert.equal(validatePayload(goodEvent({ quotationCode: c })).ok, true, c);
  }
});

test('data quá lớn', () => {
  assert.equal(validatePayload(goodEvent({ data: { big: 'x'.repeat(MAX_DATA_JSON_CHARS) } })).ok, false);
});

test('payload.schema.json khớp validator', () => {
  assert.deepEqual([...schema.required].sort(), ['data', 'quotationCode', 'templateName']);
  assert.equal(schema.properties.templateName.pattern, TEMPLATE_NAME_RE.source);
  assert.equal(schema.properties.quotationCode.pattern, QUOTATION_CODE_RE.source);
  assert.equal(schema.properties.data.type, 'object');
  assert.equal(schema.properties.requestId.type, 'string');
  assert.equal(schema.properties.putUrl, undefined, 'không còn putUrl');
  // Mẫu hợp lệ theo schema cũng hợp lệ theo validator và ngược lại cho templateName.
  const re = new RegExp(schema.properties.templateName.pattern);
  for (const n of ['BM02-QT01-BH', 'a_b-1', '', 'a b', 'x'.repeat(101)]) {
    assert.equal(re.test(n), validatePayload(goodEvent({ templateName: n })).ok, n);
  }
});
