/*
 * secret.js — الدخول السرّي للوحة الزوج
 * ------------------------------------------------
 * لا يوجد أي زر أو رابط ظاهر في الصفحة يقود إلى اللوحة.
 * طريقتان للدخول (كلتاهما تنتهيان بطلب رمز الدخول):
 *   1) خمس نقرات متتالية على شعار التطبيق خلال ٤ ثوانٍ.
 *   2) فتح الصفحة مع اللاحقة السرّية  #rf  في نهاية الرابط.
 */
(function (root) {
  'use strict';

  var TAPS_NEEDED = 5;
  var TAP_WINDOW = 4000;      // مللي ثانية
  var SECRET_HASH = '#rf';
  var PIN_LENGTH = 4;
  var MAX_ATTEMPTS = 5;
  var LOCKOUT_MS = 60000;

  var taps = [];
  var pin = '';
  var mode = 'verify';        // verify | create | confirm | change
  var firstEntry = '';
  var attempts = 0;
  var lockedUntil = 0;
  var onSuccess = null;

  function el(id) { return document.getElementById(id); }

  /* ---------------- نافذة الرمز ---------------- */

  function updateDots() {
    var dots = el('pinDots').children;
    for (var i = 0; i < dots.length; i++) {
      dots[i].classList.toggle('on', i < pin.length);
    }
  }

  function setPrompt() {
    var title = el('pinTitle'), hint = el('pinHint');
    if (mode === 'create') {
      title.textContent = 'أنشئ رمز الدخول';
      hint.textContent = 'اختر ٤ أرقام تحفظها — ستحتاجها في كل مرة';
    } else if (mode === 'confirm') {
      title.textContent = 'أعد إدخال الرمز';
      hint.textContent = 'للتأكيد';
    } else {
      title.textContent = 'أدخل الرمز';
      hint.textContent = '٤ أرقام';
    }
  }

  function openModal(startMode, cb) {
    mode = startMode;
    onSuccess = cb || null;
    pin = '';
    firstEntry = '';
    el('pinError').textContent = '';
    setPrompt();
    updateDots();
    el('pinModal').classList.add('open');
    el('pinModal').setAttribute('aria-hidden', 'false');
    document.body.classList.add('no-scroll');
  }

  function closeModal() {
    el('pinModal').classList.remove('open');
    el('pinModal').setAttribute('aria-hidden', 'true');
    document.body.classList.remove('no-scroll');
    pin = '';
    firstEntry = '';
    updateDots();
  }

  function shake(msg) {
    var box = el('pinBox');
    box.classList.remove('shake');
    void box.offsetWidth;          // إعادة تشغيل الحركة
    box.classList.add('shake');
    el('pinError').textContent = msg;
    pin = '';
    updateDots();
  }

  /* ---------------- منطق الإدخال ---------------- */

  async function submit() {
    var data = Store.current();

    if (mode === 'create') {
      firstEntry = pin;
      pin = '';
      mode = 'confirm';
      setPrompt();
      updateDots();
      el('pinError').textContent = '';
      return;
    }

    if (mode === 'confirm') {
      if (pin !== firstEntry) {
        mode = 'create';
        firstEntry = '';
        setPrompt();
        shake('الرمزان غير متطابقين، حاول مرة أخرى');
        return;
      }
      await Store.setPin(data, pin);
      Store.markUnlocked();
      closeModal();
      UI.toast('تم إنشاء الرمز ✓');
      if (onSuccess) onSuccess();
      return;
    }

    // mode === 'verify'
    if (Date.now() < lockedUntil) {
      shake('محاولات كثيرة — انتظر قليلاً');
      return;
    }

    var ok = await Store.verifyPin(data, pin);
    if (ok) {
      attempts = 0;
      Store.markUnlocked();
      closeModal();
      if (onSuccess) onSuccess();
    } else {
      attempts++;
      if (attempts >= MAX_ATTEMPTS) {
        lockedUntil = Date.now() + LOCKOUT_MS;
        attempts = 0;
        shake('محاولات كثيرة — انتظر دقيقة');
        setTimeout(closeModal, 1200);
      } else {
        shake('رمز غير صحيح (' + (MAX_ATTEMPTS - attempts) + ' محاولات متبقية)');
      }
    }
  }

  function press(k) {
    if (k === 'cancel') { closeModal(); return; }
    if (k === 'del') { pin = pin.slice(0, -1); updateDots(); return; }
    if (pin.length >= PIN_LENGTH) return;
    pin += k;
    updateDots();
    if (pin.length === PIN_LENGTH) setTimeout(submit, 160);
  }

  /* ---------------- بوابة الدخول ---------------- */

  function requestAccess(cb) {
    var data = Store.current();
    if (!Store.hasPin(data)) {
      openModal('create', cb);              // أول مرة: إنشاء رمز
    } else if (Store.isUnlocked()) {
      if (cb) cb();                          // مفتوح مسبقاً في هذه الجلسة
    } else {
      openModal('verify', cb);
    }
  }

  /* تغيير الرمز: تحقّق من القديم ثم أنشئ جديداً */
  function changePin() {
    openModal('verify', function () {
      openModal('create', function () { UI.toast('تم تغيير الرمز ✓'); });
    });
  }

  /* ---------------- التفعيل ---------------- */

  function init(openPanel) {
    // 1) النقرات على الشعار
    var brand = el('brand');
    function tap() {
      var now = Date.now();
      taps.push(now);
      taps = taps.filter(function (t) { return now - t < TAP_WINDOW; });
      if (taps.length >= TAPS_NEEDED) {
        taps = [];
        requestAccess(openPanel);
      }
    }
    brand.addEventListener('click', tap);
    brand.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tap(); }
    });

    // 2) اللاحقة السرّية في الرابط
    function checkHash() {
      if (location.hash === SECRET_HASH) {
        history.replaceState(null, '', location.href.split('#')[0]);
        requestAccess(openPanel);
      }
    }
    window.addEventListener('hashchange', checkHash);
    checkHash();

    // لوحة المفاتيح (للحاسوب)
    el('keypad').addEventListener('click', function (e) {
      var btn = e.target.closest('button');
      if (btn) press(btn.dataset.k);
    });
    document.addEventListener('keydown', function (e) {
      if (!el('pinModal').classList.contains('open')) return;
      if (/^[0-9]$/.test(e.key)) { press(e.key); e.preventDefault(); }
      else if (e.key === 'Backspace') { press('del'); e.preventDefault(); }
      else if (e.key === 'Escape') { closeModal(); }
    });

    // النقر خارج الصندوق يغلق النافذة
    el('pinModal').addEventListener('click', function (e) {
      if (e.target === el('pinModal')) closeModal();
    });
  }

  root.Secret = {
    init: init,
    requestAccess: requestAccess,
    changePin: changePin,
    SECRET_HASH: SECRET_HASH
  };
})(window);
