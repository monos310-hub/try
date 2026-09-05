/*
 * engine.js — محرّك التنبؤ الذكي للدورة الشهرية
 * ------------------------------------------------
 * محرّك حسابي بحت (بدون واجهة) يتعلّم من الدورات المسجّلة ويتنبّأ بـ:
 *   - موعد الدورة القادمة
 *   - يوم التبويض
 *   - نافذة الخصوبة وأفضل أيام الجماع لحدوث الحمل
 *
 * يعمل كـ script عادي (window.CycleEngine) وكـ CommonJS module (للاختبارات).
 */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) { module.exports = api; }
  if (root) { root.CycleEngine = api; }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var MS_DAY = 86400000;

  var DEFAULTS = {
    cycleLength: 28,     // طول الدورة الافتراضي قبل توفّر بيانات
    periodLength: 5,     // عدد أيام نزول الدم
    lutealPhase: 14,     // الطور الأصفري: من التبويض حتى الدورة التالية
    fertileBefore: 5,    // الحيوان المنوي يعيش حتى 5 أيام
    fertileAfter: 1      // البويضة تعيش ~24 ساعة
  };

  /* احتمالية حدوث الحمل عند الجماع في يوم معيّن بالنسبة ليوم التبويض (0 = يوم التبويض).
     مبنية على منحنى Wilcox المعروف في دراسات الخصوبة. القيم تقديرية. */
  var CONCEPTION_CURVE = {
    '-5': 0.08, '-4': 0.13, '-3': 0.18, '-2': 0.24,
    '-1': 0.30, '0': 0.27, '1': 0.09, '2': 0.02
  };

  var MIN_VALID_CYCLE = 15;   // أقل من ذلك = خطأ إدخال غالباً
  var MAX_VALID_CYCLE = 60;   // أكثر من ذلك = دورة غائبة أو خطأ إدخال

  /* ============================ أدوات التاريخ ============================ */

  function parseDate(v) {
    if (v instanceof Date) return new Date(v.getFullYear(), v.getMonth(), v.getDate());
    var parts = String(v).slice(0, 10).split('-').map(Number);
    return new Date(parts[0], parts[1] - 1, parts[2]);
  }

  function key(v) {
    var d = parseDate(v);
    var p = function (n) { return String(n).padStart(2, '0'); };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }

  function addDays(v, n) {
    var d = parseDate(v);
    d.setDate(d.getDate() + n);
    return key(d);
  }

  /* عدد الأيام من a إلى b (موجب إذا كان b بعد a) */
  function diffDays(a, b) {
    return Math.round((parseDate(b).getTime() - parseDate(a).getTime()) / MS_DAY);
  }

  function todayKey() { return key(new Date()); }

  function isValidKey(v) { return /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')); }

  function clamp(n, lo, hi) { return Math.min(hi, Math.max(lo, n)); }

  /* ============================ إحصاءات ============================ */

  function mean(arr) {
    if (!arr.length) return 0;
    return arr.reduce(function (a, b) { return a + b; }, 0) / arr.length;
  }

  function stdDev(arr) {
    if (arr.length < 2) return 0;
    var m = mean(arr);
    var v = mean(arr.map(function (x) { return (x - m) * (x - m); }));
    return Math.sqrt(v);
  }

  /* متوسط مرجّح: الدورات الأحدث لها وزن أكبر (النظام "يتعلّم" الإيقاع الحالي للجسم) */
  function weightedMean(arr, window) {
    var slice = arr.slice(-window);
    if (!slice.length) return 0;
    var total = 0, weights = 0;
    slice.forEach(function (val, i) {
      var w = i + 1;
      total += val * w;
      weights += w;
    });
    return total / weights;
  }

  /* ============================ التحليل الرئيسي ============================ */

  /**
   * @param {Object} data  { periods: [{start, end}], settings: {...} }
   * @param {Object} [opts] { today: 'YYYY-MM-DD', futureCycles: 6 }
   */
  function analyze(data, opts) {
    data = data || {};
    opts = opts || {};

    var settings = Object.assign({}, DEFAULTS, data.settings || {});
    var today = opts.today ? key(opts.today) : todayKey();
    // منسّق تواريخ اختياري تحقنه الواجهة، حتى يبقى المحرّك مستقلاً عن العرض
    var fmt = typeof opts.formatDate === 'function' ? opts.formatDate : function (k) { return k; };
    var futureCount = opts.futureCycles || 8;
    var luteal = clamp(Number(settings.lutealPhase) || DEFAULTS.lutealPhase, 9, 17);

    var periods = (data.periods || [])
      .filter(function (p) { return p && isValidKey(p.start); })
      .map(function (p) {
        return { start: key(p.start), end: isValidKey(p.end) ? key(p.end) : null };
      })
      .sort(function (a, b) { return parseDate(a.start) - parseDate(b.start); });

    // إزالة التكرارات (نفس تاريخ البداية)
    periods = periods.filter(function (p, i, all) {
      return i === 0 || p.start !== all[i - 1].start;
    });

    var result = {
      today: today,
      settings: settings,
      periodsCount: periods.length,
      hasData: periods.length > 0,
      periods: periods
    };

    /* ---- 1) استخراج أطوال الدورات السابقة ---- */
    var allLengths = [];
    var validLengths = [];
    var outliers = [];
    for (var i = 1; i < periods.length; i++) {
      var len = diffDays(periods[i - 1].start, periods[i].start);
      allLengths.push(len);
      if (len >= MIN_VALID_CYCLE && len <= MAX_VALID_CYCLE) validLengths.push(len);
      else outliers.push({ from: periods[i - 1].start, to: periods[i].start, length: len });
    }

    var learned = validLengths.length >= 1;
    var avgCycleRaw = learned
      ? weightedMean(validLengths, 6)
      : (Number(settings.cycleLength) || DEFAULTS.cycleLength);
    var avgCycle = clamp(Math.round(avgCycleRaw), MIN_VALID_CYCLE, MAX_VALID_CYCLE);
    var deviation = stdDev(validLengths.slice(-6));

    result.cycleLengths = allLengths;
    result.validCycleLengths = validLengths;
    result.outliers = outliers;
    result.learned = learned;
    result.avgCycle = avgCycle;
    result.avgCycleExact = Math.round(avgCycleRaw * 10) / 10;
    result.minCycle = validLengths.length ? Math.min.apply(null, validLengths) : avgCycle;
    result.maxCycle = validLengths.length ? Math.max.apply(null, validLengths) : avgCycle;
    result.deviation = Math.round(deviation * 10) / 10;

    /* ---- 2) طول فترة الحيض ---- */
    var periodLens = periods
      .filter(function (p) { return p.end; })
      .map(function (p) { return diffDays(p.start, p.end) + 1; })
      .filter(function (n) { return n >= 1 && n <= 15; });
    var avgPeriodLength = periodLens.length
      ? Math.round(mean(periodLens.slice(-6)))
      : clamp(Number(settings.periodLength) || DEFAULTS.periodLength, 1, 15);
    result.avgPeriodLength = avgPeriodLength;

    /* ---- 3) الانتظام ودرجة الثقة ---- */
    var regularity, regularityLabel;
    if (validLengths.length < 2) { regularity = 'unknown'; regularityLabel = 'غير معروف بعد'; }
    else if (deviation <= 2) { regularity = 'regular'; regularityLabel = 'منتظمة'; }
    else if (deviation <= 4.5) { regularity = 'slightly'; regularityLabel = 'منتظمة نسبياً'; }
    else { regularity = 'irregular'; regularityLabel = 'غير منتظمة'; }
    result.regularity = regularity;
    result.regularityLabel = regularityLabel;

    var base = [30, 50, 68, 80, 86, 90, 93][Math.min(validLengths.length, 6)];
    result.confidence = clamp(Math.round(base - deviation * 3.5), 20, 95);

    // هامش عدم اليقين في يوم التبويض (يتّسع كلما زاد التذبذب)
    var uncertainty = validLengths.length < 2 ? 2 : clamp(Math.round(deviation), 0, 6);
    result.uncertainty = uncertainty;

    if (!periods.length) {
      result.cycles = [];
      result.dayIndex = {};
      result.insights = [{
        level: 'info',
        title: 'ابدئي بتسجيل أول دورة',
        text: 'سجّلي تاريخ أول يوم من آخر دورة، وسيبدأ النظام فوراً بحساب المواعيد. بعد دورتين أو ثلاث يصبح التنبؤ أدق بكثير.'
      }];
      return result;
    }

    /* ---- 4) بناء الدورات (المسجّلة + المتوقّعة) ---- */
    var cycles = [];
    var lastLogged = periods[periods.length - 1];

    function makeCycle(start, nextStart, endOverride, predicted, idx) {
      var ovulation = addDays(nextStart, -luteal);
      return {
        index: idx,
        predicted: predicted,
        start: start,
        end: endOverride || addDays(start, avgPeriodLength - 1),
        nextStart: nextStart,
        length: diffDays(start, nextStart),
        ovulation: ovulation,
        fertileStart: addDays(ovulation, -settings.fertileBefore),
        fertileEnd: addDays(ovulation, settings.fertileAfter),
        fertileStartWide: addDays(ovulation, -(settings.fertileBefore + uncertainty)),
        fertileEndWide: addDays(ovulation, settings.fertileAfter + uncertainty),
        peakStart: addDays(ovulation, -2),
        peakEnd: ovulation
      };
    }

    for (var j = 0; j < periods.length; j++) {
      var start = periods[j].start;
      var nextStart = (j + 1 < periods.length)
        ? periods[j + 1].start
        : addDays(start, avgCycle);
      // لا تجعل نهاية الحيض تتجاوز بداية الدورة التالية
      var loggedEnd = periods[j].end;
      if (loggedEnd && diffDays(loggedEnd, nextStart) <= 0) loggedEnd = addDays(nextStart, -1);
      cycles.push(makeCycle(start, nextStart, loggedEnd, false, j));
    }

    // الدورات المستقبلية المتوقّعة
    for (var k = 1; k <= futureCount; k++) {
      var fStart = addDays(lastLogged.start, Math.round(avgCycleRaw * k));
      var fNext = addDays(lastLogged.start, Math.round(avgCycleRaw * (k + 1)));
      cycles.push(makeCycle(fStart, fNext, null, true, periods.length + k - 1));
    }

    result.cycles = cycles;
    result.currentCycle = cycles.find(function (c) {
      return diffDays(c.start, today) >= 0 && diffDays(today, c.nextStart) > 0;
    }) || cycles[periods.length - 1];

    /* ---- 5) اليوم الحالي ---- */
    result.lastPeriodStart = lastLogged.start;
    var sinceLastLogged = diffDays(lastLogged.start, today);
    result.currentCycleDay = sinceLastLogged >= 0 ? sinceLastLogged + 1 : null;

    var upcoming = cycles.filter(function (c) { return diffDays(today, c.start) > 0; });
    result.nextPeriod = upcoming.length ? upcoming[0].start : null;
    result.daysToPeriod = result.nextPeriod ? diffDays(today, result.nextPeriod) : null;

    var nextOvCycle = cycles.find(function (c) { return diffDays(today, c.ovulation) >= 0; });
    result.nextOvulation = nextOvCycle ? nextOvCycle.ovulation : null;
    result.daysToOvulation = result.nextOvulation ? diffDays(today, result.nextOvulation) : null;
    result.targetCycle = nextOvCycle || result.currentCycle;

    // تأخر الدورة: نقيس من آخر دورة مسجّلة فعلياً، لا من دورة متوقّعة.
    var expectedStart = addDays(lastLogged.start, avgCycle);
    result.expectedNextFromLogged = expectedStart;
    result.lateDays = Math.max(0, diffDays(expectedStart, today));

    /* ---- 6) فهرس الأيام (للتقويم) ---- */
    result.dayIndex = buildDayIndex(cycles, today);
    result.todayInfo = result.dayIndex[today] || { phase: 'unknown', chance: 0 };

    /* ---- 7) أفضل أيام الجماع ---- */
    result.bestDays = buildBestDays(result.targetCycle, today);
    result.plan = buildPlan(result.targetCycle, today);

    /* ---- 8) رؤى المساعد الذكي ---- */
    result.insights = buildInsights(result, fmt);

    return result;
  }

  /* ============================ فهرس الأيام ============================ */

  var PHASE_ORDER = { menstrual: 5, ovulation: 4, peak: 3, fertile: 2, fertileWide: 1, luteal: 0, follicular: 0 };

  function buildDayIndex(cycles, today) {
    var index = {};

    function set(dateKey, info) {
      var prev = index[dateKey];
      if (!prev || PHASE_ORDER[info.phase] >= PHASE_ORDER[prev.phase]) {
        index[dateKey] = Object.assign({}, prev, info);
      } else {
        // نحافظ على معلومات إضافية مثل احتمالية الحمل حتى لو لم تتغيّر المرحلة
        if (info.chance && info.chance > (prev.chance || 0)) prev.chance = info.chance;
      }
    }

    cycles.forEach(function (c) {
      var d, n;

      // المرحلة الأساسية لكامل الدورة
      for (n = 0; n < c.length; n++) {
        d = addDays(c.start, n);
        if (!index[d]) {
          index[d] = {
            phase: n < 14 ? 'follicular' : 'luteal',
            cycleDay: n + 1,
            predicted: c.predicted,
            chance: 0
          };
        } else {
          index[d].cycleDay = n + 1;
        }
      }

      // نافذة الخصوبة الموسّعة (احتمال أقل، تُعرض كتظليل خفيف)
      for (d = c.fertileStartWide; diffDays(d, c.fertileEndWide) >= 0; d = addDays(d, 1)) {
        set(d, { phase: 'fertileWide', cycleDay: diffDays(c.start, d) + 1, predicted: c.predicted });
      }

      // نافذة الخصوبة الأساسية + احتمالية الحمل لكل يوم
      for (d = c.fertileStart; diffDays(d, c.fertileEnd) >= 0; d = addDays(d, 1)) {
        var offset = diffDays(c.ovulation, d);
        set(d, {
          phase: 'fertile',
          cycleDay: diffDays(c.start, d) + 1,
          predicted: c.predicted,
          chance: CONCEPTION_CURVE[String(offset)] || 0,
          offset: offset
        });
      }

      // أفضل ثلاثة أيام (الذروة)
      for (d = c.peakStart; diffDays(d, c.peakEnd) >= 0; d = addDays(d, 1)) {
        set(d, {
          phase: 'peak',
          cycleDay: diffDays(c.start, d) + 1,
          predicted: c.predicted,
          chance: CONCEPTION_CURVE[String(diffDays(c.ovulation, d))] || 0,
          offset: diffDays(c.ovulation, d)
        });
      }

      // يوم التبويض
      set(c.ovulation, {
        phase: 'ovulation',
        cycleDay: diffDays(c.start, c.ovulation) + 1,
        predicted: c.predicted,
        chance: CONCEPTION_CURVE['0'],
        offset: 0
      });

      // أيام الحيض (أعلى أولوية في العرض)
      for (d = c.start; diffDays(d, c.end) >= 0; d = addDays(d, 1)) {
        set(d, {
          phase: 'menstrual',
          cycleDay: diffDays(c.start, d) + 1,
          predicted: c.predicted,
          chance: 0
        });
      }
    });

    Object.keys(index).forEach(function (k) {
      index[k].isPast = diffDays(k, today) > 0;
      index[k].isToday = k === today;
    });

    return index;
  }

  /* ============================ أفضل أيام الجماع ============================ */

  function buildBestDays(cycle, today) {
    if (!cycle) return [];
    var days = [];
    for (var off = -5; off <= 2; off++) {
      var date = addDays(cycle.ovulation, off);
      var chance = CONCEPTION_CURVE[String(off)] || 0;
      days.push({
        date: date,
        offset: off,
        chance: chance,
        percent: Math.round(chance * 100),
        isOvulation: off === 0,
        isPast: diffDays(date, today) > 0,
        isToday: date === today,
        daysAway: diffDays(today, date)
      });
    }
    var sorted = days.slice().sort(function (a, b) { return b.chance - a.chance; });
    sorted.forEach(function (d, i) { d.rank = i + 1; });
    return days;
  }

  /* خطة عملية للجماع خلال نافذة الخصوبة */
  function buildPlan(cycle, today) {
    if (!cycle) return null;
    var top = [addDays(cycle.ovulation, -2), addDays(cycle.ovulation, -1), cycle.ovulation];
    return {
      windowStart: cycle.fertileStart,
      windowEnd: cycle.fertileEnd,
      ovulation: cycle.ovulation,
      goldenDays: top,
      startsIn: diffDays(today, cycle.fertileStart),
      endsIn: diffDays(today, cycle.fertileEnd),
      active: diffDays(cycle.fertileStart, today) >= 0 && diffDays(today, cycle.fertileEnd) >= 0,
      // جماع يوم بعد يوم يحافظ على جودة وعدد الحيوانات المنوية
      rhythm: 'يوم بعد يوم خلال النافذة، ويومياً في الأيام الثلاثة الذهبية'
    };
  }

  /* ============================ رؤى المساعد الذكي ============================ */

  /* صياغة عربية سليمة: يوم واحد / يومين / ٣ أيام / ١٥ يوماً */
  function arDays(n) {
    n = Math.abs(Math.round(n));
    if (n === 0) return 'اليوم';
    if (n === 1) return 'يوم واحد';
    if (n === 2) return 'يومين';
    if (n <= 10) return n + ' أيام';
    return n + ' يوماً';
  }

  function buildInsights(r, fmt) {
    fmt = fmt || function (k) { return k; };
    var out = [];
    var t = r.today;

    // حالة اليوم
    var phase = r.todayInfo.phase;
    if (phase === 'menstrual') {
      out.push({ level: 'info', title: 'اليوم: أيام الدورة',
        text: 'الدورة نازلة حالياً (اليوم ' + (r.todayInfo.cycleDay || r.currentCycleDay) + ' من الدورة). فرصة الحمل شبه معدومة في هذه الأيام.' });
    } else if (phase === 'ovulation') {
      out.push({ level: 'good', title: 'اليوم هو يوم التبويض 🎯',
        text: 'أعلى فرصة للحمل اليوم وأمس. البويضة تعيش من 12 إلى 24 ساعة فقط بعد نزولها.' });
    } else if (phase === 'peak') {
      out.push({ level: 'good', title: 'أنتم في الأيام الذهبية ✨',
        text: 'هذه أعلى ثلاثة أيام في احتمالية حدوث الحمل خلال الشهر كله. احرصوا على الجماع اليوم.' });
    } else if (phase === 'fertile') {
      out.push({ level: 'good', title: 'نافذة الخصوبة مفتوحة',
        text: 'الحيوان المنوي يعيش حتى 5 أيام داخل الجسم، فالجماع اليوم قد يؤدي للحمل عند نزول البويضة.' });
    } else if (phase === 'luteal') {
      out.push({ level: 'info', title: 'مرحلة ما بعد التبويض',
        text: 'انتهت نافذة الخصوبة لهذا الشهر. الدورة القادمة متوقّعة خلال ' + arDays(r.daysToPeriod || 0) + '.' });
    } else if (phase === 'follicular' || phase === 'fertileWide') {
      out.push({ level: 'info', title: 'مرحلة ما قبل التبويض',
        text: 'الجسم يجهّز البويضة. نافذة الخصوبة تبدأ خلال ' + arDays(Math.max(0, r.plan ? r.plan.startsIn : 0)) + '.' });
    }

    // العد التنازلي للتبويض
    if (r.daysToOvulation !== null && r.daysToOvulation > 0) {
      out.push({ level: 'info', title: 'التبويض بعد ' + arDays(r.daysToOvulation),
        text: 'التاريخ المتوقّع للتبويض: ' + fmt(r.nextOvulation) + (r.uncertainty ? ' (± ' + r.uncertainty + ' يوم حسب تذبذب الدورة)' : '') + '.' });
    }

    // جودة البيانات
    if (r.validCycleLengths.length < 2) {
      out.push({ level: 'warn', title: 'الحسابات تقديرية حتى الآن',
        text: 'سجّلي ' + (2 - r.validCycleLengths.length) + ' دورة إضافية على الأقل ليتعلّم النظام إيقاع جسمك الحقيقي بدل الاعتماد على المتوسط العام (' + r.settings.cycleLength + ' يوم).' });
    } else if (r.regularity === 'irregular') {
      out.push({ level: 'warn', title: 'الدورة غير منتظمة',
        text: 'طول الدورة يتراوح بين ' + r.minCycle + ' و ' + r.maxCycle + ' يوم. لذلك تم توسيع نافذة الخصوبة ± ' + r.uncertainty + ' يوم للاحتياط. الأفضل الجماع يوم بعد يوم طوال النافذة الموسّعة.' });
    } else if (r.regularity === 'regular') {
      out.push({ level: 'good', title: 'دورة منتظمة',
        text: 'متوسط الدورة ' + r.avgCycleExact + ' يوم مع تذبذب بسيط (± ' + r.deviation + ' يوم). التوقّعات دقيقة بدرجة عالية.' });
    }

    // تأخر الدورة
    if (r.lateDays >= 3) {
      out.push({ level: 'good', title: 'الدورة متأخرة ' + arDays(r.lateDays),
        text: 'التأخر ٣ أيام أو أكثر عن الموعد المتوقّع قد يكون مؤشراً مبكراً للحمل. اختبار الحمل المنزلي يعطي نتيجة موثوقة الآن.' });
    }

    // ملاحظات صحية عامة
    if (r.validCycleLengths.length >= 2 && (r.avgCycle < 21 || r.avgCycle > 35)) {
      out.push({ level: 'warn', title: 'طول الدورة خارج المعدل الطبيعي',
        text: 'متوسط الدورة ' + r.avgCycle + ' يوم، والمعدل الطبيعي بين 21 و 35 يوم. يُستحسن استشارة طبيبة نساء لتقييم التبويض.' });
    }
    if (r.avgPeriodLength > 8) {
      out.push({ level: 'warn', title: 'أيام الحيض طويلة',
        text: 'متوسط نزول الدم ' + r.avgPeriodLength + ' أيام. إذا تجاوز ٨ أيام بشكل متكرر يُفضّل مراجعة الطبيبة.' });
    }

    return out;
  }

  /* ============================ واجهة الوحدة ============================ */

  return {
    DEFAULTS: DEFAULTS,
    CONCEPTION_CURVE: CONCEPTION_CURVE,
    analyze: analyze,
    // أدوات تاريخ مُصدَّرة لاستخدام الواجهة والاختبارات
    parseDate: parseDate,
    key: key,
    addDays: addDays,
    diffDays: diffDays,
    todayKey: todayKey,
    isValidKey: isValidKey,
    mean: mean,
    stdDev: stdDev,
    weightedMean: weightedMean
  };
});
