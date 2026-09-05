const { chromium } = require('playwright');

const APP = 'file://' + require('path').resolve(__dirname, '..', 'index.html');
// حدّد CHROMIUM_PATH إن لم يعثر Playwright على المتصفّح تلقائياً
const LAUNCH = process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {};
let fails = 0;
const ok = (n, c, x) => { console.log((c ? '  ✓ ' : '  ✗ ') + n + (c ? '' : '  → ' + x)); if (!c) fails++; };

(async () => {
  const b = await chromium.launch(LAUNCH);
  const ctx = await b.newContext();
  const errors = [];

  // يفتح اللوحة ببيانات معيّنة ويعيد نصوصها
  async function open(periods, label) {
    const p = await ctx.newPage();
    p.on('pageerror', e => errors.push(label + ': ' + e.message));
    await p.goto(APP);
    await p.evaluate(ps => {
      const d = Store.load(); d.periods = [];
      ps.forEach(s => Store.addPeriod(d, s, null));
      d.security = { pinHash: null, salt: null };
      Store.save(d); sessionStorage.clear();
    }, periods);
    await p.reload(); await p.waitForTimeout(300);
    for (let i = 0; i < 5; i++) await p.click('#brand');
    await p.waitForTimeout(200);
    const creating = (await p.textContent('#pinTitle')).includes('أنشئ');
    for (const k of ['1','2','3','4']) await p.click(`#keypad [data-k="${k}"]`);
    await p.waitForTimeout(250);
    if (creating) { for (const k of ['1','2','3','4']) await p.click(`#keypad [data-k="${k}"]`); }
    await p.waitForTimeout(600);
    return p;
  }

  const T = '2026-09-05'; // اليوم في بيئة الاختبار

  console.log('\n[ أثناء نزول الدورة ]');
  // دورة بدأت أمس
  let p1 = await open(['2026-07-10','2026-08-07','2026-09-04'], 'period');
  ok('اللوحة مفتوحة', await p1.isVisible('#advPanel.open'));
  ok('الخلاصة وردية (أيام الدورة)', (await p1.getAttribute('#verdict', 'class')).includes('period'));
  ok('نص أيام الدورة', (await p1.textContent('#verdictBig')).includes('أيام الدورة'));
  ok('يخبر متى تبدأ الخصوبة', (await p1.textContent('#verdictTxt')).includes('نافذة الخصوبة تبدأ'));
  ok('لا "2 يوم" في النص', !/\b2 يوم\b/.test(await p1.textContent('#verdictTxt')));

  console.log('\n[ يوم التبويض بالضبط ]');
  // تبويض اليوم ⇒ الدورة القادمة بعد 14 يوم ⇒ بدأت قبل 14 يوم من دورة 28
  let p2 = await open(['2026-07-25','2026-08-22'], 'ovul');
  const big2 = await p2.textContent('#verdictBig');
  ok('يوم التبويض معلن', big2.includes('التبويض'), big2);
  ok('الخلاصة خضراء', (await p2.getAttribute('#verdict', 'class')).includes('high'));
  const chance2 = await p2.textContent('#verdictChip');
  ok('يعرض أعلى احتمالية', /2[0-9]%/.test(chance2), chance2);

  console.log('\n[ دورة متأخرة ]');
  let p3 = await open(['2026-06-15','2026-07-13'], 'late');   // متوقّعة 2026-08-10
  const chip3 = await p3.textContent('#verdictChip');
  ok('يعلن التأخر', chip3.includes('متأخرة'), chip3);
  ok('يقترح اختبار الحمل',
    (await p3.textContent('#panelInsights')).includes('اختبار الحمل'));
  // الصفحة الرئيسية أيضاً
  await p3.click('#panelClose'); await p3.waitForTimeout(300);
  ok('الصفحة الرئيسية تُظهر التأخر', (await p3.textContent('#statusHeadline')).includes('متأخرة'));

  console.log('\n[ بدون بيانات ]');
  let p4 = await open([], 'empty');
  ok('اللوحة تعمل بلا بيانات', await p4.isVisible('#advPanel.open'));
  ok('رسالة واضحة', (await p4.textContent('#verdictBig')).includes('بانتظار'));
  ok('لا انهيار في أفضل الأيام', (await p4.textContent('#bestDays')).length > 5);

  console.log('\n[ المزامنة بين جهازين ]');
  // نستخدم زرّ المزامنة الحقيقي في اللوحة بدل بناء الرابط يدوياً
  await p1.evaluate(() => document.getElementById('advPanel').classList.add('open'));
  await p1.click('#btnSync');
  await p1.waitForTimeout(200);
  const link = await p1.inputValue('#syncText');
  ok('الرابط صالح (لا "null" في بدايته)', !link.startsWith('null'), link.slice(0, 30));
  const dev2 = await b.newContext();                 // "جهاز" جديد: تخزين منفصل
  const p5 = await dev2.newPage();
  p5.on('pageerror', e => errors.push('sync: ' + e.message));
  p5.on('dialog', d => d.accept());                  // موافقة على الاستبدال
  await p5.goto(APP);
  ok('الجهاز الثاني فارغ', await p5.evaluate(() => Store.load().periods.length) === 0);
  await p5.goto(link);
  await p5.waitForTimeout(600);
  ok('استُوردت الدورات', await p5.evaluate(() => Store.load().periods.length) === 3);
  ok('السجلّ يعرضها', (await p5.textContent('#periodCount')).includes('3'));
  ok('الرابط نُظّف', !p5.url().includes('#s='));
  ok('لم تُنقل بيانات الرمز', await p5.evaluate(() => !Store.load().security.pinHash));

  console.log('\n[ الأخطاء ]');
  ok('لا أخطاء', errors.length === 0, errors.join(' | '));

  await b.close();
  console.log('\n' + (fails ? `فشل ${fails}` : 'كل السيناريوهات نجحت ✓'));
  process.exit(fails ? 1 : 0);
})();
