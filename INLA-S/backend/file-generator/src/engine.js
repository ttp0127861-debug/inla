'use strict';

/**
 * Template engine: pure data transforms, no eval / Function.
 * - {{path.to.value}} placeholders in every string (array index: lines.0.x)
 * - { "$each": "lines", "as": "line", "template": <node> } inside arrays
 */

const MAX_NODES = 20000;
const MAX_DEPTH = 50;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const VAR_NAME_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;
const WHOLE_PLACEHOLDER_RE = /^\{\{\s*([^{}]+?)\s*\}\}$/;
const PLACEHOLDER_RE = /\{\{\s*([^{}]+?)\s*\}\}/g;

class TemplateError extends Error {}

function resolvePath(scope, path) {
  let cur = scope;
  for (const key of String(path).split('.')) {
    if (key === '' || FORBIDDEN_KEYS.has(key)) return undefined;
    if (cur === null || typeof cur !== 'object') return undefined;
    if (!Object.prototype.hasOwnProperty.call(cur, key)) return undefined;
    cur = cur[key];
  }
  return cur;
}

function toText(v) {
  if (v === undefined || v === null) return '';
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
}

function renderString(str, scope) {
  const whole = WHOLE_PLACEHOLDER_RE.exec(str);
  if (whole) {
    const v = resolvePath(scope, whole[1]);
    return v === undefined || v === null ? '' : v;
  }
  return str.replace(PLACEHOLDER_RE, (_, p) => toText(resolvePath(scope, p)));
}

function isEach(node) {
  return node !== null && typeof node === 'object' && !Array.isArray(node) &&
    Object.prototype.hasOwnProperty.call(node, '$each');
}

function expandNode(node, scope, ctx, depth) {
  if (depth > MAX_DEPTH) throw new TemplateError(`template too deep (> ${MAX_DEPTH})`);
  if (++ctx.count > MAX_NODES) throw new TemplateError(`too many nodes (> ${MAX_NODES})`);

  if (typeof node === 'string') return renderString(node, scope);
  if (Array.isArray(node)) return expandArray(node, scope, ctx, depth);
  if (node !== null && typeof node === 'object') {
    const out = {};
    for (const key of Object.keys(node)) {
      if (FORBIDDEN_KEYS.has(key)) continue;
      out[key] = expandNode(node[key], scope, ctx, depth + 1);
    }
    return out;
  }
  return node;
}

function expandArray(arr, scope, ctx, depth) {
  const out = [];
  for (const item of arr) {
    if (isEach(item)) {
      const list = resolvePath(scope, item.$each);
      if (!Array.isArray(list)) continue;
      const as = item.as === undefined ? 'item' : item.as;
      if (typeof as !== 'string' || !VAR_NAME_RE.test(as) || FORBIDDEN_KEYS.has(as)) {
        throw new TemplateError('$each "as" must be an identifier');
      }
      if (item.template === undefined) throw new TemplateError('$each requires "template"');
      list.forEach((el, i) => {
        const child = Object.assign(Object.create(null), scope);
        child[as] = el;
        child.index = i;
        child.number = i + 1;
        out.push(expandNode(item.template, child, ctx, depth + 1));
      });
    } else {
      out.push(expandNode(item, scope, ctx, depth + 1));
    }
  }
  return out;
}

/**
 * Expand a template with data. Returns a new structure (input is not mutated).
 * `page` / `pages` stay literal so a header/footer can be filled per page later.
 */
function expandTemplate(template, data) {
  const scope = Object.assign(Object.create(null), data, { page: '{{page}}', pages: '{{pages}}' });
  return expandNode(template, scope, { count: 0 }, 0);
}

/** Replace {{page}} / {{pages}} in all strings of a (header/footer) node. */
function fillPageTokens(node, page, pages) {
  if (typeof node === 'string') {
    return node.replace(/\{\{page\}\}/g, String(page)).replace(/\{\{pages\}\}/g, String(pages));
  }
  if (Array.isArray(node)) return node.map((n) => fillPageTokens(n, page, pages));
  if (node !== null && typeof node === 'object') {
    const out = {};
    for (const k of Object.keys(node)) out[k] = fillPageTokens(node[k], page, pages);
    return out;
  }
  return node;
}

module.exports = {
  MAX_NODES,
  MAX_DEPTH,
  TemplateError,
  resolvePath,
  renderString,
  expandTemplate,
  fillPageTokens,
};
