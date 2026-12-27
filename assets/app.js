/* 分子生物学自学网页 — 学习/答题/错题本/手写/统计/备份
   纯前端，localStorage 本地存储。 */
(function () {
  "use strict";

  /* ---------- constants ---------- */
  var CAUSES = [
    ["concept", "概念不清"],
    ["memory", "记忆错误"],
    ["understand", "理解偏差"],
    ["careless", "审题失误"],
    ["other", "其他"]
  ];
  var PREFIX = "molbio_";
  var CHAPTER_TEST_MODE = false;
  var DAYLOG_KEY = PREFIX + "daylog";
  var REPORT_MAIL = "1719215144@qq.com,lyhkarlisgodaurora@outlook.com";

  /* ---------- storage ---------- */
  function jget(k, def) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : def; } catch (e) { return def; } }
  function jset(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { console.warn("存储失败", e); } }
  function skey(cid, kind) { return PREFIX + kind + ":" + cid; }
  function touch(cid) { jset(skey(cid, "last"), Date.now()); }

  function mcqStore(cid) { return jget(skey(cid, "mcq"), {}); }
  function judgeStore(cid) { return jget(skey(cid, "judge"), {}); }
  function fillStore(cid) { return jget(skey(cid, "fill"), {}); }
  function selfStore(cid) { return jget(skey(cid, "self"), {}); }
  function ckStore(cid) { return jget(skey(cid, "ck"), {}); }
  function seenStore(cid) { return jget(skey(cid, "seen"), {}); }
  function textStore(cid) { return jget(skey(cid, "text"), {}); }
  function saveText(cid, qid, val) {
    var s = textStore(cid); s[qid] = val; jset(skey(cid, "text"), s); touch(cid);
  }
  function wrongList(cid) { return jget(skey(cid, "wrong"), []); }
  function setWrong(cid, arr) { jset(skey(cid, "wrong"), arr); }

  function addWrong(cid, entry) {
    var arr = wrongList(cid).filter(function (e) { return e.id !== entry.id; });
    arr.push(entry);
    setWrong(cid, arr);
  }
  function clearWrong(cid, id) {
    setWrong(cid, wrongList(cid).filter(function (e) { return e.id !== id; }));
  }

  /* ---------- 不懂 / 待问 ---------- */
  function confusedStore(cid) { return jget(skey(cid, "confused"), {}); }
  function setConfusedStore(cid, o) { jset(skey(cid, "confused"), o); }
  function isConfused(cid, kp) { return !!confusedStore(cid)[kp]; }
  function toggleConfused(cid, kp, note) {
    var o = confusedStore(cid);
    if (o[kp]) { delete o[kp]; }
    else { o[kp] = { note: note || "", ts: Date.now() }; }
    setConfusedStore(cid, o);
    return !!o[kp];
  }
  function confusedCount(cid) { return Object.keys(confusedStore(cid)).length; }
  function confusedAll() {
    var out = {};
    (window.MANIFEST || []).forEach(function (m) {
      var cs = confusedStore(m.id);
      Object.keys(cs).forEach(function (kp) { out[kp] = cs[kp]; });
    });
    return out;
  }

  /* ---------- 间隔复习 / 掌握度 / 打卡 状态层 ---------- */
  var SRS_KEY = PREFIX + "srs", KPS_KEY = PREFIX + "kpStats",
    STREAK_KEY = PREFIX + "streak", TASK_KEY = PREFIX + "tasks";
  var DAY = 86400000;

  function srsAll() { return jget(SRS_KEY, {}); }
  function srsSave(o) { jset(SRS_KEY, o); }
  function srsGet(id) { return srsAll()[id]; }
  /* rating: 2=会 1=模糊 0=不会 */
  function srsRate(id, rating) {
    if (!id) return null;
    var o = srsAll();
    var c = o[id] || { ease: 2.5, ivl: 0, reps: 0, lapses: 0, due: 0, last: 0 };
    var now = Date.now();
    if (rating >= 2) {
      c.reps = (c.reps || 0) + 1;
      if (c.reps <= 1) c.ivl = 1;
      else if (c.reps === 2) c.ivl = 3;
      else c.ivl = Math.round((c.ivl || 1) * (c.ease || 2.5));
      c.ease = Math.min(2.8, (c.ease || 2.5) + 0.1);
    } else if (rating === 1) {
      c.ivl = Math.max(1, Math.round((c.ivl || 1) * 0.6));
      c.ease = Math.max(1.3, (c.ease || 2.5) - 0.15);
    } else {
      c.reps = 0; c.ivl = 0; c.lapses = (c.lapses || 0) + 1;
      c.ease = Math.max(1.3, (c.ease || 2.5) - 0.2);
    }
    c.last = now; c.due = now + c.ivl * DAY;
    o[id] = c; srsSave(o);
    bumpTask("review");
    return c;
  }
  function srsDue() {
    var now = Date.now(), o = srsAll(), out = [];
    for (var k in o) if (o[k] && o[k].due <= now) out.push(k);
    return out;
  }
  function srsCount() { return Object.keys(srsAll()).length; }

  /* ---------- 闪卡作答记录 ---------- */
  function fcAnsAll() { return jget(PREFIX + "fcans", {}); }
  function fcAnsGet(id) { return fcAnsAll()[id]; }
  function fcAnsSave(id, mode, input, ok) {
    var o = fcAnsAll(), c = o[id] || { n: 0, okN: 0, attempts: [] };
    c.n++; if (ok) c.okN++;
    c.last = input; c.lastOk = ok; c.lastTs = Date.now(); c.lastMode = mode;
    c.attempts.push({ ts: Date.now(), mode: mode, input: input, ok: ok });
    if (c.attempts.length > 10) c.attempts.shift();
    o[id] = c; jset(PREFIX + "fcans", o);
  }

  function ckRecord(cid, id, ok, chosen) {
    var s = ckStore(cid), r = s[id] || { ok: 0, miss: 0 };
    if (r.first === undefined) r.first = ok;
    if (chosen !== undefined) r.a = chosen;
    if (ok) r.ok++; else r.miss++;
    r.last = Date.now(); s[id] = r; jset(skey(cid, "ck"), s);
  }
  /* 回填历史「本页自测」：旧版只写掌握度；对没有正式题占用同一知识点的自测页，
     用 kpStats 生成 ck 记录，避免重复计数。 */
  function backfillChecks(cid, ch) {
    if (!ch || !ch.modules) return;
    var kps = kpAll(), ck = ckStore(cid), changed = false, formal = {};
    ["mcq", "judge", "fill"].forEach(function (kind) { (ch[kind] || []).forEach(function (q) { if (q.kp) formal[q.kp] = 1; }); });
    ch.modules.forEach(function (m) {
      m.slides.forEach(function (s) {
        if (!s.check) return;
        var kp = cid + "_s" + m.i + "_" + s.i;
        if (ck[kp] || formal[kp]) return;
        var c = kps[kp]; if (!c || !c.n) return;
        ck[kp] = { ok: c.ok || 0, miss: Math.max(0, (c.n || 0) - (c.ok || 0)), first: (c.ok > 0), last: Date.now() };
        changed = true;
      });
    });
    if (changed) jset(skey(cid, "ck"), ck);
  }
  function redoBar(text, onRedo) {
    var bar = el("div", "redobar");
    bar.innerHTML = '<span class="hint">' + esc(text) + "</span> ";
    var b = el("button", "navbtn", "🔁 重做"); b.style.width = "auto"; b.style.margin = "0";
    b.onclick = onRedo; bar.appendChild(b);
    return bar;
  }
  function clearQRec(cid, kind, key) { var st = jget(skey(cid, kind), {}) || {}; delete st[key]; jset(skey(cid, kind), st); }
  function resetQuestionBox(box, optsEl, resEl, cbEl, inpEl) {
    if (optsEl) Array.prototype.forEach.call(optsEl.querySelectorAll("button"), function (x) { x.classList.remove("sel", "right", "wrong"); });
    if (resEl) { resEl.style.display = "none"; resEl.innerHTML = ""; }
    if (cbEl) cbEl.style.display = "none";
    if (inpEl) { inpEl.value = ""; inpEl.classList.remove("right", "wrong"); }
  }
  function cpPrior(cid, kp, q, kind) {
    var r = ckStore(cid)[kp];
    if (r) return { ok: (r.first !== undefined) ? r.first : (r.ok >= r.miss), a: r.a };
    if (q && q.id) {
      if (kind === "mcq") { var a = mcqStore(cid)[q.id]; if (a) return { ok: String(a.last) === String(q.a).trim(), a: a.last }; }
      else if (kind === "judge") { var b = judgeStore(cid)[q.id]; if (b) return { ok: String(b.last) === String(q.a).trim(), a: b.last }; }
      else { var c = fillStore(cid)[q.id]; if (c) return { ok: fuzzyMatch(q.a, c.last), a: c.last }; }
    }
    return null;
  }

  function kpAll() { return jget(KPS_KEY, {}); }
  function kpRecord(kp, correct) {
    if (!kp) return;
    var o = kpAll(), c = o[kp] || { ok: 0, n: 0 };
    c.n++; if (correct) c.ok++;
    o[kp] = c; jset(KPS_KEY, o);
    bumpTask("practice");
    if (typeof window.__refreshHeat === "function") window.__refreshHeat();
    if (typeof window.__refreshStats === "function") window.__refreshStats();
    if (typeof window.__refreshChapterTestStats === "function") window.__refreshChapterTestStats();
  }
  /* 0~1 掌握度：正确率(0.6) + 复习强度(0.4) */
  function kpMastery(kp) {
    var c = kpAll()[kp], s = srsGet(kp);
    var acc = (c && c.n) ? c.ok / c.n : null;
    var strength = s ? Math.min(1, (s.reps || 0) / 4) : 0;
    if (acc == null) return strength;
    return 0.6 * acc + 0.4 * strength;
  }

  function todayStr(d) { d = d || new Date(); return d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate(); }
  function moduleOfQ(q) {
    if (!q) return null;
    if (q.modI != null) return String(q.modI);
    var m = String(q.kp || "").match(/_s(\d+)_/);
    return m ? m[1] : null;
  }
  function moduleOfKp(kp) {
    var m = String(kp || "").match(/_s(\d+)_/);
    return m ? m[1] : null;
  }
  function pruneDayLog(all) {
    try {
      var now = new Date(); now.setHours(0, 0, 0, 0);
      var cutoff = new Date(now.getTime()); cutoff.setDate(cutoff.getDate() - 13);
      Object.keys(all || {}).forEach(function (k) {
        var m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(k);
        if (!m) return;
        var dt = new Date(+m[1], +m[2] - 1, +m[3]);
        if (dt.getTime() < cutoff.getTime()) delete all[k];
      });
    } catch (e) { }
    return all;
  }
  function dayLog() { return pruneDayLog(jget(DAYLOG_KEY, {})); }
  function logDay(cid, mi, kind, ok, qid) {
    if (mi == null) return;
    mi = String(mi);
    var all = dayLog(), t = todayStr();
    if (!all[t]) all[t] = { chapters: {} };
    var cs = all[t].chapters;
    if (!cs[cid]) cs[cid] = { modules: {} };
    var mods = cs[cid].modules;
    if (!mods[mi]) mods[mi] = { read: 0, page: 0, pageOk: 0, test: 0, testOk: 0, items: [] };
    var rec = mods[mi];
    if (!rec.items) rec.items = [];
    if (kind === "read") rec.read++;
    else if (kind === "page") { rec.page++; if (ok) rec.pageOk++; }
    else if (kind === "test") { rec.test++; if (ok) rec.testOk++; }
    rec.items.push({ ts: Date.now(), kind: kind, ok: !!ok, qid: qid || "" });
    jset(DAYLOG_KEY, pruneDayLog(all));
  }
  function bumpTask(kind) {
    var all = jget(TASK_KEY, {}), t = todayStr();
    if (!all[t]) all[t] = { read: 0, review: 0, practice: 0 };
    all[t][kind] = (all[t][kind] || 0) + 1;
    jset(TASK_KEY, all);
    var st = jget(STREAK_KEY, { days: {}, last: "" });
    if (!st.days[t]) st.days[t] = 1; else st.days[t]++;
    st.last = t; jset(STREAK_KEY, st);
  }
  function taskState() {
    var all = jget(TASK_KEY, {}), t = todayStr();
    return all[t] || { read: 0, review: 0, practice: 0 };
  }
  function streakCount() {
    var st = jget(STREAK_KEY, { days: {} }), n = 0, d = new Date();
    for (var i = 0; i < 3650; i++) {
      if (st.days[todayStr(d)]) { n++; d.setDate(d.getDate() - 1); } else break;
    }
    return n;
  }

  /* ---------- helpers ---------- */
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (m) { return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[m]; }); }
  function el(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  function chNames() { var m = {}; (window.MANIFEST || []).forEach(function (x) { m[x.id] = x.title; }); return m; }

  function lev(a, b) {
    a = String(a); b = String(b);
    if (a === b) return 0; if (!a.length) return b.length; if (!b.length) return a.length;
    var prev = [], i, j;
    for (j = 0; j <= b.length; j++) prev[j] = j;
    for (i = 1; i <= a.length; i++) {
      var cur = [i];
      for (j = 1; j <= b.length; j++) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      }
      prev = cur;
    }
    return prev[b.length];
  }
  function ratio(a, b) { a = String(a); b = String(b); var m = Math.max(a.length, b.length); return m ? 1 - lev(a, b) / m : 1; }

  function norm(s) {
    return String(s).toLowerCase()
      .replace(/[，,、;；\/|]+/g, " ")
      .replace(/[（）()【】\[\]{}“”"'’·:：.。\-—_~!！?？]/g, "")
      .replace(/\s+/g, " ").trim();
  }
  function tokens(s) { return norm(s).split(" ").filter(Boolean); }

  /* fuzzy match: exact / all-token-contained / per-token similarity */
  function fuzzyMatch(expected, user) {
    if (!user || !String(user).trim()) return false;
    if (String(expected).indexOf("|") >= 0) {
      return String(expected).split("|").some(function (part) { return part.trim() && fuzzyMatch(part.trim(), user); });
    }
    var e = tokens(expected), u = norm(user), ut = u.split(" ").filter(Boolean);
    if (norm(expected) === u) return true;
    if (e.length && e.every(function (t) { return u.indexOf(t) >= 0; })) return true;
    if (e.length === ut.length && e.every(function (t, i) {
      return ratio(t, ut[i]) >= 0.8 || t.indexOf(ut[i]) >= 0 || ut[i].indexOf(t) >= 0;
    })) return true;
    // single-answer long string
    if (e.length === 1 && ratio(e[0], u) >= 0.82) return true;
    return false;
  }

  /* ================= handwriting ================= */
  /* 手写：矢量笔画（归一化坐标）。
     iPad/Apple Pencil 兼容：不用 setPointerCapture，整笔用 window 级 pointermove/up 跟踪，
     抬笔后再落笔也能写；逐段增量绘制（不再每个点全量重绘/重设画布）；保存防抖；
     书写期锁定选区，避免弹出系统“拷贝/查询/翻译”菜单。 */
  var HW_SAVE_T = null, HW_RO = null, HW_IO = null, HW_CVS = [], HW_PEN_T = 0, HW_THEME_OBS = null;
  function hwSetWriting(on) {
    window.__hwWriting = !!on;
    try { document.documentElement.classList.toggle("hw-writing", !!on); } catch (e) { }
  }
  function hwInk() { try { if (document.documentElement.getAttribute("data-theme") === "dark") return "#e8eef6"; } catch (e) { } return "#1a2b45"; }
  function hwW(e) { var pr = (e && typeof e.pressure === "number" && e.pressure > 0 && e.pressure <= 1) ? e.pressure : 0.5; return Math.max(1.1, Math.min(6.5, 2.2 * (0.45 + 1.25 * pr))); }
  function hwRedrawAll() { for (var i = 0; i < HW_CVS.length; i++) { var c = HW_CVS[i]; if (c && c._redraw && c.isConnected && c.offsetWidth) c._redraw(); } }
  function hwObserveTheme() {
    if (HW_THEME_OBS || !window.MutationObserver) return;
    HW_THEME_OBS = new MutationObserver(function () { hwRedrawAll(); });
    try { HW_THEME_OBS.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] }); } catch (e) { }
  }
  function hwRegister(c) {
    if (HW_CVS.indexOf(c) < 0) HW_CVS.push(c);
    hwObserveTheme();
    if (!HW_RO && window.ResizeObserver) { HW_RO = new ResizeObserver(function (es) { es.forEach(function (en) { var x = en.target; if (x._redraw && x.offsetWidth) x._redraw(); }); }); }
    try { if (HW_RO) HW_RO.observe(c); } catch (e) { }
  }
  function hwPenRecent() { return Date.now() - HW_PEN_T < 5000; }
  document.addEventListener("pointerdown", function (e) { if (e.pointerType === "pen") HW_PEN_T = Date.now(); }, true);
  function hwCSS() {
    if (document.getElementById("hwSetCSS")) return;
    var s = document.createElement("style"); s.id = "hwSetCSS";
    s.textContent = "html.hw-writing{-webkit-user-select:none!important;user-select:none!important;-webkit-touch-callout:none!important}";
    document.head.appendChild(s);
  }
  var HW = {
    data: {}, cid: null,
    init: function (cid) { this.cid = cid; this.data = jget(skey(cid, "hw"), {}); hwCSS(); },
    save: function () { jset(skey(this.cid, "hw"), this.data); },
    get: function (key) { return this.data[key] || []; },
    set: function (key, strokes) { this.data[key] = strokes; this.save(); },
    attach: function (canvas, key) {
      var self = this;
      canvas.dataset.key = key;
      var ctx = null, dpr = 1, RW = 0, RH = 0, rect = null, act = null;
      function ensure() {
        dpr = window.devicePixelRatio || 1;
        var r = canvas.getBoundingClientRect();
        if (!r.width) return false;
        RW = r.width; RH = r.height;
        var w = Math.max(1, Math.round(RW * dpr)), h = Math.max(1, Math.round(RH * dpr));
        if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
        ctx = canvas.getContext("2d");
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        return true;
      }
      function drawStrokes() {
        if (!ensure()) return;
        var col = hwInk();
        ctx.clearRect(0, 0, RW, RH);
        ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineCap = "round"; ctx.lineJoin = "round";
        self.get(key).forEach(function (st) {
          if (!st || !st.length) return;
          if (st.length === 1) { ctx.beginPath(); ctx.arc(st[0][0] * RW, st[0][1] * RH, (st[0][2] || 2) / 2, 0, 7); ctx.fill(); return; }
          for (var i = 1; i < st.length - 1; i++) { quad(st[i - 1], st[i], st[i + 1]); }
          tailline(st[st.length - 2], st[st.length - 1]);
        });
      }
      function quad(a, b, c) {
        if (!ctx) return;
        var m1x = (a[0] + b[0]) / 2, m1y = (a[1] + b[1]) / 2, m2x = (b[0] + c[0]) / 2, m2y = (b[1] + c[1]) / 2;
        ctx.strokeStyle = hwInk(); ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.lineWidth = (b[2] || 2);
        ctx.beginPath(); ctx.moveTo(m1x * RW, m1y * RH); ctx.quadraticCurveTo(b[0] * RW, b[1] * RH, m2x * RW, m2y * RH); ctx.stroke();
      }
      function tailline(a, b) {
        if (!ctx) return;
        var mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
        ctx.strokeStyle = hwInk(); ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.lineWidth = (((a[2] || 2) + (b[2] || 2)) / 2);
        ctx.beginPath(); ctx.moveTo(mx * RW, my * RH); ctx.lineTo(b[0] * RW, b[1] * RH); ctx.stroke();
      }
      function dotOn(p) { if (!ctx) return; ctx.fillStyle = hwInk(); ctx.beginPath(); ctx.arc(p[0] * RW, p[1] * RH, (p[2] || 2) / 2, 0, 7); ctx.fill(); }
      function pos(e) { var p = (e.touches && e.touches[0]) || e; return [(p.clientX - rect.left) / rect.width, (p.clientY - rect.top) / rect.height, hwW(e)]; }
      function eraserOn() { return canvas.dataset.eraser === "1"; }
      function eraseAt(p) {
        self.data[key] = self.get(key).filter(function (st) {
          return !st.some(function (q) { return Math.abs(q[0] - p[0]) < 0.03 && Math.abs(q[1] - p[1]) < 0.05; });
        });
      }
      function scheduleSave() { if (HW_SAVE_T) clearTimeout(HW_SAVE_T); HW_SAVE_T = setTimeout(function () { self.save(); }, 400); }
      function down(e) {
        if (e.pointerType === "touch" && hwPenRecent()) return;
        if (!ensure()) return;
        rect = canvas.getBoundingClientRect();
        hwSetWriting(true);
        act = { pid: (e.pointerId != null ? e.pointerId : null), cur: null };
        var p = pos(e);
        if (eraserOn()) { eraseAt(p); scheduleSave(); drawStrokes(); return; }
        var cur = [p]; var arr = self.get(key).slice(); arr.push(cur); self.data[key] = arr; act.cur = cur; dotOn(p);
        window.addEventListener("pointermove", move, true);
        window.addEventListener("pointerup", end, true);
        window.addEventListener("pointercancel", end, true);
      }
      function move(e) {
        if (!act) return;
        if (act.pid != null && e.pointerId != null && e.pointerId !== act.pid) return;
        var evs = [e]; try { if (e.getCoalescedEvents) { var ce = e.getCoalescedEvents(); if (ce && ce.length) evs = ce; } } catch (x) { }
        for (var i = 0; i < evs.length; i++) {
          var p = pos(evs[i]);
          if (eraserOn()) { eraseAt(p); drawStrokes(); continue; }
          if (act.cur) { var _st = act.cur; _st.push(p); var _n = _st.length; if (_n >= 3) quad(_st[_n - 3], _st[_n - 2], _st[_n - 1]); }
        }
      }
      function end(e) {
        if (!act) return;
        if (act.pid != null && e && e.pointerId != null && e.pointerId !== act.pid) return;
        if (act.cur && act.cur.length >= 2) { try { tailline(act.cur[act.cur.length - 2], act.cur[act.cur.length - 1]); } catch (x) { } }
        act = null;
        window.removeEventListener("pointermove", move, true);
        window.removeEventListener("pointerup", end, true);
        window.removeEventListener("pointercancel", end, true);
        hwSetWriting(false);
        scheduleSave();
      }
      function setup() {
        canvas.addEventListener("pointerdown", down);
        canvas.addEventListener("touchstart", function (e) { try { e.preventDefault(); } catch (x) { } }, { passive: false });
        canvas.addEventListener("touchmove", function (e) { if (act) { try { e.preventDefault(); } catch (x) { } } }, { passive: false });
        canvas._redraw = drawStrokes;
        hwRegister(canvas);
        drawStrokes();
      }
      if ("IntersectionObserver" in window) {
        if (!HW_IO) {
          HW_IO = new IntersectionObserver(function (es) {
            es.forEach(function (en) { if (en.isIntersecting) { HW_IO.unobserve(en.target); var f = en.target.__hwSetup; if (f) { en.target.__hwSetup = null; f(); } } });
          }, { rootMargin: "500px 0px" });
        }
        canvas.__hwSetup = setup; HW_IO.observe(canvas);
      } else setup();
    },
    erase: function (key, p) {
      var arr = this.get(key).filter(function (st) {
        return !st.some(function (q) { return Math.abs(q[0] - p[0]) < 0.03 && Math.abs(q[1] - p[1]) < 0.05; });
      });
      this.data[key] = arr; this.save();
    },
    undo: function (key) { var arr = this.get(key); arr.pop(); this.data[key] = arr; this.save(); }
  };
  document.addEventListener("contextmenu", function (e) { if (window.__hwWriting) { try { e.preventDefault(); } catch (x) { } } }, true);
  document.addEventListener("selectstart", function (e) { if (window.__hwWriting) { try { e.preventDefault(); } catch (x) { } } }, true);
  window.addEventListener("pagehide", function () { if (HW_SAVE_T) { clearTimeout(HW_SAVE_T); HW_SAVE_T = null; HW.save(); } });
  document.addEventListener("visibilitychange", function () { if (document.hidden && HW_SAVE_T) { clearTimeout(HW_SAVE_T); HW_SAVE_T = null; HW.save(); } });

  function hwBox(cid, key, tall) {
    var box = el("div", "hwbox");
    var bar = el("div", "hwbar");
    bar.appendChild(el("span", "lbl", "✍️ 手写作答/批注（触控笔/手指）"));
    var bEr = el("button", "", "橡皮：关"), bUn = el("button", "", "撤销"), bCl = el("button", "", "清空");
    bar.appendChild(bEr); bar.appendChild(bUn); bar.appendChild(bCl);
    var cv = el("canvas", "hw" + (tall ? " tall" : ""));
    box.appendChild(bar); box.appendChild(cv);
    bEr.onclick = function () {
      var on = cv.dataset.eraser === "1"; cv.dataset.eraser = on ? "0" : "1";
      bEr.textContent = "橡皮：" + (on ? "关" : "开"); bEr.classList.toggle("on", !on);
    };
    bUn.onclick = function () { HW.undo(key); if (cv._redraw) cv._redraw(); };
    bCl.onclick = function () { if (confirm("清空本框手写？")) { HW.set(key, []); if (cv._redraw) cv._redraw(); } };
    setTimeout(function () { HW.attach(cv, key); }, 0);
    return box;
  }

  /* ================= error-cause selector ================= */
  function causeBox(cid, qid, onPick) {
    var box = el("div", "causes"); box.style.display = "none";
    box.appendChild(el("span", "lab", "错因："));
    var entry = wrongList(cid).filter(function (e) { return e.id === qid; })[0];
    CAUSES.forEach(function (c) {
      var b = el("button", "", c[1]);
      if (entry && entry.cause === c[0]) b.classList.add("on");
      b.onclick = function () {
        Array.prototype.forEach.call(box.querySelectorAll("button"), function (x) { x.classList.remove("on"); });
        b.classList.add("on");
        var arr = wrongList(cid);
        arr.forEach(function (e) { if (e.id === qid) e.cause = c[0]; });
        setWrong(cid, arr);
        if (onPick) onPick(c[0]);
      };
      box.appendChild(b);
    });
    return box;
  }

  /* ================= MCQ ================= */
  function currentCid() {
    if (document.body && document.body.dataset && document.body.dataset.ch) return document.body.dataset.ch;
    try { return new URLSearchParams(location.search).get("ch") || ""; } catch (e) { return ""; }
  }
  function kpPageNo(kp, cid) {
    if (!kp) return null;
    var c = cid || currentCid(), ch = window.CHAPTERS && window.CHAPTERS[c]; if (!ch) return null;
    window.__kpPageMap = window.__kpPageMap || {};
    var mp = window.__kpPageMap[c];
    if (!mp) {
      mp = window.__kpPageMap[c] = {};
      (ch.modules || []).forEach(function (m) {
        (m.slides || []).forEach(function (s) { mp[c + "_s" + m.i + "_" + s.i] = (s.page != null ? s.page : null); });
      });
    }
    return mp[kp] != null ? mp[kp] : null;
  }
  function kpJump(q) {
    if (!q || !q.kp) return "";
    var cid = currentCid(), page = document.body ? document.body.dataset.page : "";
    var href = (page === "ppt-tests" || page === "wrong") && cid ? cid + ".html#s_" + encodeURIComponent(q.kp) : "#s_" + encodeURIComponent(q.kp);
    var pg = kpPageNo(q.kp, cid);
    if (pg == null) { var pm = String(q.src || "").match(/(?:^|\D)p\s*(\d+)/i); if (pm) pg = parseInt(pm[1], 10); }
    var label = pg != null ? "📽 对应PPT第" + pg + "页" : "📽 对应PPT页";
    return ' <a class="ppt-link" href="' + href + '" title="打开原PPT对应页（第' + (pg != null ? pg : "?") + '页）">' + label + '</a>';
  }
  function srcTag(q) {
    return q && q.src ? '<span class="src">[' + esc(q.src) + ']</span>' : "";
  }

  function renderKnowledgeBlock(q) {
    if (!CHAPTER_TEST_MODE || !q || !q.knowledge) return null;
    var d = el("div", "q-knowledge");
    d.innerHTML = "<b>🎯 本题考查知识点（先学懂再做）：</b>" + esc(String(q.knowledge).replace(/\s+/g, " ").trim());
    return d;
  }
  function renderMCQ(cid, q, idx) {
    var box = el("div", "q"); box.id = "q_" + q.id;
    box.appendChild(el("p", "qq", "第 " + idx + " 题 " + srcTag(q) + " " + esc(q.q) + (q.mod ? '<span class="src">[' + esc(q.mod) + "]</span>" : "") + kpJump(q)));
    var kb0 = renderKnowledgeBlock(q); if (kb0) box.appendChild(kb0);
    var opts = el("div", "mcq");
    q.o.forEach(function (o) {
      var letter = o.trim().charAt(0);
      var b = el("button", "mopt", esc(o));
      b.dataset.l = letter;
      b.onclick = function () { gradeMCQ(cid, q, box, letter); };
      opts.appendChild(b);
    });
    box.appendChild(opts);
    var res = el("div", "mres"); res.style.display = "none"; box.appendChild(res);
    var cb = causeBox(cid, q.id); box.appendChild(cb);
    box._cause = cb; box._res = res;
    var _rec = mcqStore(cid)[q.id];
    if (_rec && _rec.last != null) {
      var _ok = String(_rec.last) === String(q.a).trim();
      Array.prototype.forEach.call(opts.children, function (b) { if (b.dataset.l === String(_rec.last)) b.classList.add(_ok ? "right" : "wrong"); });
      var _bt = (_ok ? "上次作答：✅ 正确" : "上次作答：❌ 错误") + "（你选 " + _rec.last + "）";
      var _bar = redoBar(_bt, function () {
        clearQRec(cid, "mcq", q.id); resetQuestionBox(box, opts, res, cb); _bar.remove();
      });
      box.appendChild(_bar);
    }
    return box;
  }

  function gradeMCQ(cid, q, box, chosen) {
    var correct = String(q.a).trim();
    var ok = chosen === correct;
    var store = mcqStore(cid);
    var rec = store[q.id] || { ok: 0, miss: 0 };
    rec.last = chosen;
    if (rec.first === undefined) rec.first = ok;
    if (ok) { rec.ok++; rec.miss = Math.max(0, rec.miss - 1); } else { rec.miss++; rec.ok = Math.max(0, rec.ok - 1); }
    store[q.id] = rec; jset(skey(cid, "mcq"), store); touch(cid);

    Array.prototype.forEach.call(box.querySelectorAll(".mopt"), function (b) {
      b.classList.remove("sel", "right", "wrong");
      if (b.dataset.l === chosen) b.classList.add(ok ? "right" : "wrong");
      if (!ok && b.dataset.l === correct) b.classList.add("right");
      if (b.dataset.l === chosen) b.classList.add("sel");
    });
    var res = box._res; res.style.display = "block";
    res.innerHTML = (ok ? '<span class="ok">✔ 正确</span>' : '<span class="no">✘ 错误</span>（正确答案：<b>' + esc(correct) + "</b>）") +
      '<div style="margin-top:4px">解析：' + esc(q.e || "") + "</div>";
    box._cause.style.display = ok ? "none" : "flex";
    if (!ok) {
      addWrong(cid, { id: q.id, type: "mcq", q: q.q, correct: correct, chosen: chosen, cause: "", ts: Date.now() });
    } else {
      clearWrong(cid, q.id);
    }
    kpRecord(q.kp, ok);
    logDay(cid, moduleOfQ(q), "test", ok, q.id);
    if (!ok) srsRate(q.id, 0); else if (srsGet(q.id)) srsRate(q.id, 2);
  }

  /* ================= 判断题 ================= */
  function renderJudge(cid, q, idx) {
    var box = el("div", "q"); box.id = "q_" + q.id;
    box.appendChild(el("p", "qq", "第 " + idx + " 题（判断对错） " + srcTag(q) + " " + esc(q.q) + kpJump(q)));
    var kb1 = renderKnowledgeBlock(q); if (kb1) box.appendChild(kb1);
    var opts = el("div", "mcq");
    ["对", "错"].forEach(function (v) {
      var b = el("button", "mopt", v); b.dataset.l = v;
      b.onclick = function () { gradeJudge(cid, q, box, v); };
      opts.appendChild(b);
    });
    box.appendChild(opts);
    var res = el("div", "mres"); res.style.display = "none"; box.appendChild(res);
    var cb = causeBox(cid, q.id); box.appendChild(cb);
    box._cause = cb; box._res = res;
    var _jr = judgeStore(cid)[q.id];
    if (_jr && _jr.last != null) {
      var _jok = String(_jr.last) === String(q.a).trim();
      Array.prototype.forEach.call(opts.children, function (b) { if (b.dataset.l === String(_jr.last)) b.classList.add(_jok ? "right" : "wrong"); });
      var _jt = (_jok ? "上次作答：✅ 正确" : "上次作答：❌ 错误") + "（你选 " + _jr.last + "）";
      var _jbar = redoBar(_jt, function () {
        clearQRec(cid, "judge", q.id); resetQuestionBox(box, opts, res, cb); _jbar.remove();
      });
      box.appendChild(_jbar);
    }
    return box;
  }
  function gradeJudge(cid, q, box, chosen) {
    var correct = String(q.a).trim();
    var ok = chosen === correct;
    var store = judgeStore(cid);
    var rec = store[q.id] || { ok: 0, miss: 0 };
    rec.last = chosen;
    if (rec.first === undefined) rec.first = ok;
    if (ok) { rec.ok++; rec.miss = Math.max(0, rec.miss - 1); } else { rec.miss++; rec.ok = Math.max(0, rec.ok - 1); }
    store[q.id] = rec; jset(skey(cid, "judge"), store); touch(cid);
    Array.prototype.forEach.call(box.querySelectorAll(".mopt"), function (b) {
      b.classList.remove("sel", "right", "wrong");
      if (b.dataset.l === chosen) b.classList.add(ok ? "right" : "wrong");
      if (!ok && b.dataset.l === correct) b.classList.add("right");
      if (b.dataset.l === chosen) b.classList.add("sel");
    });
    var res = box._res; res.style.display = "block";
    res.innerHTML = (ok ? '<span class="ok">✔ 正确</span>' : '<span class="no">✘ 错误</span>（正确答案：<b>' + esc(correct) + "</b>）") +
      '<div style="margin-top:4px">解析：' + esc(q.e || "") + "</div>";
    box._cause.style.display = ok ? "none" : "flex";
    if (!ok) addWrong(cid, { id: q.id, type: "judge", q: q.q, correct: correct, chosen: chosen, cause: "", ts: Date.now() });
    else clearWrong(cid, q.id);
    kpRecord(q.kp, ok);
    logDay(cid, moduleOfQ(q), "test", ok, q.id);
    if (!ok) srsRate(q.id, 0); else if (srsGet(q.id)) srsRate(q.id, 2);
  }

  /* ================= 语音作答 + 简答/分析自查 ================= */
  function speechRecognitionCtor() {
    return window.SpeechRecognition || window.webkitSpeechRecognition || null;
  }
  function normAnswer(s) {
    return String(s || "").toLowerCase()
      .replace(/[，,、;；\/|]+/g, " ")
      .replace(/[（）()【】\[\]{}“”"'’·:：.。\-—_~!！?？]/g, " ")
      .replace(/\s+/g, " ").trim();
  }
  function answerBigrams(s) {
    s = normAnswer(s).replace(/\s+/g, "");
    var set = {};
    for (var i = 0; i < s.length - 1; i++) set[s.substr(i, 2)] = 1;
    return set;
  }
  function answerSim(a, b) {
    var A = answerBigrams(a), B = answerBigrams(b), na = 0, nb = 0, hit = 0;
    for (var k in A) na++;
    for (var j in B) { nb++; if (A[j]) hit++; }
    return (na && nb) ? hit / Math.sqrt(na * nb) : 0;
  }
  function answerReference(q, kind) {
    return String(kind === "term" ? (q.def || q.a) : (kind === "calc" ? (q.steps || q.a) : q.a) || "");
  }
  function answerPoints(q, kind) {
    var ref = answerReference(q, kind);
    var pts = ref.split(/[。；;\n]+/).map(function (x) { return x.trim(); }).filter(function (x) { return x.length >= 6; });
    var out = [];
    pts.forEach(function (x) {
      if (x.length > 28) x.split(/[，,：:]/).forEach(function (y) { y = y.replace(/^[①②③④⑤⑥⑦⑧⑨⑩\s]+/, "").trim(); if (y.length >= 5) out.push(y); });
      else out.push(x.replace(/^[①②③④⑤⑥⑦⑧⑨⑩\s]+/, ""));
    });
    return out.slice(0, 14);
  }
  function answerKeys(point) {
    var chunks = String(point).split(/[、，,；;：:\/\s]+/).map(function (x) { return x.trim(); }).filter(Boolean);
    var out = [];
    chunks.forEach(function (x) {
      x = x.replace(/^[①②③④⑤⑥⑦⑧⑨⑩]+/, "").replace(/^(定义|机制|过程|特点|分类|意义|作用|举例|应用|结论)\s*/, "");
      if (x.length >= 2 && x.length <= 18) out.push(x);
    });
    return out;
  }
  function answerAnalysis(q, kind, text) {
    var user = normAnswer(text);
    if (!user) return { empty: true };
    var pts = answerPoints(q, kind), matched = [], missing = [], hits = [];
    pts.forEach(function (p) {
      var hit = false;
      answerKeys(p).forEach(function (k) {
        var nk = normAnswer(k);
        if (nk.length >= 2 && user.indexOf(nk) >= 0) { hit = true; if (hits.indexOf(k) < 0) hits.push(k); }
      });
      if (!hit && answerSim(p, text) >= 0.22) hit = true;
      (hit ? matched : missing).push(p);
    });
    var total = pts.length || 1, pct = Math.round(matched.length * 100 / total);
    var lengthNote = user.length < 12 ? "答案偏短，建议补充定义、机制或例子。" : (user.length > 500 ? "内容较长，注意分点作答。" : "");
    return { empty: false, matched: matched, missing: missing, hits: hits, pct: pct, total: total, lengthNote: lengthNote, kps: String(q.kps || "").trim() };
  }
  function buildVoiceBar(cid, q, getVal, setVal, onDone) {
    var row = el("div", "voice-row");
    var SR = speechRecognitionCtor();
    var btn = el("button", "voice-btn", SR ? "🎙 语音输入" : "🎙 语音输入（浏览器不支持）");
    btn.type = "button";
    if (!SR) { btn.disabled = true; btn.title = "建议使用 Chrome / Edge，并通过 https 或 localhost 打开"; }
    var status = el("span", "voice-status", "");
    row.appendChild(btn); row.appendChild(status);
    if (!SR) return row;
    var rec = null, base = "", spoken = "", listening = false;
    function save() { saveText(cid, q.id, getVal()); }
    function stop() { listening = false; btn.classList.remove("on"); btn.textContent = "🎙 语音输入"; status.textContent = ""; try { if (rec) rec.stop(); } catch (e) { } }
    btn.onclick = function () {
      if (listening) { stop(); return; }
      try {
        rec = new SR(); rec.lang = "zh-CN"; rec.interimResults = true; rec.continuous = false; rec.maxAlternatives = 1;
        base = String(getVal() || "").trim(); spoken = "";
        listening = true; btn.classList.add("on"); btn.textContent = "🔴 正在听…"; status.textContent = "请直接说答案，说完自动转文字";
        rec.onresult = function (ev) {
          var finalText = "", interim = "";
          for (var i = ev.resultIndex; i < ev.results.length; i++) {
            var r = ev.results[i];
            if (r.isFinal) finalText += r[0].transcript; else interim += r[0].transcript;
          }
          if (finalText) spoken += finalText;
          setVal((base ? base + " " : "") + spoken + (interim || ""));
          save();
        };
        rec.onerror = function (ev) {
          save();
          status.textContent = ev.error === "not-allowed" ? "麦克风权限被拒绝" : "没有识别到清晰语音，请重试";
        };
        rec.onend = function () {
          listening = false; btn.classList.remove("on"); btn.textContent = "🎙 语音输入"; save();
          if (String(getVal() || "").trim()) { status.textContent = "语音已转成文字并保存"; if (onDone) onDone(); }
          else status.textContent = "未识别到内容";
        };
        rec.start();
      } catch (e) {
        listening = false; btn.classList.remove("on"); btn.textContent = "🎙 语音输入";
        status.textContent = "无法启动语音识别，请检查浏览器权限";
      }
    };
    return row;
  }
  function answerTools(cid, q, kind, ta) {
    var wrap = el("div", "answer-tools");
    var analyzeBtn = el("button", "analyze-btn", "🔎 分析我的答案");
    analyzeBtn.type = "button";
    var row = buildVoiceBar(cid, q, function () { return ta.value; }, function (v) {
      ta.value = v; saveText(cid, q.id, v); ta.dispatchEvent(new Event("input", { bubbles: true }));
    }, function () { render(); });
    row.appendChild(analyzeBtn); wrap.appendChild(row);
    var out = el("div", "analysis-box", ""); out.style.display = "none"; wrap.appendChild(out);
    function render() {
      var a = answerAnalysis(q, kind, ta.value);
      out.style.display = "block";
      if (a.empty) { out.innerHTML = '<div class="analysis-head">先写或说出你的答案，再点分析。</div>'; return; }
      var cls = a.pct >= 75 ? "good" : a.pct >= 45 ? "mid" : "low";
      var label = a.pct >= 75 ? "要点较完整" : a.pct >= 45 ? "覆盖了一部分" : "缺口较大";
      var h = '<div class="analysis-head ' + cls + '">' + label + ' · 参考要点覆盖 ' + a.matched.length + '/' + a.total + '（约 ' + a.pct + '%）</div>';
      if (a.matched.length) h += '<div class="analysis-row ok"><b>已覆盖：</b>' + a.matched.map(esc).join("；") + '</div>';
      if (a.missing.length) h += '<div class="analysis-row miss"><b>可能遗漏：</b>' + a.missing.map(esc).join("；") + '</div>';
      if (a.hits.length) h += '<div class="analysis-hits"><b>命中关键词：</b>' + a.hits.slice(0, 8).map(esc).join("、") + '</div>';
      if (a.kps) h += '<div class="analysis-kps"><b>踩分点：</b>' + esc(a.kps) + '</div>';
      if (a.lengthNote) h += '<div class="analysis-note">' + esc(a.lengthNote) + '</div>';
      h += '<div class="analysis-disclaimer">本地规则自查：按关键词和参考要点匹配，不做真正语义判分，仅供复习参考。</div>';
      out.innerHTML = h;
    }
    analyzeBtn.onclick = render;
    return wrap;
  }

  /* ================= fill ================= */
  function renderFill(cid, q, idx) {
    var box = el("div", "q"); box.id = "q_" + q.id;
    box.appendChild(el("p", "qq", "第 " + idx + " 题 " + srcTag(q) + " " + esc(q.q) + kpJump(q)));
    var kb2 = renderKnowledgeBlock(q); if (kb2) box.appendChild(kb2);
    var inp = el("input", "ans"); inp.placeholder = "输入答案（多个空用逗号分隔）";
    inp.value = textStore(cid)[q.id] || "";
    inp.addEventListener("input", function () { saveText(cid, q.id, inp.value); });
    box.appendChild(inp);
    var voice = buildVoiceBar(cid, q, function () { return inp.value; }, function (v) {
      inp.value = v; saveText(cid, q.id, v); inp.dispatchEvent(new Event("input", { bubbles: true }));
    }, null);
    box.appendChild(voice);
    var bar = el("div", "self");
    var bChk = el("button", "ok", "检查"), bShow = el("button", "", "显示答案");
    bar.appendChild(bChk); bar.appendChild(bShow); box.appendChild(bar);
    var det = el("details", "sol");
    det.innerHTML = '<summary>参考答案</summary><div class="ansbox"><b>' + esc(q.a) + "</b></div>";
    box.appendChild(det);
    var res = el("div", "mres"); res.style.display = "none"; box.appendChild(res);
    var cb = causeBox(cid, q.id); box.appendChild(cb);
    box.appendChild(hwBox(cid, q.id));

    box._check = function () {
      var ok = fuzzyMatch(q.a, inp.value);
      saveText(cid, q.id, inp.value);
      var store = fillStore(cid); var rec = store[q.id] || { ok: 0, miss: 0 };
      rec.last = inp.value;
      if (rec.first === undefined) rec.first = ok;
      if (ok) { rec.ok++; rec.miss = Math.max(0, rec.miss - 1); } else { rec.miss++; rec.ok = Math.max(0, rec.ok - 1); }
      store[q.id] = rec; jset(skey(cid, "fill"), store); touch(cid);
      inp.classList.remove("right", "wrong"); inp.classList.add(ok ? "right" : "wrong");
      res.style.display = "block";
      res.innerHTML = ok ? '<span class="ok">✔ 正确</span>' : '<span class="no">✘ 与参考答案不完全一致</span>，可点“显示答案”核对。';
      cb.style.display = ok ? "none" : "flex";
      if (ok) { clearWrong(cid, q.id); } else { addWrong(cid, { id: q.id, type: "fill", q: q.q, correct: q.a, chosen: inp.value, cause: "", ts: Date.now() }); }
      kpRecord(q.kp, ok);
      logDay(cid, moduleOfQ(q), "test", ok, q.id);
      if (!ok) srsRate(q.id, 0); else if (srsGet(q.id)) srsRate(q.id, 2);
    };
    bChk.onclick = box._check;
    bShow.onclick = function () { det.open = true; };
    var _fr = fillStore(cid)[q.id];
    if (_fr && _fr.last != null) {
      var _fok = fuzzyMatch(q.a, _fr.last);
      inp.value = _fr.last; inp.classList.add(_fok ? "right" : "wrong");
      var _ft = (_fok ? "上次作答：✅ 正确" : "上次作答：❌ 错误") + "（你填 " + _fr.last + "）";
      var _fbar = redoBar(_ft, function () {
        clearQRec(cid, "fill", q.id); resetQuestionBox(box, null, res, cb, inp); _fbar.remove();
      });
      box.appendChild(_fbar);
    }
    return box;
  }

  /* ================= self-assessed (short/calc/term) ================= */
  function renderSelf(cid, q, idx, kind) {
    var box = el("div", "q"); box.id = "q_" + q.id;
    var title, answerHTML, kps = "";
    if (kind === "term") {
      title = "名词解释 " + idx + "：" + esc(q.term);
      answerHTML = "<b>标准定义：</b><br>" + esc(q.def).replace(/\n/g, "<br>");
      kps = q.kps || "";
    } else {
      title = (kind === "short" ? "简答题 " : "论述/推导 ") + idx + "：" + esc(q.q);
      if (kind === "calc") {
        answerHTML = "<b>参考答案：</b><br>" + esc(q.a || "").replace(/\n/g, "<br>") +
          (q.steps ? "<br><b>答题步骤：</b><br>" + esc(q.steps).replace(/\n/g, "<br>") : "");
      } else {
        answerHTML = "<b>参考答案：</b><br>" + esc(q.a).replace(/\n/g, "<br>");
      }
    }
    box.appendChild(el("p", "qq", title + srcTag(q) + kpJump(q)));
    var kb3 = renderKnowledgeBlock(q); if (kb3) box.appendChild(kb3);
    var ta = el("textarea", "ta");
    ta.placeholder = (kind === "term")
      ? "在此用键盘输入你的定义（先自己写，再展开标准定义核对；内容会自动保存）"
      : "在此用键盘输入你的答案要点（先自己写，再展开参考答案核对；内容会自动保存）";
    ta.rows = 5;
    ta.value = textStore(cid)[q.id] || "";
    ta.addEventListener("input", function () { saveText(cid, q.id, ta.value); });
    box.appendChild(ta);
    box.appendChild(answerTools(cid, q, kind, ta));
    var tbar = el("div", "self");
    var bClr = el("button", "", "清空输入");
    bClr.onclick = function () { if (confirm("清空已输入的答案？")) { ta.value = ""; saveText(cid, q.id, ""); } };
    tbar.appendChild(bClr);
    box.appendChild(tbar);
    if (q.e) answerHTML += "<br><b>详细解释：</b><br>" + esc(q.e).replace(/\n/g, "<br>");
    var det = el("details", "sol");
    det.innerHTML = '<summary>参考答案 / 踩分点</summary><div class="ansbox">' + answerHTML + "</div>" +
      (kps ? '<div class="kps">' + esc(kps) + "</div>" : "");
    box.appendChild(det);
    var bar = el("div", "self");
    var bOk = el("button", "ok", "✓ 我会（掌握）"), bNo = el("button", "no", "✗ 我不会");
    bar.appendChild(bOk); bar.appendChild(bNo); box.appendChild(bar);
    var cb = causeBox(cid, q.id); box.appendChild(cb);
    box.appendChild(hwBox(cid, q.id, kind !== "term"));

    function mark(state) {
      var store = selfStore(cid); var rec = store[q.id] || { ok: 0, miss: 0 };
      if (state === "ok") { rec.ok++; rec.miss = Math.max(0, rec.miss - 1); } else { rec.miss++; rec.ok = Math.max(0, rec.ok - 1); }
      rec.state = state; store[q.id] = rec; jset(skey(cid, "self"), store); touch(cid);
      bOk.classList.toggle("on", state === "ok"); bNo.classList.toggle("on", state === "no");
      cb.style.display = state === "no" ? "flex" : "none";
      if (state === "no") {
        addWrong(cid, { id: q.id, type: kind, q: (kind === "term" ? q.term : q.q), correct: (kind === "term" ? q.def : (kind === "calc" ? (q.a || q.steps) : q.a)), chosen: "(自评不会)", cause: "", ts: Date.now() });
      } else { clearWrong(cid, q.id); }
      kpRecord(q.kp, state === "ok");
      logDay(cid, moduleOfQ(q), "test", state === "ok", q.id);
      if (state === "no") srsRate(q.id, 0); else if (srsGet(q.id)) srsRate(q.id, 2);
    }
    bOk.onclick = function () { mark("ok"); };
    bNo.onclick = function () { mark("no"); };
    var st = selfStore(cid)[q.id];
    if (st && st.state) { bOk.classList.toggle("on", st.state === "ok"); bNo.classList.toggle("on", st.state === "no"); if (st.state === "no") cb.style.display = "flex"; }
    return box;
  }

  /* ================= stats ================= */
  /* 按题统计：每题最多计 1 次（优先首次作答，旧记录取最近一次）。
     计入：章节选择/判断/填空 + 本页自测；未做的按未得分计入正确率分母。 */
  function chapterStats(cid, ch) {
    ch = ch || { modules: [] };
    var seen = seenStore(cid);
    var totalSlides = 0; (ch.modules || []).forEach(function (m) { totalSlides += m.slides.length; });
    var seenN = 0; (ch.modules || []).forEach(function (m) { m.slides.forEach(function (s) { if (seen[cid + "_s" + m.i + "_" + s.i]) seenN++; }); });
    var mc = mcqStore(cid), jg = judgeStore(cid), fi = fillStore(cid), se = selfStore(cid), ck = ckStore(cid);
    var n = 0, ok = 0;
    (ch.mcq || []).forEach(function (q) { var r = mc[q.id]; if (!r) return; n++; var g = (r.first !== undefined) ? r.first : (String(r.last) === String(q.a)); if (g) ok++; });
    (ch.judge || []).forEach(function (q) { var r = jg[q.id]; if (!r) return; n++; var g = (r.first !== undefined) ? r.first : (String(r.last) === String(q.a)); if (g) ok++; });
    (ch.fill || []).forEach(function (q) { var r = fi[q.id]; if (!r) return; n++; var g = (r.first !== undefined) ? r.first : fuzzyMatch(q.a, r.last); if (g) ok++; });
    var checkTotal = 0;
    (ch.modules || []).forEach(function (m) {
      m.slides.forEach(function (s) {
        if (!s.check) return; checkTotal++;
        var kp = cid + "_s" + m.i + "_" + s.i, r = ck[kp]; if (!r) return; n++;
        var g = (r.first !== undefined) ? r.first : (r.ok >= r.miss); if (g) ok++;
      });
    });
    var cumOk = 0, cumMiss = 0;
    [mc, jg, fi, se, ck].forEach(function (st) { Object.keys(st).forEach(function (k) { cumOk += st[k].ok || 0; cumMiss += st[k].miss || 0; }); });
    var wb = wrongList(cid);
    var totalQ = (ch.mcq || []).length + (ch.judge || []).length + (ch.fill || []).length + checkTotal;
    return { slides: totalSlides, seen: seenN, wrong: wb.length, answered: n, totalQ: totalQ,
             ok: ok, miss: Math.max(0, n - ok), rate: totalQ ? Math.round(ok * 100 / totalQ) : null,
             rateCum: (cumOk + cumMiss) ? Math.round(cumOk * 100 / (cumOk + cumMiss)) : null };
  }

  function renderStats(cid, ch, host) {
    var s = chapterStats(cid, ch);
    host.innerHTML =
      '<h3 style="margin-top:0">📊 本章学习统计</h3>' +
      '<p><span class="pill">概念页 ' + s.seen + "/" + s.slides + '</span>' +
      '<span class="pill">正确率 ' + (s.rate == null ? "—" : s.rate + "%") + '</span>' +
      '<span class="pill">已作答 ' + (s.answered || 0) + "/" + (s.totalQ || 0) + ' 题</span>' +
      '<span class="pill">累计正确率 ' + (s.rateCum == null ? "—" : s.rateCum + "%") + '</span>' +
      '<span class="pill">错题本 ' + s.wrong + " 题</span></p>" +
      '<p class="hint" style="margin:6px 0 0">正确率分母 = <b>本章全部客观题（选择/判断/填空）+ 本页自测</b>，<b>没做的按未得分计</b>；每题只算一次（优先首次作答，旧记录取最近一次）。</p>';
  }

  /* ================= wrong book (chapter drawer) ================= */
  function allQuestionMap(ch) {
    var qmap = {};
    ["mcq", "judge", "fill", "short", "calc", "term"].forEach(function (k) {
      (ch[k] || []).forEach(function (q) { qmap[q.id] = q; });
    });
    ((ch.modules || []).forEach(function (m) {
      (m.slides || []).forEach(function (s) {
        if (s.check) qmap[s.check.id] = s.check;
        (s.quiz || []).forEach(function (q) { qmap[q.id] = q; });
      });
    }));
    return qmap;
  }

  function wrongItem(cid, e, q, onRemoved) {
    function plain(x) { return esc(x == null ? "" : x).replace(/\n/g, "<br>"); }
    var item = el("div", "wb-entry");
    item.innerHTML = '<div class="wq">' + esc(e.q) + '<span class="pill">' + esc(e.type) + "</span>" +
      (e.cause ? '<span class="cause-tag">' + esc((CAUSES.filter(function (c) { return c[0] === e.cause; })[0] || ["", "其他"])[1]) + "</span>" : "") + "</div>";
    var kp = q && q.kp ? q.kp : "";
    var knowledge = q ? (q.knowledge || q.e || "") : "";
    if (knowledge || kp) {
      var kbox = el("div", "q-knowledge");
      kbox.innerHTML = (knowledge ? '<b>🎯 本题考查知识点：</b>' + esc(String(knowledge).replace(/\s+/g, " ").trim()) : "") +
        (kp ? ' <a class="ppt-link" href="' + (document.body.dataset.page === "wrong" ? cid + ".html" : "") + '#s_' + esc(kp) + '">📽 回到对应PPT' + (kpPageNo(kp, cid) != null ? "第" + kpPageNo(kp, cid) + "页" : "页") + '</a>' : "");
      item.appendChild(kbox);
    }
    var act = el("div", "act");
    var br = el("button", "", "重做本题");
    var bm = el("button", "", "标记已掌握");
    var redo = el("div", "wb-redo"); redo.style.display = "none";
    var rfb = el("div", "cp-fb");
    var built = false;
    function clear() { clearWrong(cid, e.id); if (onRemoved) onRemoved(item); }
    function answerText() {
      var cd = e.correct;
      if (q && q.o) {
        var hit = q.o.filter(function (o) { return String(o).trim().charAt(0) === String(cd).trim(); })[0];
        if (hit) cd = hit;
      }
      return String(cd).replace(/\|/g, " 或 ");
    }
    function reveal(ok) {
      var html = (ok === true ? '<span class="ok">✔ 正确，已从错题本移除</span>' : ok === false ? '<span class="no">✘ 错误，请对照答案后再做一次</span>' : '<b>参考答案</b>') +
        '<div class="wa">答案：<b>' + plain(answerText()) + '</b></div>';
      if (q && q.e) html += '<div class="q-exp"><b>详细解释</b><div>' + plain(q.e) + '</div></div>';
      if (q && q.kps) html += '<div class="q-exp"><b>踩分点</b><div>' + plain(q.kps) + '</div></div>';
      rfb.innerHTML = html;
      if (ok === true) { clear(); item.classList.add("done"); br.disabled = true; bm.disabled = true; }
    }
    function build() {
      if (built) return; built = true;
      var opts = (q && q.o) ? q.o : (e.type === "judge" ? ["对", "错"] : null);
      if (opts) {
        opts.forEach(function (o) {
          var ob = el("button", "mopt", esc(o));
          ob.style.cssText = "display:inline-block;margin:4px 6px 4px 0;width:auto";
          ob.onclick = function () { reveal((e.type === "judge" ? o.trim() : o.trim().charAt(0)) === String(e.correct).trim()); };
          redo.appendChild(ob);
        });
      } else if (e.type === "fill") {
        var inp = el("input", "ans"); inp.placeholder = "重新输入答案"; inp.style.cssText = "display:block;width:100%;margin:6px 0";
        var ib = el("button", "ok", "检查"); ib.onclick = function () { reveal(fuzzyMatch(e.correct, inp.value)); };
        redo.appendChild(inp); redo.appendChild(ib);
      } else {
        var ta = el("textarea", "ta"); ta.rows = 4; ta.placeholder = "重新写出答案要点"; ta.style.cssText = "display:block;width:100%;margin:6px 0";
        var sb = el("button", "ok", "提交并查看详细答案"); sb.onclick = function () { reveal(null); };
        var mb = el("button", "ok", "我会了，移出"); mb.onclick = function () { reveal(true); };
        redo.appendChild(ta); redo.appendChild(sb); redo.appendChild(mb);
      }
      rfb.innerHTML = '<div class="hint">先自己重做，再提交查看详细答案。</div>';
      redo.appendChild(rfb);
    }
    br.onclick = function () {
      var on = redo.style.display === "none";
      if (on) build();
      redo.style.display = on ? "block" : "none";
      br.textContent = on ? "收起重做" : "重做本题";
    };
    bm.onclick = function () { clear(); item.remove(); };
    act.appendChild(br); act.appendChild(bm); item.appendChild(act); item.appendChild(redo);
    return item;
  }

  function openWrongDrawer(cid, ch) {
    var old = document.getElementById("wbd"); if (old) old.remove();
    var d = el("div", "statsbox"); d.id = "wbd";
    d.style.cssText = "position:fixed;top:0;right:0;bottom:0;width:min(440px,94vw);overflow:auto;z-index:1500;box-shadow:-4px 0 16px rgba(0,0,0,.18);border-radius:0;margin:0";
    var head = el("div", "");
    head.innerHTML = '<div style="display:flex;justify-content:space-between;align-items:center"><b style="color:var(--blue)">📕 本章错题本</b><button class="navbtn" style="width:auto;margin:0" id="wbClose">关闭</button></div>';
    d.appendChild(head);
    var list = wrongList(cid), qmap = allQuestionMap(ch);
    d.appendChild(el("p", "hint", "先自己重做，再看答案；答对后自动移出。错题本不展示你上次的错误选项。"));
    if (!list.length) d.appendChild(el("p", "empty", "暂无错题，继续加油！"));
    else {
      var count = el("p", "hint", "共 " + list.length + " 题。"); d.appendChild(count);
      list.slice().reverse().forEach(function (e) {
        d.appendChild(wrongItem(cid, e, qmap[e.id], function (item) {
          item.remove(); count.textContent = "共 " + wrongList(cid).length + " 题。";
        }));
      });
    }
    document.body.appendChild(d);
    document.getElementById("wbClose").onclick = function () { d.remove(); };
  }

  /* ================= backup / restore ================= */
  function backupChapter(cid) {
    var out = {};
    ["mcq", "judge", "fill", "self", "ck", "seen", "text", "wrong", "hw", "last"].forEach(function (k) {
      var v = jget(skey(cid, k), null); if (v != null) out[skey(cid, k)] = v;
    });
    var blob = new Blob([JSON.stringify({ v: 1, cid: cid, data: out }, null, 1)], { type: "application/json" });
    var a = el("a"); a.href = URL.createObjectURL(blob); a.download = cid + "-backup.json"; a.click();
  }
  function restoreFile(cid, file) {
    var r = new FileReader();
    r.onload = function () {
      try {
        var obj = JSON.parse(r.result); var d = obj.data || obj;
        Object.keys(d).forEach(function (k) { if (k.indexOf(PREFIX) === 0) jset(k, d[k]); });
        alert("恢复成功，页面将刷新。"); location.reload();
      } catch (e) { alert("文件解析失败：" + e.message); }
    };
    r.readAsText(file);
  }

  /* ================= export PDF (questions + student answers) ================= */
  var PRINT_CSS =
    "*{box-sizing:border-box}" +
    "body{font-family:'Microsoft YaHei','PingFang SC',sans-serif;color:#111;font-size:12px;line-height:1.65;margin:0}" +
    "h1{font-size:20px;color:#1f5c8b;border-bottom:2px solid #1f5c8b;padding-bottom:6px;margin:0 0 6px}" +
    "h2{font-size:16px;color:#7a2a24;border-left:5px solid #c0392b;padding-left:8px;margin:0 0 8px}" +
    "h3{font-size:13.5px;color:#1f5c8b;margin:14px 0 6px}" +
    ".meta{color:#666;font-size:11px;margin:4px 0 14px}" +
    "section.module{page-break-before:always}" +
    "section.module:first-of-type{page-break-before:avoid}" +
    ".q{border:1px solid #ccc;border-radius:6px;padding:8px 10px;margin:8px 0;page-break-inside:avoid}" +
    ".qt{font-weight:700;margin-bottom:4px}" +
    ".opts{margin:2px 0 4px}" +
    ".stu{color:#0a6b2e;margin-top:3px}" +
    ".ans{color:#b0301f;margin-top:3px}" +
    ".exp{color:#555;font-size:11px;margin-top:3px}" +
    ".hwimg{max-width:100%;border:1px solid #ddd;border-radius:4px;margin-top:4px}" +
    "@media print{@page{size:A4;margin:14mm}}";

  function strokesToDataURL(strokes, w, h) {
    if (!strokes || !strokes.length) return null;
    var cv = document.createElement("canvas");
    cv.width = w; cv.height = h;
    var ctx = cv.getContext("2d");
    ctx.fillStyle = "#fffdf7"; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#1a2b45"; ctx.lineWidth = 2; ctx.lineCap = "round"; ctx.lineJoin = "round";
    strokes.forEach(function (st) {
      if (!st.length) return;
      if (st.length === 1) { ctx.beginPath(); ctx.arc(st[0][0] * w, st[0][1] * h, 1.6, 0, 7); ctx.fill(); return; }
      ctx.beginPath();
      st.forEach(function (p, i) { var x = p[0] * w, y = p[1] * h; i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
      ctx.stroke();
    });
    return cv.toDataURL("image/png");
  }

  function buildChapterDoc(cid, ch) {
    var mc = mcqStore(cid), fi = fillStore(cid), se = selfStore(cid), tx = textStore(cid), jg = judgeStore(cid);
    var hw = jget(skey(cid, "hw"), {});
    var P = [];
    P.push('<h1>' + esc(ch.title) + '</h1>');
    P.push('<p class="meta">题目与我的作答 ｜ 导出时间：' + esc(new Date().toLocaleString("zh-CN")) + '</p>');
    ch.modules.forEach(function (m) {
      P.push('<section class="module">');
      P.push('<h2>' + esc(m.name) + '</h2>');
      if (m.mcq && m.mcq.length) {
        P.push('<h3>一、选择题</h3>');
        m.mcq.forEach(function (q, i) {
          var rec = mc[q.id] || {};
          P.push('<div class="q"><div class="qt">' + (i + 1) + '. ' + esc(q.q) + '</div>');
          P.push('<div class="opts">' + q.o.map(function (o) { return '<div>' + esc(o) + '</div>'; }).join('') + '</div>');
          P.push('<div class="stu">我的作答：<b>' + esc(rec.last || "（未作答）") + '</b></div>');
          P.push('<div class="ans">正确答案：' + esc(q.a) + '</div>');
          if (q.e) P.push('<div class="exp">解析：' + esc(q.e) + '</div>');
          var im = strokesToDataURL(hw[q.id], 900, 150);
          if (im) P.push('<img class="hwimg" src="' + im + '">');
          P.push('</div>');
        });
      }
      if (m.judge && m.judge.length) {
        P.push('<h3>二、判断题</h3>');
        m.judge.forEach(function (q, i) {
          var rec = jg[q.id] || {};
          P.push('<div class="q"><div class="qt">' + (i + 1) + '. ' + esc(q.q) + '</div>');
          P.push('<div class="stu">我的作答：<b>' + esc(rec.last || "（未作答）") + '</b></div>');
          P.push('<div class="ans">正确答案：' + esc(q.a) + '</div>');
          if (q.e) P.push('<div class="exp">解析：' + esc(q.e) + '</div>');
          P.push('</div>');
        });
      }
      if (m.fill && m.fill.length) {
        P.push('<h3>三、填空题</h3>');
        m.fill.forEach(function (q, i) {
          var rec = fi[q.id] || {};
          P.push('<div class="q"><div class="qt">' + (i + 1) + '. ' + esc(q.q) + '</div>');
          P.push('<div class="stu">我的作答：<b>' + esc(rec.last || tx[q.id] || "（未作答）") + '</b></div>');
          P.push('<div class="ans">参考答案：' + esc(q.a) + '</div>');
          var im = strokesToDataURL(hw[q.id], 900, 150);
          if (im) P.push('<img class="hwimg" src="' + im + '">');
          P.push('</div>');
        });
      }
      function selfSec(title, arr, kind) {
        if (!arr || !arr.length) return;
        P.push('<h3>' + title + '</h3>');
        arr.forEach(function (q, i) {
          var st = se[q.id] || {};
          var qtext = kind === "term" ? q.term : q.q;
          var ans = kind === "term" ? q.def : (kind === "calc" ? (q.steps || q.a) : q.a);
          P.push('<div class="q"><div class="qt">' + (i + 1) + '. ' + esc(qtext) + '</div>');
          P.push('<div class="stu">我的作答：<br>' + esc(tx[q.id] || "（未作答）").replace(/\n/g, "<br>") + '</div>');
          P.push('<div class="stu">自评：' + (st.state === "ok" ? "会" : st.state === "no" ? "不会" : "未评") + '</div>');
          P.push('<div class="ans">参考答案：<br>' + esc(ans).replace(/\n/g, "<br>") + '</div>');
          if (q.kps) P.push('<div class="exp">踩分点：' + esc(q.kps) + '</div>');
          var im = strokesToDataURL(hw[q.id], 900, 230);
          if (im) P.push('<img class="hwimg" src="' + im + '">');
          P.push('</div>');
        });
      }
      selfSec("四、简答题", m.short, "short");
      selfSec("五、论述 / 推导题", m.calc, "calc");
      selfSec("六、名词解释", m.term, "term");
      P.push('</section>');
    });
    return P.join("");
  }

  function printDoc(bodyHtml, title, css) {
    var html = '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>' + esc(title) + '</title><style>' + (css || PRINT_CSS) + '</style></head><body>' + bodyHtml + '</body></html>';
    var iframe = document.createElement("iframe");
    iframe.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;";
    document.body.appendChild(iframe);
    var doc = iframe.contentWindow.document;
    doc.open(); doc.write(html); doc.close();
    setTimeout(function () {
      try { iframe.contentWindow.focus(); iframe.contentWindow.print(); }
      catch (e) { alert("打印失败：" + e.message); }
      setTimeout(function () { iframe.remove(); }, 60000);
    }, 300);
  }

  function exportChapterPDF(cid) {
    var ch = window.CHAPTERS[cid];
    printDoc(buildChapterDoc(cid, ch), ch.title + " 题目与作答");
  }

  function exportAllPDF() {
    var M = window.MANIFEST || [];
    var P = ['<h1>分子生物学 · 全部章节（题目与我的作答）</h1>', '<p class="meta">导出时间：' + esc(new Date().toLocaleString("zh-CN")) + '</p>'];
    M.forEach(function (m) { var ch = window.CHAPTERS[m.id]; if (ch) P.push(buildChapterDoc(m.id, ch)); });
    printDoc(P.join(""), "分子生物学 全部题目与作答");
  }

  /* ================= 闪卡 PDF 导出（按章） ================= */
  var CARDS_CSS =
    "body{font-family:'Microsoft YaHei','PingFang SC',sans-serif;color:#111;font-size:12px;line-height:1.6;margin:0}" +
    "h1{font-size:20px;color:#1f5c8b;border-bottom:2px solid #1f5c8b;padding-bottom:6px;margin:0 0 6px}" +
    "h2{font-size:15px;color:#7a2a24;border-left:5px solid #c0392b;padding-left:8px;margin:16px 0 8px;page-break-after:avoid}" +
    ".meta{color:#666;font-size:11px;margin:4px 0 12px}" +
    ".fc{padding:5px 10px;margin:5px 0;page-break-inside:avoid;border-bottom:1px dashed #ddd}" +
    ".fcn{color:#1f5c8b;font-weight:700}" +
    ".fcq{font-weight:700;color:#111}" +
    ".fca{color:#0a6b2e;margin-top:2px}" +
    ".fcm{color:#9a6b00;font-size:11px;margin-top:2px}" +
    "@media print{@page{size:A4;margin:14mm}}";

  function buildCardsDoc(cid, ch) {
    var cards = buildCards().filter(function (c) { return c.ch === cid; });
    var byMod = {};
    cards.forEach(function (c) { var k = (c.mod == null ? "z" : c.mod); (byMod[k] = byMod[k] || []).push(c); });
    var P = ['<h1>' + esc(ch.title) + ' · 闪卡</h1>',
      '<p class="meta">共 ' + cards.length + ' 张 · 导出时间：' + esc(new Date().toLocaleString("zh-CN")) + ' · 数据存本机</p>'];
    Object.keys(byMod).sort(function (a, b) { return (a === "z" ? 99 : a) - (b === "z" ? 99 : b); }).forEach(function (mi) {
      var arr = byMod[mi];
      P.push('<h2>' + esc(arr[0].modName || "其他") + "（" + arr.length + "）</h2>");
      arr.forEach(function (c, i) {
        var back = String(c.back || "").replace(/<img[^>]*>/g, "");
        P.push('<div class="fc"><div class="fcq"><span class="fcn">' + (i + 1) + ".</span> " + esc(c.front) +
          '</div><div class="fca">' + back + "</div></div>");
      });
    });
    return P.join("");
  }
  function exportCardsPDF(cid) {
    var ch = window.CHAPTERS[cid]; if (!ch) return;
    printDoc(buildCardsDoc(cid, ch), ch.title + " 闪卡", CARDS_CSS);
  }
  function exportAllCardsPDF() {
    var M = window.MANIFEST || [];
    var P = ['<h1>分子生物学 · 全部闪卡</h1>', '<p class="meta">导出时间：' + esc(new Date().toLocaleString("zh-CN")) + '</p>'];
    M.forEach(function (m) { var ch = window.CHAPTERS[m.id]; if (ch) P.push(buildCardsDoc(m.id, ch)); });
    printDoc(P.join(""), "分子生物学 全部闪卡", CARDS_CSS);
  }

  /* ================= chapter page ================= */
  /* ---------- 本页自测（选做）与掌握度热力图 ---------- */
  function pickCheckpoint(qByKp, kp) {
    var arr = qByKp[kp]; if (!arr) return null;
    for (var i = 0; i < arr.length; i++) {
      if (arr[i].kind === "mcq" || arr[i].kind === "judge" || arr[i].kind === "fill") return arr[i];
    }
    return null;
  }
  function renderCheckpoint(cid, kp, qByKp, slide) {
    var pick = pickCheckpoint(qByKp, kp);
    var q, kind;
    if (slide && slide.check && slide.check.q && slide.check.q !== "undefined") { q = slide.check; kind = q.kind || "mcq"; }
    else if (pick && pick.q && pick.q.q) { q = pick.q; kind = pick.kind; }
    else return null;
    var box = el("div", "checkpoint");
    box.appendChild(el("div", "cp-h", "🎯 本页自测（选做，不计入已读）" + srcTag(q) + kpJump({ kp: kp })));
    var done = false;
    var fb = el("div", "cp-fb");
    function optLetter(o) { return String(o).trim().charAt(0); }
    function answerText() {
      if (kind === "mcq") {
        for (var i = 0; i < (q.o || []).length; i++) if (optLetter(q.o[i]) === String(q.a).trim()) return q.o[i];
        return String(q.a);
      }
      return q.a != null ? String(q.a).replace(/\|/g, " 或 ") : "";
    }
    function analysisHTML(prefix) {
      return (prefix || "") + '<div class="cp-answerbox"><b>答案：</b>' + esc(answerText()) +
        (q.e ? '<div class="cp-analysis"><b>答案解析：</b>' + esc(q.e) + '</div>' : '') + '</div>';
    }
    function grade(correct, opts, chosenEl, chosenVal) {
      if (done) return; done = true;
      kpRecord(kp, correct);
      ckRecord(cid, kp || ("ck_" + Date.now()), correct, chosenVal);
      logDay(cid, moduleOfKp(kp), "page", correct, kp);
      if (!correct) srsRate(q.id, 0); else if (srsGet(q.id)) srsRate(q.id, 2);
      if (opts) {
        Array.prototype.forEach.call(opts.children, function (b) {
          var isRight = (kind === "judge") ? (b.textContent.trim() === String(q.a).trim()) : (optLetter(b.textContent) === String(q.a).trim());
          if (isRight) b.classList.add("right");
        });
        if (chosenEl && !correct) chosenEl.classList.add("wrong");
      }
      fb.style.display = "block";
      fb.innerHTML = (correct ? '<span class="ok">✔ 正确</span>' : '<span class="no">✘ 错误</span>') +
        analysisHTML("　");
      var again = el("button", "cp-opt", "再做一次");
      again.style.cssText = "width:auto;margin:8px 0 0";
      again.onclick = function () {
        done = false; fb.innerHTML = "";
        if (kind === "mcq" && opts) Array.prototype.forEach.call(opts.children, function (b) { b.classList.remove("right", "wrong"); });
        if (kind === "judge" && o2) Array.prototype.forEach.call(o2.children, function (b) { b.classList.remove("right", "wrong"); });
        if (kind === "fill" && inp) { inp.value = ""; inp.classList.remove("right", "wrong"); }
        if (kind === "short" && box._shortInput) box._shortInput.value = "";
      };
      fb.appendChild(again);
    }
    if (kind === "mcq") {
      box.appendChild(el("div", "cp-q", esc(q.q)));
      var opts = el("div", "cp-opts");
      q.o.forEach(function (o, i) { var b = el("button", "cp-opt", esc(o)); b.onclick = function () { grade(optLetter(o) === String(q.a).trim(), opts, b, optLetter(o)); }; opts.appendChild(b); });
      box.appendChild(opts);
      var showM = el("button", "cp-opt", "查看答案解析"); showM.style.cssText = "width:auto;margin:6px 0 0"; showM.onclick = function () { fb.style.display = "block"; fb.innerHTML = analysisHTML(""); }; box.appendChild(showM);
    } else if (kind === "judge") {
      box.appendChild(el("div", "cp-q", esc(q.q)));
      var o2 = el("div", "cp-opts");
      ["对", "错"].forEach(function (v) { var b = el("button", "cp-opt", v); b.onclick = function () { grade(v === q.a, o2, b, v); }; o2.appendChild(b); });
      box.appendChild(o2);
      var showJ = el("button", "cp-opt", "查看答案解析"); showJ.style.cssText = "width:auto;margin:6px 0 0"; showJ.onclick = function () { fb.style.display = "block"; fb.innerHTML = analysisHTML(""); }; box.appendChild(showJ);
    } else if (kind === "short") {
      box.appendChild(el("div", "cp-q", esc(q.q)));
      var ta = el("textarea", "ta"); ta.rows = 4; ta.placeholder = "先自己写出关键词/流程，再查看参考答案"; ta.style.cssText = "display:block;width:100%;margin:6px 0";
      box._shortInput = ta; box.appendChild(ta);
      var sbar = el("div", "self");
      var show = el("button", "cp-opt", "查看参考答案"); show.style.cssText = "width:auto;margin:4px 6px 4px 0";
      show.onclick = function () {
        fb.style.display = "block";
        fb.innerHTML = '<b>参考答案</b><div class="anspts" style="margin-top:4px">' + esc(answerText()).replace(/\n/g, "<br>") + "</div>" +
          (q.e ? '<div style="margin-top:4px">' + esc(q.e) + "</div>" : "");
      };
      var okb = el("button", "ok", "我会了"); okb.onclick = function () { grade(true, null, null, "自评会"); };
      var nob = el("button", "no", "还需复习"); nob.onclick = function () { grade(false, null, null, "自评不会"); };
      sbar.appendChild(show); sbar.appendChild(okb); sbar.appendChild(nob); box.appendChild(sbar);
    } else {
      box.appendChild(el("div", "cp-q", esc(q.q)));
      var inp = el("input", "cp-in"); inp.placeholder = "输入答案（可留空，直接看答案）";
      var bc = el("button", "cp-opt", "检查"); bc.onclick = function () {
        var val = String(inp.value || "").trim();
        if (!val) { grade(false, null, null, ""); return; }
        grade(fuzzyMatch(q.a, val), null, null, val);
      };
      var bs = el("button", "cp-opt", "查看答案解析"); bs.onclick = function () { fb.style.display = "block"; fb.innerHTML = analysisHTML(""); };
      box.appendChild(inp); box.appendChild(bc); box.appendChild(bs);
    }
    box.appendChild(fb);
    var prior = cpPrior(cid, kp, q, kind);
    if (prior) {
      var _pt = (prior.ok ? "上次作答：✅ 正确" : "上次作答：❌ 错误") + (prior.a != null && prior.a !== "" ? "（你选 " + prior.a + "）" : "");
      if (kind === "mcq" && opts) {
        Array.prototype.forEach.call(opts.children, function (b) { if (optLetter(b.textContent) === String(prior.a)) b.classList.add(prior.ok ? "right" : "wrong"); });
      } else if (kind === "judge" && o2) {
        Array.prototype.forEach.call(o2.children, function (b) { if (b.textContent.trim() === String(prior.a)) b.classList.add(prior.ok ? "right" : "wrong"); });
      } else if (kind === "fill" && inp) {
        if (prior.a != null) { inp.value = prior.a; inp.classList.add(prior.ok ? "right" : "wrong"); }
      }
      var _pbar = redoBar(_pt, function () {
        clearQRec(cid, "ck", kp);
        if (q && q.id) clearQRec(cid, kind, q.id);
        done = false;
        resetQuestionBox(box, (kind === "mcq" ? opts : (kind === "judge" ? o2 : null)), fb, null, (kind === "fill" ? inp : null));
        _pbar.remove();
      });
      box.appendChild(_pbar);
    }
    return box;
  }
  function renderHeatmap(cid, ch, host) {
    function draw() {
      var total = 0, mastered = 0, html = "";
      ch.modules.forEach(function (m) {
        html += '<div class="hm-mod"><div class="hm-name">' + esc(m.name) + '</div><div class="hm-grid">';
        m.slides.forEach(function (s) {
          var kp = cid + "_s" + m.i + "_" + s.i, v = kpMastery(kp);
          total++; if (v >= 0.6) mastered++;
          var cls = v >= 0.8 ? "hm-a" : v >= 0.6 ? "hm-b" : v > 0 ? "hm-c" : "hm-0";
          if (isConfused(cid, kp)) cls += " hm-conf";
          html += '<a class="hm-cell ' + cls + '" href="#s_' + kp + '" title="' + esc(s.title) + '（掌握度 ' + Math.round(v * 100) + '%）' + (isConfused(cid, kp) ? " · 待问" : "") + '"></a>';
        });
        html += "</div></div>";
      });
      host.innerHTML = '<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">' +
        '<h3 style="margin:0">🧭 知识点掌握度</h3><span class="hint">已掌握 ' + mastered + "/" + total + ' ｜ 点方块跳到该页</span></div>' + html;
    }
    draw();
    window.__refreshHeat = draw;
  }

  /* ---------- 本章微课（B站） ---------- */
  function renderVideoPanel(cid) {
    var V = (window.MOLVIDEOS || {})[cid];
    if (!V) return null;
    var n = V.core.length + (V.sections || []).reduce(function (a, s) { return a + s.videos.length; }, 0);
    if (!n) return null;
    var box = el("div", "statsbox videobox"); box.id = "videos";
    box.appendChild(el("h3", null, "🎬 本章微课（B站）"));
    var vhint = "共 " + n + " 段 ｜ 按章节/考点对应 ｜ 站内播放或跳转 B 站 ｜ 需联网";
    if (cid === "ch04") vhint += " ｜ 第4章按“实验技术”考点顺序对应方法模块";
    box.appendChild(el("p", "hint", vhint));
    var player = el("div", "vplayer"); player.style.display = "none";
    player.innerHTML = '<div class="vp-h"><b id="mv-title"></b><button class="vp-close" id="mv-close">关闭</button></div><div class="vp-frame"><iframe id="mv-iframe" allowfullscreen scrolling="no" frameborder="0"></iframe></div>';
    function play(v) {
      player.style.display = "block";
      document.getElementById("mv-title").textContent = v.part + " · " + v.teacher;
      document.getElementById("mv-iframe").src = "https://player.bilibili.com/player.html?bvid=" + encodeURIComponent(v.bvid) + "&page=" + v.page + "&high_quality=1&danmaku=0&autoplay=1";
      player.scrollIntoView({ behavior: "smooth", block: "center" });
    }
    function card(v) {
      var c = el("div", "videocard");
      c.innerHTML = '<div class="vc-top"><span class="vteacher">' + esc(v.teacher) + '</span><span class="vdur">' + esc(v.dur) + '</span></div>' +
        '<div class="vtitle">' + esc(v.part) + '</div><div class="vcourse">' + esc(v.course) + '</div>';
      var b = el("button", "vplay", "▶ 播放"); b.onclick = function () { play(v); };
      var a = el("a", "vlink", "B站 →"); a.href = "https://www.bilibili.com/video/" + v.bvid + "/?p=" + v.page; a.target = "_blank"; a.rel = "noopener";
      var row = el("div", "vbtns"); row.appendChild(b); row.appendChild(a); c.appendChild(row);
      return c;
    }
    var grid = el("div", "videogrid");
    V.core.forEach(function (v) { grid.appendChild(card(v)); });
    box.appendChild(grid);
    if (V.sections && V.sections.length) {
      var det = el("details", "vmore");
      det.innerHTML = '<summary>📚 按节更多分P（' + V.sections.length + ' 组）</summary>';
      V.sections.forEach(function (s) {
        var g = el("div", "vsec");
        g.appendChild(el("h4", "vsec-h", s.sec));
        var gg = el("div", "videogrid");
        s.videos.forEach(function (v) { gg.appendChild(card(v)); });
        g.appendChild(gg); det.appendChild(g);
      });
      box.appendChild(det);
    }
    player.querySelector("#mv-close").onclick = function () { player.style.display = "none"; document.getElementById("mv-iframe").src = "about:blank"; };
    box.appendChild(player);
    return box;
  }

  function resetChapterQuestions(cid) {
    if (!confirm("重置本章所有题目的作答记录？\n阅读进度、笔记和闪卡不会被清除。")) return;
    ["mcq", "judge", "fill", "self", "ck", "text", "wrong"].forEach(function (k) {
      localStorage.removeItem(skey(cid, k));
    });
    var kps = jget(KPS_KEY, {}) || {};
    Object.keys(kps).forEach(function (k) { if (k.indexOf(cid + "_") === 0) delete kps[k]; });
    jset(KPS_KEY, kps);
    var srs = srsAll() || {};
    Object.keys(srs).forEach(function (k) { if (k.indexOf(cid + "_") === 0) delete srs[k]; });
    srsSave(srs);
    location.reload();
  }

  var MOL_CTS_TYPES = [["mcq", "选择题"], ["judge", "判断题"], ["fill", "填空题"], ["term", "名词解释"], ["short", "简答题"], ["calc", "论述/推导/计算"]];
  function molChapterTestStatus(cid, q, kind) {
    if (kind === "mcq") {
      var r = mcqStore(cid)[q.id]; if (!r || r.last == null || r.last === "") return { done: false, ok: false };
      return { done: true, ok: String(r.last) === String(q.a || "").trim() };
    }
    if (kind === "judge") {
      var r2 = judgeStore(cid)[q.id]; if (!r2 || r2.last == null || r2.last === "") return { done: false, ok: false };
      return { done: true, ok: String(r2.last) === String(q.a || "").trim() };
    }
    if (kind === "fill") {
      var r3 = fillStore(cid)[q.id]; if (!r3 || r3.last == null || r3.last === "") return { done: false, ok: false };
      return { done: true, ok: fuzzyMatch(q.a, r3.last) };
    }
    var r4 = selfStore(cid)[q.id];
    if (!r4 || !r4.state) return { done: false, ok: false };
    return { done: true, ok: r4.state === "ok" };
  }
  function renderChapterTestStats(cid, ch, host) {
    if (!host) return;
    var rows = [], total = 0, done = 0, okN = 0, byType = {};
    MOL_CTS_TYPES.forEach(function (t) {
      byType[t[0]] = { label: t[1], total: 0, done: 0, ok: 0 };
      (ch[t[0]] || []).forEach(function (q) {
        var st = molChapterTestStatus(cid, q, t[0]);
        total++; byType[t[0]].total++;
        if (st.done) { done++; byType[t[0]].done++; if (st.ok) { okN++; byType[t[0]].ok++; } }
        rows.push({ label: t[1], q: q, done: st.done, ok: st.ok });
      });
    });
    var rate = done ? Math.round(okN * 100 / done) : null;
    var html = '<h3 style="margin-top:0">📊 本章章节测试 · 做题记录与知识点掌握度</h3>' +
      '<p><span class="pill">已做 ' + done + "/" + total + '</span>' +
      '<span class="pill">答对 ' + okN + '</span>' +
      '<span class="pill">答错 ' + (done - okN) + '</span>' +
      '<span class="pill">未做 ' + (total - done) + '</span>' +
      '<span class="pill">正确率 ' + (rate == null ? "—" : rate + "%") + '</span></p>';
    html += '<table class="tbl"><thead><tr><th>题型</th><th>已做/总数</th><th>答对</th><th>正确率</th></tr></thead><tbody>';
    MOL_CTS_TYPES.forEach(function (t) {
      var b = byType[t[0]]; if (!b.total) return;
      html += '<tr><td>' + esc(b.label) + '</td><td>' + b.done + "/" + b.total + '</td><td>' + b.ok + '</td><td>' + (b.done ? Math.round(b.ok * 100 / b.done) + "%" : "—") + '</td></tr>';
    });
    html += '</tbody></table>';
    var modStat = {};
    rows.forEach(function (it) {
      var kp = it.q && it.q.kp; if (!kp) return;
      var mt = String(kp).match(/_s(\d+)_/); if (!mt) return;
      var mi = mt[1]; if (!modStat[mi]) modStat[mi] = { total: 0, done: 0, ok: 0 };
      modStat[mi].total++; if (it.done) { modStat[mi].done++; if (it.ok) modStat[mi].ok++; }
    });
    var weak = [];
    (ch.modules || []).forEach(function (m) {
      var st = modStat[m.i]; if (!st || !st.done) return;
      var acc = st.ok / st.done;
      if (st.ok < st.done) weak.push({ m: m, st: st, acc: acc });
    });
    weak.sort(function (a, b) { return a.acc - b.acc; });
    html += '<h4 style="margin:12px 0 6px;color:var(--blue)">🩺 薄弱模块诊断</h4>';
    if (!weak.length) {
      html += '<p class="hint">' + (done ? '当前已做题目没有明显薄弱模块，继续保持。' : '完成本章测试后，这里会自动指出薄弱模块和应回看的 PPT 页。') + '</p>';
    } else {
      html += '<div class="statsbox" style="margin:6px 0 10px">' + weak.slice(0, 3).map(function (w) {
        var ss = w.m.slides || []; var p1 = ss[0] ? ss[0].page : ""; var p2 = ss.length ? ss[ss.length - 1].page : "";
        var acc = Math.round(w.acc * 100);
        return '<div style="margin:4px 0"><b>' + esc(w.m.name) + '</b>：已做 ' + w.st.done + '/' + w.st.total + '，正确率 ' + acc + '% ' +
          '<a class="ppt-link" href="#m' + esc(w.m.i) + '">去回看模块（p' + esc(p1) + '–' + esc(p2) + '）→</a></div>';
      }).join("") + '<p class="hint">优先回看正确率最低的模块，再做本章错题。</p></div>';
    }
    html += '<h4 style="margin:12px 0 6px;color:var(--blue)">🎯 知识点掌握度（按题）</h4><div class="cts-kps">';
    rows.forEach(function (it, idx) {
      var cls = it.done ? (it.ok ? "cts-ok" : "cts-bad") : "cts-todo";
      var st = it.done ? (it.ok ? "已掌握" : "待巩固") : "未做";
      var kp = String(it.q.knowledge || it.q.e || it.q.def || it.q.q || "").replace(/\s+/g, " ");
      if (kp.length > 74) kp = kp.slice(0, 74) + "…";
      html += '<a class="cts-kp ' + cls + '" href="#ut_q_' + esc(it.q.id) + '" title="' + esc(kp) + '"><span class="cts-idx">' + (idx + 1) + '</span><span class="cts-tag">' + esc(it.label) + '</span><span class="cts-state">' + st + '</span><span class="cts-txt">' + esc(kp) + '</span></a>';
    });
    html += '</div><p class="hint" style="margin-top:8px">点任一行可跳到该题；状态按最近一次作答统计。未做题显示“未做”。</p>';
    host.innerHTML = html;
  }
  var MOL_PPT_EXTRA = {
    ch05: {
      judge: [
        {q:"原核RNA聚合酶核心酶可单独识别启动子的-35和-10区并起始转录。",a:"错",e:"需σ因子与核心酶组成全酶后识别启动子并促进解链；核心酶不能单独特异识别启动子。"},
        {q:"不依赖ρ因子的终止常形成发卡结构后接多聚U序列。",a:"对",e:"内在终止依赖RNA发卡使聚合酶停顿，随后弱配对polyU使RNA释放。"}
      ],
      calc: [{q:"简述原核转录从起始到终止的过程及σ因子、ρ因子的作用。",a:"①核心酶+σ组成全酶，σ识别启动子-10/-35区，促进形成开放复合体并启动转录；②核心酶沿模板链3′→5′移动，RNA按5′→3′合成；③延伸后遇到终止信号：不依赖ρ的终止形成发卡+polyU使RNA释放；ρ依赖终止由ρ因子帮助停在终止位点并解离转录复合体。",kps:"全酶=核心酶+σ；σ识别-35/-10、解链起始；模板3′→5′/RNA5′→3′；发卡+polyU内在终止；ρ依赖终止",src:"PPT重点补充"}],
      short: {q:"简述原核RNA聚合酶全酶组成及转录起始过程。",a:"核心酶+σ因子=全酶；全酶通过σ识别启动子-10/-35区，先形成闭合复合体，再解链形成开放复合体，在起始位点开始RNA合成，随后σ因子释放，核心酶进入延伸。"}
    },
    ch05b: {
      mcq: [
        {q:"lac操纵子强诱导的条件是（ ）",o:["A. 有乳糖且葡萄糖充足","B. 有乳糖/IPTG且无葡萄糖","C. 无乳糖且有葡萄糖","D. 无乳糖且无葡萄糖"],a:"B",e:"强诱导需要解除LacI阻遏并缺乏葡萄糖，使cAMP升高、CAP-cAMP促进转录。"},
        {q:"CAP-cAMP在lac操纵子中的作用是（ ）",o:["A. 负调控因子，关闭转录","B. 正调控因子，增强转录","C. 终止因子","D. 剪接因子"],a:"B",e:"CAP-cAMP结合启动子上游，促进RNA聚合酶结合，使lac转录增强；属正调控。"},
        {q:"trp操纵子在色氨酸浓度高时主要（ ）",o:["A. 形成2-3发卡抗终止","B. 形成3-4终止发卡，提前终止转录","C. 解除阻遏，增强转录","D. 启动翻译后修饰"],a:"B",e:"高Trp时核糖体顺利翻译前导肽，使3-4配对形成终止发卡，发生衰减，转录提前终止。"}
      ],
      judge: [
        {q:"lac操纵子的强诱导既需要乳糖/IPTG存在，又需要葡萄糖缺乏。",a:"对",e:"乳糖解除LacI阻遏，葡萄糖缺乏使cAMP升高、CAP-cAMP正调控，二者共同实现强诱导。"},
        {q:"CAP-cAMP是lac操纵子的负调控因子。",a:"错",e:"CAP-cAMP是正调控因子，促进RNA聚合酶结合启动子并提高转录。"}
      ],
      calc: [{q:"比较lac操纵子与trp操纵子的主要调控机制。",a:"①lac：负调控由LacI结合操纵基因阻遏转录，乳糖/IPTG解除阻遏；正调控由葡萄糖饥饿时CAP-cAMP增强转录，强诱导需有乳糖且无葡萄糖。②trp：负调控由trp阻遏蛋白结合辅阻遏物Trp后结合操纵基因；还有衰减作用，高Trp时形成3-4终止发卡提前终止，低Trp时形成2-3抗终止发卡。",kps:"lac:乳糖解除LacI；CAP-cAMP正调控；有乳糖无葡萄糖强诱导。trp:TrpR+Trp负调控；高Trp衰减(3-4终止)，低Trp抗终止(2-3)",src:"PPT重点补充"}],
      short: {q:"比较lac操纵子和trp操纵子的调控逻辑。",a:"lac操纵子以负调控为主：LacI阻遏、乳糖解除，CAP-cAMP正调控补足葡萄糖信号；trp操纵子为阻遏+衰减双重控制：高Trp阻遏并形成3-4终止发卡，低Trp解除并形成2-3抗终止发卡。"}
    },
    ch06: {
      mcq: [
        {q:"真核三种RNA聚合酶的主要产物对应正确的是（ ）",o:["A. Pol I—mRNA；Pol II—rRNA；Pol III—tRNA","B. Pol I—rRNA；Pol II—mRNA；Pol III—5S rRNA/tRNA","C. Pol I—tRNA；Pol II—rRNA；Pol III—mRNA","D. Pol I—mRNA；Pol II—tRNA；Pol III—rRNA"],a:"B",e:"Pol I转录rRNA前体，Pol II转录mRNA前体/部分snRNA，Pol III转录5S rRNA、tRNA和部分snRNA。"},
        {q:"关于增强子，下列叙述正确的是（ ）",o:["A. 只能在启动子上游且方向固定","B. 位置和方向通常无关，可远距离增强转录","C. 只能抑制转录","D. 必须与启动子重叠"],a:"B",e:"增强子可位于启动子上游、下游或内含子中，方向可反向，通过DNA环化远程促进转录。"}
      ],
      calc: [{q:"比较真核三种RNA聚合酶及其启动子/转录产物的主要差异。",a:"①Pol I：转录rRNA前体，识别I类启动子；②Pol II：转录mRNA前体及部分snRNA，识别含TATA/Inr/DPE等的II类核心启动子，受增强子/沉默子调控；③Pol III：转录5S rRNA、tRNA等小RNA，识别III类启动子（如box A/B、下游启动子）。增强子位置方向多变，绝缘子可阻断邻近调控。",kps:"Pol I=rRNA；Pol II=mRNA/snRNA；Pol III=5S/tRNA；II类核心启动子TATA/Inr/DPE；增强子远距、绝缘子阻断",src:"PPT重点补充"}],
      short: {q:"比较真核三种RNA聚合酶的产物和启动子特点。",a:"Pol I位于核仁，转录rRNA前体；Pol II转录mRNA前体和部分snRNA，核心启动子含TATA/Inr/DPE等并受增强子/沉默子调控；Pol III转录5S rRNA、tRNA等小RNA，识别box A/B等III类启动子。增强子位置方向多变，绝缘子阻断邻近调控。"}
    },
    ch06b: {
      mcq: [
        {q:"Pol II转录起始复合物(PIC)的组装顺序正确的是（ ）",o:["A. TFIID→TFIIB→Pol II-TFIIF→TFIIE/TFIIH","B. Pol II→TFIID→TFIIH→TFIIB","C. TFIIH→TFIIE→TFIID→TFIIB","D. TFIIB→TFIIH→TFIID→Pol II"],a:"A",e:"TFIID先识别核心启动子，TFIIB、Pol II-TFIIF、TFIIE/TFIIH依次加入形成PIC。"},
        {q:"TBP主要识别（ ）",o:["A. TATA框","B. polyA信号","C. 5′剪接位点","D. Kozak序列"],a:"A",e:"TBP是TFIID亚基，结合TATA框并弯曲DNA，是PIC组装的关键。"},
        {q:"Pol II CTD磷酸化的主要意义是（ ）",o:["A. 终止DNA复制","B. 招募加帽、剪接、加尾因子，偶联转录与加工","C. 阻止转录起始","D. 使核糖体解离"],a:"B",e:"CTD磷酸化招募RNA加工因子，使转录延伸与5′加帽、剪接、3′加尾偶联。"}
      ],
      calc: [{q:"叙述Pol II转录起始复合物组装顺序、CTD磷酸化的作用及研究转录因子-DNA结合的方法。",a:"①PIC组装：TFIID(TBP)识别TATA→TFIIB→Pol II-TFIIF→TFIIE/TFIIH，TFIIH解链并磷酸化CTD；②CTD磷酸化招募加帽/剪接/加尾因子，使转录与加工偶联；③研究DNA-蛋白结合可用EMSA、DNase I足迹法等。",kps:"TFIID→TFIIB→Pol II-TFIIF→TFIIE/TFIIH；TBP识别TATA；CTD磷酸化招募加工因子；EMSA/足迹法",src:"PPT重点补充"}],
      short: {q:"叙述Pol II转录起始复合物(PIC)的组装顺序及CTD的作用。",a:"TFIID(TBP)识别TATA框，随后TFIIB、Pol II-TFIIF、TFIIE/TFIIH依次组装成PIC；TFIIH解链并磷酸化CTD，磷酸化的CTD招募加帽、剪接、加尾因子，使转录与RNA加工偶联。"}
    },
    ch06c: {
      calc: [{q:"说明转录因子模块结构(DBD/AD)如何决定DNA结合特异性与激活能力，并简述酵母双杂交验证蛋白互作。",a:"DBD决定结合的特异DNA序列，AD决定激活能力；二聚化可增加亲和力和组合多样性；双杂交中一个蛋白与DBD融合、另一个与AD融合，只有二者互作才能重建激活域并启动报告基因。",kps:"DBD定结合位点；AD定激活能力；二聚化增亲和/组合；双杂交检测蛋白-蛋白互作",src:"PPT重点补充"}],
      short: {q:"说明转录因子DBD与激活域的作用及双杂交原理。",a:"DBD决定DNA结合位点，AD决定激活能力；二聚化增加亲和力与组合多样性；酵母双杂交利用DBD与AD融合蛋白，只有两蛋白互作时报告基因才被激活。"}
    },
    ch07: {
      calc: [{q:"说明表观遗传调控染色质可及性的三种主要机制及其对转录的影响。",a:"①染色质重塑复合物依赖ATP移动/移除/重组核小体，改变DNA可及性；②组蛋白修饰：HAT乙酰化使染色质开放、HDAC去乙酰化关闭，H3K4me3激活，H3K9me3/H3K27me3抑制；③DNA甲基化：CpG岛高甲基化通常导致转录沉默。三者共同决定启动子/增强子是否暴露和转录活性。",kps:"ATP依赖染色质重塑；HAT开放/HDAC关闭；H3K4me3激活、H3K9me3/H3K27me3抑制；CpG高甲基化沉默",src:"PPT重点补充"}],
      short: {q:"简述表观遗传调控染色质可及性的主要机制。",a:"主要包括ATP依赖染色质重塑、组蛋白乙酰化/甲基化修饰和DNA甲基化；开放染色质可及性高、转录活跃，HAT开放、HDAC关闭，H3K4me3激活、H3K9me3/H3K27me3抑制，CpG岛高甲基化沉默。"}
    },
    ch08: {
      calc: [{q:"比较miRNA与siRNA的作用机制，并说明可变剪接的生物学意义。",a:"①miRNA与靶mRNA不完全互补，抑制翻译/促进降解；siRNA与靶mRNA完全互补，诱导切割。②可变剪接使同一基因产生多种mRNA和蛋白异构体，增加蛋白多样性并参与组织特异性和发育调控。",kps:"miRNA不完全互补抑制；siRNA完全互补切割；可变剪接增多样性/组织特异",src:"PPT重点补充"}],
      short: {q:"比较miRNA与siRNA作用机制，并说明可变剪接意义。",a:"miRNA与靶mRNA不完全互补，主要抑制翻译；siRNA完全互补，导致靶mRNA切割。可变剪接使同一前体mRNA产生多种成熟mRNA和蛋白异构体，增加多样性并实现组织特异调控。"}
    },
    ch09: {
      calc: [{q:"叙述翻译起始、延伸、终止的主要步骤及核糖体A、P、E位功能。",a:"①起始：小亚基识别mRNA起始密码子，起始tRNA进入P位，大亚基加入形成完整核糖体；②延伸：氨酰-tRNA进入A位，肽键形成，核糖体移位，脱酰tRNA移至E位释放；③终止：释放因子识别终止密码子，肽链释放、核糖体解离。A位接受氨酰tRNA，P位肽酰-tRNA，E位脱酰tRNA出口。",kps:"起始tRNA入P位；A位氨酰-tRNA；P位肽酰-tRNA；E位脱酰tRNA；释放因子终止",src:"PPT重点补充"}],
      short: {q:"叙述翻译起始、延伸、终止及核糖体A/P/E位功能。",a:"起始：小亚基、起始tRNA和mRNA形成起始复合体，起始tRNA入P位；延伸：氨酰-tRNA入A位、形成肽键、移位，脱酰tRNA经E位释放；终止：释放因子识别终止密码子并释放肽链。A位接纳氨酰-tRNA，P位含肽酰-tRNA，E位为脱酰tRNA出口。"}
    }
  };
  var MOL_EXAM_MCQ_OVERRIDE = {
    ch01: [
      {id:"ch01_ppt_mcq_1",q:"标志现代分子生物学诞生的事件是（　）",o:["A. 物种起源","B. 孟德尔定律","C. 人类基因组","D. DNA双螺旋"],a:"D",e:"1953年Watson和Crick提出DNA双螺旋结构，标志现代分子生物学诞生。"},
      {id:"ch01_ppt_mcq_11",q:"孟德尔遗传规律论文发表于（　）",o:["A. 1854年","B. 1865年","C. 1900年","D. 1884年"],a:"B",e:"孟德尔于1865年发表植物杂交实验论文，提出遗传规律。"},
      {id:"ch01_ppt_mcq_9",q:"胡克在生物学史上的主要贡献是（　）",o:["A. 观察活细胞","B. 提出细胞学说","C. 命名cell","D. 提出进化论"],a:"C",e:"胡克改进复合显微镜，观察软木薄片并将小室命名为cell。"},
      {id:"ch01_ppt_mcq_32",q:"Griffith肺炎链球菌转化实验观察到（　）",o:["A. 死R+活S→活R","B. 活S→小鼠存活","C. 活R→小鼠死亡","D. 死S+活R→活S"],a:"D",e:"加热杀死的S型菌与R型活菌混合注射可使小鼠死亡并分离出S型活菌，即转化现象。"},
      {id:"ch01_ppt_mcq_14",q:"孟德尔两对相对性状F2表现型比例是（　）",o:["A. 9:3:3:1","B. 1:1:1:1","C. 3:1:3:1","D. 1:2:2:1"],a:"A",e:"孟德尔两对相对性状杂交F2中黄圆:黄皱:绿圆:绿皱接近9:3:3:1。"},
      {id:"ch01_ppt_mcq_20",q:"摩尔根获诺贝尔奖的理由是（　）",o:["A. DNA双螺旋","B. 染色体遗传","C. 中心法则","D. 转座子"],a:"B",e:"摩尔根通过果蝇实验证明基因位于染色体上，发现染色体在遗传中的作用。"},
      {id:"ch01_ppt_mcq_4",q:"达尔文科学发现主要源于（　）",o:["A. 医学训练","B. 神学解释","C. 环球考察","D. 停止研究"],a:"C",e:"达尔文长期观察积累并随贝格尔号环球考察，形成自然选择学说。"},
      {id:"ch01_ppt_mcq_40",q:"Franklin的51号照片显示DNA为（　）",o:["A. 双螺旋","B. 单链","C. 环状","D. 三链"],a:"A",e:"51号X射线衍射照片清晰显示DNA呈螺旋状，为双螺旋结构提供关键证据。"},
      {id:"ch01_ppt_mcq_44",q:"Franklin的关键贡献是（　）",o:["A. 提出模型","B. 共享诺奖","C. 碱基配对","D. 51号照片"],a:"D",e:"Franklin的51号照片为Watson和Crick确定DNA螺旋结构提供了决定性证据。"},
      {id:"ch01_ppt_mcq_37",q:"Hershey-Chase实验中32P主要位于（　）",o:["A. 上清","B. 沉淀","C. 蛋白质外壳","D. 培养基"],a:"B",e:"32P标记噬菌体DNA，搅拌离心后主要随细菌出现在沉淀中，证明DNA进入细菌。"},
      {id:"ch01_ppt_mcq_38",q:"DNA双螺旋模型的重要意义是（　）",o:["A. 证明转化因子","B. 证明DNA为遗传物质","C. 阐明储存与复制","D. 发现转化现象"],a:"C",e:"DNA双螺旋模型进一步阐明了DNA如何储存和复制遗传信息。"},
      {id:"ch01_ppt_mcq_56",q:"Maddox批评分子生物学（　）",o:["A. 过度显微","B. 放弃模式生物","C. 缺乏资金","D. 少整体研究"],a:"D",e:"Maddox批评大批分子生物学论文不涉及完整动植物，也很少讨论生理学。"},
      {id:"ch01_ppt_mcq_43",q:"1962年诺贝尔奖获得者是（　）",o:["A. Watson/Crick/Wilkins","B. Watson/Crick/Franklin","C. Watson/Crick","D. Wilkins"],a:"A",e:"1962年Watson、Crick与Wilkins共同获得诺贝尔生理学或医学奖。"},
      {id:"ch01_ppt_mcq_28",q:"下列不属于该时期生物化学成果的是（　）",o:["A. 氨基酸揭示","B. DNA双螺旋","C. 代谢途径","D. 缓冲理论"],a:"B",e:"DNA双螺旋属于分子生物学成果；氨基酸、代谢途径和缓冲理论属于生物化学进展。"},
      {id:"ch01_mcq_1",q:"人类基因组工作草图完成于（　）",o:["A. 1953年","B. 1990年","C. 2000年","D. 2003年"],a:"C",e:"2000年人类基因组工作草图宣布完成，开启基因组学时代。"},
      {id:"ch01_mcq_2",q:"《Nature》《Science》中生命科学论文占比约为（　）",o:["A. 56%","B. 45%","C. 35%","D. 75%"],a:"A",e:"PPT数据显示生命科学类论文在权威刊物中约占56%。"},
      {id:"ch01_mcq_3",q:"可编程基因编辑技术是（　）",o:["A. PCR","B. CRISPR-Cas9","C. Sanger测序","D. 基因重组"],a:"B",e:"CRISPR-Cas9是可编程基因编辑技术，在人类基因组工作草图完成后建立。"},
      {id:"ch01_mcq_4",q:"下列不属于PPT所述生命科学受关注表现的是（　）",o:["A. 政府重视","B. 企业投资","C. 媒体关注","D. 限制课程"],a:"D",e:"政府重视、企业投资和媒体关注均是生命科学受关注的表现；限制课程不属于其列。"},
      {id:"ch01_mcq_5",q:"现代分子生物学的核心理论框架是（　）",o:["A. 双螺旋/中心法则","B. 细胞学说/进化论","C. 孟德尔定律/染色体","D. 自然选择/漂变"],a:"A",e:"现代分子生物学核心理论框架主要包括DNA双螺旋结构模型和中心法则。"},
      {id:"ch01_mcq_6",q:"达尔文随贝格尔号环球考察的时间是（　）",o:["A. 1825—1827年","B. 1828—1831年","C. 1831—1836年","D. 1859—1882年"],a:"C",e:"达尔文于1831—1836年随贝格尔号环球考察，为进化论提供观察基础。"}
    ],
    ch02: [
      {id:"ch02_ppt_mcq_2",q:"现代基因定义强调其功能产物是（　）",o:["A. 仅蛋白质","B. 多肽或RNA","C. 仅rRNA","D. 仅DNA"],a:"B",e:"现代基因定义：基因是合成一条有功能的多肽或RNA分子所必需的全部核苷酸序列。"},
      {id:"ch02_ppt_mcq_32",q:"经典基因定义强调基因是（　）",o:["A. 功能单位","B. 结构单位","C. 调控单位","D. 复制单位"],a:"A",e:"经典定义中基因是遗传信息的基本功能单位，通常指合成一条有功能多肽或RNA的核苷酸序列。"},
      {id:"ch02_ppt_mcq_93",q:"DNA双链断裂后的损伤标记蛋白是（　）",o:["A. H2A.Z","B. macroH2A","C. H2A.X","D. CENP-A"],a:"C",e:"H2A.X在DNA双链断裂后被磷酸化，作为DNA损伤标记参与修复。"},
      {id:"ch02_ppt_mcq_17",q:"下列不属于DNA三种主要拓扑构型的是（　）",o:["A. 超螺旋","B. 连锁","C. 纽结","D. 变性"],a:"D",e:"DNA三种主要拓扑构型为超螺旋、连锁和纽结；变性是双链解离现象。"},
      {id:"ch02_ppt_mcq_56",q:"真核基因组的特点是（　）",o:["A. 非编码区超过90%","B. 编码区超过90%","C. 基因排列更紧凑","D. 普遍无内含子"],a:"A",e:"真核基因组非编码序列常超过90%，基因密度远低于原核生物。"},
      {id:"ch02_ppt_mcq_8",q:"碱基与戊糖、核苷与磷酸之间的键分别是（　）",o:["A. 磷酸二酯/糖苷","B. 糖苷/磷酸酯","C. 氢键/磷酸二酯","D. 肽键/糖苷"],a:"B",e:"碱基与戊糖通过糖苷键连接，核苷与磷酸通过磷酸酯键连接。"},
      {id:"ch02_ppt_mcq_57",q:"关于真核基因组重复序列，错误的是（　）",o:["A. 拷贝数可变","B. 大多不编码蛋白","C. 只增大小无功能","D. 可有多个拷贝"],a:"C",e:"重复序列并非只增加基因组大小，还参与结构维持和表达调控。"},
      {id:"ch02_ppt_mcq_9",q:"3′,5′-磷酸二酯键的形成方式是（　）",o:["A. 5′-OH与3′-磷酸","B. 碱基间氢键","C. 糖与碱基连接","D. 3′-OH与5′-磷酸"],a:"D",e:"相邻核苷酸通过前一个核苷酸的3′-OH与后一个核苷酸的5′-磷酸形成磷酸二酯键。"},
      {id:"ch02_ppt_mcq_48",q:"关于转座子，正确的是（　）",o:["A. 不能移动","B. 可跨位点移动","C. 仅真核有","D. 仅同分子移动"],a:"B",e:"转座子可在基因组不同位置间移动，可导致基因插入失活或耐药基因传播。"},
      {id:"ch02_ppt_mcq_10",q:"B-DNA碱基配对正确的是（　）",o:["A. A-G/C-T","B. A-T三氢键/G-C两氢键","C. A-T两氢键/G-C三氢键","D. 碱基不互补"],a:"C",e:"两条链反向平行，A与T形成两个氢键，G与C形成三个氢键。"},
      {id:"ch02_ppt_mcq_61",q:"关于断裂基因，正确的是（　）",o:["A. 无内含子","B. 含内含子","C. 仅原核","D. 外显子全编码"],a:"B",e:"断裂基因的编码序列被非编码插入序列隔开，内含子在剪接中被切除。"},
      {id:"ch02_ppt_mcq_11",q:"关于B-DNA双螺旋，正确的是（　）",o:["A. 平行同向","B. 骨架在内","C. 直径3.4nm","D. 骨架在外碱基在内"],a:"D",e:"B-DNA骨架位于外侧、碱基对位于内侧，形成大沟和小沟；螺距约3.4nm。"},
      {id:"ch02_ppt_mcq_62",q:"真核生物mRNA的特点是（　）",o:["A. 单顺反子","B. 多顺反子","C. 无内含子","D. 无UTR"],a:"A",e:"真核生物mRNA通常为单顺反子，只编码一种蛋白质。"},
      {id:"ch02_ppt_mcq_23",q:"DNA的Tm是指（　）",o:["A. 完全变性温度","B. 吸光增至最大一半的温度","C. 与GC负相关","D. 280nm测定值"],a:"B",e:"Tm是DNA解链一半、吸光值增至最大值一半时的温度，与GC含量正相关。"},
      {id:"ch02_mcq_1",q:"基因的化学本质主要是（　）",o:["A. RNA","B. 蛋白质","C. DNA","D. 糖类"],a:"C",e:"基因通常是有功能的多肽或RNA所对应的DNA序列（RNA病毒中为RNA）。"},
      {id:"ch02_mcq_2",q:"染色质与染色体的关系是（　）",o:["A. 同一物质不同时期","B. 两种遗传物质","C. 分别原核真核","D. RNA与DNA不同"],a:"A",e:"染色质和染色体是同一物质在细胞周期不同阶段的不同存在形式。"},
      {id:"ch02_mcq_3",q:"下列不是基因最终产物的是（　）",o:["A. 酶RNA","B. 调控RNA","C. 结构蛋白","D. 脱氧核糖"],a:"D",e:"基因最终产物可为多肽/蛋白质或功能性RNA，脱氧核糖不是基因产物。"},
      {id:"ch02_mcq_4",q:"核酸是指（　）",o:["A. 仅DNA","B. 仅RNA","C. DNA和RNA","D. 含氮碱基"],a:"C",e:"核酸是DNA和RNA的总称。"},
      {id:"ch02_mcq_5",q:"DNA碱基对之间的主要作用力是（　）",o:["A. 氢键","B. 磷酸二酯键","C. 肽键","D. 糖苷键"],a:"A",e:"DNA双链中互补碱基通过氢键配对。"},
      {id:"ch02_mcq_6",q:"DNA与RNA核苷酸的主要差异是（　）",o:["A. DNA含核糖/U","B. 碱基完全相同","C. 都含胸腺嘧啶","D. DNA脱氧核糖/T，RNA核糖/U"],a:"D",e:"DNA含脱氧核糖和胸腺嘧啶，RNA含核糖和尿嘧啶。"}
    ],
    ch03: [
      {id:"ch03_ppt_mcq_70",q:"真核DNA复制需额外解决的核心难题是（　）",o:["A. 端粒缩短","B. DNA环化","C. 无核膜","D. 无组蛋白"],a:"A",e:"线性染色体末端存在端粒缩短问题，需端粒酶等方式维持。"},
      {id:"ch03_ppt_mcq_14",q:"复制起点(ori)是（　）",o:["A. 终止位点","B. 着丝粒","C. 复制起始位点","D. 启动子"],a:"C",e:"复制起点是DNA复制起始的特定位置。"},
      {id:"ch03_ppt_mcq_51",q:"双链环状DNA复制类型不包括（　）",o:["A. θ型","B. 滚环","C. D环","D. 线性双向"],a:"D",e:"双链环状DNA复制包括θ型、滚环和D环；线性双向为线性DNA复制方式。"},
      {id:"ch03_ppt_mcq_91",q:"真核与原核DNA复制的差异是（　）",o:["A. 原核多起点","B. 真核多起点","C. 真核单起点","D. 原核无复制叉"],a:"B",e:"真核DNA复制为多起点复制，原核通常为单起点。"},
      {id:"ch03_ppt_mcq_15",q:"关于复制子，错误的是（　）",o:["A. 含复制起点","B. 能独立复制","C. 原核一个","D. 真核一个"],a:"D",e:"复制子含起点并能独立复制；原核通常一个，真核有多个复制子。"},
      {id:"ch03_ppt_mcq_52",q:"θ型复制的主要特征是（　）",o:["A. 双向复制","B. 单向复制","C. 滚环复制","D. D环复制"],a:"A",e:"θ型复制从起点开始双向进行，复制中间体呈θ形。"},
      {id:"ch03_ppt_mcq_7",q:"Meselson-Stahl实验复制两代后DNA密度分布是（　）",o:["A. 1中:1重","B. 1中:1轻","C. 1重:1轻","D. 全中"],a:"B",e:"复制两代后得到1/2杂合中密度DNA和1/2轻密度DNA。"},
      {id:"ch03_ppt_mcq_25",q:"亲代两条链分别作模板的复制方式称为（　）",o:["A. 全保留","B. 分散","C. 半保留","D. 滚环"],a:"C",e:"亲代两条链分别作模板合成新链，子代DNA保留一条亲代链，称为半保留复制。"},
      {id:"ch03_ppt_mcq_74",q:"真核DNA复制起始的第一步是（　）",o:["A. 聚合酶延伸","B. 引物合成","C. DNA连接","D. Pre-RC形成"],a:"D",e:"真核复制起始先形成前复制复合体Pre-RC，再激活起始复制。"},
      {id:"ch03_ppt_mcq_17",q:"复制叉是指（　）",o:["A. 复制起点","B. 复制终点","C. 解链分叉处","D. 引物位点"],a:"C",e:"复制叉是DNA双链解开后形成的Y形分叉结构。"},
      {id:"ch03_ppt_mcq_75",q:"进入S期启动复制并防止再复制的关键因素是（　）",o:["A. CDK活性关闭","B. CDK活性升高","C. 泛素化降低","D. 起点增加"],a:"B",e:"S期CDK活性升高，启动复制并磷酸化Cdc6等防止复制起点再次使用。"},
      {id:"ch03_ppt_mcq_9",q:"半保留复制的分子基础是（　）",o:["A. 碱基互补","B. 全保留","C. 分散复制","D. 随机复制"],a:"A",e:"碱基互补配对保证亲代链能作为模板精确合成互补新链。"},
      {id:"ch03_ppt_mcq_42",q:"滑动钳提高持续合成能力的机制是（　）",o:["A. 水解GTP","B. 合成引物","C. 形成环套DNA","D. 解开双链"],a:"C",e:"滑动钳形成环状结构套住DNA，使DNA聚合酶不易脱落，提高持续合成能力。"},
      {id:"ch03_ppt_mcq_96",q:"顺铂的作用机制是（　）",o:["A. 促进解旋","B. 抑制拓扑酶","C. 碱基甲基化","D. DNA交联"],a:"D",e:"顺铂与DNA形成链内/链间交联，阻碍复制和转录，抑制肿瘤细胞增殖。"},
      {id:"ch03_mcq_1",q:"半保留复制指子代DNA（　）",o:["A. 一旧一新","B. 两旧","C. 两新","D. 新旧混合"],a:"A",e:"半保留复制子代DNA含一条亲代旧链和一条新合成链。"},
      {id:"ch03_mcq_2",q:"证明半保留复制的关键技术是（　）",o:["A. 密度梯度离心","B. PCR","C. 电镜","D. X射线"],a:"A",e:"Meselson和Stahl用15N同位素标记结合密度梯度离心证明半保留复制。"},
      {id:"ch03_mcq_3",q:"DNA复制的一般特征不包括（　）",o:["A. 半保留","B. 半不连续","C. 双向复制","D. 全保留"],a:"D",e:"DNA复制为半保留、半不连续、通常双向进行；全保留不是其特点。"},
      {id:"ch03_mcq_4",q:"DNA复制中负责解开双螺旋的酶是（　）",o:["A. 聚合酶","B. 解旋酶","C. 连接酶","D. 引物酶"],a:"B",e:"解旋酶解开DNA双螺旋，为复制提供单链模板。"},
      {id:"ch03_mcq_5",q:"后随链合成的特点是（　）",o:["A. 连续合成","B. 从3′→5′合成","C. 不连续合成","D. 无引物"],a:"C",e:"后随链以冈崎片段不连续合成，需要多次引物。"},
      {id:"ch03_mcq_6",q:"真核生物复制起点的特点是（　）",o:["A. 单起点","B. 多起点","C. 无起点","D. 仅线粒体"],a:"B",e:"真核生物DNA复制有多个复制起点，可同时起始以提高复制速度。"}
    ],
    ch04: [
      {id:"ch04_ppt_mcq_24",q:"分子杂交顺利进行的关键条件是（　）",o:["A. 同源重组","B. 碱基互补","C. 共价连接","D. 抗原抗体"],a:"B",e:"核酸分子杂交依赖碱基互补配对，探针与靶序列特异结合。"},
      {id:"ch04_ppt_mcq_86",q:"克隆基因表达的意义主要是（　）",o:["A. 降解DNA","B. 复制载体","C. 获得蛋白","D. 改变溶剂"],a:"C",e:"克隆基因可在表达系统中表达并获得目标蛋白，用于功能研究和应用。"},
      {id:"ch04_ppt_mcq_25",q:"杂交探针在电泳分离后检测核酸的作用是（　）",o:["A. 染色","B. 特异杂交","C. 酶切","D. 连接"],a:"B",e:"探针与膜上靶核酸特异杂交，通过标记信号定位目标核酸。"},
      {id:"ch04_ppt_mcq_87",q:"下列不属于常用表达系统类型的是（　）",o:["A. 大肠杆菌","B. 酵母","C. 昆虫细胞","D. PCR仪"],a:"D",e:"常用表达系统包括大肠杆菌、酵母、昆虫细胞和哺乳动物细胞等；PCR仪不是表达系统。"},
      {id:"ch04_ppt_mcq_5",q:"DNA凝胶电泳分离的主要依据是（　）",o:["A. 颜色","B. 大小","C. 熔点","D. 等电点"],a:"B",e:"DNA片段在凝胶中按分子大小分离，小片段迁移快。"},
      {id:"ch04_ppt_mcq_63",q:"DNA克隆“切、接、转、增、筛”中“转”指（　）",o:["A. 转化宿主","B. 酶切","C. 连接","D. 筛选"],a:"A",e:"“转”指将重组DNA导入宿主细胞进行转化或转染。"},
      {id:"ch04_ppt_mcq_108",q:"组学研究技术路线的核心步骤是（　）",o:["A. 单基因克隆","B. 电镜观察","C. 高通量分析","D. 原位杂交"],a:"C",e:"组学研究核心是高通量数据采集与分析。"},
      {id:"ch04_ppt_mcq_44",q:"PCR产物检测通常采用（　）",o:["A. Western","B. EMSA","C. 质谱","D. 琼脂糖电泳"],a:"D",e:"PCR产物通常经琼脂糖凝胶电泳检测扩增条带。"},
      {id:"ch04_ppt_mcq_102",q:"RNAi敲低效率检测mRNA水平通常用（　）",o:["A. Western","B. 免疫荧光","C. EMSA","D. qRT-PCR"],a:"D",e:"qRT-PCR检测靶基因mRNA水平，用于评估RNAi敲低效率。"},
      {id:"ch04_ppt_mcq_29",q:"Southern印迹杂交检测的是（　）",o:["A. RNA","B. DNA","C. 蛋白质","D. 多糖"],a:"B",e:"Southern印迹用于检测DNA；Northern检测RNA，Western检测蛋白质。"},
      {id:"ch04_ppt_mcq_92",q:"下列融合标签与纯化方式错误的是（　）",o:["A. His-Ni柱","B. GST-GSH","C. GFP-荧光","D. His-GSH"],a:"D",e:"His标签用Ni柱纯化，GST标签用GSH纯化，GFP用于荧光检测。"},
      {id:"ch04_ppt_mcq_9",q:"关于聚丙烯酰胺凝胶电泳，正确的是（　）",o:["A. 分辨率高","B. 仅分离DNA","C. 按颜色分离","D. 不需电场"],a:"A",e:"PAGE分辨率高，可分离核酸或蛋白质，需要电场驱动。"},
      {id:"ch04_ppt_mcq_46",q:"RT-PCR合成cDNA的模板是（　）",o:["A. DNA","B. 蛋白质","C. mRNA","D. tRNA"],a:"C",e:"逆转录酶以mRNA为模板合成cDNA。"},
      {id:"ch04_ppt_mcq_113",q:"转录组是指（　）",o:["A. 全部RNA","B. 全部DNA","C. 全部蛋白质","D. 全部代谢物"],a:"A",e:"转录组指特定状态下细胞或组织内全部转录产物（RNA）的总和。"},
      {id:"ch04_mcq_1",q:"琼脂糖与PAGE比较，正确的是（　）",o:["A. PAGE分离大片段","B. 琼脂糖分离大片段","C. 琼脂糖分辨率更高","D. PAGE仅核酸"],a:"B",e:"琼脂糖凝胶适于分离较大DNA片段，PAGE分辨率更高，适于小片段和蛋白质。"},
      {id:"ch04_mcq_2",q:"PFGE能分离大分子DNA的原因是（　）",o:["A. 高压","B. 碱性","C. 染料","D. 交替电场"],a:"D",e:"脉冲场凝胶电泳通过交替改变电场方向，使超大DNA分子有效分离。"},
      {id:"ch04_mcq_3",q:"DNA在凝胶电泳中向正极迁移的直接原因是（　）",o:["A. 磷酸带负电","B. 碱基带正电","C. 核糖带负电","D. 组蛋白带正电"],a:"A",e:"DNA骨架磷酸基团带负电，在电场中向正极迁移。"},
      {id:"ch04_mcq_4",q:"RNA电泳前用乙二醛处理的目的是（　）",o:["A. 染色","B. 降解RNA","C. 变性防二级结构","D. 加polyA尾"],a:"C",e:"乙二醛使RNA变性，消除二级结构，保证按分子大小分离。"},
      {id:"ch04_mcq_5",q:"超螺旋、线性与开环DNA迁移速度由快到慢是（　）",o:["A. 开环>线性>超螺旋","B. 线性>超螺旋>开环","C. 超螺旋>线性>开环","D. 开环>超螺旋>线性"],a:"C",e:"超螺旋DNA结构紧凑迁移最快，线性次之，开环最慢。"},
      {id:"ch04_mcq_6",q:"SDS-PAGE中蛋白质迁移率主要取决于（　）",o:["A. 分子量","B. 颜色","C. 等电点","D. 形状"],a:"A",e:"SDS使蛋白质带均匀负电荷并变性，迁移率主要取决于分子量大小。"}
    ],
    ch05: [
      {id:"ch05_ppt_mcq_18",q:"具有催化RNA合成能力的最小复合物是（　）",o:["A. 全酶","B. 核心酶","C. σ因子","D. α二聚体"],a:"B",e:"核心酶(α2ββ′ω)具有催化RNA合成能力，全酶需再加σ因子。"},
      {id:"ch05_ppt_mcq_78",q:"DNase I足迹法主要用于（　）",o:["A. 检测蛋白-DNA结合","B. 检测RNA","C. DNA测序","D. 蛋白纯化"],a:"A",e:"DNase I足迹法通过蛋白结合区DNA被保护的现象检测蛋白-DNA相互作用。"},
      {id:"ch05_ppt_mcq_46",q:"转录起始位点+1是指（　）",o:["A. 启动子","B. 终止子","C. 引物","D. 首个转录碱基"],a:"D",e:"+1表示转录产物的第一个核苷酸对应位点。"},
      {id:"ch05_ppt_mcq_9",q:"转录不对称性是指（　）",o:["A. 单链模板","B. 双链模板","C. 随机模板","D. 无模板"],a:"A",e:"转录只以DNA双链中的一条链作为模板。"},
      {id:"ch05_ppt_mcq_10",q:"模板链与非模板链的极性关系是（　）",o:["A. 同向相同","B. 完全相同","C. 反向互补","D. 无关系"],a:"C",e:"DNA两条链反向平行且碱基互补。"},
      {id:"ch05_ppt_mcq_60",q:"RNA聚合酶-DNA-新生RNA三元复合体形成于（　）",o:["A. 终止","B. 剪接","C. 延伸","D. 加尾"],a:"C",e:"转录延伸过程中形成RNA聚合酶-DNA-新生RNA三元复合体。"},
      {id:"ch05_ppt_mcq_25",q:"β和β′亚基的主要功能是（　）",o:["A. 识别启动子","B. 催化RNA合成","C. 结合UP","D. 识别终止"],a:"B",e:"β和β′亚基构成催化中心，负责RNA合成。"},
      {id:"ch05_ppt_mcq_28",q:"σ因子的核心功能是（　）",o:["A. 识别启动子","B. 催化延伸","C. 连接核苷酸","D. 识别终止"],a:"A",e:"σ因子识别启动子-35/-10区，帮助RNA聚合酶特异起始。"},
      {id:"ch05_ppt_mcq_82",q:"荧光素酶实验用于检测（　）",o:["A. DNA","B. 蛋白质","C. RNA","D. 启动子活性"],a:"D",e:"荧光素酶报告基因实验用于检测启动子活性或转录调控。"},
      {id:"ch05_ppt_mcq_51",q:"α-CTD识别UP元件的直接效果是（　）",o:["A. 终止","B. 剪接","C. 增强起始","D. 加尾"],a:"C",e:"α-CTD结合UP元件可增强RNA聚合酶与启动子的结合，促进转录起始。"},
      {id:"ch05_ppt_mcq_17",q:"RNA聚合酶的基本功能是（　）",o:["A. DNA复制","B. 蛋白质合成","C. DNA连接","D. RNA合成"],a:"D",e:"RNA聚合酶以DNA为模板催化RNA合成。"},
      {id:"ch05_ppt_mcq_3",q:"转录研究的核心是（　）",o:["A. DNA复制","B. 起始调控","C. 剪接","D. 翻译"],a:"B",e:"转录研究核心是转录起始及其调控。"},
      {id:"ch05_ppt_mcq_70",q:"不依赖ρ终止子的关键结构是（　）",o:["A. D环","B. R环","C. G四链","D. 发卡+polyU"],a:"D",e:"内在终止子形成发卡结构后接polyU，使转录终止并释放RNA。"},
      {id:"ch05_ppt_mcq_22",q:"核心酶与全酶的区别是（　）",o:["A. 是否含σ","B. 是否含α","C. 是否含β","D. 是否含ω"],a:"A",e:"全酶=核心酶+σ因子；σ因子参与启动子识别。"},
      {id:"ch05_ck_0_5",q:"细菌基因组基因分布特点是（　）",o:["A. 基因稀疏","B. 多内含子","C. 排列紧凑","D. 无操纵子"],a:"C",e:"细菌基因组基因排列紧凑，操纵子常见，内含子少。"},
      {id:"ch05_ck_0_10",q:"不同基因的编码链可位于（　）",o:["A. 同一DNA链","B. 不同DNA链","C. RNA链","D. 蛋白链"],a:"B",e:"不同基因的编码链并不都在DNA同一条链上，可位于不同链。"},
      {id:"ch05_ck_1_2",q:"分离RNA聚合酶亚基常用（　）",o:["A. SDS-PAGE","B. PCR","C. 电镜","D. 超速离心"],a:"A",e:"分离RNA聚合酶各亚基常用SDS-PAGE电泳。"},
      {id:"ch05_ck_1_6",q:"下列亚基功能配对正确的是（　）",o:["A. β识别启动子","B. α催化聚合","C. β′结合UP","D. σ识别启动子"],a:"D",e:"σ因子识别启动子，β/β′构成催化中心，α-CTD可结合UP元件。"},
      {id:"ch05_ck_1_19",q:"RNA聚合酶全酶的组成是（　）",o:["A. 核心酶+α","B. 核心酶+σ","C. 两个σ","D. 仅ββ′"],a:"B",e:"细菌RNA聚合酶全酶由核心酶和σ因子组成。"},
      {id:"ch05_ck_1_24",q:"RNA聚合酶结构强调的是（　）",o:["A. σ催化中心","B. α识别启动子","C. ββ′催化中心","D. ω识别终止"],a:"C",e:"RNA聚合酶核心结构强调β和β′亚基构成催化中心。"}
    ],
    ch05b: [
      {id:"ch05b_ppt_mcq_17",q:"操纵子由启动子、操纵基因和（　）组成",o:["A. 调控基因","B. 结构基因","C. 抗性基因","D. 看家基因"],a:"B",e:"操纵子由启动子、操纵基因和功能相关的结构基因组成。"},
      {id:"ch05b_ppt_mcq_66",q:"细菌转录重大转变的两大机制是σ因子转换和（　）转换",o:["A. RNA聚合酶","B. σ因子","C. 抗σ因子","D. DNA聚合酶"],a:"A",e:"细菌转录重大转变可通过σ因子转换和RNA聚合酶转换实现。"},
      {id:"ch05b_ppt_mcq_19",q:"lacZ编码的酶是（　）",o:["A. 通透酶","B. 转乙酰酶","C. β-半乳糖苷酶","D. 阻遏蛋白"],a:"C",e:"lacZ编码β-半乳糖苷酶，lacY编码通透酶，lacA编码转乙酰酶。"},
      {id:"ch05b_ppt_mcq_67",q:"SPO1感染后基因表达顺序是（　）",o:["A. 晚期→中期→早期","B. 中期→早期→晚期","C. 仅早期","D. 早期→中期→晚期"],a:"D",e:"SPO1感染后基因按早期、中期、晚期顺序表达。"},
      {id:"ch05b_ppt_mcq_51",q:"pET表达流程的最后一步是（　）",o:["A. 纯化蛋白","B. 转化宿主","C. 酶切载体","D. 连接片段"],a:"A",e:"pET表达流程最后一步是纯化目标蛋白。"},
      {id:"ch05b_ppt_mcq_78",q:"多数DNA结合蛋白以（　）形式结合DNA",o:["A. 单体","B. 三聚体","C. 二聚体","D. 四聚体"],a:"C",e:"多数DNA结合蛋白以二聚体形式结合DNA。"},
      {id:"ch05b_ppt_mcq_53",q:"无阿拉伯糖时AraC对araBAD起（　）作用",o:["A. 阻遏","B. 激活","C. 终止","D. 剪接"],a:"A",e:"无阿拉伯糖时AraC起阻遏作用；有阿拉伯糖时转为激活。"},
      {id:"ch05b_ppt_mcq_55",q:"葡萄糖缺乏时cAMP水平会（　）",o:["A. 降低","B. 升高","C. 不变","D. 消失"],a:"B",e:"葡萄糖缺乏时cAMP水平升高，促进CAP-cAMP介导的转录激活。"},
      {id:"ch05b_ppt_mcq_80",q:"DNA扭曲成适合蛋白结合的形状称为（　）",o:["A. DNA变性","B. DNA复制","C. DNA甲基化","D. DNA弯曲"],a:"D",e:"DNA扭曲成适合蛋白结合的形状称为DNA弯曲。"},
      {id:"ch05b_ppt_mcq_56",q:"AraC调节自身基因表达称为（　）调节",o:["A. 反式","B. 协同","C. 负","D. 自身"],a:"D",e:"AraC调节自身基因表达属于自身调节。"},
      {id:"ch05b_ppt_mcq_2",q:"模块一的核心概念不包括（　）",o:["A. 反式因子","B. 顺式元件","C. 端粒酶","D. 正负调控"],a:"C",e:"转录调控核心概念包括反式作用因子、顺式作用元件和正负调控；端粒酶不属于。"},
      {id:"ch05b_ppt_mcq_76",q:"两种蛋白氨基酸差异更可能导致（　）差异",o:["A. 构象","B. 甲基化","C. 糖基化","D. 磷酸化"],a:"A",e:"氨基酸序列差异可导致蛋白质构象和功能差异。"},
      {id:"ch05b_ppt_mcq_64",q:"色氨酸充足时3区与4区配对，转录（　）",o:["A. 增强","B. 终止","C. 起始","D. 延长"],a:"B",e:"高Trp时核糖体顺利翻译前导肽，3-4区配对形成终止发卡，转录提前终止。"},
      {id:"ch05b_ppt_mcq_4",q:"转录调控第二个基本问题是转录如何被（　）",o:["A. 复制","B. 剪接","C. 翻译","D. 调控"],a:"D",e:"转录调控两个基本问题：蛋白质如何识别DNA，以及转录如何被调控。"},
      {id:"ch05b_ck_1_16",q:"LacI结合O1/O2/O3的意义是（　）",o:["A. 形成DNA环","B. 促CAP结合","C. 促σ结合","D. 降低阻遏"],a:"A",e:"LacI四聚体结合O1/O2/O3可形成DNA环，提高阻遏效率。"},
      {id:"ch05b_ck_3_8",q:"trp弱化作用依赖（　）",o:["A. TrpR","B. Rho因子","C. 前导肽/发夹","D. σ因子"],a:"C",e:"trp弱化作用依赖前导肽翻译和mRNA发夹配对。"},
      {id:"ch05b_ck_5_9",q:"lac、ara、trp操纵子共同说明（　）",o:["A. 仅σ因子","B. 蛋白-顺式元件","C. 仅翻译调控","D. 仅复制调控"],a:"B",e:"三者共同说明调控蛋白与顺式作用元件控制转录。"},
      {id:"ppt_extra_mcq_ch05b_1",q:"lac操纵子强诱导的条件是（　）",o:["A. 有乳糖有葡萄糖","B. 无乳糖无葡萄糖","C. 无乳糖有葡萄糖","D. 有乳糖无葡萄糖"],a:"D",e:"强诱导需乳糖解除阻遏且葡萄糖缺乏使cAMP升高、CAP-cAMP正调控。"},
      {id:"ppt_extra_mcq_ch05b_2",q:"CAP-cAMP在lac操纵子中的作用是（　）",o:["A. 正调控","B. 负调控","C. 终止","D. 剪接"],a:"A",e:"CAP-cAMP是lac操纵子的正调控因子，增强转录。"},
      {id:"ppt_extra_mcq_ch05b_3",q:"trp操纵子低Trp时形成（　）",o:["A. 3-4终止","B. 发卡终止","C. 2-3抗终止","D. D环"],a:"C",e:"低Trp时核糖体停滞在1区，2-3区配对形成抗终止发夹，转录继续。"}
    ],
    ch06: [
      {id:"ch06_ppt_mcq_23",q:"真核启动子是转录起始所必需的（　）",o:["A. RNA序列","B. DNA序列","C. 蛋白因子","D. 糖类"],a:"B",e:"启动子是转录起始所必需的DNA序列。"},
      {id:"ch06_ppt_mcq_37",q:"III类启动子包括内部启动子和（　）启动子",o:["A. 上游","B. 下游","C. 远端","D. 增强"],a:"A",e:"III类启动子包括内部启动子和上游启动子。"},
      {id:"ch06_ppt_mcq_5",q:"分离真核RNA聚合酶时，利用电荷差异常用（　）",o:["A. 凝胶过滤","B. 亲和层析","C. 离子交换","D. 超速离心"],a:"C",e:"利用电荷差异分离真核RNA聚合酶常用离子交换层析。"},
      {id:"ch06_ppt_mcq_40",q:"预测核心启动子及转录起始位点可使用（　）",o:["A. 电镜","B. PCR","C. Western","D. 软件预测"],a:"D",e:"生物信息学软件可预测核心启动子及转录起始位点。"},
      {id:"ch06_ppt_mcq_28",q:"TATA框通常位于转录起始位点上游约（　）bp",o:["A. 25—30","B. 10—15","C. 50—60","D. 100"],a:"A",e:"TATA框通常位于转录起始位点上游约25—30bp。"},
      {id:"ch06_ppt_mcq_41",q:"真核RNA聚合酶I主要转录（　）",o:["A. mRNA","B. rRNA","C. tRNA","D. snRNA"],a:"B",e:"Pol I主要转录rRNA前体。"},
      {id:"ch06_ppt_mcq_11",q:"RNA聚合酶III在细胞中的相对活性约为（　）",o:["A. 5%","B. 50%","C. 10%","D. 90%"],a:"C",e:"RNA聚合酶III在细胞中的相对活性约为10%。"},
      {id:"ch06_ppt_mcq_35",q:"沉默子对相关基因转录的作用是（　）",o:["A. 抑制转录","B. 增强转录","C. 促进翻译","D. 促进复制"],a:"A",e:"沉默子与阻遏蛋白结合，抑制相关基因转录。"},
      {id:"ch06_ppt_mcq_25",q:"II类启动子对α-鹅膏蕈碱（　）",o:["A. 促进","B. 无关","C. 不敏感","D. 敏感"],a:"D",e:"Pol II对α-鹅膏蕈碱敏感，可被低浓度抑制；Pol I不敏感，Pol III高浓度才敏感。"},
      {id:"ch06_ppt_mcq_19",q:"RNA聚合酶II CTD七肽重复序列第七个氨基酸是（　）",o:["A. Tyr","B. Ser","C. Pro","D. Thr"],a:"B",e:"CTD七肽重复为Tyr-Ser-Pro-Thr-Ser-Pro-Ser，第七个为Ser。"},
      {id:"ch06_ppt_mcq_2",q:"真核生物主要的三类RNA聚合酶是（　）",o:["A. 仅Pol I","B. 仅Pol II","C. Pol I/II/III","D. 仅Pol III"],a:"C",e:"真核生物主要的三类RNA聚合酶为Pol I、Pol II和Pol III。"},
      {id:"ch06_ppt_mcq_34",q:"超级增强子比普通增强子的调控能力（　）",o:["A. 更强","B. 更弱","C. 相同","D. 无功能"],a:"A",e:"超级增强子比普通增强子具有更强的转录调控能力。"},
      {id:"ch06_ppt_mcq_8",q:"人类rDNA单元的结构与（　）类似",o:["A. 复制子","B. 增强子","C. 启动子","D. 操纵子"],a:"D",e:"人类rDNA单元的结构与操纵子类似。"},
      {id:"ch06_ppt_mcq_13",q:"植物RNA聚合酶IV主要产生（　）",o:["A. mRNA","B. tRNA","C. siRNA","D. rRNA"],a:"C",e:"植物Pol IV主要产生siRNA，参与RNA介导的DNA甲基化等过程。"},
      {id:"ch06_ck_0_10",q:"RNA聚合酶III主要转录（　）",o:["A. mRNA","B. 5S rRNA/tRNA","C. rRNA前体","D. DNA"],a:"B",e:"Pol III主要转录5S rRNA、tRNA等小RNA。"},
      {id:"ch06_ck_0_12",q:"Pol I、Pol II、Pol III产物配对正确的是（　）",o:["A. I-rRNA/II-mRNA/III-5S+tRNA","B. I-mRNA/II-rRNA/III-tRNA","C. I-tRNA/II-mRNA/III-rRNA","D. I-mRNA/II-tRNA/III-rRNA"],a:"A",e:"Pol I转录rRNA，Pol II转录mRNA，Pol III转录5S rRNA和tRNA等。"},
      {id:"ch06_ck_1_1",q:"I、II、III类启动子分别由（　）识别",o:["A. Pol II/I/III","B. Pol III/II/I","C. Pol IV/II/I","D. Pol I/II/III"],a:"D",e:"I、II、III类启动子分别由Pol I、Pol II、Pol III识别。"},
      {id:"ch06_ck_4_0",q:"Pol II起始复合体组装顺序正确的是（　）",o:["A. TFIIB→TFIID→TFIIH","B. TFIID→TFIIB→Pol II-TFIIF→TFIIE/TFIIH","C. TFIIH→TFIIE→TFIID","D. Pol II→TFIID→TFIIB"],a:"B",e:"Pol II前起始复合体组装顺序为TFIID→TFIIB→Pol II-TFIIF→TFIIE/TFIIH。"},
      {id:"ppt_extra_mcq_ch06_1",q:"下列不属于Pol III产物的是（　）",o:["A. 5S rRNA","B. tRNA","C. mRNA","D. U6 snRNA"],a:"C",e:"mRNA由Pol II转录；5S rRNA、tRNA和U6 snRNA可由Pol III转录。"},
      {id:"ppt_extra_mcq_ch06_2",q:"增强子的特点是（　）",o:["A. 仅上游","B. 仅下游","C. 方向固定","D. 位置方向多变"],a:"D",e:"增强子可位于上游、下游或内含子中，方向通常可变，能远距离增强转录。"}
    ],
    ch06b: [
      {id:"ch06b_ppt_mcq_1",q:"第六章（二）主要讲（　）",o:["A. DNA复制","B. 转录起始与延伸","C. 蛋白质翻译","D. 膜运输"],a:"B",e:"本章主要讲真核转录起始、延伸及转录因子研究方法。"},
      {id:"ch06b_ppt_mcq_2",q:"真核生物转录的基本过程包括（　）",o:["A. 复制/重组/修复","B. 转录/剪接/加尾","C. 翻译/折叠/降解","D. 起始/延伸/终止"],a:"D",e:"转录基本过程包括起始、延伸和终止。"},
      {id:"ch06b_ppt_mcq_3",q:"真核RNA聚合酶不能独立结合启动子，需要（　）协助",o:["A. 引物酶","B. 通用转录因子","C. 连接酶","D. 解旋酶"],a:"B",e:"真核RNA聚合酶需通用转录因子协助识别启动子并组装起始复合体。"},
      {id:"ch06b_ppt_mcq_4",q:"通用转录因子将RNA聚合酶连接到（　）上",o:["A. 终止子","B. 增强子","C. 启动子","D. 着丝粒"],a:"C",e:"通用转录因子协助RNA聚合酶结合到启动子上。"},
      {id:"ch06b_ppt_mcq_5",q:"TFIIA的主要作用是（　）",o:["A. 稳定TFIID结合","B. 磷酸化CTD","C. 解旋DNA","D. 加帽"],a:"A",e:"TFIIA稳定TFIID与启动子DNA的结合，防止抑制因子干扰。"},
      {id:"ch06b_ppt_mcq_21",q:"TFIIIC结合tRNA基因的A框和（　）框",o:["A. A框","B. B框","C. C框","D. TATA框"],a:"B",e:"Pol III转录tRNA时，TFIIIC结合A框和B框。"},
      {id:"ch06b_ppt_mcq_22",q:"TFIIIB结合tRNA基因A框上游约（　）bp处",o:["A. 10bp","B. 20bp","C. 50bp","D. 100bp"],a:"C",e:"TFIIIB结合A框上游约50bp处，帮助招募Pol III。"},
      {id:"ch06b_ppt_mcq_24",q:"5S rRNA基因由TFIIIA识别（　）",o:["A. A框","B. B框","C. TATA框","D. C框"],a:"D",e:"TFIIIA识别5S rRNA基因内部C框等内部控制区。"},
      {id:"ch06b_ppt_mcq_25",q:"TFIIIB允许Pol III结合并（　）转录",o:["A. 起始","B. 终止","C. 剪接","D. 加尾"],a:"A",e:"TFIIIB使Pol III结合并起始转录。"},
      {id:"ch06b_ppt_mcq_10",q:"TFIIF的主要功能是（　）",o:["A. 识别TATA","B. 解旋DNA","C. 磷酸化CTD","D. 招募Pol II"],a:"D",e:"TFIIF帮助招募Pol II并促进转录起始/延伸。"},
      {id:"ch06b_ppt_mcq_11",q:"TFIIH磷酸化Pol II的（　）",o:["A. TBP","B. TFIIB","C. CTD","D. DNA"],a:"C",e:"TFIIH磷酸化Pol II的CTD，促进转录起始向延伸转变。"},
      {id:"ch06b_ppt_mcq_34",q:"非同位素EMSA检测常用（　）",o:["A. 电镜","B. 化学发光","C. 质谱","D. 核磁"],a:"B",e:"生物素标记DNA的EMSA常通过化学发光检测。"},
      {id:"ch06b_ppt_mcq_15",q:"中介体的主要作用是（　）",o:["A. 连接转录因子与Pol II","B. 识别TATA","C. 解旋DNA","D. 加帽"],a:"A",e:"Mediator连接转录因子与Pol II，整合转录调控信号。"},
      {id:"ch06b_ppt_mcq_13",q:"TFIIH使Pol II CTD的Ser5发生（　）",o:["A. 甲基化","B. 乙酰化","C. 磷酸化","D. 泛素化"],a:"C",e:"TFIIH使CTD的Ser5磷酸化，招募加帽等加工因子。"},
      {id:"ch06b_ck_3_3",q:"TFIIIB的作用是（　）",o:["A. 识别TATA","B. 切割tRNA","C. 加polyA","D. 招募Pol III"],a:"D",e:"TFIIIB结合上游区域并招募Pol III起始转录。"},
      {id:"ch06b_ck_5_3",q:"EMSA的原理是（　）",o:["A. 复合物迁移快","B. 复合物迁移慢","C. 蛋白降解","D. DNA复制"],a:"B",e:"蛋白-DNA复合物分子量大、迁移慢，在凝胶中形成滞后带。"},
      {id:"ch06b_ck_5_4",q:"EMSA加抗体出现超迁移带说明（　）",o:["A. 含目标蛋白","B. 无DNA","C. 无蛋白","D. RNA降解"],a:"A",e:"抗体与复合物结合形成更大复合体，出现超迁移带，说明含目标蛋白。"},
      {id:"ppt_extra_mcq_ch06b_1",q:"Pol II起始复合体组装顺序正确的是（　）",o:["A. TFIIB→TFIID→TFIIH","B. Pol II→TFIID→TFIIB","C. TFIID→TFIIB→Pol II-TFIIF→TFIIE/TFIIH","D. TFIIH→TFIIE→TFIID"],a:"C",e:"PIC组装顺序为TFIID→TFIIB→Pol II-TFIIF→TFIIE/TFIIH。"},
      {id:"ppt_extra_mcq_ch06b_2",q:"TBP主要识别（　）",o:["A. C框","B. A框","C. B框","D. TATA框"],a:"D",e:"TBP识别TATA框并弯曲DNA，启动PIC组装。"},
      {id:"ppt_extra_mcq_ch06b_3",q:"Pol II CTD磷酸化的主要意义是（　）",o:["A. 招募加工因子","B. 终止复制","C. 促进翻译","D. 降解DNA"],a:"A",e:"CTD磷酸化招募加帽、剪接、加尾因子，使转录与RNA加工偶联。"}
    ],
    ch06c: [
      {id:"ch06c_mcq_1",q:"真核基因表达调控中转录水平主要发生在（　）",o:["A. 起始","B. 延伸","C. 翻译","D. 加工"],a:"A",e:"真核基因表达调控在转录水平主要发生于转录起始阶段。"},
      {id:"ch06c_mcq_2",q:"Pol II、通用转录因子和核心启动子主要负责（　）",o:["A. 特异调控","B. 基础转录","C. DNA复制","D. RNA剪接"],a:"B",e:"Pol II、通用转录因子和核心启动子构成基础转录机器。"},
      {id:"ch06c_mcq_3",q:"基因特异性转录因子的必需结构域是（　）",o:["A. 仅DBD","B. 仅AD","C. DBD/AD","D. 仅NLS"],a:"C",e:"基因特异性转录因子通常具有DNA结合域(DBD)和激活域(AD)。"},
      {id:"ch06c_mcq_4",q:"转录因子DBD和AD的关系是（　）",o:["A. 相互拮抗","B. 同一结构域","C. 不能分开","D. 独立模块"],a:"D",e:"DBD和AD常为独立功能模块，可组合用于双杂交等研究。"},
      {id:"ch06c_mcq_5",q:"转录因子DBD多为碱性的原因是（　）",o:["A. 结合负电DNA","B. 结合RNA","C. 结合脂","D. 结合糖"],a:"A",e:"碱性氨基酸带正电，便于与带负电的DNA磷酸骨架结合。"},
      {id:"ch06c_mcq_6",q:"锌指基序的结构特征是（　）",o:["A. 亮氨酸拉链","B. 锌离子配位","C. 螺旋-环","D. 卷曲螺旋"],a:"B",e:"锌指由锌离子与保守半胱氨酸/组氨酸配位形成指状结构。"},
      {id:"ch06c_mcq_7",q:"同源结构域的结构特点是（　）",o:["A. 锌指","B. 亮氨酸拉链","C. 螺旋-转角-螺旋","D. β折叠"],a:"C",e:"同源结构域含螺旋-转角-螺旋基序，参与DNA特异识别。"},
      {id:"ch06c_mcq_8",q:"bZIP基序的两个功能是（　）",o:["A. 仅激活","B. 仅NLS","C. 仅降解","D. 二聚化+DNA结合"],a:"D",e:"bZIP含碱性DNA结合区和亮氨酸拉链二聚化区。"},
      {id:"ch06c_mcq_9",q:"bHLH蛋白通常以什么形式结合DNA（　）",o:["A. 二聚体","B. 单体","C. 三聚体","D. 四聚体"],a:"A",e:"bHLH蛋白通常以二聚体形式结合DNA。"},
      {id:"ch06c_mcq_10",q:"下列属于转录激活域常见类型的是（　）",o:["A. 锌指","B. 酸性/富Gln","C. 亮氨酸拉链","D. 同源域"],a:"B",e:"常见激活域包括酸性激活域、富谷氨酰胺激活域等；锌指、亮氨酸拉链和同源域多为DBD。"},
      {id:"ch06c_mcq_11",q:"核定位信号(NLS)通常富含（　）",o:["A. 酸性氨基酸","B. 亮氨酸","C. 碱性氨基酸","D. 芳香族"],a:"C",e:"NLS通常富含赖氨酸、精氨酸等碱性氨基酸。"},
      {id:"ch06c_mcq_12",q:"转录因子二聚化结构域的主要意义是（　）",o:["A. 促降解","B. 促加帽","C. 促剪接","D. 增加组合多样性"],a:"D",e:"二聚化可增加DNA结合亲和力及转录因子组合多样性。"},
      {id:"ch06c_mcq_13",q:"效应因子结合位点的作用是（　）",o:["A. 接收信号","B. 结合DNA","C. 入核","D. 降解"],a:"A",e:"效应因子结合位点接收信号分子或共调节因子，改变转录因子活性。"},
      {id:"ch06c_mcq_14",q:"Gal4蛋白识别并结合的DNA元件是（　）",o:["A. TATA","B. UAS","C. CAAT","D. GC框"],a:"B",e:"Gal4识别上游激活序列UAS。"},
      {id:"ch06c_mcq_15",q:"酵母双杂交报告基因表达依赖于（　）",o:["A. DNA复制","B. RNA剪接","C. 蛋白互作","D. 蛋白降解"],a:"C",e:"双杂交中两蛋白互作才能重建转录激活域并启动报告基因表达。"},
      {id:"ch06c_mcq_16",q:"酵母双杂交常用报告基因是（　）",o:["A. Neo","B. TK","C. HPRT","D. LacZ"],a:"D",e:"酵母双杂交常用LacZ、HIS3等报告基因。"},
      {id:"ch06c_mcq_17",q:"转录因子结合增强子后通常通过什么影响转录（　）",o:["A. 招募共激活因子","B. 直接复制","C. 剪接","D. 加尾"],a:"A",e:"转录因子结合增强子后招募共激活因子/中介体，促进转录起始。"},
      {id:"ch06c_mcq_18",q:"同一转录因子可结合不同基因说明（　）",o:["A. 单一靶基因","B. 组合调控","C. 无特异性","D. 只识别TATA"],a:"B",e:"同一转录因子可参与多个基因的调控，体现组合调控和上下文依赖。"},
      {id:"ch06c_mcq_19",q:"真核基因表达的特异性很大程度上取决于（　）",o:["A. Pol II","B. 核糖体","C. 特异转录因子","D. 剪接体"],a:"C",e:"基因特异性转录因子决定基因表达的时间、空间和组织特异性。"},
      {id:"ch06c_mcq_20",q:"酵母三杂交系统可用于研究（　）",o:["A. DNA复制","B. 剪接","C. 翻译","D. RNA-蛋白/小分子互作"],a:"D",e:"酵母三杂交可用于研究RNA-蛋白、小分子-蛋白等三元相互作用。"}
    ],
    ch07: [
      {id:"ch07_mcq_1",q:"表观遗传的准确含义是（　）",o:["A. 改变DNA序列","B. 只影响RNA","C. 只影响蛋白","D. 不改变DNA序列"],a:"D",e:"表观遗传指不改变DNA序列的可遗传的基因表达变化。"},
      {id:"ch07_mcq_2",q:"核小体核心由组蛋白八聚体和约多少bp DNA组成（　）",o:["A. 25bp","B. 147bp","C. 200bp","D. 1000bp"],a:"B",e:"核小体核心由组蛋白八聚体缠绕约147bp DNA组成。"},
      {id:"ch07_mcq_3",q:"染色质可及性高的区域通常（　）",o:["A. 转录活跃","B. 高度凝缩","C. 无异染色质","D. 无组蛋白"],a:"A",e:"开放染色质可及性高，转录因子易结合，转录通常活跃。"},
      {id:"ch07_mcq_4",q:"微球菌核酸酶(MNase)优先切割（　）",o:["A. 核小体核心","B. 组蛋白尾","C. 连接DNA","D. 编码区"],a:"C",e:"MNase优先切割核小体之间的连接DNA。"},
      {id:"ch07_mcq_5",q:"Tn5转座酶在染色质研究中的主要用途是（　）",o:["A. 复制DNA","B. 捕获开放染色质","C. 剪接RNA","D. 降解蛋白"],a:"B",e:"Tn5优先插入开放染色质区域，用于ATAC-seq等检测染色质可及性。"},
      {id:"ch07_mcq_6",q:"SWI/SNF染色质重塑复合物的主要功能是（　）",o:["A. 切割DNA","B. 合成RNA","C. 重塑核小体","D. 加帽"],a:"C",e:"依赖ATP的染色质重塑复合物可滑动、移除或重组核小体。"},
      {id:"ch07_mcq_7",q:"转录起始位点附近的核小体常呈现（　）",o:["A. 高密度排列","B. 稳定占据","C. 完全缺失","D. 核小体贫乏"],a:"D",e:"活跃启动子转录起始位点附近常形成核小体贫乏区，利于转录起始。"},
      {id:"ch07_mcq_8",q:"组蛋白乙酰化通常与哪种状态相关（　）",o:["A. 开放染色质","B. 高度凝缩","C. 无核小体","D. 仅异染色质"],a:"A",e:"组蛋白乙酰化中和正电荷，促进染色质开放和转录激活。"},
      {id:"ch07_mcq_9",q:"H3K4me3和H3K27me3分别通常标记（　）",o:["A. 都激活","B. 激活/抑制","C. 都抑制","D. 都无功能"],a:"B",e:"H3K4me3通常标记活跃转录区，H3K27me3通常标记抑制区。"},
      {id:"ch07_mcq_10",q:"HAT将乙酰基转移到（　）",o:["A. 乙酰辅酶A","B. DNA碱基","C. 组蛋白赖氨酸","D. RNA"],a:"C",e:"组蛋白乙酰转移酶(HAT)将乙酰基转移到组蛋白赖氨酸残基。"},
      {id:"ch07_mcq_11",q:"哺乳动物DNA甲基化主要发生在（　）",o:["A. CpG","B. AT","C. TT","D. UU"],a:"A",e:"哺乳动物DNA甲基化主要发生在CpG二核苷酸的胞嘧啶上。"},
      {id:"ch07_mcq_12",q:"CpG岛是指（　）",o:["A. 单CpG","B. 编码区","C. TATA区","D. 高密度CpG区"],a:"D",e:"CpG岛是基因组中CpG二核苷酸高密度区域，常位于启动子附近。"},
      {id:"ch07_mcq_13",q:"常染色质的特点是（　）",o:["A. 开放活跃","B. 高度凝缩","C. 无组蛋白","D. 仅异染色质"],a:"A",e:"常染色质结构较开放，染色较浅，转录通常活跃。"},
      {id:"ch07_mcq_14",q:"异染色质区的转录通常（　）",o:["A. 活跃","B. 沉默","C. 仅复制","D. 仅剪接"],a:"B",e:"异染色质高度凝缩，转录通常被沉默。"},
      {id:"ch07_mcq_15",q:"核基质附着区(MARs)通常富含（　）",o:["A. CpG","B. GC","C. AT","D. 糖类"],a:"C",e:"MARs通常富含AT序列，参与染色质高级结构组织。"},
      {id:"ch07_mcq_16",q:"组蛋白甲基化与乙酰化的主要区别是（　）",o:["A. 乙酰化多激活","B. 甲基化只抑制","C. 两者相同","D. 甲基化可变"],a:"D",e:"乙酰化通常促进开放激活；甲基化作用取决于位点，可激活或抑制。"},
      {id:"ch07_mcq_17",q:"染色质重塑复合物与组蛋白修饰酶的关系是（　）",o:["A. 协同作用","B. 相互独立","C. 相互抑制","D. 无关"],a:"A",e:"染色质重塑复合物与组蛋白修饰酶常协同作用，共同调节染色质状态。"},
      {id:"ch07_mcq_18",q:"DNA甲基化抑制转录的机制不包括（　）",o:["A. 招募阻遏物","B. 阻碍TF结合","C. 染色质凝缩","D. 促进起始"],a:"D",e:"DNA甲基化可通过招募阻遏蛋白、阻碍转录因子结合和促进染色质凝缩抑制转录，不促进起始。"},
      {id:"ch07_mcq_19",q:"组蛋白变体(如H2A.Z、H3.3)的作用是（　）",o:["A. 复制DNA","B. 改变核小体性质","C. 剪接RNA","D. 降解蛋白"],a:"B",e:"组蛋白变体可改变核小体稳定性和相互作用，调节染色质功能。"},
      {id:"ch07_mcq_20",q:"最能说明染色质结构影响基因转录的是（　）",o:["A. 细胞大小","B. DNA序列","C. 染色质可及性","D. 蛋白颜色"],a:"C",e:"染色质可及性变化直接影响转录因子和转录机器对DNA的接近，从而影响转录。"}
    ],
    ch08: [
      {id:"ch08_mcq_1",q:"真核mRNA前体的剪接是指（　）",o:["A. 去除内含子","B. 去除外显子","C. 加尾","D. 加帽"],a:"A",e:"剪接是切除内含子并将外显子连接形成成熟mRNA。"},
      {id:"ch08_mcq_2",q:"真核mRNA前体剪接的5′和3′端保守信号通常是（　）",o:["A. AAUAAA","B. GU-AG","C. TATA","D. AUG"],a:"B",e:"典型剪接信号为5′端GU和3′端AG。"},
      {id:"ch08_mcq_3",q:"剪接时分支点腺苷酸(A)的主要作用是（　）",o:["A. 加帽","B. 加尾","C. 亲核攻击","D. 剪切蛋白"],a:"C",e:"分支点A的2′-OH对5′剪接位点进行亲核攻击，形成套索结构。"},
      {id:"ch08_mcq_4",q:"剪接体中识别5′剪接位点的snRNA主要是（　）",o:["A. U2","B. U4","C. U6","D. U1"],a:"D",e:"U1 snRNA识别并结合5′剪接位点。"},
      {id:"ch08_mcq_5",q:"U2 snRNA主要识别并结合（　）",o:["A. 分支点","B. 5′位点","C. 3′位点","D. 帽子"],a:"A",e:"U2 snRNA识别并结合分支点序列。"},
      {id:"ch08_mcq_6",q:"可变剪接的生理意义是（　）",o:["A. 只一种蛋白","B. 多种蛋白","C. 只tRNA","D. 只rRNA"],a:"B",e:"可变剪接使同一前体mRNA产生多种mRNA和蛋白异构体。"},
      {id:"ch08_mcq_7",q:"Dscam基因通过可变剪接可产生（　）",o:["A. 1种","B. 2种","C. 38016种","D. 100种"],a:"C",e:"果蝇Dscam基因通过可变剪接可产生38016种异构体。"},
      {id:"ch08_mcq_8",q:"真核mRNA 5′端帽子的结构通常是（　）",o:["A. polyA","B. AAUAAA","C. TATA","D. m7G帽"],a:"D",e:"真核mRNA 5′端帽子为7-甲基鸟苷(m7G)结构。"},
      {id:"ch08_mcq_9",q:"真核mRNA 3′端polyA加尾信号是（　）",o:["A. AAUAAA","B. GU-AG","C. AUG","D. TATA"],a:"A",e:"polyA信号通常为AAUAAA。"},
      {id:"ch08_mcq_10",q:"真核mRNA帽子结构的功能不包括（　）",o:["A. 保护","B. 促降解","C. 翻译起始","D. 核输出"],a:"B",e:"帽子可保护mRNA、促进翻译起始和核输出，不是促降解。"},
      {id:"ch08_mcq_11",q:"RNA加工酶被招募到转录本主要依赖（　）",o:["A. TBP","B. TFIIB","C. CTD","D. DNA"],a:"C",e:"Pol II CTD磷酸化招募加帽、剪接、加尾等RNA加工因子。"},
      {id:"ch08_mcq_12",q:"RNA编辑是指（　）",o:["A. 复制DNA","B. 剪接","C. 加帽","D. 改变RNA序列"],a:"D",e:"RNA编辑是转录后改变RNA编码序列的过程。"},
      {id:"ch08_mcq_13",q:"哺乳动物ApoB的RNA编辑类型是（　）",o:["A. C→U","B. A→I","C. U→C","D. G→A"],a:"A",e:"ApoB mRNA发生C→U编辑，产生提前终止密码子。"},
      {id:"ch08_mcq_14",q:"A→I RNA编辑中，I通常被翻译机器识别为（　）",o:["A. A","B. G","C. U","D. T"],a:"B",e:"次黄嘌呤(I)在翻译时通常被识别为鸟嘌呤(G)。"},
      {id:"ch08_mcq_15",q:"锥虫线粒体mRNA的gRNA编辑主要是（　）",o:["A. 加帽","B. 加尾","C. U插入/删除","D. 剪接"],a:"C",e:"gRNA指导的编辑主要通过尿苷(U)的插入或删除改变mRNA序列。"},
      {id:"ch08_mcq_16",q:"miRNA的长度通常约为（　）",o:["A. 10nt","B. 15nt","C. 50nt","D. 22nt"],a:"D",e:"成熟miRNA长度通常约22个核苷酸。"},
      {id:"ch08_mcq_17",q:"pri-miRNA在核内首先被加工成（　）",o:["A. pre-miRNA","B. mRNA","C. rRNA","D. tRNA"],a:"A",e:"pri-miRNA在核内由Drosha加工为pre-miRNA。"},
      {id:"ch08_mcq_18",q:"siRNA与miRNA的主要区别是（　）",o:["A. 都只抑制","B. siRNA完全互补","C. 都切割","D. miRNA完全互补"],a:"B",e:"siRNA通常与靶mRNA完全互补并诱导切割；miRNA多为不完全互补，主要抑制翻译。"},
      {id:"ch08_mcq_19",q:"lncRNA是指长度大于多少的RNA（　）",o:["A. <20nt","B. 20—30nt","C. >200nt","D. 100nt"],a:"C",e:"长链非编码RNA(lncRNA)长度通常大于200nt，不编码蛋白质。"},
      {id:"ch08_mcq_20",q:"真核mRNA加帽时新生RNA长度约为（　）",o:["A. 100nt","B. 500nt","C. 1000nt","D. 20—30nt"],a:"D",e:"加帽通常发生在转录早期，新生RNA约20—30nt时进行。"}
    ],
    ch09: [
      {id:"ch09_mcq_1",q:"翻译是指（　）",o:["A. mRNA→蛋白","B. DNA→RNA","C. RNA→DNA","D. DNA→DNA"],a:"A",e:"翻译是以mRNA为模板合成蛋白质的过程。"},
      {id:"ch09_mcq_2",q:"遗传密码的简并性是指（　）",o:["A. 一密码子一氨基酸","B. 多密码子一氨基酸","C. 无密码子","D. 密码子重叠"],a:"B",e:"简并性指多个密码子可编码同一种氨基酸。"},
      {id:"ch09_mcq_3",q:"密码子摆动配对主要发生在（　）",o:["A. 第一碱基","B. 第二碱基","C. 第三碱基","D. 无"],a:"C",e:"摆动配对主要发生在密码子第三位碱基与tRNA反密码子第一位之间。"},
      {id:"ch09_mcq_4",q:"原核mRNA起始密码子上游的核糖体结合位点是（　）",o:["A. TATA","B. GC","C. CAAT","D. Shine-Dalgarno"],a:"D",e:"原核mRNA的Shine-Dalgarno序列与16S rRNA互补，招募核糖体。"},
      {id:"ch09_mcq_5",q:"真核翻译起始中，mRNA 5′帽被哪种蛋白识别（　）",o:["A. eIF4E","B. eIF2","C. eIF3","D. EF-G"],a:"A",e:"eIF4E识别并结合mRNA 5′帽子，参与翻译起始复合体组装。"},
      {id:"ch09_mcq_6",q:"Kozak序列的特征是（　）",o:["A. polyA","B. AUG上下文","C. TATA","D. CCA"],a:"B",e:"Kozak序列是AUG起始密码子周围的保守上下文序列。"},
      {id:"ch09_mcq_7",q:"tRNA 3′端接受氨基酸的序列是（　）",o:["A. 5′帽","B. polyA","C. CCA","D. TATA"],a:"C",e:"tRNA 3′端具有CCA序列，氨基酸连接在末端腺苷酸上。"},
      {id:"ch09_mcq_8",q:"tRNA的二级和三级结构分别是（　）",o:["A. 双螺旋/三叶草","B. 线状/环状","C. 三叶草/线性","D. 三叶草/L形"],a:"D",e:"tRNA二级结构为三叶草形，三级结构为L形。"},
      {id:"ch09_mcq_9",q:"氨酰-tRNA合成酶的功能是（　）",o:["A. 连接氨基酸","B. 合成tRNA","C. 切割RNA","D. 加帽"],a:"A",e:"氨酰-tRNA合成酶将特异氨基酸连接到对应tRNA上。"},
      {id:"ch09_mcq_10",q:"原核起始tRNA携带的氨基酸是（　）",o:["A. Met","B. fMet","C. Leu","D. Gly"],a:"B",e:"原核起始tRNA携带甲酰甲硫氨酸(fMet)。"},
      {id:"ch09_mcq_11",q:"原核核糖体70S由哪些亚基组成（　）",o:["A. 40S+60S","B. 30S+40S","C. 30S+50S","D. 50S+50S"],a:"C",e:"原核70S核糖体由30S小亚基和50S大亚基组成。"},
      {id:"ch09_mcq_12",q:"核糖体A、P、E位点的功能分别是（　）",o:["A. A-肽酰/B-氨酰","B. A-出口/P-氨酰","C. P-氨酰/E-肽酰","D. A-氨酰/P-肽酰/E-出口"],a:"D",e:"A位接纳氨酰-tRNA，P位含肽酰-tRNA，E位为脱酰tRNA出口。"},
      {id:"ch09_mcq_13",q:"肽键形成由核糖体的哪种活性催化（　）",o:["A. 23S rRNA","B. 16S rRNA","C. 5S rRNA","D. tRNA"],a:"A",e:"肽键形成由大亚基23S rRNA的肽酰转移酶活性催化。"},
      {id:"ch09_mcq_14",q:"多聚核糖体(polysome)是指（　）",o:["A. 多核糖体不同mRNA","B. 同mRNA多核糖体","C. 多tRNA","D. 多酶"],a:"B",e:"多聚核糖体是多个核糖体同时结合同一mRNA进行翻译。"},
      {id:"ch09_mcq_15",q:"原核翻译起始中IF3的主要作用是（　）",o:["A. 促50S结合","B. 促肽键形成","C. 防50S过早结合","D. 促终止"],a:"C",e:"IF3防止30S小亚基与50S大亚基过早结合，并协助起始复合体形成。"},
      {id:"ch09_mcq_16",q:"真核翻译起始中核糖体小亚基通常（　）",o:["A. 先结合50S","B. 先结合AUG","C. 不扫描","D. 先结合5′端扫描AUG"],a:"D",e:"真核40S小亚基先结合mRNA 5′端，再沿mRNA扫描寻找AUG起始密码子。"},
      {id:"ch09_mcq_17",q:"翻译延伸中EF-G的作用是（　）",o:["A. 移位","B. 肽键形成","C. 氨酰化","D. 终止"],a:"A",e:"EF-G水解GTP驱动核糖体沿mRNA移位。"},
      {id:"ch09_mcq_18",q:"原核翻译终止时识别终止密码子的释放因子是（　）",o:["A. RF3","B. RF1/RF2","C. EF-Tu","D. IF2"],a:"B",e:"RF1识别UAA/UAG，RF2识别UAA/UGA；RF3协助释放因子解离。"},
      {id:"ch09_mcq_19",q:"泛素-蛋白酶体途径的主要功能是（　）",o:["A. 复制DNA","B. 合成RNA","C. 降解蛋白","D. 加帽"],a:"C",e:"泛素-蛋白酶体途径主要降解胞内泛素化蛋白质，维持蛋白稳态。"},
      {id:"ch09_mcq_20",q:"信号肽的主要作用是（　）",o:["A. 复制","B. 剪接","C. 加尾","D. 引导ER转运"],a:"D",e:"信号肽引导新生肽链进入内质网或分泌途径。"}
    ]
  };
  function enrichMolChapterTest(ch) {
    if (!ch || ch.__pptEnriched) return; ch.__pptEnriched = true;
    var ov = MOL_EXAM_MCQ_OVERRIDE[ch.id];
    if (ov && ch.mcq) {
      ch.mcq.forEach(function (q) { ov.forEach(function (r) { if (r.id === q.id) { Object.assign(q, r); q.oe = null; } }); });
      try {
        var mk = PREFIX + "examVersion:" + ch.id, mv = "teacher-v1";
        if (jget(mk, "") !== mv) {
          var ids = {}; ov.forEach(function (r) { ids[r.id] = 1; });
          var ms = mcqStore(ch.id); Object.keys(ms).forEach(function (id) { if (ids[id]) delete ms[id]; }); jset(PREFIX + "mcq:" + ch.id, ms);
          var wl = wrongList(ch.id).filter(function (e) { return !e || !ids[e.id]; }); setWrong(ch.id, wl);
          jset(mk, mv);
        }
      } catch (e) { }
    }
    function cloneQ(q, kind, prefix, i) {
      var o = {}; for (var k in q) o[k] = q[k];
      if (!o.id) o.id = prefix + "_" + i;
      o.kind = kind;
      if (!o.knowledge) o.knowledge = q.knowledge || q.e || q.def || q.a || q.q || o.id;
      return o;
    }
    function addByQ(list, pool, target, kind, prefix, srcLabel) {
      list = ch[kind] = ch[kind] || []; var seenId = {}, seenQ = {};
      list.forEach(function (q) { if (q.id) seenId[q.id] = 1; if (q.q || q.term) seenQ[String(q.q || q.term).replace(/\s+/g, "")] = 1; });
      var i = 0;
      for (var k = 0; k < pool.length && list.length < target; k++) {
        var q = pool[k]; if (!q) continue;
        var sig = String(q.q || q.term || "").replace(/\s+/g, "");
        if ((q.id && seenId[q.id]) || (sig && seenQ[sig])) continue;
        var o = cloneQ(q, kind, prefix, ++i); if (srcLabel && !o.src) o.src = srcLabel;
        list.push(o); if (o.id) seenId[o.id] = 1; if (sig) seenQ[sig] = 1;
      }
    }
    var moduleMcq = [], moduleJudge = [], moduleCalc = [], slideMcq = [], slideJudge = [], slideTerms = [], termIdx = {}, termCount = 0;
    (ch.modules || []).forEach(function (m) {
      moduleMcq = moduleMcq.concat(m.mcq || []); moduleJudge = moduleJudge.concat(m.judge || []); moduleCalc = moduleCalc.concat(m.calc || []);
      (m.slides || []).forEach(function (sl) {
        if (sl.check && sl.check.kind === "mcq") slideMcq.push(sl.check);
        if (sl.check && sl.check.kind === "judge") slideJudge.push(sl.check);
        (sl.terms || []).forEach(function (t) {
          var key = String(t.t || t.en || "").replace(/\s+/g, ""); if (!key) return;
          if (!termIdx[key]) { termIdx[key] = { n: 0, t: t, i: termCount++, kp: ch.id + "_s" + m.i + "_" + sl.i }; }
          termIdx[key].n++;
        });
      });
    });
    addByQ(ch, moduleMcq.concat(slideMcq), 20, "mcq", "ppt_mcq_" + ch.id, "PPT重点补充");
    addByQ(ch, moduleJudge.concat(slideJudge), 5, "judge", "ppt_judge_" + ch.id, "PPT重点补充");
    addByQ(ch, moduleCalc, 3, "calc", "ppt_calc_" + ch.id, "PPT重点补充");
    var ex = MOL_PPT_EXTRA[ch.id] || {};
    addByQ(ch, ex.mcq || [], 20, "mcq", "ppt_extra_mcq_" + ch.id, "PPT重点补充");
    addByQ(ch, ex.judge || [], 5, "judge", "ppt_extra_judge_" + ch.id, "PPT重点补充");
    addByQ(ch, ex.calc || [], 3, "calc", "ppt_extra_calc_" + ch.id, "PPT重点补充");
    ch.term = ch.term || [];
    var seenTerm = {}; ch.term.forEach(function (q) { if (q.term) seenTerm[String(q.term).replace(/\s+/g, "")] = 1; });
    var terms = Object.keys(termIdx).map(function (k) { return termIdx[k]; }).sort(function (a, b) { return b.n - a.n || a.i - b.i; });
    for (var ti = 0; ti < terms.length && ch.term.length < 4; ti++) {
      var t = terms[ti].t; var tk = String(t.t || t.en || "").replace(/\s+/g, ""); if (!tk || seenTerm[tk]) continue;
      ch.term.push({ id: "ppt_term_" + ch.id + "_" + (ch.term.length + 1), modI: 0, term: t.t || t.en, def: t.d || t.t || t.en,
        kps: "", kp: terms[ti].kp || null, src: "PPT重点术语", knowledge: t.d || t.t || t.en, kind: "term" });
      seenTerm[tk] = 1;
    }
    ch.short = ch.short || [];
    var seenShort = {}; ch.short.forEach(function (q) { if (q.q) seenShort[String(q.q).replace(/\s+/g, "")] = 1; });
    var pq = (ch.preview && ch.preview.questions) || [];
    for (var si = 0; si < pq.length && ch.short.length < 3; si++) {
      var item = pq[si]; if (!item || !item.q || !item.a) continue;
      var sk = String(item.q).replace(/\s+/g, ""); if (seenShort[sk]) continue;
      ch.short.push({ id: "ppt_short_" + ch.id + "_" + (ch.short.length + 1), q: item.q, a: item.a, kps: item.kps || "", kp: item.kp || null,
        src: "PPT本章核心问题", knowledge: item.a, kind: "short" }); seenShort[sk] = 1;
    }
    if (ch.short.length < 3) {
      var core = (ch.guide && ch.guide.core) || []; var goal = (ch.guide && ch.guide.goal) || "";
      var sq = ex.short;
      if (sq && sq.q && sq.a) {
        ch.short.push({ id: "ppt_short_core_" + ch.id, q: sq.q, a: sq.a, kps: core.join("；"), kp: null, src: "PPT核心要点", knowledge: sq.a, kind: "short" });
      } else {
        var qq = "简述「" + (ch.title || ch.id) + "」PPT强调的核心机制/要点（至少4条）。";
        var ans = (goal ? goal + "\n" : "") + core.map(function (x, i) { return (i + 1) + ". " + x; }).join("\n");
        if (core.length) ch.short.push({ id: "ppt_short_core_" + ch.id, q: qq, a: ans, kps: core.join("；"), kp: null, src: "PPT核心要点", knowledge: ans, kind: "short" });
      }
    }
    function ensureQKp(q) {
      if (!q || q.kp) return;
      var mods = ch.modules || [], pageM = String(q.src || "").match(/(?:^|\D)p\s*(\d+)/i), pageNo = pageM ? parseInt(pageM[1], 10) : null;
      var found = "";
      if (pageNo != null) {
        for (var mi = 0; mi < mods.length && !found; mi++) {
          var sls = mods[mi].slides || [];
          for (var si = 0; si < sls.length; si++) { if (sls[si].page === pageNo) { found = ch.id + "_s" + mods[mi].i + "_" + sls[si].i; break; } }
        }
      }
      if (!found) {
        var mi2 = (q.modI != null && mods[q.modI]) ? q.modI : 0, mm = mods[mi2] || mods[0], s0 = mm && mm.slides && mm.slides[0];
        if (s0) found = ch.id + "_s" + mm.i + "_" + s0.i;
      }
      q.kp = found || (ch.id + "_s0_0");
    }
    ["mcq", "judge", "fill", "term", "short", "calc"].forEach(function (k) { (ch[k] || []).forEach(ensureQKp); });
  }

  function renderChapterUnitTest(cid, ch) {
    enrichMolChapterTest(ch);
    var TYPES = [["mcq", "选择题", "选择"], ["judge", "判断题", "判断"], ["fill", "填空题", "填空"], ["term", "名词解释", "名词"], ["short", "简答题", "简答"], ["calc", "论述/推导", "论述"]];
    var counts = {};
    TYPES.forEach(function (t) { counts[t[0]] = (ch[t[0]] || []).length; });
    var total = TYPES.reduce(function (a, t) { return a + counts[t[0]]; }, 0);
    if (!total) return null;
    var sec = el("section", "chapter-test"); sec.id = "chapter-test";
    sec.appendChild(el("h2", "", "📝 本章章节测试（老师PPT重点 · 按PPT页码顺序）"));
    sec.appendChild(el("p", "hint", "默认按老师PPT页码顺序排列，可切换为按题型分类；共 " + total + " 题。客观题答错、主观题点“我不会”都会进入错题本。"));
    var prevMode = CHAPTER_TEST_MODE;
    var resetBtn = el("button", "navbtn", "🔄 重置本章所有题目");
    resetBtn.style.cssText = "width:auto;margin:6px 0 10px";
    resetBtn.onclick = function () { resetChapterQuestions(cid); };
    sec.appendChild(resetBtn);
    var modeKey = "mol_ppt_sort_" + cid;
    var mode = "page"; try { mode = localStorage.getItem(modeKey) || "page"; } catch (e) { }
    if (mode !== "type") mode = "page";
    var sortBar = el("div", "navbtns"); sortBar.style.cssText = "margin:0 0 10px;display:flex;gap:8px;flex-wrap:wrap;align-items:center";
    var bPage = el("button", "navbtn", "📄 按PPT页码顺序");
    var bType = el("button", "navbtn", "📚 按题型分类");
    [bPage, bType].forEach(function (b) { b.style.cssText = "width:auto;margin:0;display:inline-block"; });
    function syncSortBtns() {
      bPage.classList.toggle("on", mode === "page"); bType.classList.toggle("on", mode === "type");
      bPage.setAttribute("aria-pressed", mode === "page" ? "true" : "false");
      bType.setAttribute("aria-pressed", mode === "type" ? "true" : "false");
    }
    bPage.onclick = function () { mode = "page"; try { localStorage.setItem(modeKey, mode); } catch (e) { } syncSortBtns(); renderBody(); };
    bType.onclick = function () { mode = "type"; try { localStorage.setItem(modeKey, mode); } catch (e) { } syncSortBtns(); renderBody(); };
    sortBar.appendChild(bPage); sortBar.appendChild(bType);
    var orderHint = el("span", "hint", ""); orderHint.style.margin = "0"; sortBar.appendChild(orderHint);
    sec.appendChild(sortBar);
    var box = el("details", "test-wrap"); box.open = false;
    var summary = el("summary", ""); box.appendChild(summary);
    sec.appendChild(box);
    function pageOf(q) {
      var p = kpPageNo(q && q.kp, cid);
      if (p == null) { var m = String(q && q.src || "").match(/(?:^|\D)p\s*(\d+)/i); if (m) p = parseInt(m[1], 10); }
      return p == null ? 999999 : p;
    }
    function ut(node) { if (node && node.id) node.id = "ut_" + node.id; return node; }
    function addBadge(node, label) { var p = node && node.querySelector(".qq"); if (p) p.insertAdjacentHTML("afterbegin", '<span class="src">[' + label + ']</span> '); return node; }
    function buildEntries() {
      var out = [];
      TYPES.forEach(function (t, ti) {
        (ch[t[0]] || []).forEach(function (q, qi) { out.push({ q: q, kind: t[0], label: t[2], ti: ti, qi: qi, page: pageOf(q) }); });
      });
      return out;
    }
    function renderOne(it, idx) {
      if (it.kind === "mcq") return renderMCQ(cid, it.q, idx);
      if (it.kind === "judge") return renderJudge(cid, it.q, idx);
      if (it.kind === "fill") return renderFill(cid, it.q, idx);
      return renderSelf(cid, it.q, idx, it.kind);
    }
    function renderBody() {
      while (box.children.length > 1) box.removeChild(box.lastChild);
      summary.textContent = "展开本章章节测试（" + total + " 题 · " + (mode === "page" ? "按PPT页码顺序" : "按题型分类") + "）";
      orderHint.textContent = mode === "page" ? "当前：按PPT页码升序（跨题型统一排序）" : "当前：按题型分组，组内按PPT页码升序";
      CHAPTER_TEST_MODE = true;
      try {
        var entries = buildEntries();
        if (mode === "page") {
          entries.sort(function (a, b) { return a.page - b.page || a.ti - b.ti || a.qi - b.qi; });
          box.appendChild(el("h3", "", "一、按老师PPT页码顺序（共 " + total + " 题）"));
          entries.forEach(function (it, i) { box.appendChild(ut(addBadge(renderOne(it, i + 1), it.label))); });
        } else {
          var no = 0;
          TYPES.forEach(function (t) {
            var arr = entries.filter(function (e) { return e.kind === t[0]; }).sort(function (a, b) { return a.page - b.page || a.qi - b.qi; });
            if (!arr.length) return;
            box.appendChild(el("h3", "", ["一", "二", "三", "四", "五", "六"][no++] + "、" + t[1] + "（组内按PPT页码顺序）"));
            arr.forEach(function (e, i) { box.appendChild(ut(addBadge(renderOne(e, i + 1), e.label))); });
          });
        }
      } finally { CHAPTER_TEST_MODE = prevMode; }
    }
    syncSortBtns(); renderBody();
    var bar = el("div", "navbtns");
    var wb = el("button", "navbtn", "📕 打开本章错题本"); wb.onclick = function () { openWrongDrawer(cid, ch); }; bar.appendChild(wb);
    var top = el("a", "navbtn", "↑ 回到本章开头"); top.href = "#main"; top.style.cssText = "width:auto;display:inline-block;text-decoration:none"; bar.appendChild(top);
    sec.appendChild(bar);
    var tshost = el("div", "statsbox chapter-test-stats");
    tshost.id = "chapter-test-stats";
    sec.appendChild(tshost);
    function drawStats() { renderChapterTestStats(cid, ch, tshost); }
    drawStats();
    window.__refreshChapterTestStats = drawStats;
    return sec;
  }

  function renderNotes(notes) {
    var box = el("div", "notes notes-rich");
    var TERM_EN = {
      "转录":"Transcription","原核生物":"Prokaryotes","真核生物":"Eukaryotes","聚合酶":"Polymerase","模板":"Template","模板链":"Template strand","终止":"Termination","识别":"Recognition","起始":"Initiation","延伸":"Elongation","操纵子":"Operon","启动子":"Promoter","大肠杆菌":"E. coli","全酶":"Holoenzyme","核心酶":"Core enzyme","亚基":"Subunit","结合":"Binding","复合物":"Complex","σ因子":"Sigma factor","足迹法":"Footprinting","反式作用因子":"Trans-acting factor","结构基因":"Structural gene","调控基因":"Regulator gene","变构调控":"Allostery","通透酶":"Permease","阻遏蛋白":"Repressor","操纵基因":"Operator","激活蛋白":"Activator","不可诱导型突变":"Uninducible mutation","辅阻遏物":"Co-repressor","前导肽":"Leader peptide","增强子":"Enhancer","超级增强子":"Super-enhancer","α-鹅膏蕈碱":"α-Amanitin","表位标签":"Epitope tagging","前启始复合体":"Preinitiation complex","启动子清除":"Promoter clearance","中介体":"Mediator","核心启动子":"Core promoter","凝胶迁移实验":"Gel shift assay","生物素":"Biotin"
    };
    function chipText(x) {
      if (/[A-Za-z]/.test(x)) return x;
      var base = x.replace(/（.*?）/g, "");
      var en = TERM_EN[base];
      return en ? en + "（" + base + "）" : x;
    }
    var lines = String(notes || "").split("\n");
    function addHead(t) { box.appendChild(el("div", "note-head", t)); }
    function addList(text, ordered) {
      var parts = String(text || "").split(/；|(?=\d+）)/).map(function (x) {
        return x.replace(/^\s*\d+）\s*/, "").replace(/^[：:]\s*/, "").trim();
      }).filter(Boolean);
      if (!parts.length) return;
      var ul = el(ordered ? "ol" : "ul", "note-list");
      parts.forEach(function (x) { ul.appendChild(el("li", "", esc(x))); });
      box.appendChild(ul);
    }
    var hasStructured = notes && /\n(本页主题|本页讲什么|PPT内容|讲解|英文术语|补充讲解|读图提示|考点解析)：/.test(notes);
    if (!hasStructured) { box.textContent = notes || ""; return box; }
    lines.forEach(function (line) {
      line = line.trim(); if (!line) return;
      if (line.indexOf("本页主题：") === 0) {
        var t = el("div", "note-title", esc(line.slice(5)));
        box.appendChild(t);
      } else if (line.indexOf("本页讲什么：") === 0) {
        addHead("本页讲什么");
        box.appendChild(el("div", "note-explain", esc(line.slice(6))));
      } else if (line.indexOf("PPT内容：") === 0) {
        addHead("PPT 要点");
        addList(line.slice(5), false);
      } else if (line.indexOf("讲解：") === 0) {
        addHead("讲解");
        box.appendChild(el("div", "note-explain", esc(line.slice(3))));
      } else if (line.indexOf("补充讲解：") === 0) {
        addHead("补充讲解");
        box.appendChild(el("div", "note-explain", esc(line.slice(5))));
      } else if (line.indexOf("考点解析：") === 0) {
        addHead("考点解析");
        box.appendChild(el("div", "note-explain", esc(line.slice(5))));
      } else if (line.indexOf("逐条理解：") === 0) {
        return;
      } else if (line.indexOf("机制流程：") === 0) {
        addHead("机制流程");
        var fbox = el("div", "flow-chart");
        fbox.style.cssText = "display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin:6px 0";
        line.slice(5).split("→").forEach(function (part, i) {
          if (i) { var ar = el("span", "", "→"); ar.style.cssText = "color:var(--blue);font-weight:700"; fbox.appendChild(ar); }
          var st = el("span", "", part.trim()); st.style.cssText = "background:var(--soft,#eef5fb);border:1px solid var(--line,#d6e2ee);border-radius:8px;padding:5px 8px;line-height:1.35"; fbox.appendChild(st);
        });
        box.appendChild(fbox);
      } else if (line.indexOf("英文术语：") === 0) {
        addHead("英文术语 / 缩写");
        var chips = el("div", "term-chips");
        line.slice(5).split("；").forEach(function (x) { if (x.trim()) chips.appendChild(el("span", "term-chip", esc(chipText(x.trim())))); });
        box.appendChild(chips);
      } else if (line.indexOf("读图提示：") === 0) {
        addHead("读图提示");
        box.appendChild(el("div", "note-callout", esc(line.slice(5))));
      } else if (line.indexOf("本页详解：") === 0) {
        addHead("本页详解");
        box.appendChild(el("div", "note-explain", esc(line.slice(5))));
      } else {
        box.appendChild(el("div", "note-text", esc(line)));
      }
    });
    return box;
  }

  function renderQA(qa) {
    if (!qa || !qa.length) return null;
    var box = el("div", "ppt-qa");
    box.appendChild(el("div", "qa-h", "老师PPT中的问题 · 解答"));
    qa.forEach(function (item, i) {
      var d = el("details", "qa-item");
      d.open = true;
      d.innerHTML = '<summary><b>问题 ' + (i + 1) + '：</b>' + esc(item.q) + '</summary><div class="qa-a"><b>解答：</b>' + esc(item.a).replace(/\n/g, "<br>") + '</div>';
      box.appendChild(d);
    });
    return box;
  }

  function renderModuleTextbook(cid, ch, m) {
    var mcq = (ch.mcq || []).filter(function (q) { return q.modI === m.i; }).slice(0, 2);
    var fill = (ch.fill || []).filter(function (q) { return q.modI === m.i; }).slice(0, 1);
    var more = (ch.short || []).filter(function (q) { return q.modI === m.i; }).slice(0, 2);
    if (!more.length) more = (ch.term || []).filter(function (q) { return q.modI === m.i; }).slice(0, 2);
    if (!more.length) more = (ch.calc || []).filter(function (q) { return q.modI === m.i; }).slice(0, 2);
    if (!mcq.length && !fill.length && !more.length && !(m.bookNotes && m.bookNotes.length)) return null;
    var allQ = [].concat(ch.mcq||[], ch.fill||[], ch.short||[], ch.term||[], ch.calc||[]);
    var chapterLevel = ch.modules.length > 1 && allQ.length && allQ.every(function (q) { return !q.modI || q.modI === 0; }) && m.i === 0;
    var box = el("div", "module-tb");
    if (m.bookNotes && m.bookNotes.length) {
      var bd = el("details", "mt-book"); bd.open = true;
      bd.innerHTML = '<summary>📖 本模块教材精讲</summary><ul>' + m.bookNotes.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>';
      box.appendChild(bd);
    }
    if (mcq.length || fill.length || more.length || chapterLevel) {
      box.appendChild(el("div", "mt-h", chapterLevel ? "📚 本章教材题（朱玉贤配套题）" : "📚 本模块教材题（朱玉贤配套题）"));
      box.appendChild(el("div", "hint", chapterLevel ? "这套题只有章级标签，放在章首，不硬塞到各模块；完整题库在章末测试。" : "只放本模块最相关的 3—5 题；完整题库在章末测试。答案默认折叠，先自己做。"));
    }
    function card(q, kind) {
      var d = el("details", "mt-q");
      var title = q.q || q.term || "";
      var h = '<summary><span class="mt-k">' + (kind === "mcq" ? "选择" : kind === "fill" ? "填空" : kind === "term" ? "名词" : "简答") + '</span>' + srcTag(q) + ' ' + esc(title) + '</summary>';
      var body = "";
      if (kind === "mcq" && q.o) body += '<div class="mt-opts">' + q.o.map(function (o) { return '<div>' + esc(o) + '</div>'; }).join("") + "</div>";
      body += '<div class="mt-ans"><b>答案：</b>' + esc(q.a || q.def || "") + (q.e ? '<div class="mt-exp"><b>解析：</b>' + esc(q.e) + '</div>' : "") + "</div>";
      d.innerHTML = h + body; return d;
    }
    mcq.forEach(function (q) { box.appendChild(card(q, "mcq")); });
    fill.forEach(function (q) { box.appendChild(card(q, "fill")); });
    more.forEach(function (q) { box.appendChild(card(q, q.term ? "term" : (q.a && q.steps ? "calc" : "short"))); });
    var a = el("a", "mt-link", "去本章测试做完整题 →"); a.href = "#chapter-test"; box.appendChild(a);
    return box;
  }

  var MOL_TERM_DEF = {
    "转录": ["Transcription", "以DNA为模板、RNA聚合酶催化合成RNA的过程。"],
    "原核生物": ["Prokaryotes", "无核膜包被细胞核的生物，包括细菌和古菌。"],
    "真核生物": ["Eukaryotes", "有核膜和膜性细胞器的生物。"],
    "聚合酶": ["Polymerase", "催化核苷酸聚合成长链核酸的酶。"],
    "模板": ["Template", "指导新链合成的亲代核酸链。"],
    "模板链": ["Template strand", "转录时被RNA聚合酶读取、与RNA互补的DNA链。"],
    "终止": ["Termination", "转录或翻译在特定信号处结束的过程。"],
    "起始": ["Initiation", "转录/翻译复合体在起始位点组装并开始合成。"],
    "延伸": ["Elongation", "新生RNA或肽链不断加长的阶段。"],
    "操纵子": ["Operon", "原核生物中功能相关基因成簇、共用启动子的转录单位。"],
    "启动子": ["Promoter", "RNA聚合酶识别并结合、启动转录的DNA序列。"],
    "大肠杆菌": ["E. coli", "革兰氏阴性杆菌，分子生物学常用模式生物。"],
    "全酶": ["Holoenzyme", "核心酶与σ因子结合形成的完整RNA聚合酶。"],
    "核心酶": ["Core enzyme", "α2ββ′ω组成的RNA聚合酶催化核心。"],
    "亚基": ["Subunit", "构成多亚基蛋白的单个多肽链。"],
    "σ因子": ["Sigma factor", "识别启动子、决定转录起始特异性的细菌RNA聚合酶亚基。"],
    "足迹法": ["Footprinting", "用核酸酶保护实验确定蛋白在DNA上结合位置的方法。"],
    "反式作用因子": ["Trans-acting factor", "由其他基因编码、可扩散并结合DNA调控转录的蛋白。"],
    "结构基因": ["Structural gene", "编码蛋白质或RNA产物的基因。"],
    "调控基因": ["Regulator gene", "编码调控蛋白、控制其他基因表达的基因。"],
    "变构调控": ["Allostery", "效应物结合使蛋白构象改变而调节活性的方式。"],
    "阻遏蛋白": ["Repressor", "结合操纵基因、阻止转录的调控蛋白。"],
    "操纵基因": ["Operator", "阻遏蛋白结合的DNA位点。"],
    "激活蛋白": ["Activator", "结合DNA后促进转录的调控蛋白。"],
    "辅阻遏物": ["Co-repressor", "与阻遏蛋白结合后使其活化、抑制转录的小分子。"],
    "增强子": ["Enhancer", "可远距离增强启动子转录活性的DNA元件。"],
    "α-鹅膏蕈碱": ["α-Amanitin", "特异性抑制真核RNA聚合酶II的毒素。"],
    "前启始复合体": ["Preinitiation complex", "RNA聚合酶II与通用转录因子在启动子上组装的复合体。"],
    "启动子清除": ["Promoter clearance", "RNA聚合酶离开启动子、进入延伸的阶段。"],
    "中介体": ["Mediator", "连接转录因子与RNA聚合酶II的共激活复合体。"],
    "核心启动子": ["Core promoter", "足够招募RNA聚合酶II和通用转录因子的最小启动子区域。"],
    "凝胶迁移实验": ["Gel shift assay (EMSA)", "通过电泳迁移率变化检测蛋白与DNA结合的实验。"],
    "生物素": ["Biotin", "可与链霉亲和素高亲和结合、用于标记和检测的小分子。"]
  };

  function renderEnglishTerms(cid, s) {
    if (s && Array.isArray(s.terms)) {
      var ts = s.terms;
      if (!ts.length) return null;
      var nbox = el("div", "enbox");
      nbox.innerHTML = '<div class="en-h">🔤 本页英文术语</div><ul>' + ts.slice(0, 4).map(function (g) {
        return '<li><b>' + esc(g.en || "") + '</b> — ' + esc(g.t || "") + '：' + esc(g.d || "") + '</li>';
      }).join("") + '</ul>';
      return nbox;
    }
    var gs = (window.GLOSSARY || []).filter(function (g) { return g.ch === cid; });
    var hay = (s.title || "") + " " + (s.notes || "") + " " + (s.points || []).join(" ");
    var hits = [];
    gs.forEach(function (g) {
      if (!g.t) return;
      if (hay.indexOf(g.t) >= 0 || (g.en && hay.toLowerCase().indexOf(String(g.en).toLowerCase()) >= 0)) hits.push(g);
    });
    if (!hits.length) {
      Object.keys(MOL_TERM_DEF).forEach(function (k) {
        if (hay.indexOf(k) >= 0) hits.push({t:k,en:MOL_TERM_DEF[k][0],d:MOL_TERM_DEF[k][1]});
      });
    }
    var uniq = {}, out = [];
    hits.forEach(function (g) { var k = g.en || g.t; if (!uniq[k]) { uniq[k] = 1; out.push(g); } });
    if (!out.length) return null;
    var box = el("div", "enbox");
    box.innerHTML = '<div class="en-h">🔤 本页英文术语</div><ul>' + out.slice(0, 3).map(function (g) {
      return '<li><b>' + esc(g.en || g.t) + '</b> — ' + esc(g.t) + '：' + esc(g.d || "") + '</li>';
    }).join("") + '</ul>';
    return box;
  }

  function renderChapter(cid) {
    var ch = window.CHAPTERS[cid];
    if (ch) backfillChecks(cid, ch);
    if (!ch) { document.getElementById("main").innerHTML = "<p>数据未加载。</p>"; return; }
    HW.init(cid);
    document.title = ch.title + " · 分子生物学";
    var aside = document.getElementById("sidebar"), main = document.getElementById("main");
    aside.innerHTML = '<div class="ttl">' + esc(ch.title) + '</div><a href="index.html">← 返回首页</a><a href="textbook.html">📚 教材对照表</a><a href="glossary.html">📖 术语表</a><a href="videos.html">🎬 视频微课索引</a><a href="review.html">🔁 今日复习</a><a href="flashcards.html?ch=' + esc(cid) + '">🃏 闪卡</a><a href="exam.html">📝 模拟测验</a>';
    if (window.MOLVIDEOS && window.MOLVIDEOS[cid]) { var va = el("a", "", "🎬 本章微课"); va.href = "#videos"; aside.appendChild(va); }
    aside.appendChild(el("div", "grp", "各模块（概念 + 考题）"));
    ch.modules.forEach(function (m) {
      var a = el("a", "", esc(m.name)); a.href = "#m" + m.i; aside.appendChild(a);
      var subs = [];
      if (m.mcq && m.mcq.length) subs.push(["m" + m.i + "-mcq", "选择题"]);
      if (m.judge && m.judge.length) subs.push(["m" + m.i + "-judge", "判断题"]);
      if (m.fill && m.fill.length) subs.push(["m" + m.i + "-fill", "填空题"]);
      if (m.short && m.short.length) subs.push(["m" + m.i + "-short", "简答题"]);
      if (m.calc && m.calc.length) subs.push(["m" + m.i + "-calc", "论述/推导"]);
      if (m.term && m.term.length) subs.push(["m" + m.i + "-term", "名词解释"]);
      subs.forEach(function (x) { var sa = el("a", "sub", "· " + x[1]); sa.href = "#" + x[0]; aside.appendChild(sa); });
    });
    var ctA = el("a", "sub", "📝 本章单元测试（课后题优先）"); ctA.href = "#chapter-test"; aside.appendChild(ctA);
    var tools = el("div", "navbtns");
    function tb(label, fn) { var b = el("button", "navbtn", label); b.onclick = fn; tools.appendChild(b); }
    tb("📕 本章错题本", function () { openWrongDrawer(cid, ch); });
    tb("📧 发送今日统计", function () { sendDailyReport(); });
    tb("📋 交卷判分", function () { mGradeAll(cid); });
    tb("📊 学习统计", function () { renderStats(cid, ch, document.getElementById("statsbox")); document.getElementById("statsbox").scrollIntoView({ behavior: "smooth" }); });
    tb("💾 数据备份", function () { backupChapter(cid); });
    tb("🖨 导出PDF（题目+我的作答）", function () { exportChapterPDF(cid); });
    var rst = el("button", "navbtn", "⬆ 从备份恢复");
    var fi = el("input"); fi.type = "file"; fi.accept = ".json"; fi.style.display = "none";
    fi.onchange = function () { if (fi.files[0]) restoreFile(cid, fi.files[0]); };
    rst.onclick = function () { fi.click(); };
    tools.appendChild(rst); aside.appendChild(tools); aside.appendChild(fi);
    aside.appendChild(el("div", "grp", "进度"));
    var pbar = el("div", "prog"); pbar.innerHTML = "<i></i>"; aside.appendChild(pbar);
    var ptxt = el("div", "hint"); aside.appendChild(ptxt);
    function refreshProgress() { var s = chapterStats(cid, ch); pbar.firstChild.style.width = (s.slides ? Math.round(s.seen * 100 / s.slides) : 0) + "%"; ptxt.textContent = "概念页 " + s.seen + "/" + s.slides + " ｜ 错题 " + s.wrong + " ｜ 待问 " + confusedCount(cid); }

    // hero
    var hero = el("div", "hero");
    hero.innerHTML = "<h1>" + esc(ch.title) + '</h1><div class="tag">' + esc(ch.sub2 || "") + " ｜ 概念逐页 + 全题型练习 + 错题本 + 手写</div>";
    main.appendChild(hero);
    if (ch.guide) {
      var gb = el("div", "statsbox guidebox");
      gb.innerHTML = '<h3 style="margin:0 0 6px">🧭 本章学习路线图</h3>' +
        '<p><b>先修：</b>' + esc(ch.guide.prereq || "") + '</p>' +
        '<p><b>本章主线：</b>' + esc(ch.guide.goal || "") + '</p>' +
        '<p><b>学习路线：</b>' + (ch.guide.route || []).map(function (x, i) { return (i ? " → " : "") + esc(x); }).join("") + '</p>' +
        '<p><b>学完应能：</b>' + (ch.guide.core || []).map(function (x) { return "• " + esc(x); }).join("　") + '</p>' +
        '<p class="hint">建议顺序：先看 PPT 图 → 读“本页讲什么/机制流程” → 做本页自测 → 章末测试 → 错题回看。' + esc(ch.guide.howTo || "") + '</p>';
      main.appendChild(gb);
    }
    var vpanel = renderVideoPanel(cid); if (vpanel) main.appendChild(vpanel);

    if (ch.preview) {
      var pv = el("div", "statsbox previewbox");
      pv.innerHTML = '<h3 style="margin:0 0 6px">📖 课前预习导览</h3>' +
        '<p class="pv-main">' + esc(ch.preview.main) + "</p>" +
        '<div class="pv-q">带着这些问题去听课（先自己想一想，再点「参考答案」核对）：</div><ol>' +
        (ch.preview.questions || []).map(function (q) {
          if (q && typeof q === "object") {
            return "<li>" + esc(q.q) +
              (q.a ? '<details class="sol pv-a"><summary>参考答案</summary><div class="ansbox">' + esc(q.a) + "</div></details>" : "") +
              "</li>";
          }
          return "<li>" + esc(q) + "</li>";
        }).join("") + "</ol>";
      main.appendChild(pv);
    }

    var statsbox = el("div", "statsbox"); statsbox.id = "statsbox"; renderStats(cid, ch, statsbox); main.appendChild(statsbox);
    window.__refreshStats = function () { renderStats(cid, ch, statsbox); };
    var heat = el("div", "statsbox"); heat.id = "heatmap"; renderHeatmap(cid, ch, heat); main.appendChild(heat);

    // concept slides
    var seen = seenStore(cid);
    var qByKp = {};
    ["mcq", "judge", "fill", "short", "calc", "term"].forEach(function (kind) {
      (ch[kind] || []).forEach(function (q) { if (q.kp) { (qByKp[q.kp] = qByKp[q.kp] || []).push({ q: q, kind: kind }); } });
    });
    var animIO = window.IntersectionObserver ? new IntersectionObserver(function (ents) {
      ents.forEach(function (en) { if (en.isIntersecting) { var f = en.target; if (!f.src) f.src = f.getAttribute("data-src"); animIO.unobserve(f); } });
    }, { rootMargin: "500px" }) : null;
    ch.modules.forEach(function (m) {
      var sec = el("section"); sec.id = "m" + m.i;
      sec.appendChild(el("h2", "", esc(m.name)));
      var mtb = renderModuleTextbook(cid, ch, m); if (mtb) sec.appendChild(mtb);
      m.slides.forEach(function (s) {
        var key = cid + "_s" + m.i + "_" + s.i;
        var card = el("div", "slide"); card.id = "s_" + key;
        if (s.qa && s.qa.length) card.classList.add("has-qa");
        var lv = s.level || "掌握";
        var head = el("div", "sh");
        head.innerHTML = '<span class="t">' + esc(s.title) + '</span><span class="lv lv-' + esc(lv) + '">' + esc(lv) + "</span>";
        card.appendChild(head);
        var body = el("div", "body");
        var img = el("img");
        var imgUrl = s.img + (s.img.indexOf("?") >= 0 ? "&" : "?") + "v=20261120fix14";
        img.src = imgUrl; img.loading = (s.page && s.page <= 3) ? "eager" : "lazy"; img.decoding = "async"; img.alt = s.title;
        img.onclick = function () { document.getElementById("lbimg").src = this.src; document.getElementById("lightbox").classList.add("on"); };
        img.onerror = function () {
          if (!this.dataset.retry) {
            this.dataset.retry = "1";
            this.src = imgUrl + "&retry=1";
            return;
          }
          this.style.display = "none";
          if (!body.querySelector(".imgfail")) body.appendChild(el("div", "imgfail", "PPT图片加载失败：" + s.title + "。已自动重试，请刷新页面或点击图片重新加载。"));
        };
        body.appendChild(img);
        var notesBox = renderNotes(s.notes);
        body.appendChild(notesBox);
        var qaBox = renderQA(s.qa); if (qaBox) notesBox.appendChild(qaBox);
        card.appendChild(body);
        if (s.points && s.points.length && !/本页主题：/.test(String(s.notes || ""))) {
          var pb = el("div", "points");
          pb.innerHTML = '<div class="pt-h">📌 本页要点</div><ul>' +
            s.points.map(function (p) { return "<li>" + esc(p) + "</li>"; }).join("") + "</ul>";
          card.appendChild(pb);
        }
        var enb = renderEnglishTerms(cid, s); if (enb) card.appendChild(enb);
        if (s.fig) {
          var fb = el("div", "fignote");
          fb.innerHTML = '<div class="fn-h">🔍 图注解读</div><p>' + esc(s.fig).replace(/\n/g, "<br>") + "</p>";
          card.appendChild(fb);
        }
        var cp = renderCheckpoint(cid, key, qByKp, s);
        if (cp) card.appendChild(cp);
        if (s.anim) {
          var aw = el("div", "animwrap");
          aw.appendChild(el("div", "animhead", "🎬 动画演示（在老师原图下方）"));
          var ifr = document.createElement("iframe");
          ifr.className = "animframe"; ifr.loading = "lazy"; ifr.setAttribute("title", s.title);
          ifr.setAttribute("data-src", "anim/" + s.anim + ".html?embed=1&v=20260911f");
          aw.appendChild(ifr); card.appendChild(aw);
          if (animIO) animIO.observe(ifr); else ifr.src = ifr.getAttribute("data-src");
        }
        var db = el("button", "donebtn", seen[key] ? "✓ 已读" : "标记已读");
        if (seen[key]) { card.classList.add("done"); db.classList.add("on"); }
        db.onclick = function () {
          seen[key] = seen[key] ? 0 : 1; jset(skey(cid, "seen"), seen);
          if (seen[key]) {
            bumpTask("read");
            logDay(cid, m.i, "read", true, key);
            if (!srsGet(key)) srsRate(key, 2);   // 首次标记已读 → 安排首次复习
          }
          card.classList.toggle("done", !!seen[key]); db.classList.toggle("on", !!seen[key]);
          db.textContent = seen[key] ? "✓ 已读" : "标记已读"; refreshProgress();
        };
        card.appendChild(db);
        var cfd = confusedStore(cid)[key] || {};
        var cf = el("button", "confbtn" + (isConfused(cid, key) ? " on" : ""), isConfused(cid, key) ? "❓ 待问" : "❓ 没听懂");
        var cnote = el("input", "confnote");
        cnote.placeholder = "哪里不懂？（选填，方便问老师）";
        cnote.value = cfd.note || "";
        cnote.style.display = isConfused(cid, key) ? "block" : "none";
        cnote.oninput = function () { var o = confusedStore(cid); if (o[key]) { o[key].note = cnote.value; setConfusedStore(cid, o); } };
        cf.onclick = function () {
          var on = toggleConfused(cid, key, cnote.value);
          cf.classList.toggle("on", on);
          cf.textContent = on ? "❓ 待问" : "❓ 没听懂";
          cnote.style.display = on ? "block" : "none";
          refreshProgress();
        };
        card.appendChild(cf); card.appendChild(cnote);
        sec.appendChild(card);
      });
      // 本模块考题：概念页后紧跟该模块的全部考题（选择/填空/简答/论述/名词）
      var qWrap = el("div", "modquiz");
      function qh(id, text) { var h = el("h3", "", text); h.id = id; return h; }
      if (m.mcq && m.mcq.length) {
        qWrap.appendChild(qh("m" + m.i + "-mcq", "📝 本模块考题 · 选择题（点选项即时判分）"));
        m.mcq.forEach(function (q, i) { qWrap.appendChild(renderMCQ(cid, q, i + 1)); });
      }
      if (m.judge && m.judge.length) {
        qWrap.appendChild(qh("m" + m.i + "-judge", "📝 本模块考题 · 判断题（点“对/错”即时判分）"));
        m.judge.forEach(function (q, i) { qWrap.appendChild(renderJudge(cid, q, i + 1)); });
      }
      if (m.fill && m.fill.length) {
        qWrap.appendChild(qh("m" + m.i + "-fill", "📝 本模块考题 · 填空题（输入答案，自动模糊判分）"));
        m.fill.forEach(function (q, i) { qWrap.appendChild(renderFill(cid, q, i + 1)); });
      }
      if (m.short && m.short.length) {
        qWrap.appendChild(qh("m" + m.i + "-short", "📝 本模块考题 · 简答题"));
        m.short.forEach(function (q, i) { qWrap.appendChild(renderSelf(cid, q, i + 1, "short")); });
      }
      if (m.calc && m.calc.length) {
        qWrap.appendChild(qh("m" + m.i + "-calc", "📝 本模块考题 · 论述 / 推导题"));
        m.calc.forEach(function (q, i) { qWrap.appendChild(renderSelf(cid, q, i + 1, "calc")); });
      }
      if (m.term && m.term.length) {
        qWrap.appendChild(qh("m" + m.i + "-term", "📝 本模块考题 · 名词解释（含踩分点）"));
        m.term.forEach(function (q, i) { qWrap.appendChild(renderSelf(cid, q, i + 1, "term")); });
      }
      if (qWrap.children.length) sec.appendChild(qWrap);
      main.appendChild(sec);
    });

    var unitTest = renderChapterUnitTest(cid, ch);
    if (unitTest) main.appendChild(unitTest);
    main.appendChild(el("footer", "", "仅供个人学习使用 ｜ 数据保存在本机浏览器 localStorage"));
    refreshProgress();
  }

  function mGradeAll(cid) {
    var n = 0;
    document.querySelectorAll(".q").forEach(function (q) { if (typeof q._check === "function") { q._check(); n++; } });
    var ch = window.CHAPTERS[cid], host = document.getElementById("statsbox");
    if (ch && host) renderStats(cid, ch, host);
    alert("已判分：本次检查 " + n + " 道填空题。选择题为点选即时判分。可在左侧查看『学习统计』或『错题本』。");
  }

  /* ================= flashcards (auto-derived) ================= */
  function buildCards() {
    var cards = [];
    (window.MANIFEST || []).forEach(function (m) {
      var ch = window.CHAPTERS[m.id]; if (!ch) return;
      (ch.term || []).forEach(function (q) {
        var modName = (q.modI != null && ch.modules[q.modI]) ? ch.modules[q.modI].name : "";
        cards.push({
          id: "fc_term_" + q.id, ch: m.id, mod: (q.modI != null ? q.modI : null), modName: modName, tag: "名词解释", front: q.term,
          back: "<b>定义</b><br>" + esc(q.def).replace(/\n/g, "<br>") + (q.kps ? '<div class="fc-kps">踩分点：' + esc(q.kps) + "</div>" : ""),
          plain: q.def, blank: q.term
        });
      });
      (ch.appcards || []).forEach(function (c, i) {
        cards.push({
          id: "fc_app_" + m.id + "_" + i, ch: m.id, mod: c.mod, modName: c.modName || "应用综合",
          tag: "应用卡片", subjective: true, front: c.front,
          back: esc(c.back).replace(/\n/g, "<br>") + (c.points ? '<div class="fc-kps">踩分点：' + esc(c.points) + "</div>" : ""),
          plain: c.back, blank: ""
        });
      });
      ch.modules.forEach(function (mod) {
        mod.slides.forEach(function (s) {
          var kp0 = m.id + "_s" + mod.i + "_" + s.i;
          (s.cards || []).forEach(function (c, i) {
            var back = esc(c.back).replace(/\n/g, "<br>");
            if (c.mnemonic) back += '<div class="fc-mn">💡 ' + esc(c.mnemonic) + "</div>";
            if (c.useImg && s.img) back += '<img class="fc-img" src="' + s.img + '" loading="lazy" alt="">';
            cards.push({ id: "fc_s_" + kp0 + "_" + i, ch: m.id, mod: mod.i, modName: mod.name, tag: "掌握卡片", front: c.front, back: back, plain: c.back, blank: c.blank || "", blank2: c.blank2 || "" });
          });
          if (!s.points && !s.fig) return;
          var kp = m.id + "_s" + mod.i + "_" + s.i, back = "";
          if (s.points && s.points.length) back += "<ul>" + s.points.map(function (p) { return "<li>" + esc(p) + "</li>"; }).join("") + "</ul>";
          if (s.fig) back += '<div class="fc-fig">' + esc(s.fig).replace(/\n/g, "<br>") + "</div>";
          cards.push({ id: "fc_kp_" + kp, ch: m.id, mod: mod.i, modName: mod.name, tag: "本页要点", front: s.title, back: back,
            plain: (s.points ? s.points.join("；") : "") + (s.fig ? " " + s.fig : ""), blank: "" });
        });
      });
    });
    (window.GLOSSARY || []).forEach(function (g, i) {
      cards.push({
        id: "fc_gloss_" + i, ch: g.ch, mod: null, modName: "", tag: "术语", front: g.t,
        back: (g.en ? "<b>" + esc(g.en) + "</b><br>" : "") + esc(g.d),
        plain: g.d, blank: g.t
      });
    });
    return cards;
  }
  function cardMap() { var m = {}; buildCards().forEach(function (c) { m[c.id] = c; }); return m; }

  function renderFlashcards() {
    var ctl = document.getElementById("fcctl"), host = document.getElementById("fchost"), progEl = document.getElementById("fcprog");
    if (!host) return;
    var cards = buildCards();
    function renderProgress() {
      if (!progEl) return;
      var now = Date.now(), learned = 0, mastered = 0, due = 0, byTag = {};
      cards.forEach(function (c) {
        var s = srsGet(c.id);
        var t = byTag[c.tag] = byTag[c.tag] || { n: 0, learned: 0 };
        t.n++;
        if (s) {
          learned++; t.learned++;
          if ((s.reps || 0) >= 3) mastered++;
          if (s.due <= now) due++;
        }
      });
      var tags = Object.keys(byTag).map(function (t) {
        return '<span class="fcp-tag">' + esc(t) + " " + byTag[t].learned + "/" + byTag[t].n + "</span>";
      }).join("");
      progEl.innerHTML = '<div class="fcp"><span class="fcp-big">已学 ' + learned + "/" + cards.length + "</span>" +
        "<span>掌握 <b>" + mastered + "</b></span><span>待复习 <b>" + due + "</b></span>" +
        '<span class="fcp-tags">' + tags + "</span></div>";
    }
    var names = chNames();
    var chs = {}, tags = {};
    cards.forEach(function (c) { if (c.ch) chs[c.ch] = 1; tags[c.tag] = 1; });
    var curCh = "all", curTag = "all", curMod = "all", mode = "填空", dueOnly = false, wrongOnly = false, deck = [], pos = 0;
    try {
      var usp = new URLSearchParams(location.search);
      var qp = usp.get("ch"); if (qp && chs[qp]) curCh = qp;
      if (usp.get("due") === "1") dueOnly = true;
    } catch (e) { }
    ctl.innerHTML = "";
    var row1 = el("div", "fc-chips"), row2 = el("div", "fc-chips"), row3 = el("div", "fc-chips"), row0 = el("div", "fc-chips");
    var dueN = cards.filter(function (c) { var s = srsGet(c.id); return s && s.due <= Date.now(); }).length;
    var bDue = el("button", "fc-chip" + (dueOnly ? " on" : ""), "📅 今日卡片（" + dueN + " 张到期）");
    bDue.onclick = function () { dueOnly = !dueOnly; wrongOnly = false; curCh = "all"; curTag = "all"; curMod = "all"; sync(); build(); };
    row0.appendChild(bDue);
    var wrongN = cards.filter(function (c) { var a = fcAnsGet(c.id); return a && !a.lastOk; }).length;
    var bWrong = el("button", "fc-chip" + (wrongOnly ? " on" : ""), "❌ 重练错卡（" + wrongN + "）");
    bWrong.onclick = function () { wrongOnly = !wrongOnly; dueOnly = false; curCh = "all"; curTag = "all"; curMod = "all"; sync(); build(); };
    row0.appendChild(bWrong);
    function mk(label, val, group) {
      var b = el("button", "fc-chip", label); b.dataset.v = val;
      b.onclick = function () {
        dueOnly = false;
        if (group === "ch") curCh = val; else if (group === "tag") curTag = val; else mode = val;
        sync(); build();
      };
      return b;
    }
    row1.appendChild(mk("全部章节", "all", "ch"));
    Object.keys(chs).sort().forEach(function (c) { row1.appendChild(mk(names[c] || c, c, "ch")); });
    row2.appendChild(mk("全部类型", "all", "tag"));
    Object.keys(tags).forEach(function (t) { row2.appendChild(mk(t, t, "tag")); });
    [["背", "背"], ["填空", "填空"], ["写", "写"]].forEach(function (o) { row3.appendChild(mk("模式：" + o[0], o[1], "mode")); });
    ctl.appendChild(row0); ctl.appendChild(row1); ctl.appendChild(row2); ctl.appendChild(row3);
    // 分类学习：按章 / 主题（模块）
    var catsEl = document.getElementById("fccats");
    if (catsEl) {
      var cats = {};
      cards.forEach(function (c) {
        if (!c.ch) return;
        var cat = cats[c.ch] = cats[c.ch] || { name: names[c.ch] || c.ch, total: 0, mods: {} };
        cat.total++;
        if (c.mod != null) { var mm = cat.mods[c.mod] = cat.mods[c.mod] || { name: c.modName || ("模块" + c.mod), count: 0 }; mm.count++; }
      });
      var ch2 = '<div class="fc-catbox"><div class="fc-cathead">📂 分类学习（点「学这组」只练该章/该主题） ' +
        '<button class="fc-pdf" data-ch="">🖨 导出全部闪卡PDF</button></div>';
      Object.keys(cats).sort().forEach(function (cid) {
        var cat = cats[cid];
        ch2 += '<details class="fc-cat"><summary>' + esc(cat.name) + ' <span class="fc-cnt">' + cat.total + ' 张</span></summary>' +
          '<div class="fc-catrow"><button class="fc-go" data-ch="' + cid + '" data-mod="">学整章（' + cat.total + '）</button> ' +
          '<button class="fc-pdf" data-ch="' + cid + '">🖨 导出本章PDF</button></div>';
        Object.keys(cat.mods).sort(function (a, b) { return a - b; }).forEach(function (mi) {
          var mm = cat.mods[mi];
          ch2 += '<div class="fc-catrow"><button class="fc-go" data-ch="' + cid + '" data-mod="' + mi + '">' + esc(mm.name) + '（' + mm.count + '）</button></div>';
        });
        ch2 += "</details>";
      });
      ch2 += "</div>";
      catsEl.innerHTML = ch2;
      Array.prototype.forEach.call(catsEl.querySelectorAll(".fc-go"), function (b) {
        b.onclick = function () {
          curCh = b.dataset.ch; curMod = b.dataset.mod === "" ? "all" : b.dataset.mod; curTag = "all";
          sync(); build();
          host.scrollIntoView({ behavior: "smooth" });
        };
      });
      Array.prototype.forEach.call(catsEl.querySelectorAll(".fc-pdf"), function (b) {
        b.onclick = function () { if (b.dataset.ch) exportCardsPDF(b.dataset.ch); else exportAllCardsPDF(); };
      });
    }
    function sync() {
      bDue.classList.toggle("on", dueOnly);
      bWrong.classList.toggle("on", wrongOnly);
      Array.prototype.forEach.call(row1.children, function (b) { b.classList.toggle("on", !dueOnly && !wrongOnly && b.dataset.v === curCh); });
      Array.prototype.forEach.call(row2.children, function (b) { b.classList.toggle("on", !dueOnly && !wrongOnly && b.dataset.v === curTag); });
      Array.prototype.forEach.call(row3.children, function (b) { b.classList.toggle("on", b.dataset.v === mode); });
    }
    function build() {
      deck = cards.filter(function (c) {
        if (dueOnly) { var s = srsGet(c.id); if (!s || s.due > Date.now()) return false; }
        if (wrongOnly) { var a = fcAnsGet(c.id); if (!a || a.lastOk) return false; }
        return (curCh === "all" || c.ch === curCh) && (curTag === "all" || c.tag === curTag) &&
          (curMod === "all" || String(c.mod) === String(curMod));
      });
      for (var i = deck.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = deck[i]; deck[i] = deck[j]; deck[j] = t; }
      pos = 0; renderProgress(); show();
    }
    function rateRow(c) {
      var r = el("div", "fc-rate"); r.style.display = "none";
      [["不会", 0], ["模糊", 1], ["会", 2]].forEach(function (o, i) {
        var b = el("button", o[2], o[0]);
        b.onclick = function () {
          srsRate(c.id, o[1]);
          if (c.subjective) { var o2 = fcAnsAll(); if (o2[c.id]) { o2[c.id].lastOk = (o[1] >= 2); jset(PREFIX + "fcans", o2); } }
          renderProgress(); renderRecords(); pos++; show();
        };
        r.appendChild(b);
      });
      return r;
    }
    function show() {
      if (!deck.length) { host.innerHTML = '<p class="empty">没有符合条件的卡片。</p>'; return; }
      if (pos >= deck.length) {
        host.innerHTML = '<div class="fc-done">🎉 本组完成（共 ' + deck.length + ' 张）<div style="margin-top:10px"><button class="navbtn" style="width:auto" id="fcAgain">再来一组</button></div></div>';
        var b = document.getElementById("fcAgain"); if (b) b.onclick = build; return;
      }
      var c = deck[pos];
      var rec = fcAnsGet(c.id);
      var recLine = rec ? '<div class="fc-rec">📝 已答 ' + rec.n + " 次 · 正确 " + rec.okN + " 次" +
        (rec.last ? " ｜ 上次：" + esc(String(rec.last).slice(0, 24)) + (rec.lastOk ? " ✓" : " ✗") : "") + "</div>" : "";
      var head = '<div class="fc-progress">第 ' + (pos + 1) + " / " + deck.length + " 张 · " + esc(c.tag) + " · " + mode + "</div>" + recLine;
      if (mode === "背") {
        host.innerHTML = head + '<div class="fc-card" id="fcCard"><div class="fc-front">' + esc(c.front) + '</div>' +
          '<div class="fc-back" style="display:none">' + c.back + "</div></div>" +
          '<div class="fc-hint">点击卡片翻面</div>';
        var card = document.getElementById("fcCard");
        var rr = rateRow(c); host.appendChild(rr);
        card.onclick = function () {
          card.querySelector(".fc-back").style.display = "block";
          card.querySelector(".fc-front").style.display = "none";
          rr.style.display = "flex";
        };
      } else if (mode === "写") {
        if (c.subjective) {
          host.innerHTML = head + '<div class="fc-card"><div class="fc-front">' + esc(c.front) + '</div></div>' +
            '<div class="fc-input"><textarea class="fc-ta" placeholder="先自己写下答题要点（可选，自动保存）…"></textarea></div>' +
            '<div class="fc-input"><button class="fc-check">显示参考答案</button></div>' +
            '<div class="fc-back" style="display:none">' + c.back + "</div>";
          var rrS = rateRow(c); host.appendChild(rrS);
          var ta = host.querySelector(".fc-ta"), bkS = host.querySelector(".fc-back");
          var rec0 = fcAnsGet(c.id); if (rec0 && rec0.last) ta.value = rec0.last;
          host.querySelector(".fc-check").onclick = function () {
            fcAnsSave(c.id, "写", ta.value, null); renderRecords();
            bkS.style.display = "block"; rrS.style.display = "flex";
          };
        } else {
          host.innerHTML = head + '<div class="fc-card"><div class="fc-front">' + esc(c.front) + '</div></div>' +
            '<div class="fc-input"><input class="fc-ans" placeholder="输入你的答案…"><button class="fc-check">检查</button></div>' +
            '<div class="fc-back" style="display:none">' + c.back + "</div>";
          var rr2 = rateRow(c); host.appendChild(rr2);
          var inp = host.querySelector(".fc-ans"), bk = host.querySelector(".fc-back");
          var doCheck = function () {
            var ok = fuzzyMatch(c.plain || "", inp.value);
            inp.classList.remove("right", "wrong"); inp.classList.add(ok ? "right" : "wrong");
            fcAnsSave(c.id, "写", inp.value, ok); renderRecords();
            bk.style.display = "block"; rr2.style.display = "flex";
          };
          host.querySelector(".fc-check").onclick = doCheck;
          inp.addEventListener("keydown", function (e) { if (e.key === "Enter") doCheck(); });
        }
      } else {
        if (c.subjective) { mode = "写"; sync(); show(); return; }
        var cloze = c.plain || "", blank = c.blank || "", blank2 = c.blank2 || "", cardInner, answers = [];
        if (blank && cloze.indexOf(blank) >= 0) {
          if (blank2 && blank2 !== blank && cloze.indexOf(blank2) >= 0) {
            cardInner = '<div class="fc-front">' + esc(c.front) + '</div><div class="fc-cloze">' +
              esc(cloze.replace(blank, "①______").replace(blank2, "②______")) + "</div>";
            answers = [blank, blank2];
          } else {
            cardInner = '<div class="fc-front">' + esc(c.front) + '</div><div class="fc-cloze">' + esc(cloze.replace(blank, "______")) + "</div>";
            answers = [blank];
          }
        } else if ((c.tag === "名词解释" || c.tag === "术语") && c.front && c.plain) {
          cardInner = '<div class="fc-front">' + esc(c.plain) + "</div>";
          answers = [c.front];
        } else { mode = "写"; sync(); show(); return; }
        var inputsHtml = answers.map(function (a, i) {
          var lbl = answers.length > 1 ? ("①②③".charAt(i) + " ") : "";
          return '<input class="fc-ans" placeholder="' + lbl + "填 " + a.length + ' 字">';
        }).join("");
        host.innerHTML = head + '<div class="fc-card">' + cardInner + "</div>" +
          '<div class="fc-input">' + inputsHtml + '<button class="fc-check">检查</button></div>' +
          '<div class="fc-back" style="display:none">' + c.back + "</div>";
        var rr3 = rateRow(c); host.appendChild(rr3);
        var inps = host.querySelectorAll(".fc-ans"), bk3 = host.querySelector(".fc-back");
        var doCheck3 = function () {
          var allOk = true, joined = [];
          Array.prototype.forEach.call(inps, function (inp, i) {
            var ok = fuzzyMatch(answers[i], inp.value);
            inp.classList.remove("right", "wrong"); inp.classList.add(ok ? "right" : "wrong");
            joined.push(inp.value); if (!ok) allOk = false;
          });
          fcAnsSave(c.id, "填空", joined.join(" / "), allOk); renderRecords();
          bk3.style.display = "block"; rr3.style.display = "flex";
        };
        host.querySelector(".fc-check").onclick = doCheck3;
        Array.prototype.forEach.call(inps, function (inp) { inp.addEventListener("keydown", function (e) { if (e.key === "Enter") doCheck3(); }); });
      }
    }
    var recEl = document.getElementById("fcrec");
    function renderRecords() {
      if (!recEl) return;
      var ans = fcAnsAll();
      var answered = cards.filter(function (c) { return ans[c.id]; });
      if (!answered.length) {
        recEl.innerHTML = '<div class="fc-recb"><div class="fc-cathead">📊 作答记录</div>' +
          '<div class="fc-recsum">还没有作答记录。做几道「填空 / 写」后，这里会显示正确率与错卡。</div></div>';
        return;
      }
      var okN = answered.filter(function (c) { return ans[c.id].lastOk === true; }).length;
      var wrongCards = answered.filter(function (c) { return ans[c.id].lastOk === false; });
      var byCh = {};
      answered.forEach(function (c) { var a = ans[c.id]; var t = byCh[c.ch] = byCh[c.ch] || { n: 0, ok: 0 }; t.n++; if (a.lastOk) t.ok++; });
      var h = '<div class="fc-recb"><div class="fc-cathead">📊 作答记录</div>' +
        '<div class="fc-recsum">已答 <b>' + answered.length + "</b> 张 · 正确 <b>" + okN + "</b> · 错 <b>" + wrongCards.length +
        "</b>（正确率 " + Math.round(okN * 100 / answered.length) + "%）</div>" +
        '<div class="fc-recsum">' + Object.keys(byCh).sort().map(function (cid) { var t = byCh[cid]; return esc(names[cid] || cid) + " " + t.ok + "/" + t.n; }).join(" ｜ ") + "</div>";
      if (wrongCards.length) {
        h += '<details class="fc-cat"><summary>错卡 ' + wrongCards.length + ' 张（点上方「重练错卡」专练）</summary><ul class="fc-wlist">' +
          wrongCards.slice(0, 60).map(function (c) { return "<li>" + esc(c.front) + ' <span class="fc-recans">你答：' + esc(String(ans[c.id].last).slice(0, 20)) + "</span></li>"; }).join("") +
          "</ul></details>";
      }
      h += "</div>";
      recEl.innerHTML = h;
    }
    renderRecords();
    sync(); build();
  }

  /* ================= mock exam ================= */
  function renderExam() {
    var ctl = document.getElementById("examctl"), host = document.getElementById("examhost");
    var timerEl = document.getElementById("examtimer");
    if (!ctl || !host) return;
    var names = chNames();
    var types = [["mcq", "选择题"], ["judge", "判断题"], ["fill", "填空题"], ["short", "简答题"], ["calc", "论述/推导"], ["term", "名词解释"]];
    var pool = [];
    (window.MANIFEST || []).forEach(function (m) {
      var ch = window.CHAPTERS[m.id]; if (!ch) return;
      types.forEach(function (t) { (ch[t[0]] || []).forEach(function (q) { pool.push({ cid: m.id, kind: t[0], q: q }); }); });
    });
    ctl.innerHTML =
      '<div class="ex-row"><b>章节：</b>' + (window.MANIFEST || []).map(function (m) {
        return '<label class="ex-lb"><input type="checkbox" class="ex-ch" value="' + m.id + '" checked> ' + esc(names[m.id] || m.id) + "</label>";
      }).join("") + "</div>" +
      '<div class="ex-row"><b>题型：</b>' + types.map(function (t) {
        return '<label class="ex-lb"><input type="checkbox" class="ex-ty" value="' + t[0] + '" checked> ' + t[1] + "</label>";
      }).join("") + "</div>" +
      '<div class="ex-row"><b>题量：</b><select id="exCount"><option>10</option><option selected>20</option><option>30</option><option>50</option></select>' +
      '<b>时间：</b><select id="exMin"><option value="15">15 分钟</option><option value="30" selected>30 分钟</option><option value="60">60 分钟</option><option value="120">120 分钟</option></select>' +
      '<button id="exFull" class="navbtn" style="width:auto;margin:0;background:#c0392b;border-color:#c0392b">📄 802 整套模拟</button>' +
      '<button id="exWeekly" class="navbtn" style="width:auto;margin:0">🗓 每周 20 题混合小测</button>' +
      '<button id="exStart" class="navbtn" style="width:auto;margin:0">开始测验</button></div>';
    var timer = null, remain = 0, current = [];
    function stopTimer() { if (timer) { clearInterval(timer); timer = null; } }
    function fmt(s) { var m = Math.floor(s / 60), x = s % 60; return (m < 10 ? "0" : "") + m + ":" + (x < 10 ? "0" : "") + x; }
    function shuffle(a) { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
    function start(plan) {
      var chs = Array.prototype.map.call(ctl.querySelectorAll(".ex-ch:checked"), function (x) { return x.value; });
      var tys = Array.prototype.map.call(ctl.querySelectorAll(".ex-ty:checked"), function (x) { return x.value; });
      if (!plan && (!chs.length || !tys.length)) { alert("请至少选择一个章节和一个题型。"); return; }
      var n = parseInt(document.getElementById("exCount").value, 10);
      var mins = parseInt(document.getElementById("exMin").value, 10);
      var cand = pool.filter(function (it) {
        return (plan || chs.indexOf(it.cid) >= 0) && (plan || tys.indexOf(it.kind) >= 0);
      });
      if (plan) {
        mins = plan.minutes || mins; current = [];
        Object.keys(plan.counts).forEach(function (k) {
          current = current.concat(shuffle(cand.filter(function (it) { return it.kind === k; })).slice(0, plan.counts[k]));
        });
      } else {
        shuffle(cand); current = cand.slice(0, n);
      }
      host.innerHTML = "";
      current.forEach(function (it, i) {
        var wrap = el("div", "ex-item");
        wrap.appendChild(el("div", "ex-num", "第 " + (i + 1) + " 题 · " + esc(names[it.cid] || it.cid)));
        var c;
        if (it.kind === "mcq") c = renderMCQ(it.cid, it.q, i + 1);
        else if (it.kind === "judge") c = renderJudge(it.cid, it.q, i + 1);
        else if (it.kind === "fill") c = renderFill(it.cid, it.q, i + 1);
        else c = renderSelf(it.cid, it.q, i + 1, it.kind);
        wrap.appendChild(c); host.appendChild(wrap);
      });
      remain = mins * 60;
      if (timerEl) { timerEl.style.display = "block"; timerEl.textContent = "⏱ 剩余 " + fmt(remain); }
      stopTimer();
      timer = setInterval(function () {
        remain--; if (timerEl) timerEl.textContent = "⏱ 剩余 " + fmt(remain);
        if (remain <= 0) { stopTimer(); submit(true); }
      }, 1000);
      var bar = el("div", "ex-bar"); var bs = el("button", "navbtn", "📋 交卷判分");
      bs.onclick = function () { stopTimer(); submit(false); }; bar.appendChild(bs); host.appendChild(bar);
    }
    function isCorrect(it) {
      var cid = it.cid, q = it.q, r;
      if (it.kind === "mcq") { r = mcqStore(cid)[q.id]; return r && r.last === String(q.a); }
      if (it.kind === "judge") { r = judgeStore(cid)[q.id]; return r && r.last === String(q.a); }
      if (it.kind === "fill") { r = fillStore(cid)[q.id]; return r && fuzzyMatch(q.a, r.last); }
      r = selfStore(cid)[q.id]; return r && r.state === "ok";
    }
    function submit(auto) {
      stopTimer();
      if (timerEl) timerEl.textContent = "⏱ 已交卷";
      var ok = 0, weak = {};
      current.forEach(function (it) { if (isCorrect(it)) ok++; else if (it.q.kp) weak[it.q.kp] = 1; });
      var total = current.length || 1;
      var h = '<div class="statsbox"><h3 style="margin:0">📊 成绩</h3>' +
        "<p>得分（客观自动 + 主观自评）：<b>" + ok + " / " + current.length + "</b>（" + Math.round(ok * 100 / total) + "%）" + (auto ? " · 时间到自动交卷" : "") + "</p>" +
        (Object.keys(weak).length ? "<p>待加强知识点 " + Object.keys(weak).length + " 个，去「今日复习」巩固。</p>" : "<p>全部正确，很好！</p>") +
        '<p><a class="navbtn" style="display:inline-block;width:auto;text-decoration:none" href="review.html">🔁 去复习</a></p></div>';
      var res = el("div", "ex-result", h); host.appendChild(res);
      res.scrollIntoView({ behavior: "smooth" });
    }
    document.getElementById("exStart").onclick = function () { start(); };
    document.getElementById("exFull").onclick = function () {
      start({ minutes: 180, counts: { term: 5, fill: 10, mcq: 15, judge: 10, short: 3, calc: 2 } });
    };
    var exW = document.getElementById("exWeekly");
    if (exW) exW.onclick = function () { start({ minutes: 20, counts: { mcq: 8, judge: 4, fill: 4, short: 2, calc: 1, term: 1 } }); };
  }

  /* ================= review page (spaced repetition) ================= */
  function kpIndex() {
    var kp = {}, q = {}, titles = {};
    (window.MANIFEST || []).forEach(function (m) {
      var ch = window.CHAPTERS[m.id]; if (!ch) return;
      titles[m.id] = m.title;
      ch.modules.forEach(function (mod) {
        mod.slides.forEach(function (s) { kp[m.id + "_s" + mod.i + "_" + s.i] = { cid: m.id, slide: s }; });
      });
      ["mcq", "judge", "fill", "short", "calc", "term"].forEach(function (kind) {
        (ch[kind] || []).forEach(function (x) { q[x.id] = { cid: m.id, kind: kind, q: x }; });
      });
    });
    return { kp: kp, q: q, titles: titles };
  }
  function kindName(k) { return { mcq: "选择题", judge: "判断题", fill: "填空题", short: "简答题", calc: "论述/推导", term: "名词解释" }[k] || k; }
  function answerHtml(info) {
    var q = info.q, k = info.kind, a = "";
    if (k === "mcq") {
      a = String(q.a);
      for (var i = 0; i < (q.o || []).length; i++) { if (String(q.o[i]).trim().charAt(0) === String(q.a).trim()) { a = q.o[i]; break; } }
    } else if (k === "term") a = q.def || "";
    else a = q.a != null ? q.a : "";
    var h = "<div>答案：<b>" + esc(a) + "</b></div>";
    if (q.e) h += '<div class="rev-exp">' + esc(q.e) + "</div>";
    if (q.kps) h += '<div class="rev-kps">踩分点：' + esc(q.kps) + "</div>";
    return h;
  }
  function renderReview() {
    var host = document.getElementById("reviewhost"), dueEl = document.getElementById("duecount");
    if (!host) return;
    var idx = kpIndex();
    var cmap = cardMap();
    function cardCard(id, c) {
      var box = el("div", "rev-card");
      box.innerHTML = '<div class="rev-meta">' + esc(idx.titles[c.ch] || c.ch || "") + " · " + esc(c.tag) + "</div>" +
        '<div class="rev-title">' + esc(c.front) + "</div>";
      var body = el("div", "rev-ans"); body.style.display = "none"; body.innerHTML = c.back;
      var rv = el("button", "rev-reveal", "显示答案"); rv.setAttribute("data-open", "显示答案");
      rv.onclick = toggle(rv, body);
      box.appendChild(rv); box.appendChild(body); box.appendChild(rateRow(id));
      return box;
    }
    function toggle(btn, box) {
      return function () {
        var open = box.style.display !== "none";
        box.style.display = open ? "none" : "block";
        btn.textContent = open ? btn.getAttribute("data-open") : "收起";
      };
    }
    function rateRow(id) {
      var row = el("div", "rev-rate");
      row.appendChild(el("span", "rev-ratelbl", "记住程度："));
      [["不会", 0, "no"], ["模糊", 1, "mid"], ["会", 2, "ok"]].forEach(function (o) {
        var b = el("button", o[2], o[0]);
        b.onclick = function () { srsRate(id, o[1]); render(); };
        row.appendChild(b);
      });
      return row;
    }
    function kpCard(id, info) {
      var s = info.slide, c = el("div", "rev-card");
      c.innerHTML = '<div class="rev-meta">' + esc(idx.titles[info.cid] || info.cid) + " · " + esc(s.sec || "") + "</div>" +
        '<div class="rev-title">' + esc(s.title) + "</div>" +
        '<div class="rev-hint">先在心里回忆这一页讲了什么，再展开核对。</div>';
      var body = el("div", "rev-body"); body.style.display = "none";
      body.innerHTML = '<div class="notes">' + esc(s.notes) + "</div>" +
        (s.points && s.points.length ? '<div class="points"><div class="pt-h">📌 本页要点</div><ul>' + s.points.map(function (p) { return "<li>" + esc(p) + "</li>"; }).join("") + "</ul></div>" : "") +
        (s.fig ? '<div class="fignote"><div class="fn-h">🔍 图注解读</div><p>' + esc(s.fig).replace(/\n/g, "<br>") + "</p></div>" : "");
      var rv = el("button", "rev-reveal", "展开讲解"); rv.setAttribute("data-open", "展开讲解");
      rv.onclick = toggle(rv, body);
      c.appendChild(rv); c.appendChild(body); c.appendChild(rateRow(id));
      return c;
    }
    function qCard(id, info) {
      var q = info.q, c = el("div", "rev-card");
      c.innerHTML = '<div class="rev-meta">' + esc(idx.titles[info.cid] || info.cid) + " · " + esc(kindName(info.kind)) + "</div>" +
        '<div class="rev-title">' + esc(q.q || q.term || "") + "</div>";
      if (info.kind === "mcq" && q.o) {
        var opts = el("div", "rev-opts");
        q.o.forEach(function (o, i) {
          var b = el("button", "rev-opt", esc(o));
          b.onclick = function () {
            var cl = function (s) { return String(s).trim().charAt(0); };
            Array.prototype.forEach.call(opts.children, function (x) { if (cl(x.textContent) === String(q.a).trim()) x.classList.add("right"); });
            if (cl(o) !== String(q.a).trim()) b.classList.add("wrong");
            ans.style.display = "block";
          };
          opts.appendChild(b);
        });
        c.appendChild(opts);
      }
      var ans = el("div", "rev-ans"); ans.style.display = "none"; ans.innerHTML = answerHtml(info);
      var rv = el("button", "rev-reveal", "显示答案"); rv.setAttribute("data-open", "显示答案");
      rv.onclick = toggle(rv, ans);
      c.appendChild(rv); c.appendChild(ans); c.appendChild(rateRow(id));
      return c;
    }
    function render() {
      var due = srsDue().filter(function (id) { return idx.kp[id] || idx.q[id] || cmap[id]; });
      var conf = Object.keys(confusedAll()).filter(function (kp) { return idx.kp[kp]; });
      var confSet = {}; conf.forEach(function (k) { confSet[k] = 1; });
      due = conf.concat(due.filter(function (id) { return !confSet[id]; }));
      if (dueEl) dueEl.textContent = due.length;
      host.innerHTML = "";
      if (!due.length) {
        host.innerHTML = '<p class="empty">今天没有待复习的内容。去各章学习，标记已读、做题或翻卡片后会自动安排复习。</p>';
        return;
      }
      due.forEach(function (id) {
        host.appendChild(idx.kp[id] ? kpCard(id, idx.kp[id]) : idx.q[id] ? qCard(id, idx.q[id]) : cardCard(id, cmap[id]));
      });
    }
    render();
  }

  function dailyReportData() {
    var day = dayLog()[todayStr()] || { chapters: {} };
    var rows = [], totals = { read: 0, page: 0, pageOk: 0, test: 0, testOk: 0 };
    (window.MANIFEST || []).forEach(function (m) {
      var cd = day.chapters && day.chapters[m.id]; if (!cd || !cd.modules) return;
      var ch = window.CHAPTERS[m.id];
      Object.keys(cd.modules).sort(function (a, b) { return (+a) - (+b); }).forEach(function (mi) {
        var r = cd.modules[mi];
        if (!r || (!r.read && !r.page && !r.test)) return;
        var mod = ch && ch.modules && ch.modules[+mi];
        var row = {
          cid: m.id, chapter: (ch && ch.title) || (m.title || m.id),
          module: (mod && mod.name) || ("模块" + (+mi + 1)),
          read: r.read || 0, page: r.page || 0, pageOk: r.pageOk || 0,
          test: r.test || 0, testOk: r.testOk || 0, items: r.items || []
        };
        rows.push(row);
        totals.read += row.read; totals.page += row.page; totals.pageOk += row.pageOk;
        totals.test += row.test; totals.testOk += row.testOk;
      });
    });
    return { date: todayStr(), rows: rows, totals: totals };
  }
  function dailyReportText() {
    var d = dailyReportData();
    var lines = ["分子生物学今日学习统计（本地记录保留最近14天）", "日期：" + d.date, ""];
    lines.push("今日合计：阅读 " + d.totals.read + " 页；本页自测 " + d.totals.page + " 题（对 " + d.totals.pageOk + "）；章末测试 " + d.totals.test + " 题（对 " + d.totals.testOk + "）。");
    lines.push("");
    if (!d.rows.length) {
      lines.push("今日暂无阅读/做题记录。");
      return lines.join("\n");
    }
    var last = "";
    d.rows.forEach(function (r) {
      if (r.chapter !== last) { lines.push("【" + r.chapter + "】"); last = r.chapter; }
      var bits = [];
      if (r.read) bits.push("阅读 " + r.read + " 页");
      if (r.page) bits.push("本页自测 " + r.page + " 题（对 " + r.pageOk + "）");
      if (r.test) bits.push("章末测试 " + r.test + " 题（对 " + r.testOk + "，" + Math.round(r.testOk * 100 / r.test) + "%）");
      lines.push("- " + r.module + "：" + bits.join("；"));
    });
    return lines.join("\n");
  }
  function downloadDailyReport() {
    var text = dailyReportText();
    var blob = new Blob([text], { type: "text/plain;charset=utf-8" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "分子生物学今日学习统计-" + todayStr() + ".txt";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }
  function sendDailyReport() {
    var text = dailyReportText();
    try { downloadDailyReport(); } catch (e) { }
    try { if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text); } catch (e) { }
    var subject = "分子生物学今日学习统计 " + todayStr();
    var body = text.replace(/\n/g, "\r\n");
    var url = "mailto:" + REPORT_MAIL + "?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(body);
    window.location.href = url;
  }
  function copyDailyReport() {
    var text = dailyReportText();
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { alert("今日统计已复制。"); }, function () { });
    } else {
      var ta = document.createElement("textarea"); ta.value = text; document.body.appendChild(ta); ta.select(); document.execCommand("copy"); ta.remove(); alert("今日统计已复制。");
    }
  }
  function dailyReportJSON() {
    var d = dailyReportData();
    return { date: d.date, totals: d.totals, modules: d.rows, generatedAt: new Date().toISOString() };
  }
  function downloadDailyJSON() {
    var data = dailyReportJSON();
    var blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json;charset=utf-8" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "分子生物学今日做题记录-" + todayStr() + ".json";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
    return a.download;
  }
  function buildDailyChartFile() {
    return new Promise(function (resolve) {
      try {
        var d = dailyReportData();
        var rows = d.rows || [];
        var W = 1240, rowH = 34, topH = 150, bottomH = 50;
        var H = Math.max(520, topH + Math.min(rows.length, 26) * rowH + bottomH + (rows.length > 26 ? 24 : 0));
        var cv = document.createElement("canvas"); cv.width = W; cv.height = H;
        var ctx = cv.getContext("2d");
        ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, W, H);
        ctx.fillStyle = "#1f5c8b"; ctx.font = "bold 36px sans-serif";
        ctx.fillText("分子生物学今日学习统计", 42, 56);
        ctx.fillStyle = "#334"; ctx.font = "20px sans-serif";
        ctx.fillText("日期：" + d.date, 44, 92);
        ctx.fillText("今日合计：阅读 " + d.totals.read + " 页；本页自测 " + d.totals.page + " 题（对 " + d.totals.pageOk + "）；章末测试 " + d.totals.test + " 题（对 " + d.totals.testOk + "）", 44, 124);
        if (!rows.length) {
          ctx.fillStyle = "#666"; ctx.font = "22px sans-serif";
          ctx.fillText("今日暂无阅读/做题记录（以下为 0 统计）。", 44, 190);
          cv.toBlob(function (blob) { resolve(blob ? new File([blob], "分子生物学今日做题图表-" + todayStr() + ".png", { type: "image/png" }) : null); }, "image/png");
          return;
        }
        var y = topH;
        ctx.font = "16px sans-serif"; ctx.fillStyle = "#888";
        ctx.fillText("章节 / 模块", 42, y - 8); ctx.fillText("阅读", 700, y - 8); ctx.fillText("本页自测", 790, y - 8); ctx.fillText("章末测试", 910, y - 8); ctx.fillText("正确率", 1050, y - 8);
        rows.slice(0, 26).forEach(function (r, i) {
          if (i % 2 === 0) { ctx.fillStyle = "#f6f9fc"; ctx.fillRect(36, y, W - 72, rowH - 2); }
          var label = "[" + r.cid + "] " + r.module;
          if (label.length > 34) label = label.slice(0, 33) + "…";
          ctx.fillStyle = "#233"; ctx.font = "15px sans-serif"; ctx.fillText(label, 42, y + 22);
          ctx.fillStyle = "#334"; ctx.font = "15px sans-serif";
          ctx.fillText(String(r.read || 0), 706, y + 22);
          ctx.fillText((r.page || 0) + " (" + (r.pageOk || 0) + ")", 790, y + 22);
          ctx.fillText((r.test || 0) + " (" + (r.testOk || 0) + ")", 910, y + 22);
          var den = r.test || r.page || 0, num = r.test ? r.testOk : r.pageOk;
          var pct = den ? Math.round(num * 100 / den) : 0;
          ctx.fillStyle = "#e5edf5"; ctx.fillRect(1020, y + 9, 150, 13);
          ctx.fillStyle = pct >= 80 ? "#2e8b57" : pct >= 60 ? "#d99a1a" : "#c0392b";
          ctx.fillRect(1020, y + 9, Math.round(150 * pct / 100), 13);
          ctx.fillStyle = "#233"; ctx.font = "14px sans-serif"; ctx.fillText(pct + "%", 1178, y + 22);
          y += rowH;
        });
        if (rows.length > 26) { ctx.fillStyle = "#888"; ctx.font = "14px sans-serif"; ctx.fillText("其余模块略，完整明细见 JSON 文件。", 42, H - 22); }
        cv.toBlob(function (blob) { resolve(blob ? new File([blob], "分子生物学今日做题图表-" + todayStr() + ".png", { type: "image/png" }) : null); }, "image/png");
      } catch (e) { resolve(null); }
    });
  }
  function downloadFileObject(file) {
    if (!file) return;
    var a = document.createElement("a"); a.href = URL.createObjectURL(file); a.download = file.name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }
  function downloadDailyChartPNG() { buildDailyChartFile().then(function (f) { if (f) downloadFileObject(f); }); }
  function b64utf8(str) { return btoa(unescape(encodeURIComponent(String(str)))); }
  function wrap76(b64) { return String(b64).replace(/(.{76})/g, "$1\r\n"); }
  function fileToB64(file) {
    return new Promise(function (resolve) {
      if (!file) { resolve(""); return; }
      var fr = new FileReader();
      fr.onload = function () { var s = String(fr.result || ""); resolve(s.indexOf(",") >= 0 ? s.split(",")[1] : s); };
      fr.onerror = function () { resolve(""); };
      fr.readAsDataURL(file);
    });
  }
  function buildDailyEML() {
    return buildDailyChartFile().then(function (chartFile) {
      var data = dailyReportJSON();
      var jsonText = JSON.stringify(data, null, 2);
      var jsonFile = new File([jsonText], "molecular-biology-records-" + todayStr() + ".json", { type: "application/json" });
      var text = dailyReportText();
      var html = '<!doctype html><html><body style="font-family:sans-serif;line-height:1.5">' +
        '<h2>分子生物学今日做题统计（本地记录保留最近14天）</h2><pre style="white-space:pre-wrap">' + esc(text) + '</pre>' +
        '<p>图表 PNG 与 JSON 做题记录见附件。</p></body></html>';
      return Promise.all([fileToB64(jsonFile), fileToB64(chartFile)]).then(function (arr) {
        var jsonB64 = arr[0], chartB64 = arr[1];
        var b1 = "----=_Mix_" + Date.now(), b2 = "----=_Alt_" + Date.now();
        var subject = "分子生物学今日做题统计（图表+JSON） " + todayStr();
        var L = [];
        L.push("To: " + REPORT_MAIL.replace(/,/g, ", "));
        L.push("Subject: =?UTF-8?B?" + b64utf8(subject) + "?=");
        L.push("MIME-Version: 1.0");
        L.push("X-Unsent: 1");
        L.push('Content-Type: multipart/mixed; boundary="' + b1 + '"');
        L.push("");
        L.push("--" + b1);
        L.push('Content-Type: multipart/alternative; boundary="' + b2 + '"');
        L.push("");
        L.push("--" + b2);
        L.push("Content-Type: text/plain; charset=UTF-8");
        L.push("Content-Transfer-Encoding: base64");
        L.push("");
        L.push(wrap76(b64utf8(text)));
        L.push("--" + b2);
        L.push("Content-Type: text/html; charset=UTF-8");
        L.push("Content-Transfer-Encoding: base64");
        L.push("");
        L.push(wrap76(b64utf8(html)));
        L.push("--" + b2 + "--");
        L.push("--" + b1);
        L.push('Content-Type: image/png; name="molecular-biology-chart-' + todayStr() + '.png"');
        L.push("Content-Transfer-Encoding: base64");
        L.push('Content-Disposition: attachment; filename="molecular-biology-chart-' + todayStr() + '.png"');
        L.push("");
        L.push(wrap76(chartB64));
        L.push("--" + b1);
        L.push('Content-Type: application/json; name="molecular-biology-records-' + todayStr() + '.json"');
        L.push("Content-Transfer-Encoding: base64");
        L.push('Content-Disposition: attachment; filename="molecular-biology-records-' + todayStr() + '.json"');
        L.push("");
        L.push(wrap76(jsonB64));
        L.push("--" + b1 + "--");
        var eml = L.join("\r\n") + "\r\n";
        var file = new File([eml], "分子生物学今日做题统计-" + todayStr() + ".eml", { type: "message/rfc822" });
        downloadFileObject(file);
        alert("已生成邮件草稿 .eml：已添加 X-Unsent 草稿标记；若 Outlook/Thunderbird 仍以只读方式打开，请选择“编辑为新邮件/Edit as New Message”后再发送。");
      });
    });
  }
  function sendDailyJSON() {
    var jsonText = JSON.stringify(dailyReportJSON(), null, 2);
    var fileName = "分子生物学今日做题记录-" + todayStr() + ".json";
    var jsonFile = new File([jsonText], fileName, { type: "application/json" });
    buildDailyChartFile().then(function (chartFile) {
      var files = [jsonFile]; if (chartFile) files.push(chartFile);
      try {
        if (navigator.canShare && navigator.canShare({ files: files })) {
          navigator.share({ files: files, title: "分子生物学今日做题记录（JSON+图表）", text: "今日模块统计 JSON + 图表报告" }).then(function () { }, function () { });
          return;
        }
      } catch (e) { }
      try { downloadFileObject(jsonFile); } catch (e) { }
      if (chartFile) try { downloadFileObject(chartFile); } catch (e) { }
      try { if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(jsonText); } catch (e) { }
      var subject = "分子生物学今日做题记录（JSON+图表） " + todayStr();
      var body = "已自动下载附件文件：\r\n- " + fileName + "\r\n" + (chartFile ? "- " + chartFile.name + "\r\n" : "") + "\r\n请把下载的文件作为附件添加到邮件。\r\n\r\n摘要：\r\n" + dailyReportText().replace(/\n/g, "\r\n");
      var url = "mailto:" + REPORT_MAIL + "?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(body);
      window.location.href = url;
    });
  }
  function renderDashboard() {
    var host = document.getElementById("dashbody"); if (!host) return;
    var due = srsDue().length, task = taskState(), streak = streakCount();
    var confN = Object.keys(confusedAll()).length;
    var fcDue = buildCards().filter(function (c) { var s = srsGet(c.id); return s && s.due <= Date.now(); }).length;
    var total = 0, mastered = 0;
    (window.MANIFEST || []).forEach(function (m) {
      var ch = window.CHAPTERS[m.id]; if (!ch) return;
      ch.modules.forEach(function (mod) {
        mod.slides.forEach(function (s) {
          total++;
          if (kpMastery(m.id + "_s" + mod.i + "_" + s.i) >= 0.6) mastered++;
        });
      });
    });
    host.innerHTML = '<div class="dash">' +
      '<div class="dcell"><a href="review.html"><b>' + due + '</b><span>待复习</span></a></div>' +
      '<div class="dcell"><a href="flashcards.html?due=1"><b>' + fcDue + '</b><span>闪卡到期</span></a></div>' +
      '<div class="dcell"><a href="flashcards.html"><b>' + streak + '</b><span>连续打卡（天）</span></a></div>' +
      '<div class="dcell"><b>' + (task.read || 0) + '</b><span>今日已读</span></div>' +
      '<div class="dcell"><b>' + (task.practice || 0) + '</b><span>今日练习</span></div>' +
      '<div class="dcell"><a href="review.html"><b>' + confN + '</b><span>待问/不懂</span></a></div>' +
      '<div class="dcell"><b>' + mastered + "/" + total + '</b><span>已掌握知识点</span></div>' +
      '</div>';
    var rep = el("div", "statsbox");
    rep.style.marginTop = "12px";
    rep.innerHTML = '<h3 style="margin:0 0 6px">📧 今日模块统计</h3>' +
      '<p class="hint">按今天各章节模块的阅读、本页自测、章末测试统计；点击发送会用本机邮件客户端发到老师邮箱。也可以点“生成邮件草稿(.eml)”，下载后打开（若客户端只读，选择“编辑为新邮件”），收件人/正文/图表/JSON附件已写好，再点发送；GitHub Actions 则可在 reports/ 收到 JSON 后自动生成图表并发到两个邮箱。</p>' +
      '<pre style="white-space:pre-wrap;line-height:1.55;margin:6px 0">' + esc(dailyReportText()) + '</pre>' +
      '<button class="navbtn" style="width:auto;margin:0 8px 0 0" id="dailyEml">📨 生成邮件草稿(.eml)</button>' +
      '<button class="navbtn" style="width:auto;margin:0 8px 0 0" id="dailyJsonMail">📤 发送JSON+图表</button>' +
      '<button class="navbtn" style="width:auto;margin:0 8px 0 0" id="dailyJsonFile">📥 下载JSON文件</button>' +
      '<button class="navbtn" style="width:auto;margin:0 8px 0 0" id="dailyChart">📊 下载图表PNG</button>' +
      '<button class="navbtn" style="width:auto;margin:0 8px 0 0" id="dailyMail">📧 发送文字统计</button>' +
      '<button class="navbtn" style="width:auto;margin:0 8px 0 0" id="dailyFile">📥 下载统计txt</button>' +
      '<button class="navbtn" style="width:auto;margin:0" id="dailyCopy">📋 复制统计</button>';
    host.appendChild(rep);
    var dm = document.getElementById("dailyMail"), df = document.getElementById("dailyFile"), dc = document.getElementById("dailyCopy"),
        djm = document.getElementById("dailyJsonMail"), djf = document.getElementById("dailyJsonFile"), dch = document.getElementById("dailyChart"),
        deml = document.getElementById("dailyEml");
    if (deml) deml.onclick = buildDailyEML;
    if (dm) dm.onclick = sendDailyReport;
    if (df) df.onclick = downloadDailyReport;
    if (dc) dc.onclick = copyDailyReport;
    if (djm) djm.onclick = sendDailyJSON;
    if (djf) djf.onclick = downloadDailyJSON;
    if (dch) dch.onclick = downloadDailyChartPNG;
  }

  /* ---------- 学习计划 / 提醒 ---------- */
  function planGet() { return jget(PREFIX + "plan", { exam: "2027-12-20", read: 3, cards: 30, qs: 10 }); }
  function renderPlan() {
    var host = document.getElementById("planbody"); if (!host) return;
    var p = planGet(), task = taskState();
    var days = Math.max(0, Math.ceil((new Date(p.exam + "T00:00:00") - new Date()) / 86400000));
    host.innerHTML =
      '<div class="planrow">考试日期 <input type="date" id="planExam" value="' + p.exam + '"> ' +
      '<span class="hint">距考试 <b>' + days + '</b> 天</span></div>' +
      '<div class="planrow">每日目标：读 <input type="number" id="planRead" min="0" value="' + p.read + '" class="pnum"> 页 · ' +
      '卡片 <input type="number" id="planCards" min="0" value="' + p.cards + '" class="pnum"> 张 · ' +
      '题 <input type="number" id="planQs" min="0" value="' + p.qs + '" class="pnum"> 道</div>' +
      '<div class="planrow hint">今日进度：已读 <b>' + (task.read || 0) + "/" + p.read + '</b> · 练习 <b>' + (task.practice || 0) + "</b> · 复习 <b>" + (task.review || 0) + "</b></div>" +
      '<div class="planrow"><button class="navbtn" style="width:auto;margin:0" id="planRemind">🔔 每日提醒</button> <span id="planRemindMsg" class="hint"></span></div>';
    function save() {
      var q = planGet();
      q.exam = document.getElementById("planExam").value || q.exam;
      q.read = +document.getElementById("planRead").value || 0;
      q.cards = +document.getElementById("planCards").value || 0;
      q.qs = +document.getElementById("planQs").value || 0;
      jset(PREFIX + "plan", q); renderPlan();
    }
    ["planExam", "planRead", "planCards", "planQs"].forEach(function (id) { document.getElementById(id).onchange = save; });
    document.getElementById("planRemind").onclick = setupReminder;
    var rm = jget(PREFIX + "remind", null);
    if (rm && rm.on) document.getElementById("planRemindMsg").textContent = "已开启：" + rm.time + "（页面打开时提醒）";
  }
  function setupReminder() {
    var msg = document.getElementById("planRemindMsg");
    if (!("Notification" in window)) { msg.textContent = "此浏览器不支持通知"; return; }
    Notification.requestPermission().then(function (perm) {
      if (perm === "granted") {
        var t = window.prompt("每天几点提醒？（24 小时制，如 20:00）", "20:00") || "20:00";
        jset(PREFIX + "remind", { on: true, time: t, last: "" });
        msg.textContent = "已开启：" + t + "（需保持页面打开）";
      } else { msg.textContent = "未授权通知"; }
    });
  }
  function maybeRemind() {
    var rm = jget(PREFIX + "remind", null);
    if (!rm || !rm.on || !("Notification" in window) || Notification.permission !== "granted") return;
    var now = new Date(), hm = ("0" + now.getHours()).slice(-2) + ":" + ("0" + now.getMinutes()).slice(-2), today = todayStr();
    if (hm >= rm.time && rm.last !== today) {
      rm.last = today; jset(PREFIX + "remind", rm);
      try { new Notification("分子生物学 · 今日复习", { body: "该复习啦：打开网站完成今日任务。" }); } catch (e) { }
    }
  }

  /* ================= 历年真题页 ================= */
  function renderZhenti() {
    var ctl = document.getElementById("ztctl"), host = document.getElementById("zthost"), cnt = document.getElementById("ztcount");
    if (!host) return;
    var Z = window.ZHENTI || {};
    var names = chNames();
    var covered = { ch01: 1, ch02: 1, ch03: 1, ch04: 1, ch05: 1, ch07: 1, ch08: 1, ch11: 1 };
    var cur = "all", q = "";
    ctl.innerHTML = '<div class="fc-chips" id="ztchips"></div><input id="ztsearch" class="ans" placeholder="搜索题干 / 答案…" style="margin-top:6px">' +
      '<button class="navbtn" style="width:auto;margin-top:8px" id="ztQuiz">🎯 真题自测（随机 20 题）</button>';
    var chips = document.getElementById("ztchips");
    function chip(label, val) {
      var b = el("button", "fc-chip" + (val === cur ? " on" : ""), label); b.dataset.v = val;
      b.onclick = function () { cur = val; syncChips(); render(); };
      chips.appendChild(b);
    }
    chip("全部（17章）", "all"); chip("只看已讲章节", "covered");
    Object.keys(Z).sort().forEach(function (cid) { chip(esc(names[cid] || cid), cid); });
    function syncChips() { Array.prototype.forEach.call(chips.children, function (b) { b.classList.toggle("on", b.dataset.v === cur); }); }
    var search = document.getElementById("ztsearch");
    search.oninput = function () { q = (search.value || "").trim().toLowerCase(); render(); };
    function render() {
      var html = "", total = 0;
      Object.keys(Z).sort().forEach(function (cid) {
        if (cur === "covered") { if (!covered[cid]) return; }
        else if (cur !== "all" && cid !== cur) return;
        var arr = Z[cid].filter(function (x) { return !q || (x.q + " " + x.a).toLowerCase().indexOf(q) >= 0; });
        if (!arr.length) return;
        html += "<h2>" + esc(names[cid] || cid) + "（" + arr.length + "）</h2>";
        arr.forEach(function (x, i) {
          total++;
          html += '<div class="zt"><div class="zt-q"><b>' + (i + 1) + ".</b> " + esc(x.q) + "</div>" +
            (x.src ? '<div class="zt-src">📌 ' + esc(x.src) + "</div>" : "") +
            (x.a ? '<details class="sol"><summary>答案</summary><div class="ansbox">' + esc(x.a) + "</div></details>" : "") +
            "</div>";
        });
      });
      host.innerHTML = html || '<p class="empty">没有匹配的真题。</p>';
      if (cnt) cnt.textContent = total;
    }
    function startQuiz() {
      var pool = [];
      Object.keys(Z).forEach(function (cid) {
        if (cur === "covered" && !covered[cid]) return;
        if (cur !== "all" && cur !== "covered" && cid !== cur) return;
        Z[cid].forEach(function (x) { if (x.q) pool.push({ cid: cid, x: x }); });
      });
      for (var i = pool.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = pool[i]; pool[i] = pool[j]; pool[j] = t; }
      pool = pool.slice(0, 20);
      var pos = 0, okN = 0;
      function draw() {
        if (!pool.length) { host.innerHTML = '<p class="empty">该范围没有真题。</p>'; return; }
        if (pos >= pool.length) {
          host.innerHTML = '<div class="statsbox"><h3 style="margin:0">🎯 真题自测完成</h3><p>共 ' + pool.length + " 题，自评掌握 <b>" + okN + "</b> 题。</p>" +
            '<button class="navbtn" style="width:auto" id="ztBack">返回真题列表</button></div>';
          document.getElementById("ztBack").onclick = function () { render(); };
          return;
        }
        var it = pool[pos];
        host.innerHTML = '<div class="fc-progress">第 ' + (pos + 1) + " / " + pool.length + " 题 · " + esc(names[it.cid] || it.cid) + "</div>" +
          '<div class="zt"><div class="zt-q">' + esc(it.x.q) + "</div>" +
          (it.x.src ? '<div class="zt-src">📌 ' + esc(it.x.src) + "</div>" : "") +
          '<div class="zt-a" style="display:none;margin-top:6px"><b>答案：</b>' + esc(it.x.a || "（原书未给出，见教材）") + "</div>" +
          '<div style="margin-top:8px"><button class="fc-check" id="ztReveal">显示答案</button></div>' +
          '<div class="fc-rate" style="display:none;margin-top:8px"><button class="no">不会</button><button class="mid">模糊</button><button class="ok">会</button></div></div>';
        document.getElementById("ztReveal").onclick = function () {
          host.querySelector(".zt-a").style.display = "block";
          host.querySelector(".fc-rate").style.display = "flex";
          this.style.display = "none";
        };
        var rate = host.querySelector(".fc-rate");
        [["不会", 0], ["模糊", 1], ["会", 2]].forEach(function (o, i) {
          rate.children[i].onclick = function () { if (o[1] >= 2) okN++; pos++; draw(); };
        });
      }
      draw();
    }
    document.getElementById("ztQuiz").onclick = startQuiz;
    render();
  }

  /* ================= textbook cross-reference page ================= */
  function renderTextbook() {
    var host = document.getElementById("tbhost"); if (!host) return;
    var T = window.TEXTBOOK; if (!T) { host.innerHTML = '<p class="empty">数据未加载。</p>'; return; }
    var mappedNames = (T.chapters || []).map(function (ch) { return ch.title; }).join("、");
    var html = '<p class="hint">' + esc(T.source) + " ｜ " + esc(T.note) + "</p>" +
      '<p class="hint">📌 本站目前对应教材：<b>' + esc(mappedNames) + '</b>。教师课件将部分章节拆成多次讲授，本表按“本站模块”逐项对应。</p>';
    if (T.teacherMap && T.teacherMap.length) {
      html += '<h3 style="margin:18px 0 6px">📌 老师PPT → 教材章节（严格对应）</h3>' +
        '<p class="hint">一行只对应一个老师PPT章节；一个PPT跨教材两章时拆成两行，不做模糊合并。具体模块覆盖以下面的“模块级对照表”为准。</p>' +
        '<table class="tbl"><thead><tr><th>老师PPT（授课章节）</th><th>对应教材章节（第5版）</th><th>本站</th><th>覆盖</th></tr></thead><tbody>';
      T.teacherMap.forEach(function (x) {
        var site = x.site && x.site !== '—' ? ('<a href="' + x.site.split(' / ')[0] + '.html">' + esc(x.site) + '</a>') : '—';
        html += '<tr><td>' + esc(x.teacher) + '</td><td>' + esc(x.tb) + '</td><td>' + site + '</td><td>' + esc(x.status) + '</td></tr>';
      });
      html += '</tbody></table>';
    }
    (T.chapters || []).forEach(function (ch) {
      var meta = (ch.bookNotes ? ('教材精讲 ' + ch.bookNotes + '/' + (ch.moduleCount || 0) + ' 模块') : '') + (ch.moduleQs ? (' ｜ 教材题模块 ' + ch.moduleQs + ' 个') : '');
      html += '<div class="tb-chapter"><h3>' + esc(ch.title) + "</h3>" +
        (meta ? '<p class="hint">' + esc(meta) + '</p>' : '') +
        '<table class="tbl"><thead><tr><th>教材章节（第5版）</th><th>本站模块</th><th>页号</th><th>覆盖</th><th></th></tr></thead><tbody>';
      (ch.maps || []).forEach(function (m) {
        var anchor = "s_" + ch.web + "_s" + m.mod + "_0";
        var cov = m.cover === "全" ? "全" : "部分";
        html += "<tr><td>" + esc(m.tb) + "</td><td>" + esc(m.modName || ("模块" + m.mod)) + "</td><td>" + esc(m.pages) + "</td><td>" + esc(cov) + "</td>" +
          '<td><a href="' + ch.web + '.html#' + anchor + '">去学习 →</a></td></tr>';
      });
      html += "</tbody></table>";
      if (ch.gaps && ch.gaps.length) {
        html += '<div class="tb-gaps">⚠️ 教材未讲（需自己看书补）：<ul>' +
          ch.gaps.map(function (g) { return "<li>" + esc(g) + "</li>"; }).join("") + "</ul></div>";
      }
      html += "</div>";
    });
    host.innerHTML = html;
  }

  /* ================= glossary page ================= */
  function renderGlossary() {
    var data = window.GLOSSARY || [];
    var host = document.getElementById("glist");
    var chips = document.getElementById("gchips");
    var search = document.getElementById("gsearch");
    var cnt = document.getElementById("gcount");
    if (!host) return;
    if (cnt) cnt.textContent = data.length;
    var names = chNames();
    var cur = "all";
    var chs = {}; data.forEach(function (g) { if (g.ch) chs[g.ch] = 1; });
    var bAll = el("button", "on", "全部"); bAll.dataset.ch = "all";
    bAll.onclick = function () { cur = "all"; syncChips(); render(); }; chips.appendChild(bAll);
    Object.keys(chs).sort().forEach(function (c) {
      var b = el("button", "", names[c] || c); b.dataset.ch = c;
      b.onclick = function () { cur = c; syncChips(); render(); }; chips.appendChild(b);
    });
    function syncChips() { Array.prototype.forEach.call(chips.children, function (b) { b.classList.toggle("on", (b.dataset.ch || "all") === cur); }); }
    function render() {
      var q = (search && search.value || "").trim().toLowerCase();
      var html = "";
      data.filter(function (g) {
        return (cur === "all" || g.ch === cur) && (!q || (g.t + " " + (g.en || "") + " " + g.d).toLowerCase().indexOf(q) >= 0);
      }).forEach(function (g) {
        html += '<div class="gitem"><div class="gt">' + esc(g.t) +
          (g.en ? ' <span class="gen">' + esc(g.en) + "</span>" : "") +
          '<span class="gch">' + esc(names[g.ch] || g.ch || "") + "</span></div>" +
          '<div class="gd">' + esc(g.d) + "</div></div>";
      });
      host.innerHTML = html || '<p class="empty">没有匹配的术语。</p>';
    }
    if (search) search.oninput = render;
    render();
  }

  /* ================= index page ================= */
  function renderIndex() {
    var list = document.getElementById("list");
    var M = window.MANIFEST || [];
    M.forEach(function (m) {
      var c = el("div", "card");
      var s = chapterStats(m.id, window.CHAPTERS[m.id] || { modules: [] });
      c.innerHTML =
        '<div class="row"><h2>' + esc(m.title) + '</h2><span class="badge">' + m.n_slides + " 页 · " + m.n_q + " 题</span></div>" +
        '<p class="topics">' + esc(m.sub2) + "</p>" +
        '<div class="prog"><i style="width:' + (s.slides ? Math.round(s.seen * 100 / s.slides) : 0) + '%"></i></div>' +
        '<p class="topics">概念已读 ' + s.seen + "/" + s.slides + " ｜ 正确率 " + (s.rate == null ? "—" : s.rate + "%") + " ｜ 错题 " + s.wrong + " 题</p>";
      var a = el("a", "go", "开始学习 →"); a.href = m.id + ".html"; c.appendChild(a);
      list.appendChild(c);
    });
    renderOverview();
    renderDashboard();
    renderPlan();
    renderPptTestsSection(document.getElementById("pptTests"));
    var bAll = document.getElementById("backupAll"), rAll = document.getElementById("restoreAll"), fAll = document.getElementById("fileAll");
    if (bAll) bAll.onclick = backupAll;
    var bExp = document.getElementById("exportAll");
    if (bExp) bExp.onclick = exportAllPDF;
    if (rAll && fAll) { rAll.onclick = function () { fAll.click(); }; fAll.onchange = function () { if (fAll.files[0]) restoreAll(fAll.files[0]); }; }
  }

  function renderOverview() {
    var host = document.getElementById("overview"); if (!host) return;
    var M = window.MANIFEST || [];
    var rows = "", tW = 0, tOK = 0, tMiss = 0, any = false;
    M.forEach(function (m) {
      var ch = window.CHAPTERS[m.id];
      var s = chapterStats(m.id, ch || { modules: [] });
      if (s.seen || s.ok || s.miss || s.wrong) any = true;
      tW += s.wrong; tOK += s.ok; tMiss += s.miss;
      rows += "<tr><td>" + esc(m.title) + "</td><td>" + s.seen + "/" + s.slides + "</td><td>" +
        (s.rate == null ? "—" : s.rate + "%") + "</td><td>" + s.wrong + "</td></tr>";
    });
    if (!any) { host.innerHTML = '<p class="empty">本设备还没有学习记录。打开任意一章开始学习，记录只存在这台设备。</p>'; return; }
    host.innerHTML = '<table class="tbl"><thead><tr><th>章节</th><th>概念已读</th><th>正确率</th><th>错题</th></tr></thead><tbody>' +
      rows + '<tr style="font-weight:700"><td>合计</td><td>—</td><td>' + ((tOK + tMiss) ? Math.round(tOK * 100 / (tOK + tMiss)) + "%" : "—") + "</td><td>" + tW + "</td></tr></tbody></table>";
  }

  function backupAll() {
    var out = {};
    (window.MANIFEST || []).forEach(function (m) {
      ["mcq", "judge", "fill", "self", "ck", "seen", "text", "wrong", "hw", "last"].forEach(function (k) {
        var v = jget(skey(m.id, k), null); if (v != null) out[skey(m.id, k)] = v;
      });
    });
    var blob = new Blob([JSON.stringify({ v: 1, all: true, data: out }, null, 1)], { type: "application/json" });
    var a = el("a"); a.href = URL.createObjectURL(blob); a.download = "molbio-backup-all.json"; a.click();
  }
  function restoreAll(file) {
    var r = new FileReader();
    r.onload = function () {
      try { var obj = JSON.parse(r.result); var d = obj.data || obj;
        Object.keys(d).forEach(function (k) { if (k.indexOf(PREFIX) === 0) jset(k, d[k]); });
        alert("恢复成功，页面将刷新。"); location.reload();
      } catch (e) { alert("文件解析失败：" + e.message); }
    };
    r.readAsText(file);
  }

  /* ================= global wrong page ================= */
  function renderWrongPage() {
    var host = document.getElementById("wronghost");
    var M = window.MANIFEST || [], total = 0;
    M.forEach(function (m) {
      var ch = window.CHAPTERS[m.id]; if (!ch) return;
      var list = wrongList(m.id);
      if (!list.length) return;
      total += list.length;
      var sec = el("section");
      sec.appendChild(el("h2", "", esc(m.title) + "（" + list.length + "）"));
      var qmap = allQuestionMap(ch);
      list.slice().reverse().forEach(function (e) {
        sec.appendChild(wrongItem(m.id, e, qmap[e.id], function (item) { item.remove(); }));
      });
      host.appendChild(sec);
    });
    if (!total) host.innerHTML = '<p class="empty">还没有错题记录。去各章练习，答错的题会自动进入这里。</p>';
  }

  /* ---------- 动画自适应高度（消除内层滚动） ---------- */
  window.addEventListener("message", function (ev) {
    var d = ev.data;
    if (!d || !d.__animResize || typeof d.h !== "number") return;
    var frames = document.querySelectorAll("iframe.animframe");
    for (var i = 0; i < frames.length; i++) {
      if (frames[i].contentWindow === ev.source) {
        frames[i].style.height = Math.max(140, Math.ceil(d.h)) + "px";
        break;
      }
    }
  });

  /* ================= 老师PPT章节测试独立入口 ================= */
  function pptTestChapters() {
    return (window.MANIFEST || []).filter(function (m) { return /^ch\d+[a-z]?$/.test(m.id) && window.CHAPTERS && window.CHAPTERS[m.id]; });
  }
  function pptTestProgress(cid, ch) {
    enrichMolChapterTest(ch);
    var total = 0, done = 0, ok = 0;
    MOL_CTS_TYPES.forEach(function (t) {
      (ch[t[0]] || []).forEach(function (q) {
        var st = molChapterTestStatus(cid, q, t[0]);
        total++; if (st.done) { done++; if (st.ok) ok++; }
      });
    });
    return { total: total, done: done, ok: ok, rate: done ? Math.round(ok * 100 / done) : null };
  }
  function pptTestCard(m, compact) {
    var ch = window.CHAPTERS[m.id], pr = pptTestProgress(m.id, ch);
    var wrongN = wrongList(m.id).length;
    var a = el("a", compact ? "navbtn" : "go", compact ? "开始PPT测试 →" : "进入本章PPT测试 →");
    a.href = "ppt-tests.html?ch=" + m.id;
    if (compact) a.style.cssText = "width:auto;margin:4px 0 0;text-align:center;text-decoration:none;font-size:12.5px;padding:5px 10px";
    var c = el("div", compact ? "statsbox" : "card");
    if (compact) c.style.cssText = "padding:10px 12px;margin:0;display:flex;flex-direction:column;gap:4px";
    c.innerHTML = '<div class="row" style="display:flex;justify-content:space-between;gap:6px;align-items:baseline"><b style="font-size:14px">' + esc(m.title) + '</b><span class="pill">' + pr.total + ' 题</span></div>' +
      '<div class="topics" style="font-size:12px;color:var(--sub)">' + esc(m.sub2 || "") + '</div>' +
      '<div style="font-size:12px;color:var(--sub)">已做 ' + pr.done + '/' + pr.total + ' ｜ 正确率 ' + (pr.rate == null ? "—" : pr.rate + "%") + ' ｜ 掌握 ' + pr.ok + ' 题 ｜ 错题 ' + wrongN + ' 题</div>';
    c.appendChild(a);
    var wb = el("button", "navbtn", "📕 本章错题本（" + wrongN + "）");
    wb.style.cssText = "width:auto;margin:2px 0 0;text-align:center;font-size:12.5px;padding:5px 10px";
    wb.onclick = function () { openWrongDrawer(m.id, ch); };
    c.appendChild(wb);
    return c;
  }
  function renderPptTestsSection(host) {
    if (!host) return;
    host.innerHTML = "";
    pptTestChapters().forEach(function (m) { host.appendChild(pptTestCard(m, true)); });
  }
  function renderPPTTestPage() {
    var host = document.getElementById("pptHost"); if (!host) return;
    host.innerHTML = "";
    var cid = ""; try { cid = new URLSearchParams(location.search).get("ch") || ""; } catch (e) { }
    if (!cid || !window.CHAPTERS || !window.CHAPTERS[cid]) {
      host.innerHTML = '<div class="statsbox" style="margin-bottom:10px"><b>选择老师PPT对应章节，直接做本章章节测试</b><div class="hint" style="margin-top:4px">完整包含每章「本章章节测试（老师PPT重点 · 按题型分类）」的题目、答案解析、做题记录、知识点掌握度与错题本；记录与章节页同步。</div></div>';
      var grid = el("div", "cards"); grid.style.cssText = "display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:10px";
      pptTestChapters().forEach(function (m) { grid.appendChild(pptTestCard(m, true)); });
      host.appendChild(grid); return;
    }
    var m = null; (window.MANIFEST || []).forEach(function (x) { if (x.id === cid) m = x; });
    if (!m) m = { id: cid, title: cid, sub2: "" };
    var head = el("div", "statsbox"); head.style.cssText = "margin-bottom:10px";
    head.innerHTML = '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap"><div><b style="font-size:17px">📝 ' + esc(m.title) + ' · 老师PPT章节测试</b><div class="hint" style="margin-top:3px">' + esc(m.sub2 || "") + '｜做题记录、错题本与知识点掌握度与章节页同步</div></div><div class="navbtns" style="margin:0"><a class="navbtn" href="ppt-tests.html" style="width:auto;margin:0;text-decoration:none;display:inline-block">← 返回PPT章节列表</a></div></div>';
    host.appendChild(head);
    var ch = window.CHAPTERS[cid];
    var wcount = wrongList(cid).length;
    var wbar = el("div", "statsbox"); wbar.style.cssText = "margin-bottom:10px;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap";
    wbar.innerHTML = '<span><b>📕 本章错题本：</b>' + wcount + ' 题（与章节页同步，答错自动进入）</span>';
    var wbtn = el("button", "navbtn", "打开本章错题本"); wbtn.style.cssText = "width:auto;margin:0";
    wbtn.onclick = function () { openWrongDrawer(cid, ch); };
    wbar.appendChild(wbtn);
    host.appendChild(wbar);
    var subhost = el("div", "statsbox"); subhost.id = "pptSubmitBox"; subhost.style.cssText = "margin-bottom:10px";
    function loadSubs() { var a = jget(skey(cid, "pptSubmits"), []); return Array.isArray(a) ? a : []; }
    function drawSubs() {
      var arr = loadSubs();
      var html = '<h3 style="margin-top:0">✅ 章节测试提交记录</h3>';
      if (!arr.length) html += '<p class="hint" style="margin-bottom:0">还没有提交记录。做完题目后点“做完了，提交并查看记录”。</p>';
      else {
        html += '<div style="overflow:auto"><table class="tbl"><thead><tr><th>提交时间</th><th>已做/总题数</th><th>答对</th><th>正确率</th><th>错题</th></tr></thead><tbody>';
        arr.slice().reverse().slice(0, 10).forEach(function (r) {
          var dt = new Date(r.ts); function p(n) { return n < 10 ? "0" + n : "" + n; }
          html += '<tr><td>' + dt.getFullYear() + "-" + p(dt.getMonth() + 1) + "-" + p(dt.getDate()) + " " + p(dt.getHours()) + ":" + p(dt.getMinutes()) + '</td><td>' + r.done + "/" + r.total + '</td><td>' + r.ok + '</td><td>' + (r.rate == null ? "—" : r.rate + "%") + '</td><td>' + r.wrong + ' 题</td></tr>';
        });
        html += '</tbody></table></div>';
      }
      subhost.innerHTML = html;
    }
    function submitNow() {
      var pr = pptTestProgress(cid, ch);
      var arr = loadSubs();
      arr.push({ ts: Date.now(), chapter: m.title, done: pr.done, total: pr.total, ok: pr.ok, rate: pr.rate, wrong: wrongList(cid).length });
      if (arr.length > 30) arr = arr.slice(-30);
      jset(skey(cid, "pptSubmits"), arr);
      if (window.__refreshChapterTestStats) window.__refreshChapterTestStats();
      drawSubs();
      try { subhost.scrollIntoView({ behavior: "smooth", block: "start" }); } catch (e) { }
    }
    var sb = el("button", "navbtn", "✅ 做完了，提交并查看记录"); sb.style.cssText = "width:auto;margin:0";
    sb.onclick = submitNow; wbar.appendChild(sb);
    host.appendChild(subhost); drawSubs();
    var sec = renderChapterUnitTest(cid, ch);
    if (sec) {
      var d = sec.querySelector("details.test-wrap"); if (d) d.open = true;
      var title = sec.querySelector("h2"); if (title) title.textContent = "📝 " + m.title + " · 本章章节测试（老师PPT重点 · 按PPT页码顺序）";
      host.appendChild(sec);
    } else host.appendChild(el("p", "empty", "本章暂无章节测试。"));
    var bar = el("div", "navbtns");
    var back = el("a", "navbtn", "← 返回首页"); back.href = "index.html"; back.style.cssText = "width:auto;display:inline-block;text-decoration:none"; bar.appendChild(back);
    var full = el("a", "navbtn", "打开本章完整讲义 →"); full.href = cid + ".html"; full.style.cssText = "width:auto;display:inline-block;text-decoration:none"; bar.appendChild(full);
    var subBtn2 = el("button", "navbtn", "✅ 做完了，提交并查看记录"); subBtn2.style.cssText = "width:auto;display:inline-block"; subBtn2.onclick = submitNow; bar.appendChild(subBtn2);
    host.appendChild(bar);
  }

  /* ================= boot ================= */
  function bootPage() {
    if (window.__molBooted) return;
    window.__molBooted = true;
    if ("serviceWorker" in navigator) { try { navigator.serviceWorker.register("sw.js").catch(function () { }); } catch (e) { } }
    maybeRemind(); setInterval(maybeRemind, 60000);
    var page = document.body.dataset.page;
    if (page === "chapter") { renderChapter(document.body.dataset.ch); setTimeout(scrollToChapterHash, 80); setTimeout(scrollToChapterHash, 700); }
    else if (page === "index") renderIndex();
    else if (page === "ppt-tests") renderPPTTestPage();
    else if (page === "wrong") renderWrongPage();
    else if (page === "glossary") renderGlossary();
    else if (page === "review") renderReview();
    else if (page === "flashcards") renderFlashcards();
    else if (page === "exam") renderExam();
    else if (page === "textbook") renderTextbook();
    else if (page === "zhenti") renderZhenti();
  }
  function scrollToChapterHash() {
    if (!location.hash || location.hash.length < 2) return;
    var id = location.hash.slice(1); try { id = decodeURIComponent(id); } catch (e) { }
    var t = document.getElementById(id); if (!t) return;
    try { t.scrollIntoView({ behavior: "smooth", block: "start" }); } catch (e) { t.scrollIntoView(); }
  }
  window.addEventListener("hashchange", scrollToChapterHash);
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bootPage);
  else bootPage();
  window.CELL_BOOT = bootPage;

  window.CELL = {
    backupAll: backupAll, restoreAll: restoreAll, exportChapterPDF: exportChapterPDF,
    exportAllPDF: exportAllPDF, buildChapterDoc: buildChapterDoc,
    srsRate: srsRate, srsDue: srsDue, srsCount: srsCount, srsGet: srsGet,
    kpRecord: kpRecord, kpMastery: kpMastery, streakCount: streakCount, taskState: taskState
  };
})();

/* Mobile drawer navigation (Apple-style compact top bar) */
(function () {
  function initMobileNav() {
    var aside = document.getElementById("sidebar");
    if (!aside || document.querySelector(".mobile-navbtn")) return;
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "mobile-navbtn";
    btn.textContent = "目录";
    btn.setAttribute("aria-label", "打开目录");
    var mask = document.createElement("div");
    mask.className = "mobile-navmask";
    mask.setAttribute("aria-hidden", "true");
    document.body.appendChild(btn);
    document.body.appendChild(mask);
    function close() { document.body.classList.remove("nav-open"); }
    btn.addEventListener("click", function () {
      document.body.classList.toggle("nav-open");
    });
    mask.addEventListener("click", close);
    aside.addEventListener("click", function (e) {
      if (e.target && e.target.tagName === "A") close();
    });
    window.addEventListener("resize", function () {
      if (window.innerWidth > 760) close();
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initMobileNav);
  else initMobileNav();
})();
