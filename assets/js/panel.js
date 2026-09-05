/*
 * panel.js — لوحة الزوج (التخطيط للحمل)
 * تُعرَض فقط بعد الدخول عبر الطريقة السرّية + رمز الدخول.
 */
(function (root) {
  'use strict';

  var E = root.CycleEngine;
  var U = root.UI;

  var calYear, calMonth;
  var lastAnalysis = null;

  function el(id) { return document.getElementById(id); }

  /* ---------------- الخلاصة العلوية ---------------- */

  function renderVerdict(a) {
    var box = el('verdict');
    var chip = el('verdictChip');
    var big = el('verdictBig');
    var txt = el('verdictTxt');

    box.className = 'verdict';

    if (!a.hasData) {
      box.classList.add('low');
      chip.textContent = 'لا توجد بيانات';
      big.textContent = 'بانتظار أول تسجيل';
      txt.textContent = 'لم تُسجَّل أي دورة بعد. اطلب من زوجتك تسجيل أول يوم من آخر دورة في الصفحة الرئيسية.';
      return;
    }

    var phase = a.todayInfo.phase;
    var chance = Math.round((a.todayInfo.chance || 0) * 100);

    if (phase === 'menstrual') {
      box.classList.add('period');
      chip.textContent = 'اليوم ' + a.currentCycleDay + ' من الدورة';
      big.textContent = 'أيام الدورة الشهرية';
      txt.textContent = 'الدورة نازلة حالياً. نافذة الخصوبة تبدأ بعد ' +
        U.days(Math.max(0, a.plan ? a.plan.startsIn : 0)) + ' تقريباً (' + U.fmtDate(a.plan && a.plan.windowStart) + ').';
    } else if (phase === 'ovulation' || phase === 'peak') {
      box.classList.add('high');
      chip.textContent = 'احتمالية الحمل ≈ ' + chance + '%';
      big.textContent = phase === 'ovulation' ? 'اليوم هو يوم التبويض 🎯' : 'اليوم من الأيام الذهبية ✨';
      txt.textContent = 'هذه أعلى فرصة للحمل خلال الشهر كله. يُنصح بالجماع اليوم' +
        (phase === 'peak' ? ' وغداً.' : '؛ البويضة تعيش ٢٤ ساعة فقط بعد نزولها.');
    } else if (phase === 'fertile') {
      box.classList.add('mid');
      chip.textContent = 'احتمالية الحمل ≈ ' + chance + '%';
      big.textContent = 'نافذة الخصوبة مفتوحة';
      txt.textContent = 'التبويض ' + U.relDay(a.daysToOvulation) + ' (' + U.fmtDate(a.nextOvulation) +
        '). الجماع في هذه الأيام قد يؤدي للحمل لأن الحيوان المنوي يعيش حتى ٥ أيام.';
    } else if (phase === 'fertileWide') {
      box.classList.add('mid');
      chip.textContent = 'احتمال ضعيف';
      big.textContent = 'قرب بداية نافذة الخصوبة';
      txt.textContent = 'الدورة متذبذبة، لذا قد يتقدّم التبويض. التبويض المتوقّع ' +
        U.relDay(a.daysToOvulation) + ' (' + U.fmtDate(a.nextOvulation) + ').';
    } else if (phase === 'luteal') {
      box.classList.add('low');
      chip.textContent = 'خارج نافذة الخصوبة';
      big.textContent = 'انتهى التبويض لهذا الشهر';
      txt.textContent = a.lateDays >= 3
        ? 'الدورة متأخرة ' + U.days(a.lateDays) + ' — قد يكون هناك حمل. اختبار الحمل المنزلي يعطي نتيجة موثوقة الآن.'
        : 'الدورة القادمة متوقّعة ' + U.relDay(a.daysToPeriod) + ' (' + U.fmtDate(a.nextPeriod) + ').';
    } else {
      box.classList.add('low');
      chip.textContent = 'اليوم ' + (a.currentCycleDay || '—') + ' من الدورة';
      big.textContent = 'مرحلة ما قبل التبويض';
      txt.textContent = 'نافذة الخصوبة تبدأ ' + U.relDay(a.plan ? a.plan.startsIn : 0) +
        ' (' + U.fmtDate(a.plan && a.plan.windowStart) + ').';
    }

    // تأخر الدورة له أولوية في الإخبار
    if (a.lateDays >= 3 && phase !== 'menstrual') {
      chip.textContent = 'الدورة متأخرة ' + U.days(a.lateDays);
    }
  }

  /* ---------------- العدّادات ---------------- */

  function renderStats(a) {
    var box = el('panelStats');
    if (!a.hasData) { box.innerHTML = ''; return; }

    var ovul = a.daysToOvulation === 0 ? 'اليوم'
      : (a.daysToOvulation > 0 ? a.daysToOvulation : '—');
    var period = a.lateDays > 0 ? ('متأخرة ' + a.lateDays)
      : (a.daysToPeriod === 0 ? 'اليوم' : a.daysToPeriod);

    box.innerHTML =
      U.statCard(ovul, 'يوم للتبويض') +
      U.statCard(period, a.lateDays > 0 ? 'حالة الدورة' : 'يوم للدورة') +
      U.statCard(a.currentCycleDay || '—', 'اليوم من الدورة') +
      U.statCard(Math.round((a.todayInfo.chance || 0) * 100) + '%', 'فرصة الحمل اليوم');
  }

  /* ---------------- أفضل أيام الجماع ---------------- */

  function renderBestDays(a) {
    var box = el('bestDays');
    var label = el('bestCycleLabel');
    if (!a.hasData || !a.bestDays.length) {
      box.innerHTML = '<p class="empty">لا توجد بيانات كافية بعد.</p>';
      label.textContent = '';
      el('planBox').innerHTML = '';
      return;
    }

    label.textContent = 'حول تبويض ' + U.fmtDate(a.targetCycle.ovulation);

    // الترتيب حسب الاحتمالية لإعطاء رقم لكل يوم
    var ranked = a.bestDays.slice().sort(function (x, y) { return y.chance - x.chance; });
    var rankOf = {};
    ranked.forEach(function (d, i) { rankOf[d.date] = i + 1; });

    box.innerHTML = a.bestDays.map(function (d) {
      var cls = ['day-row'];
      if (d.offset >= -2 && d.offset <= 0) cls.push('golden');
      if (d.isToday) cls.push('is-today');
      if (d.isPast) cls.push('past');

      var note;
      if (d.offset === 0) note = 'يوم التبويض';
      else if (d.offset < 0) note = 'قبل التبويض بـ ' + U.days(-d.offset);
      else note = 'بعد التبويض بـ ' + U.days(d.offset);
      note += ' — ' + (d.isToday ? 'اليوم' : U.relDay(d.daysAway));

      return '<div class="' + cls.join(' ') + '">' +
        '<div class="day-rank">' + rankOf[d.date] + '</div>' +
        '<div class="day-main">' +
          '<div class="day-date">' + U.fmtDayMonth(d.date) + '</div>' +
          '<div class="day-note">' + note + '</div>' +
        '</div>' +
        '<div class="day-bar">' +
          '<div class="track"><i style="width:' + Math.round(d.chance / 0.30 * 100) + '%"></i></div>' +
          '<div class="pct">' + d.percent + '%</div>' +
        '</div>' +
      '</div>';
    }).join('');

    var p = a.plan;
    el('planBox').innerHTML =
      '<h4>الخطة المقترحة</h4>' +
      '<p>الجماع <strong>يوم بعد يوم</strong> من <strong>' + U.fmtDate(p.windowStart) +
      '</strong> حتى <strong>' + U.fmtDate(p.windowEnd) + '</strong>، مع الحرص عليه يومياً في الأيام الذهبية: ' +
      p.goldenDays.map(function (g) { return '<strong>' + U.fmtDate(g) + '</strong>'; }).join(' و ') +
      '. الفاصل يوم بعد يوم يحافظ على عدد الحيوانات المنوية وجودتها، وهو أفضل من الجماع اليومي المتواصل.</p>';
  }

  /* ---------------- الأشهر القادمة ---------------- */

  function renderForecast(a) {
    var t = el('fcTable');
    if (!a.hasData) { t.innerHTML = ''; return; }

    var upcoming = a.cycles.filter(function (c) {
      return E.diffDays(a.today, c.ovulation) >= -2;
    }).slice(0, 6);

    var rows = upcoming.map(function (c) {
      return '<tr>' +
        '<td class="pd">' + U.fmtDate(c.start) + '</td>' +
        '<td>' + U.fmtRange(c.fertileStart, c.fertileEnd) + '</td>' +
        '<td class="hl">' + U.fmtDate(c.ovulation) + '</td>' +
        '<td>' + U.fmtRange(c.peakStart, c.peakEnd) + '</td>' +
      '</tr>';
    }).join('');

    t.innerHTML =
      '<thead><tr><th>الدورة</th><th>نافذة الخصوبة</th><th>التبويض</th><th>الأيام الذهبية</th></tr></thead>' +
      '<tbody>' + rows + '</tbody>';
  }

  /* ---------------- تحليل الدورة ---------------- */

  function renderAnalysis(a) {
    var box = el('analysisStats');
    if (!a.hasData) { box.innerHTML = ''; return; }

    box.innerHTML =
      U.statCard(a.avgCycleExact, 'متوسط الدورة') +
      U.statCard(a.periodsCount, 'دورة مسجّلة') +
      U.statCard(a.regularityLabel, 'الانتظام') +
      U.statCard('±' + a.uncertainty, 'هامش الخطأ');

    el('confVal').textContent = a.confidence + '%';
    el('confBar').style.width = a.confidence + '%';
  }

  /* ---------------- الرؤى ---------------- */

  function renderInsights(a) {
    el('panelInsights').innerHTML = a.insights.map(U.insightCard).join('');
  }

  /* ---------------- التقويم ---------------- */

  function renderCal() {
    U.renderCalendar(el('pCalGrid'), el('pCalMonth'), calYear, calMonth, lastAnalysis, 'full');
  }

  /* ---------------- الرسم الكامل ---------------- */

  function render(data) {
    // نحقن منسّق التواريخ العربي حتى تظهر الرؤى بتاريخ مقروء لا بصيغة ISO
    lastAnalysis = E.analyze(data, { formatDate: U.fmtDayMonth });
    var a = lastAnalysis;

    var name = (data.settings && data.settings.name || '').trim();
    el('panelSub').textContent = name
      ? 'متابعة دورة ' + name
      : 'أيام التبويض والخصوبة وأفضل موعد للحمل';

    renderVerdict(a);
    renderStats(a);
    renderBestDays(a);
    renderForecast(a);
    renderAnalysis(a);
    renderInsights(a);

    // ابدأ التقويم على الشهر الذي فيه التبويض القادم
    var focus = E.parseDate(a.nextOvulation || a.today);
    calYear = focus.getFullYear();
    calMonth = focus.getMonth();
    renderCal();
  }

  function initNav() {
    el('pCalPrev').addEventListener('click', function () {
      calMonth--; if (calMonth < 0) { calMonth = 11; calYear--; } renderCal();
    });
    el('pCalNext').addEventListener('click', function () {
      calMonth++; if (calMonth > 11) { calMonth = 0; calYear++; } renderCal();
    });
  }

  root.Panel = { render: render, initNav: initNav };
})(window);
