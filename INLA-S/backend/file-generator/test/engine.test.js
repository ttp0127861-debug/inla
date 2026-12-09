'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { expandTemplate, renderString, resolvePath, fillPageTokens, MAX_NODES, MAX_DEPTH } = require('../src/engine');

test('placeholder trong chuỗi, thiếu giá trị -> rỗng', () => {
  const out = expandTemplate({ text: 'Mã: {{a.b}} / {{x}} / {{nope.deep}}' }, { a: { b: 'Z1' }, x: 5 });
  assert.equal(out.text, 'Mã: Z1 / 5 / ');
});

test('chuỗi chỉ gồm một placeholder giữ nguyên kiểu', () => {
  const out = expandTemplate({ n: '{{n}}', o: '{{o}}', b: '{{b}}', miss: '{{miss}}' }, { n: 3, o: { k: 1 }, b: false });
  assert.equal(out.n, 3);
  assert.deepEqual(out.o, { k: 1 });
  assert.equal(out.b, false);
  assert.equal(out.miss, '');
});

test('chỉ số mảng trong đường dẫn', () => {
  assert.equal(renderString('{{lines.1.x}}', { lines: [{ x: 'a' }, { x: 'b' }] }), 'b');
  assert.equal(renderString('{{lines.9.x}}', { lines: [] }), '');
});

test('không cho truy cập __proto__/constructor/prototype', () => {
  const data = JSON.parse('{"__proto__":{"evil":"x"},"a":{"constructor":"c"}}');
  assert.equal(resolvePath({}, '__proto__'), undefined);
  assert.equal(resolvePath({ a: 1 }, 'constructor.name'), undefined);
  assert.equal(resolvePath({ a: [] }, 'a.constructor'), undefined);
  assert.equal(resolvePath(data, '__proto__.evil'), undefined);
  assert.equal(resolvePath(data, 'a.constructor'), undefined);
  assert.equal(resolvePath('abc', 'length'), undefined);
  assert.equal(renderString('{{constructor.name}}', {}), '');
});

test('khóa __proto__ trong template bị bỏ, không ô nhiễm prototype', () => {
  const tpl = JSON.parse('{"__proto__":{"polluted":true},"ok":"1"}');
  const out = expandTemplate(tpl, {});
  assert.equal(out.ok, '1');
  assert.equal(({}).polluted, undefined);
  assert.equal(Object.getPrototypeOf(out), Object.prototype);
  assert.equal(out.polluted, undefined);
});

test('$each trải thành phần tử trong content', () => {
  const out = expandTemplate(
    { content: [{ text: 'đầu' }, { $each: 'lines', as: 'line', template: { text: '{{number}}.{{index}} {{line.n}}' } }] },
    { lines: [{ n: 'a' }, { n: 'b' }] },
  );
  assert.deepEqual(out.content, [{ text: 'đầu' }, { text: '1.0 a' }, { text: '2.1 b' }]);
});

test('$each cho body bảng: mỗi hàng là một mảng', () => {
  const out = expandTemplate(
    { body: [['STT', 'Tên'], { $each: 'lines', as: 'line', template: ['{{number}}', '{{line.n}}'] }] },
    { lines: [{ n: 'a' }, { n: 'b' }] },
  );
  assert.deepEqual(out.body, [['STT', 'Tên'], [1, 'a'], [2, 'b']]);
});

test('$each lồng nhau và $each không phải mảng -> rỗng', () => {
  const out = expandTemplate(
    { c: [{ $each: 'groups', as: 'g', template: { stack: [{ $each: 'g.items', as: 'i', template: '{{g.name}}-{{i}}' }] } }, { $each: 'notArray', template: 'x' }, { $each: 'missing', template: 'x' }] },
    { groups: [{ name: 'A', items: [1, 2] }], notArray: 'str' },
  );
  assert.deepEqual(out.c, [{ stack: ['A-1', 'A-2'] }]);
});

test('$each thiếu template hoặc "as" sai -> lỗi', () => {
  assert.throws(() => expandTemplate([{ $each: 'l' }], { l: [1] }));
  assert.throws(() => expandTemplate([{ $each: 'l', as: '__proto__', template: 'x' }], { l: [1] }));
  assert.throws(() => expandTemplate([{ $each: 'l', as: 'a b', template: 'x' }], { l: [1] }));
});

test('giới hạn số node', () => {
  const lines = Array.from({ length: MAX_NODES + 1 }, () => 1);
  assert.throws(() => expandTemplate([{ $each: 'lines', template: 'x' }], { lines }), /too many nodes/);
  const ok = Array.from({ length: 1000 }, () => 1);
  assert.equal(expandTemplate([{ $each: 'lines', template: 'x' }], { lines: ok }).length, 1000);
});

test('giới hạn độ sâu', () => {
  let node = 'x';
  for (let i = 0; i < MAX_DEPTH + 5; i++) node = { a: node };
  assert.throws(() => expandTemplate(node, {}), /too deep/);
});

test('không sửa template đầu vào; page/pages giữ nguyên token', () => {
  const tpl = { t: '{{a}}', f: 'Trang {{page}} / {{pages}}' };
  const snap = JSON.stringify(tpl);
  const out = expandTemplate(tpl, { a: 1, page: 'hack' });
  assert.equal(JSON.stringify(tpl), snap);
  assert.equal(out.f, 'Trang {{page}} / {{pages}}');
  assert.equal(JSON.stringify(fillPageTokens(out.f, 2, 5)), '"Trang 2 / 5"');
});
