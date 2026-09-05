/*
 * app.js — الصفحة الرئيسية (صفحة الزوجة) وربط كل المكوّنات
 */
(function (root) {
  'use strict';

  var E = root.CycleEngine;
  var U = root.UI;

  var data = Store.current();
  var analysis = null;
  var calYear, calMonth;

  function el(id) { return document.getElementById(id); }

  /* الرابط الحالي بلا لاحقة — يعمل على http(s) وعلى file:// معاً */
  function baseUrl() { return location.href.split('#')[0]; }

  /* ================= بطاقة الحالة ================= */

  function renderStatus() {
    var a = analysis;
    var ring = el('ring');
    var name = (data.settings.name || '').trim();

    if (!a.hasData) {
      ring.style.setProperty('--pct', 0);
      ring.style.setProperty('--ring-color', 'var(--rose-500)');
      el('ringDay').textContent = '—';
      el('ringPhase').textContent = '';
      el('statusHeadline').textContent = name ? ('أهلاً ' + name + ' 🌸') : 'أهلاً بك 🌸';
      el('statusSub').textContent = 'سجّلي أول يوم من آخر دورة لنبدأ.';
      return;
    }

    var day = a.currentCycleDay || 1;
    var pct = Math.min(100, Math.round(day / a.avgCycle * 100));
    var phase = a.todayInfo.phase;

    ring.style.setProperty('--pct', pct);
    // لون ثابت دائماً: تغيّر اللون حسب المرحلة كان يكشف أيام الخصوبة ضمنياً
    ring.style.setProperty('--ring-color', 'var(--rose-500)');
    el('ringDay').textContent = day;

    // الصفحة الرئيسية تبقى بسيطة: لا نعرض تفاصيل الخصوبة هنا
    el('ringPhase').textContent = (phase === 'menstrual') ? 'أيام الدورة' : '';

    var headline, sub;
    if (a.lateDays >= 1) {
      headline = 'الدورة متأخرة ' + U.days(a.lateDays);
      sub = 'كان الموعد المتوقّع ' + U.fmtFull(a.expectedNextFromLogged) + '.';
    } else if (phase === 'menstrual') {
      headline = 'الدورة نازلة حالياً';
      sub = 'اليوم ' + day + ' من الدورة. اعتني بنفسك 💗';
    } else if (a.daysToPeriod === 0) {
      headline = 'الدورة متوقّعة اليوم';
      sub = 'حسب متوسط دورتك (' + a.avgCycle + ' يوم).';
    } else {
      headline = 'الدورة القادمة ' + U.relDay(a.daysToPeriod);
      sub = U.fmtFull(a.nextPeriod);
    }

    el('statusHeadline').textContent = (name && phase !== 'menstrual' && a.lateDays < 1)
      ? name + '، ' + headline : headline;
    el('statusSub').textContent = sub;
  }

  /* ================= السجلّ ================= */

  function renderList() {
    var list = el('periodList');
    var periods = data.periods.slice().sort(function (a, b) {
      return E.parseDate(b.start) - E.parseDate(a.start);
    });

    el('periodCount').textContent = periods.length ? periods.length + ' دورة' : '';

    if (!periods.length) {
      list.innerHTML = '<li style="border:none"><div class="empty">' +
        '<span class="big">🌸</span>لم تسجّلي أي دورة بعد.<br>اضغطي «بدأت الدورة اليوم» عند نزولها.' +
        '</div></li>';
      return;
    }

    // أطوال الدورات لعرضها بجانب كل تاريخ
    var asc = periods.slice().reverse();
    var lenOf = {};
    for (var i = 1; i < asc.length; i++) {
      lenOf[asc[i].start] = E.diffDays(asc[i - 1].start, asc[i].start);
    }

    list.innerHTML = periods.map(function (p) {
      var meta = [];
      if (p.end) meta.push(U.days(E.diffDays(p.start, p.end) + 1) + ' نزول');
      if (lenOf[p.start]) meta.push('بعد ' + lenOf[p.start] + ' يوم من السابقة');
      return '<li>' +
        '<span class="period-dot"></span>' +
        '<div class="period-info">' +
          '<div class="period-date">' + U.fmtFull(p.start) + '</div>' +
          '<div class="period-meta">' + (meta.join(' · ') || 'أول دورة مسجّلة') + '</div>' +
        '</div>' +
        '<button class="icon-btn" data-del="' + p.start + '" aria-label="حذف">🗑</button>' +
      '</li>';
    }).join('');
  }

  /* ================= التقويم ================= */

  function renderCal() {
    U.renderCalendar(el('calGrid'), el('calMonth'), calYear, calMonth, analysis, 'basic');
  }

  /* ================= الرسم الكامل ================= */

  function render() {
    analysis = E.analyze(data);
    renderStatus();
    renderList();
    renderCal();
    // إذا كانت لوحة الزوج مفتوحة، حدّثها أيضاً
    if (el('advPanel').classList.contains('open')) Panel.render(data);
  }

  function saveAndRender() {
    Store.save(data);
    render();
  }

  /* ================= الإعدادات ================= */

  function loadSettings() {
    el('inName').value = data.settings.name || '';
    el('inCycle').value = data.settings.cycleLength;
    el('inPeriod').value = data.settings.periodLength;
  }

  /* ================= لوحة الزوج ================= */

  function openPanel() {
    Panel.render(data);
    el('advPanel').classList.add('open');
    el('advPanel').setAttribute('aria-hidden', 'false');
    document.body.classList.add('no-scroll');
    el('advPanel').scrollTop = 0;
  }

  function closePanel() {
    el('advPanel').classList.remove('open');
    el('advPanel').setAttribute('aria-hidden', 'true');
    document.body.classList.remove('no-scroll');
    el('syncArea').hidden = true;
  }

  /* ================= المزامنة عبر الرابط ================= */

  function handleSyncLink() {
    var m = location.hash.match(/^#s=(.+)$/);
    if (!m) return;
    history.replaceState(null, '', baseUrl());
    try {
      var payload = Store.decodeSync(m[1]);
      var count = (payload.periods || []).length;
      var msg = 'استلمت بيانات المزامنة (' + count + ' دورة). ' +
        'هل تريد استبدال البيانات الموجودة على هذا الجهاز؟';
      if (confirm(msg)) {
        data = Store.importSync(data, payload);
        loadSettings();
        render();
        UI.toast('تمت المزامنة ✓');
      }
    } catch (e) {
      UI.toast('رابط المزامنة غير صالح');
    }
  }

  /* ================= ربط الأحداث ================= */

  function bind() {
    // تسجيل دورة اليوم
    el('btnToday').addEventListener('click', function () {
      var today = E.todayKey();
      var exists = data.periods.some(function (p) { return p.start === today; });
      if (exists) { UI.toast('اليوم مسجّل بالفعل'); return; }
      Store.addPeriod(data, today, null);
      saveAndRender();
      UI.toast('تم تسجيل بداية الدورة ✓');
    });

    // تسجيل تاريخ يدوي
    el('btnAdd').addEventListener('click', function () {
      var s = el('inStart').value;
      var e = el('inEnd').value;
      if (!E.isValidKey(s)) { UI.toast('اختاري تاريخ البداية أولاً'); return; }
      if (E.diffDays(s, E.todayKey()) < 0) { UI.toast('لا يمكن اختيار تاريخ في المستقبل'); return; }
      if (e && E.diffDays(s, e) < 0) { UI.toast('تاريخ النهاية قبل البداية'); return; }
      if (e && E.diffDays(s, e) > 14) { UI.toast('مدة النزول تبدو طويلة جداً'); return; }
      Store.addPeriod(data, s, e || null);
      saveAndRender();
      el('inStart').value = '';
      el('inEnd').value = '';
      el('manualBox').open = false;
      UI.toast('تم الحفظ ✓');
    });

    // حذف من السجلّ
    el('periodList').addEventListener('click', function (ev) {
      var btn = ev.target.closest('[data-del]');
      if (!btn) return;
      if (!confirm('حذف دورة ' + U.fmtFull(btn.dataset.del) + '؟')) return;
      Store.removePeriod(data, btn.dataset.del);
      saveAndRender();
      UI.toast('تم الحذف');
    });

    // الإعدادات
    el('btnSaveSettings').addEventListener('click', function () {
      var c = parseInt(el('inCycle').value, 10);
      var p = parseInt(el('inPeriod').value, 10);
      if (!(c >= 15 && c <= 60)) { UI.toast('طول الدورة بين ١٥ و ٦٠ يوم'); return; }
      if (!(p >= 1 && p <= 15)) { UI.toast('أيام النزول بين ١ و ١٥'); return; }
      data.settings.name = el('inName').value.trim().slice(0, 40);
      data.settings.cycleLength = c;
      data.settings.periodLength = p;
      saveAndRender();
      UI.toast('تم حفظ الإعدادات ✓');
    });

    // تنقّل التقويم
    el('calPrev').addEventListener('click', function () {
      calMonth--; if (calMonth < 0) { calMonth = 11; calYear--; } renderCal();
    });
    el('calNext').addEventListener('click', function () {
      calMonth++; if (calMonth > 11) { calMonth = 0; calYear++; } renderCal();
    });

    // اللوحة
    el('panelClose').addEventListener('click', closePanel);
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && el('advPanel').classList.contains('open')
          && !el('pinModal').classList.contains('open')) closePanel();
    });

    el('btnChangePin').addEventListener('click', function () { Secret.changePin(); });

    el('btnSync').addEventListener('click', function () {
      var area = el('syncArea');
      var link = baseUrl() + '#s=' + Store.encodeSync(data);
      el('syncText').value = link;
      area.hidden = false;
      area.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });

    el('btnCopySync').addEventListener('click', function () {
      var box = el('syncText');
      box.select();
      box.setSelectionRange(0, 99999);
      var done = false;
      if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard.writeText(box.value).then(function () { UI.toast('تم النسخ ✓'); });
        done = true;
      }
      if (!done) {
        try { document.execCommand('copy'); UI.toast('تم النسخ ✓'); }
        catch (e) { UI.toast('انسخ الرابط يدوياً'); }
      }
    });
  }

  /* ================= الإقلاع ================= */

  function start() {
    var now = new Date();
    calYear = now.getFullYear();
    calMonth = now.getMonth();

    el('inStart').max = E.todayKey();
    el('inEnd').max = E.todayKey();

    loadSettings();
    bind();
    Panel.initNav();
    Secret.init(openPanel);
    handleSyncLink();
    // لو كان التطبيق مفتوحاً مسبقاً، فتح رابط المزامنة يغيّر اللاحقة فقط
    // دون إعادة تحميل الصفحة — لذلك نستمع للتغيير أيضاً.
    window.addEventListener('hashchange', handleSyncLink);
    render();

    // إعادة الحساب عند تغيّر اليوم أثناء فتح الصفحة
    setInterval(function () {
      if (analysis && analysis.today !== E.todayKey()) render();
    }, 60000);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})(window);
