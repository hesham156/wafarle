import test from 'node:test';
import assert from 'node:assert/strict';
import { indexNowPayload, INDEXNOW_KEY } from './indexNowPayload.js';

test('الجسم فيه النطاق والمفتاح وقائمة الروابط', () => {
  const p = indexNowPayload(['https://wafarly.store/p/netflix'], 'wafarly.store');
  assert.equal(p.host, 'wafarly.store');
  assert.equal(p.key, INDEXNOW_KEY);
  assert.deepEqual(p.urlList, ['https://wafarly.store/p/netflix']);
});

test('النطاق بينضف من البروتوكول والسلاش', () => {
  assert.equal(indexNowPayload([], 'https://wafarly.store/').host, 'wafarly.store');
});

test('الروابط المكررة والغريبة بتتشال', () => {
  const p = indexNowPayload(
    ['https://wafarly.store/a', 'https://wafarly.store/a', '  https://wafarly.store/b  ', '/p/x', '', null],
    'wafarly.store',
  );
  assert.deepEqual(p.urlList, ['https://wafarly.store/a', 'https://wafarly.store/b']);
});

test('keyLocation بيتبعت لما يبقى موجود', () => {
  const p = indexNowPayload(['https://wafarly.store/'], 'wafarly.store', 'k', 'https://wafarly.store/k.txt');
  assert.equal(p.keyLocation, 'https://wafarly.store/k.txt');
  assert.equal(indexNowPayload(['https://wafarly.store/'], 'wafarly.store').keyLocation, undefined);
});

test('حد أقصى 10 آلاف رابط في الطلب', () => {
  const many = Array.from({ length: 10005 }, (_, i) => `https://wafarly.store/p/${i}`);
  assert.equal(indexNowPayload(many, 'wafarly.store').urlList.length, 10000);
});

test('المفتاح 8 أحرف على الأقل وأرقام/حروف إنجليزي (شرط IndexNow)', () => {
  assert.match(INDEXNOW_KEY, /^[a-zA-Z0-9-]{8,128}$/);
});

import { changedUrls } from './indexNowPayload.js';

test('الروابط الجديدة والمتغيّرة بس هي اللي تتبعت', () => {
  const prev = { 'https://wafarly.store/p/a': '2026-12-01', 'https://wafarly.store/p/b': '2026-12-01' };
  const now = { 'https://wafarly.store/p/a': '2026-12-01', 'https://wafarly.store/p/b': '2026-12-19', 'https://wafarly.store/p/c': '2026-12-19' };
  assert.deepEqual(changedUrls(now, prev), ['https://wafarly.store/p/b', 'https://wafarly.store/p/c']);
});

test('مفيش تغيير = مفيش بلاغ', () => {
  const same = { 'https://wafarly.store/p/a': '2026-12-01' };
  assert.deepEqual(changedUrls(same, { ...same }), []);
});

test('أول مرة (مفيش حالة سابقة) كل الروابط بتتبعت', () => {
  assert.equal(changedUrls({ 'https://wafarly.store/': 'v1', 'https://wafarly.store/p/a': '2026-12-01' }, null).length, 2);
});

test('الرابط اللي اتشال من الموقع ما بيتبعتش', () => {
  const prev = { 'https://wafarly.store/p/old': '2026-12-01' };
  assert.deepEqual(changedUrls({ 'https://wafarly.store/p/new': '2026-12-19' }, prev), ['https://wafarly.store/p/new']);
});
