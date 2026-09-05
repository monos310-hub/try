/* اختبارات محرّك التنبؤ — التشغيل: node tests/engine.test.js */
const E = require('../assets/js/engine.js');

let pass = 0, fail = 0;
function check(name, cond, extra) {
  if (cond) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + (extra ? '  →  ' + extra : '')); }
}
function eq(name, actual, expected) {
  check(name, actual === expected, 'expected ' + expected + ', got ' + actual);
}
function group(t) { console.log('\n' + t); }

/* ---------- أدوات التاريخ ---------- */
group('أدوات التاريخ');
eq('addDays يتخطى نهاية الشهر', E.addDays('2026-01-30', 5), '2026-02-04');
eq('addDays بالسالب', E.addDays('2026-03-02', -5), '2026-02-25');
eq('diffDays موجب', E.diffDays('2026-01-01', '2026-01-29'), 28);
eq('diffDays سالب', E.diffDays('2026-01-29', '2026-01-01'), -28);
eq('سنة كبيسة', E.addDays('2028-02-28', 1), '2028-02-29');
eq('عبور رأس السنة', E.addDays('2026-12-31', 1), '2027-01-01');

/* ---------- إحصاءات ---------- */
group('الإحصاءات');
eq('المتوسط', E.mean([28, 30, 26]), 28);
check('الانحراف المعياري صفر لقيم متطابقة', E.stdDev([28, 28, 28]) === 0);
check('المتوسط المرجّح يميل للأحدث', E.weightedMean([20, 30], 6) > 25);

/* ---------- دورة منتظمة 28 يوم ---------- */
group('دورة منتظمة (28 يوم)');
const regular = {
  settings: { cycleLength: 28, periodLength: 5, lutealPhase: 14 },
  periods: [
    { start: '2026-06-01', end: '2026-06-05' },
    { start: '2026-06-29', end: '2026-07-03' },
    { start: '2026-07-27', end: '2026-07-31' },
    { start: '2026-08-24', end: '2026-08-28' }
  ]
};
let r = E.analyze(regular, { today: '2026-09-05' });
eq('متوسط الدورة = 28', r.avgCycle, 28);
eq('الانحراف = 0', r.deviation, 0);
eq('التصنيف منتظمة', r.regularity, 'regular');
eq('الدورة القادمة', r.nextPeriod, '2026-09-21');
eq('اليوم من الدورة', r.currentCycleDay, 13);
eq('يوم التبويض القادم', r.nextOvulation, '2026-09-07');
eq('باقي على التبويض', r.daysToOvulation, 2);
check('الثقة عالية', r.confidence >= 80, 'confidence=' + r.confidence);

// التبويض = بداية الدورة القادمة - 14
eq('التبويض = القادمة ناقص 14', E.diffDays(r.nextOvulation, r.nextPeriod), 14);

group('نافذة الخصوبة وأفضل الأيام');
const tc = r.targetCycle;
eq('بداية نافذة الخصوبة', tc.fertileStart, '2026-09-02');
eq('نهاية نافذة الخصوبة', tc.fertileEnd, '2026-09-08');
eq('عدد أيام أفضل الجماع', r.bestDays.length, 8);
const bestSorted = r.bestDays.slice().sort((a, b) => b.chance - a.chance);
eq('أعلى يوم هو قبل التبويض بيوم', bestSorted[0].offset, -1);
eq('الأيام الذهبية ثلاثة', r.plan.goldenDays.length, 3);
eq('اليوم الذهبي الأخير هو التبويض', r.plan.goldenDays[2], tc.ovulation);
check('كل أيام النافذة لها احتمالية > 0',
  r.bestDays.filter(d => d.offset >= -5 && d.offset <= 1).every(d => d.chance > 0));

group('فهرس الأيام');
eq('يوم التبويض مُعلَّم', r.dayIndex['2026-09-07'].phase, 'ovulation');
eq('يوم قبل التبويض = ذروة', r.dayIndex['2026-09-06'].phase, 'peak');
eq('اليوم الأول للدورة = حيض', r.dayIndex['2026-09-21'].phase, 'menstrual');
eq('الدورة القادمة معلَّمة كمتوقّعة', r.dayIndex['2026-09-21'].predicted, true);
eq('دورة سابقة ليست متوقّعة', r.dayIndex['2026-08-24'].predicted, false);
eq('يوم بعد التبويض بأسبوع = أصفري', r.dayIndex['2026-09-14'].phase, 'luteal');
eq('اليوم الحالي مُعلَّم', r.dayIndex['2026-09-05'].isToday, true);

