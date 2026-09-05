/*
 * storage.js — تخزين البيانات محلياً على الجهاز
 * كل شيء يُحفظ في localStorage للمتصفّح — لا خادم، لا حساب، لا إنترنت.
 */
(function (root) {
  'use strict';

  var KEY = 'cycle_companion_v1';
  var UNLOCK_KEY = 'cc_unlocked';

  function defaults() {
    return {
      version: 1,
      periods: [],
      settings: {
        name: '',
        cycleLength: 28,
        periodLength: 5,
        lutealPhase: 14
      },
      security: { pinHash: null, salt: null },
      updatedAt: null
    };
  }

  var _current = null;

  /* النسخة المشتركة الوحيدة من البيانات — تستخدمها كل الوحدات
     حتى لا يمحو حفظُ وحدةٍ تعديلاتِ وحدةٍ أخرى. */
  function current() {
    if (!_current) _current = load();
    return _current;
  }

  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return defaults();
      var parsed = JSON.parse(raw);
      var d = defaults();
      return {
        version: parsed.version || 1,
        periods: Array.isArray(parsed.periods) ? parsed.periods : [],
        settings: Object.assign(d.settings, parsed.settings || {}),
        security: Object.assign(d.security, parsed.security || {}),
        updatedAt: parsed.updatedAt || null
      };
    } catch (e) {
      console.warn('تعذّرت قراءة البيانات المحفوظة:', e);
      return defaults();
    }
  }

  function save(data) {
    data.updatedAt = new Date().toISOString();
    _current = data;
    try {
      localStorage.setItem(KEY, JSON.stringify(data));
      return true;
    } catch (e) {
      console.error('تعذّر الحفظ:', e);
      return false;
    }
  }

  /* ---------------- إدارة الدورات ---------------- */

  function addPeriod(data, start, end) {
    var s = CycleEngine.key(start);
    var existing = data.periods.findIndex(function (p) { return CycleEngine.key(p.start) === s; });
    var entry = { start: s, end: end ? CycleEngine.key(end) : null };
    if (existing >= 0) data.periods[existing] = entry;
    else data.periods.push(entry);
    data.periods.sort(function (a, b) {
      return CycleEngine.parseDate(a.start) - CycleEngine.parseDate(b.start);
    });
    return data;
  }

  function removePeriod(data, start) {
    data.periods = data.periods.filter(function (p) {
      return CycleEngine.key(p.start) !== CycleEngine.key(start);
    });
    return data;
  }

  /* ---------------- تشفير رمز الدخول ---------------- */

  function randomSalt() {
    var a = new Uint8Array(16);
    (crypto || window.crypto).getRandomValues(a);
    return Array.from(a).map(function (b) { return b.toString(16).padStart(2, '0'); }).join('');
  }

  /* SHA-256 مع ملح وتكرار — يمنع قراءة الرمز مباشرة من ذاكرة المتصفّح */
  async function hashPin(pin, salt) {
    var enc = new TextEncoder();
    var buf = enc.encode(salt + ':' + pin + ':cycle-companion');
    for (var i = 0; i < 600; i++) {
      buf = new Uint8Array(await crypto.subtle.digest('SHA-256', buf));
    }
    return Array.from(buf).map(function (b) { return b.toString(16).padStart(2, '0'); }).join('');
  }

  async function setPin(data, pin) {
    var salt = randomSalt();
    data.security = { pinHash: await hashPin(pin, salt), salt: salt };
    save(data);
    return data;
  }

  async function verifyPin(data, pin) {
    if (!data.security || !data.security.pinHash) return false;
    var h = await hashPin(pin, data.security.salt);
    return h === data.security.pinHash;
  }

  function hasPin(data) {
    return !!(data.security && data.security.pinHash);
  }

  /* ---------------- فتح الجلسة ---------------- */
  // الفتح صالح للجلسة الحالية فقط: إغلاق التبويب يعيد القفل تلقائياً.
  function markUnlocked() { try { sessionStorage.setItem(UNLOCK_KEY, '1'); } catch (e) {} }
  function isUnlocked() { try { return sessionStorage.getItem(UNLOCK_KEY) === '1'; } catch (e) { return false; } }
  function lock() { try { sessionStorage.removeItem(UNLOCK_KEY); } catch (e) {} }

  /* ---------------- المزامنة بين الأجهزة ---------------- */
  // ترميز البيانات داخل رابط، لنقلها لجهاز الزوج دون خادم.

  function encodeSync(data) {
    var payload = JSON.stringify({
      p: data.periods,
      s: data.settings,
      t: Date.now()
    });
    // ترميز آمن لـ UTF-8 داخل base64
    var b64 = btoa(String.fromCharCode.apply(null, new TextEncoder().encode(payload)));
    return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function decodeSync(code) {
    var b64 = code.replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4) b64 += '=';
    var bin = atob(b64);
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    var obj = JSON.parse(new TextDecoder().decode(bytes));
    return { periods: obj.p || [], settings: obj.s || {}, t: obj.t };
  }

  function importSync(data, payload) {
    if (Array.isArray(payload.periods)) data.periods = payload.periods;
    if (payload.settings) data.settings = Object.assign(data.settings, payload.settings);
    save(data);
    return data;
  }

  function wipe() {
    try { localStorage.removeItem(KEY); sessionStorage.removeItem(UNLOCK_KEY); } catch (e) {}
  }

  root.Store = {
    KEY: KEY,
    defaults: defaults,
    load: load,
    current: current,
    save: save,
    addPeriod: addPeriod,
    removePeriod: removePeriod,
    setPin: setPin,
    verifyPin: verifyPin,
    hasPin: hasPin,
    markUnlocked: markUnlocked,
    isUnlocked: isUnlocked,
    lock: lock,
    encodeSync: encodeSync,
    decodeSync: decodeSync,
    importSync: importSync,
    wipe: wipe
  };
})(window);
