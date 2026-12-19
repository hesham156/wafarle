/**
 * توزيع خصم كود على وحدات الطلب (وحدة = نسخة واحدة من بند في السلة).
 *
 * ليه: الفاتورة بتتولد من بنودها، والخصم لحد دلوقتي بيتسجل في ملاحظة نصية بس.
 * يعني العميل اللي دفع 90 بكود بيشوف بنود مجموعها 100، وتقرير الأرباح (اللي
 * بيجمع بنود الفواتير) بيزوّد الإيراد بقيمة الخصم، والاشتراك بيتسجل بسعر
 * ما اتدفعش. التوزيع ده بيخلّي مجموع البنود = المبلغ المدفوع بالظبط.
 *
 * القواعد:
 *   - التوزيع نسبي على قيمة كل وحدة.
 *   - بالهللة (سنت)، ومجموع الأنصبة = الخصم بالظبط: الباقي من التقريب بيتوزع
 *     وحدة هللة على أكبر الوحدات (ترتيب ثابت: القيمة تنازلياً ثم الترتيب الأصلي).
 *   - الخصم بينحصر بين 0 وإجمالي الطلب، فمستحيل يطلع مبلغ سالب.
 */

const cents = (n) => Math.round(Number(n) * 100);
const toSar = (c) => Math.round(c) / 100;

/**
 * @param {{quantity?: number, unit_price?: number|string}[]} lines بنود الطلب
 * @param {number|string} discountSar قيمة الخصم بالريال
 * @returns {{grossCents: number, discountCents: number, units: {lineIndex: number, grossCents: number, discountCents: number, amountCents: number}[]}}
 */
export function allocateDiscount(lines, discountSar) {
  const list = Array.isArray(lines) ? lines : [];
  const units = [];
  list.forEach((line, lineIndex) => {
    const qty = Math.max(0, Math.floor(Number(line?.quantity) || 0));
    const unitCents = Math.max(0, cents(line?.unit_price));
    for (let i = 0; i < qty; i += 1) {
      units.push({ lineIndex, grossCents: unitCents, discountCents: 0, amountCents: unitCents });
    }
  });

  const grossCents = units.reduce((sum, u) => sum + u.grossCents, 0);
  const wanted = Math.max(0, cents(discountSar));
  const discountCents = Math.min(wanted, grossCents);
  if (!units.length || discountCents <= 0) {
    return { grossCents, discountCents: 0, units };
  }

  // النصيب النسبي لكل وحدة (لأسفل)، والباقي على أكبر الوحدات
  let assigned = 0;
  units.forEach((u, i) => {
    u.discountCents = Math.floor((discountCents * u.grossCents) / grossCents);
    u._i = i;
    assigned += u.discountCents;
  });
  const order = [...units].sort((a, b) => (b.grossCents - a.grossCents) || (a._i - b._i));
  let k = 0;
  while (assigned < discountCents) {
    order[k % order.length].discountCents += 1;
    assigned += 1;
    k += 1;
  }
  // لو التقريب لفوق زوّد عن الخصم (مش بيحصل مع floor، لكن نضمن)
  let excess = units.reduce((s, u) => s + u.discountCents, 0) - discountCents;
  while (excess > 0) {
    const target = order.find((u) => u.discountCents > 0);
    if (!target) break;
    target.discountCents -= 1;
    excess -= 1;
  }

  units.forEach((u) => {
    u.amountCents = Math.max(0, u.grossCents - u.discountCents);
    delete u._i;
  });
  return { grossCents, discountCents, units };
}

/** نفس التوزيع لكن بالريال (للاستخدام في الردود والتقارير) */
export function allocateDiscountSar(lines, discountSar) {
  const { grossCents, discountCents, units } = allocateDiscount(lines, discountSar);
  return {
    gross: toSar(grossCents),
    discount: toSar(discountCents),
    net: toSar(grossCents - discountCents),
    units: units.map((u) => ({
      lineIndex: u.lineIndex,
      gross: toSar(u.grossCents),
      discount: toSar(u.discountCents),
      amount: toSar(u.amountCents),
    })),
  };
}