/* ---------- دورة غير منتظمة ---------- */
group('دورة غير منتظمة');
const irregular = {
  settings: { cycleLength: 28, periodLength: 5, lutealPhase: 14 },
  periods: [
    { start: '2026-05-01' }, { start: '2026-05-25' }, // 24
    { start: '2026-06-28' },                          // 34
    { start: '2026-07-20' },                          // 22
    { start: '2026-08-22' }                           // 33
  ]
};
let ir = E.analyze(irregular, { today: '2026-09-05' });
eq('التصنيف غير منتظمة', ir.regularity, 'irregular');
check('الانحراف كبير', ir.deviation > 4.5, 'dev=' + ir.deviation);
check('هامش عدم اليقين > 0', ir.uncertainty > 0, 'u=' + ir.uncertainty);
check('الثقة أقل من المنتظمة', ir.confidence < r.confidence,
  ir.confidence + ' vs ' + r.confidence);
check('النافذة الموسّعة أوسع من الأساسية',
  E.diffDays(ir.targetCycle.fertileStartWide, ir.targetCycle.fertileStart) === ir.uncertainty);
check('رؤية تحذيرية عن عدم الانتظام',
  ir.insights.some(i => i.title.includes('غير منتظمة')));

/* ---------- بيانات ناقصة ---------- */
group('حالات حدّية');
let empty = E.analyze({ periods: [] }, { today: '2026-09-05' });
eq('لا بيانات', empty.hasData, false);
check('توجد رسالة إرشادية', empty.insights.length > 0);
check('لا يتعطّل بدون بيانات', Array.isArray(empty.cycles));

let one = E.analyze({ periods: [{ start: '2026-08-24' }] }, { today: '2026-09-05' });
eq('دورة واحدة: يعتمد الافتراضي 28', one.avgCycle, 28);
eq('لم يتعلّم بعد', one.learned, false);
check('يتنبأ رغم ذلك', !!one.nextPeriod && !!one.nextOvulation);
check('يطلب تسجيل المزيد', one.insights.some(i => i.title.includes('تقديرية')));

// ترتيب عشوائي وتكرارات
let messy = E.analyze({
  periods: [
    { start: '2026-07-27' }, { start: '2026-06-01' },
    { start: '2026-08-24' }, { start: '2026-08-24' }, { start: '2026-06-29' }
  ]
}, { today: '2026-09-05' });
eq('يرتّب ويزيل التكرار', messy.periodsCount, 4);
eq('نفس نتيجة المرتّبة', messy.nextPeriod, '2026-09-21');

// قيم شاذة
let outlier = E.analyze({
  periods: [
    { start: '2026-01-01' }, { start: '2026-01-29' },
    { start: '2026-06-01' },  // فجوة 123 يوم = شاذة
    { start: '2026-06-29' }, { start: '2026-07-27' }
  ]
}, { today: '2026-08-01' });
eq('تم رصد قيمة شاذة', outlier.outliers.length, 1);
eq('المتوسط لم يتأثر بالشاذة', outlier.avgCycle, 28);

// تأخر الدورة
let late = E.analyze({
  periods: [{ start: '2026-07-01' }, { start: '2026-07-29' }]
}, { today: '2026-09-01' });
check('يرصد تأخر الدورة', late.lateDays >= 3, 'late=' + late.lateDays);
check('ينبّه لاختبار الحمل', late.insights.some(i => i.text.includes('اختبار الحمل')));

// طور أصفري مخصّص
let luteal12 = E.analyze({
  settings: { lutealPhase: 12 },
  periods: [{ start: '2026-08-01' }, { start: '2026-08-29' }]
}, { today: '2026-09-05' });
eq('الطور الأصفري 12 يوم', E.diffDays(luteal12.nextOvulation, luteal12.nextPeriod), 12);

console.log('\n' + '='.repeat(46));
console.log(`النتيجة: ${pass} نجحت، ${fail} فشلت`);
console.log('='.repeat(46));
process.exit(fail ? 1 : 0);
