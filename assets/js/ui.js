/*
 * ui.js — أدوات عرض مشتركة بين الصفحتين
 */
(function (root) {
  'use strict';

  var E = root.CycleEngine;

  var AR_MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
    'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
  var AR_DAYS = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
  var AR_DOW_SHORT = ['أحد', 'إثن', 'ثلا', 'أرب', 'خمي', 'جمع', 'سبت'];

  var PHASE_LABEL = {
    menstrual: 'أيام الدورة',
    follicular: 'ما قبل التبويض',
    fertileWide: 'احتمال خصوبة',
    fertile: 'أيام الخصوبة',
    peak: 'ذروة الخصوبة',
    ovulation: 'يوم التبويض',
    luteal: 'ما بعد التبويض',
    unknown: '—'
  };

  var PHASE_COLOR = {
    menstrual: 'var(--c-period)',
    follicular: 'var(--c-safe)',
    fertileWide: 'var(--c-fertile)',
    fertile: 'var(--c-fertile)',
    peak: 'var(--c-peak)',
    ovulation: 'var(--c-ovul)',
    luteal: 'var(--c-safe)',
    unknown: 'var(--c-safe)'
  };

  /* ---------------- تنسيق التواريخ ---------------- */

  function fmtDate(k) {
    if (!k) return '—';
    var d = E.parseDate(k);
    return d.getDate() + ' ' + AR_MONTHS[d.getMonth()];
  }

  function fmtFull(k) {
    if (!k) return '—';
    var d = E.parseDate(k);
    return AR_DAYS[d.getDay()] + ' ' + d.getDate() + ' ' + AR_MONTHS[d.getMonth()] + ' ' + d.getFullYear();
  }

  /* يختصر المدى داخل الشهر الواحد: «٢ – ٨ سبتمبر» بدل تكرار اسم الشهر */
  function fmtRange(a, b) {
    if (!a || !b) return '—';
    var d1 = E.parseDate(a), d2 = E.parseDate(b);
    if (d1.getMonth() === d2.getMonth() && d1.getFullYear() === d2.getFullYear()) {
      return d1.getDate() + ' – ' + d2.getDate() + ' ' + AR_MONTHS[d2.getMonth()];
    }
    return fmtDate(a) + ' – ' + fmtDate(b);
  }

  function fmtDayMonth(k) {
    if (!k) return '—';
    var d = E.parseDate(k);
    return AR_DAYS[d.getDay()] + ' ' + d.getDate() + ' ' + AR_MONTHS[d.getMonth()];
  }

  /* صياغة عربية سليمة للعدد + اليوم */
  function days(n) {
    n = Math.abs(n);
    if (n === 0) return 'اليوم';
    if (n === 1) return 'يوم واحد';
    if (n === 2) return 'يومين';
    if (n <= 10) return n + ' أيام';
    return n + ' يوماً';
  }

  function relDay(n) {
    if (n === 0) return 'اليوم';
    if (n === 1) return 'غداً';
    if (n === 2) return 'بعد غد';
    if (n > 0) return 'بعد ' + days(n);
    if (n === -1) return 'أمس';
    return 'قبل ' + days(n);
  }

  /* ---------------- التقويم ---------------- */

  /**
   * يرسم شبكة شهر واحد.
   * mode: 'basic' (أيام الدورة فقط) أو 'full' (كل مراحل الخصوبة)
   */
  function renderCalendar(grid, monthLabel, year, month, analysis, mode) {
    grid.innerHTML = '';
    monthLabel.textContent = AR_MONTHS[month] + ' ' + year;

    AR_DOW_SHORT.forEach(function (d) {
      var el = document.createElement('div');
      el.className = 'cal-dow';
      el.textContent = d;
      grid.appendChild(el);
    });

    var first = new Date(year, month, 1);
    var daysInMonth = new Date(year, month + 1, 0).getDate();
    var lead = first.getDay(); // الأحد = 0

    for (var b = 0; b < lead; b++) {
      var blank = document.createElement('div');
      blank.className = 'cal-day blank';
      grid.appendChild(blank);
    }

    var index = (analysis && analysis.dayIndex) || {};

    for (var d = 1; d <= daysInMonth; d++) {
      var k = E.key(new Date(year, month, d));
      var info = index[k];
      var cell = document.createElement('div');
      cell.className = 'cal-day';

      var num = document.createElement('span');
      num.textContent = d;
      cell.appendChild(num);

      if (info) {
        var phase = info.phase;
        // الصفحة البسيطة تُظهر أيام الدورة فقط
        if (mode === 'basic' && phase !== 'menstrual') phase = null;
        // المراحل بلا لون لا تُعلَّم إطلاقاً (وإلا ظهرت حدود متقطّعة بلا معنى)
        if (phase === 'follicular' || phase === 'luteal') phase = null;

        if (phase) {
          cell.classList.add('p-' + phase);
          if (info.predicted) cell.classList.add('predicted');
          cell.title = PHASE_LABEL[phase] + (info.predicted ? ' (متوقّع)' : '');

          if (mode === 'full' && phase === 'ovulation') {
            var mark = document.createElement('span');
            mark.className = 'mark';
            mark.textContent = '●';
            cell.appendChild(mark);
          }
        }
      }

      if (k === (analysis && analysis.today)) cell.classList.add('today');
      grid.appendChild(cell);
    }
  }

  /* ---------------- تنبيه سريع ---------------- */

  var toastTimer;
  function toast(msg) {
    var el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2600);
  }

  /* ---------------- بطاقات الإحصاء ---------------- */

  function statCard(value, label) {
    return '<div class="stat"><div class="v">' + value + '</div><div class="k">' + label + '</div></div>';
  }

  function insightCard(ins) {
    return '<div class="insight ' + (ins.level || 'info') + '">' +
      '<h4>' + ins.title + '</h4><p>' + ins.text + '</p></div>';
  }

  root.UI = {
    AR_MONTHS: AR_MONTHS,
    AR_DAYS: AR_DAYS,
    PHASE_LABEL: PHASE_LABEL,
    PHASE_COLOR: PHASE_COLOR,
    fmtDate: fmtDate,
    fmtRange: fmtRange,
    fmtFull: fmtFull,
    fmtDayMonth: fmtDayMonth,
    days: days,
    relDay: relDay,
    renderCalendar: renderCalendar,
    toast: toast,
    statCard: statCard,
    insightCard: insightCard
  };
})(window);
