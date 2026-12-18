/**
 * اختبارات نص رسالة تسليم التفعيل (server/activationMessageCore.js).
 *
 * التشغيل: `npm test`.
 *
 * بتغطي النص والمفتاح (on/off) — مش بتغطي الإرسال نفسه ولا قاعدة البيانات.
 * الإرسال مقفول افتراضياً في الكود، فمفيش أي رسالة بتطلع قبل ما صاحب المتجر
 * يعتمد النص ويشغّل ACTIVATION_EMAIL=on.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildActivationMessage, shouldSendActivationEmail } from './activationMessageCore.js';

const lines = [
  { product_name: 'شدات ببجي', tier_name: '660 شدة', fields: { player_id: '51234567', region: 'ME' } },
  { product_name: 'شات جي بي تي بلس', tier_name: 'شهر', fields: { account_email: 'a@b.com' } },
];

test('المفتاح مقفول إلا لما يكون on', () => {
  assert.equal(shouldSendActivationEmail(undefined), false);
  assert.equal(shouldSendActivationEmail(''), false);
  assert.equal(shouldSendActivationEmail('off'), false);
  assert.equal(shouldSendActivationEmail('1'), false);
  assert.equal(shouldSendActivationEmail('on'), true);
  assert.equal(shouldSendActivationEmail(' ON '), true);
});

test('النص فيه اسم العميل وكل بيانات التفعيل بأسماء مفهومة', () => {
  const msg = buildActivationMessage({ customerName: 'عبير', invoiceRef: '048aa661', lines });
  assert.equal(msg.hasDetails, true);
  assert.match(msg.text, /عبير/);
  assert.match(msg.text, /شدات ببجي — 660 شدة/);
  assert.match(msg.text, /آيدي اللاعب: 51234567/);
  assert.match(msg.text, /المنطقة \/ السيرفر: ME/);
  assert.match(msg.text, /بريد الحساب: a@b\.com/);
  assert.match(msg.text, /048aa661/);
});

test('مفيش وعود بمواعيد تسليم ولا ضمانات مش مكتوبة في سياسة المتجر', () => {
  const msg = buildActivationMessage({ customerName: 'x', lines });
  const all = `${msg.subject}\n${msg.text}\n${msg.html}`;
  for (const banned of ['خلال', 'ضمان', 'مضمون', 'استرداد', '24 ساعة', 'فوراً']) {
    assert.equal(all.includes(banned), false, `النص فيه وعد/كلمة ممنوعة: ${banned}`);
  }
});

test('مفيش أي بيانات دفع ولا روابط دفع في الرسالة', () => {
  const msg = buildActivationMessage({ customerName: 'x', lines });
  const all = `${msg.text}\n${msg.html}`;
  assert.equal(/paypal/i.test(all), false);
  assert.equal(/بطاقة|card number|cvv/i.test(all), false);
  assert.equal(/pay\//i.test(all), false);
});

test('قيم العميل بتتهرب في HTML (مفيش حقن)', () => {
  const msg = buildActivationMessage({
    customerName: '<b>x</b>',
    lines: [{ product_name: 'لعبة', fields: { player_id: '<script>alert(1)</script>' } }],
  });
  assert.equal(msg.html.includes('<script>'), false);
  assert.match(msg.html, /&lt;script&gt;/);
});

test('الحقول الفاضية مش بتظهر، والبند اللي مالوش بيانات بيتشال', () => {
  const msg = buildActivationMessage({
    lines: [
      { product_name: 'لعبة', fields: { player_id: '123', region: '   ' } },
      { product_name: 'منتج بدون بيانات', fields: {} },
    ],
  });
  assert.match(msg.text, /آيدي اللاعب: 123/);
  assert.equal(msg.text.includes('المنطقة'), false);
  assert.equal(msg.text.includes('منتج بدون بيانات'), false);
});

test('طلب مالوش بيانات تفعيل: hasDetails = false (مش بنبعت رسالة فاضية)', () => {
  const msg = buildActivationMessage({ customerName: 'x', lines: [] });
  assert.equal(msg.hasDetails, false);
});

test('من غير اسم: تحية عامة بدون «أهلاً ،»', () => {
  const msg = buildActivationMessage({ lines });
  assert.match(msg.text, /^أهلاً،/);
});
