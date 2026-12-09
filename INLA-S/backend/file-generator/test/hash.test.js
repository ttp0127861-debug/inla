'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { canonicalJson, printHash, printObjectKey } = require('../src/hash');

const digests = { template: 't1', assets: { logo: 'a1' } };
const data = { quotationCode: 'QUO-261209-247-032', printedAt: '09/12/2026 10:30', lines: [{ lineNumber: 1, productName: 'A' }] };

test('canonicalJson: sắp khóa ở mọi cấp, giữ thứ tự mảng', () => {
  assert.equal(canonicalJson({ b: 1, a: { d: 1, c: [2, 1] } }), '{"a":{"c":[2,1],"d":1},"b":1}');
  assert.equal(canonicalJson({ a: 1, b: 2 }), canonicalJson({ b: 2, a: 1 }));
  assert.notEqual(canonicalJson([1, 2]), canonicalJson([2, 1]));
  assert.equal(canonicalJson(null), 'null');
});

test('printHash: sha256 hex 64 ký tự, ổn định', () => {
  const h = printHash({ templateName: 'T', digests, data });
  assert.match(h, /^[0-9a-f]{64}$/);
  assert.equal(h, printHash({ templateName: 'T', digests, data: { ...data } }));
});

test('printHash: bỏ printedAt, nhưng đổi dữ liệu, template hay logo thì đổi', () => {
  const base = printHash({ templateName: 'T', digests, data });
  assert.equal(printHash({ templateName: 'T', digests, data: { ...data, printedAt: 'khác' } }), base);
  assert.notEqual(printHash({ templateName: 'T', digests, data: { ...data, lines: [] } }), base);
  assert.notEqual(printHash({ templateName: 'T2', digests, data }), base);
  assert.notEqual(printHash({ templateName: 'T', digests: { ...digests, template: 't2' }, data }), base);
  assert.notEqual(printHash({ templateName: 'T', digests: { ...digests, assets: { logo: 'a2' } }, data }), base);
});

test('printHash không sửa data đầu vào', () => {
  const copy = JSON.parse(JSON.stringify(data));
  printHash({ templateName: 'T', digests, data });
  assert.deepEqual(data, copy);
});

test('printObjectKey khớp luật khóa của module s3', () => {
  const key = printObjectKey('QUO-261209-247-032', 'a'.repeat(64));
  assert.equal(key, `quotations/QUO-261209-247-032/print/${'a'.repeat(64)}.pdf`);
  assert.match(key, /^quotations\/(QUO-\d{6}-\d{3}-\d{2,3})\/print\/([A-Za-z0-9._-]{1,120}\.pdf)$/);
});
