const { chromium } = require('playwright');

const APP = 'file://' + require('path').resolve(__dirname, '..', 'index.html');
// حدّد CHROMIUM_PATH إن لم يعثر Playwright على المتصفّح تلقائياً
const LAUNCH = process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {};


let fails = 0;
const ok = (n, c, x) => { console.log((c ? '  ✓ ' : '  ✗ ') + n + (c ? '' : '  → ' + x)); if (!c) fails++; };

(async () => {
  const browser = await chromium.launch(LAUNCH);
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

  await page.goto(APP);
  await page.waitForTimeout(400);

  console.log('\n[ الحالة الأولى — بدون بيانات ]');
  ok('لا أخطاء جافاسكربت', errors.length === 0, errors.join(' | '));
  ok('العنوان صحيح', (await page.title()).includes('رفيقة'));
  ok('الاتجاه RTL', await page.getAttribute('html', 'dir') === 'rtl');
  ok('رسالة الترحيب', (await page.textContent('#statusSub')).includes('سجّلي'));
  ok('السجلّ فارغ', (await page.textContent('#periodList')).includes('لم تسجّلي'));
  ok('اللوحة مخفية', !(await page.isVisible('#advPanel')));

  // لا يوجد أي أثر ظاهر للوحة الزوج
  const visibleText = await page.evaluate(() => document.body.innerText);
  const leaks = ['لوحة', 'التبويض', 'الخصوبة', 'الجماع', 'الحمل', 'الزوج', 'رمز'].filter(w => visibleText.includes(w));
  ok('لا تسريب لكلمات اللوحة في النص الظاهر', leaks.length === 0, 'ظهرت: ' + leaks.join(','));

  console.log('\n[ تسجيل الدورات ]');
  await page.click('#btnToday');
  await page.waitForTimeout(250);
  ok('تم تسجيل اليوم', (await page.textContent('#periodCount')).includes('1'));
  ok('ظهر تنبيه', await page.isVisible('.toast.show'));
  await page.click('#btnToday');
  await page.waitForTimeout(200);
  ok('يمنع التكرار', (await page.textContent('#periodCount')).includes('1'));

  // حقن ٤ دورات منتظمة عبر واجهة الإدخال اليدوي
  await page.evaluate(() => {
    const d = Store.load();
    d.periods = [];
    ['2026-06-01','2026-06-29','2026-07-27','2026-08-24'].forEach(s => Store.addPeriod(d, s, null));
    d.settings.name = 'نورة';
    Store.save(d);
  });
  await page.reload();
  await page.waitForTimeout(400);
  ok('٤ دورات في السجلّ', (await page.textContent('#periodCount')).includes('4'));
  const headline = await page.textContent('#statusHeadline');
  ok('يظهر الاسم في الترحيب', headline.includes('نورة'), headline);
  ok('يعرض موعد الدورة القادمة', /الدورة القادمة/.test(headline), headline);
  ok('حلقة اليوم تعمل', (await page.textContent('#ringDay')).trim() !== '—');

  console.log('\n[ التقويم البسيط ]');
  const basicPhases = await page.evaluate(() =>
    [...document.querySelectorAll('#calGrid .cal-day')].map(c => c.className).join(' '));
  ok('يعرض أيام الدورة', basicPhases.includes('p-menstrual'));
  ok('لا يعرض الخصوبة/التبويض للزوجة',
    !basicPhases.includes('p-fertile') && !basicPhases.includes('p-ovulation') && !basicPhases.includes('p-peak'));
  await page.click('#calNext');
  await page.waitForTimeout(150);
  ok('التنقّل بين الأشهر يعمل', (await page.textContent('#calMonth')).length > 3);

  console.log('\n[ الدخول السرّي ]');
  ok('لا نافذة رمز قبل النقرات', !(await page.isVisible('#pinModal.open')));
  for (let i = 0; i < 3; i++) await page.click('#brand');
  await page.waitForTimeout(100);
  ok('٣ نقرات لا تفتح شيئاً', !(await page.isVisible('#pinModal.open')));
  for (let i = 0; i < 2; i++) await page.click('#brand');
  await page.waitForTimeout(300);
  ok('٥ نقرات تفتح نافذة الرمز', await page.isVisible('#pinModal.open'));
  ok('أول مرة = إنشاء رمز', (await page.textContent('#pinTitle')).includes('أنشئ'));

  // إنشاء الرمز 1234 مع تأكيد خاطئ أولاً
  for (const k of ['1','2','3','4']) await page.click(`#keypad [data-k="${k}"]`);
  await page.waitForTimeout(300);
  ok('ينتقل لتأكيد الرمز', (await page.textContent('#pinTitle')).includes('أعد'));
  for (const k of ['9','9','9','9']) await page.click(`#keypad [data-k="${k}"]`);
  await page.waitForTimeout(400);
  ok('يرفض التأكيد غير المطابق', (await page.textContent('#pinError')).includes('غير متطابق'));
  for (const k of ['1','2','3','4']) await page.click(`#keypad [data-k="${k}"]`);
  await page.waitForTimeout(300);
  for (const k of ['1','2','3','4']) await page.click(`#keypad [data-k="${k}"]`);
  await page.waitForTimeout(500);
  ok('اللوحة فُتحت بعد إنشاء الرمز', await page.isVisible('#advPanel.open'));
  ok('الرمز مخزّن مشفّراً', await page.evaluate(() => {
    const s = Store.load().security;
    return !!s.pinHash && s.pinHash.length === 64 && !JSON.stringify(s).includes('1234');
  }));

  console.log('\n[ لوحة الزوج ]');
  ok('الخلاصة ظاهرة', (await page.textContent('#verdictBig')).length > 2);
  ok('أفضل أيام الجماع (٨ أيام)', await page.evaluate(() => document.querySelectorAll('#bestDays .day-row').length) === 8);
  ok('توجد أيام ذهبية', await page.evaluate(() => document.querySelectorAll('#bestDays .day-row.golden').length) === 3);
  ok('الخطة المقترحة ظاهرة', (await page.textContent('#planBox')).includes('يوم بعد يوم'));
  ok('جدول الأشهر القادمة', await page.evaluate(() => document.querySelectorAll('#fcTable tbody tr').length) >= 5);
  ok('رؤى المساعد', await page.evaluate(() => document.querySelectorAll('#panelInsights .insight').length) >= 2);
  ok('دقة التوقّع معروضة', /%/.test(await page.textContent('#confVal')));
  const fullPhases = await page.evaluate(() =>
    [...document.querySelectorAll('#pCalGrid .cal-day')].map(c => c.className).join(' '));
  ok('تقويم اللوحة يعرض التبويض', fullPhases.includes('p-ovulation'));
  ok('تقويم اللوحة يعرض الخصوبة', fullPhases.includes('p-fertile'));
  ok('تقويم اللوحة يعرض الذروة', fullPhases.includes('p-peak'));

  // المزامنة
  await page.click('#btnSync');
  await page.waitForTimeout(200);
  const link = await page.inputValue('#syncText');
  ok('رابط المزامنة مولَّد', link.includes('#s='));
  ok('الرابط يفكّ ترميزه بشكل صحيح', await page.evaluate(l => {
    const p = Store.decodeSync(l.split('#s=')[1]);
    return p.periods.length === 4 && p.settings.name === 'نورة';
  }, link));

  console.log('\n[ الإغلاق وإعادة القفل ]');
  await page.click('#panelClose');
  await page.waitForTimeout(300);
  ok('اللوحة أُغلقت', !(await page.isVisible('#advPanel.open')));
  ok('لا يبقى أثر في الرابط', !page.url().includes('#'));

  // خلال نفس الجلسة: يفتح بدون رمز
  for (let i = 0; i < 5; i++) await page.click('#brand');
  await page.waitForTimeout(300);
  ok('نفس الجلسة تفتح بدون رمز', await page.isVisible('#advPanel.open'));
  await page.click('#panelClose');

  // بعد إغلاق التبويب: يطلب الرمز مجدداً
  const page2 = await ctx.newPage();
  await page2.goto(APP);
  await page2.waitForTimeout(300);
  await page2.evaluate(() => sessionStorage.clear());
  await page2.reload();
  await page2.waitForTimeout(400);
  for (let i = 0; i < 5; i++) await page2.click('#brand');
  await page2.waitForTimeout(300);
  ok('جلسة جديدة تطلب الرمز', await page2.isVisible('#pinModal.open'));
  ok('الوضع = تحقّق', (await page2.textContent('#pinTitle')).includes('أدخل'));

  for (const k of ['0','0','0','0']) await page2.click(`#keypad [data-k="${k}"]`);
  await page2.waitForTimeout(400);
  ok('يرفض الرمز الخاطئ', (await page2.textContent('#pinError')).includes('غير صحيح'));
  ok('اللوحة لم تُفتح', !(await page2.isVisible('#advPanel.open')));
  for (const k of ['1','2','3','4']) await page2.click(`#keypad [data-k="${k}"]`);
  await page2.waitForTimeout(500);
  ok('يقبل الرمز الصحيح', await page2.isVisible('#advPanel.open'));

  // اختبار انحدار: كانت كل وحدة تحمل نسخة مستقلة من البيانات،
  // فيمحو حفظُ الصفحة الرئيسية رمزَ الدخول الذي كتبته وحدة الدخول السرّي.
  console.log('\n[ ثبات الرمز عند تعديل البيانات ]');
  await page2.click('#panelClose');
  await page2.waitForTimeout(250);
  const hashBefore = await page2.evaluate(() => Store.load().security.pinHash);
  ok('الرمز محفوظ قبل التعديل', !!hashBefore);
  await page2.click('#btnToday');
  await page2.waitForTimeout(350);
  const hashAfter = await page2.evaluate(() => Store.load().security.pinHash);
  ok('الرمز باقٍ بعد تسجيل دورة', !!hashAfter && hashAfter === hashBefore);
  await page2.click('#btnSaveSettings');
  await page2.waitForTimeout(350);
  ok('الرمز باقٍ بعد حفظ الإعدادات',
    await page2.evaluate(() => Store.load().security.pinHash) === hashBefore);
  await page2.evaluate(() => sessionStorage.clear());
  await page2.reload();
  await page2.waitForTimeout(350);
  for (let i = 0; i < 5; i++) await page2.click('#brand');
  await page2.waitForTimeout(300);
  ok('اللوحة ما زالت محميّة برمز', (await page2.textContent('#pinTitle')).includes('أدخل'));

  console.log('\n[ اللاحقة السرّية ]');
  const page3 = await ctx.newPage();
  await page3.goto(APP + '#rf');
  await page3.waitForTimeout(500);
  ok('#rf يفتح نافذة الرمز', await page3.isVisible('#pinModal.open'));
  ok('اللاحقة تُمسح من الرابط', !page3.url().includes('#rf'));

  console.log('\n[ الأخطاء ]');
  ok('لا أخطاء طوال الاختبار', errors.length === 0, errors.slice(0, 4).join(' | '));

  
  

  await browser.close();
  console.log('\n' + '='.repeat(46));
  console.log(fails ? `فشل ${fails} اختبار` : 'كل اختبارات المتصفّح نجحت ✓');
  console.log('='.repeat(46));
  process.exit(fails ? 1 : 0);
})();
