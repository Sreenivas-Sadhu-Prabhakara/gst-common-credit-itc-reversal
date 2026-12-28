/* CGST Rules 42 and 43: common-credit reversal. Pure logic, no DOM, no network.
   Money is BigInt paise. Every division rounds half up to the paisa, once, where the rule divides. */
(function (root, factory) {
  var rules = typeof module === "object" && module.exports ? require("./rules.js") : root.ItcRules;
  var api = factory(rules);
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.ItcCalc = api;
})(this, function (RULES) {
  "use strict";

  var HEADS = ["igst", "cgst", "sgst"];
  var HEAD_NAME = { igst: "IGST", cgst: "CGST", sgst: "SGST / UTGST" };
  var FIELDS = ["t", "t1", "t2", "t3", "t4"];
  var MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  var DAY_MS = 86400000;

  // ---------- numbers ----------
  // A comma is accepted only as a well-formed thousands separator: Indian (1,00,000) or international (100,000).
  var GROUPED = /^(\d+|\d{1,3}(,\d{3})+|\d{1,2}(,\d{2})+,\d{3})(\.\d{1,2})?$/;
  function parseAmount(s) {
    var t = s == null ? "" : String(s).trim().replace(/^₹\s*/, "");
    if (t === "") return { blank: true };
    if (/^[-−]/.test(t)) return { err: "“" + s + "” is negative: type the amount without a minus sign" };
    if (!GROUPED.test(t)) {
      if (/^\d[\d,]*(\.\d+)?$/.test(t) && t.indexOf(",") >= 0)
        return { err: "“" + s + "” has a comma in the wrong place: write 1,00,000 or 100,000 (or no commas); paise go after a point" };
      if (/^\d+\.\d{3,}$/.test(t)) return { err: "“" + s + "” has more than two decimals: amounts are in rupees and paise" };
      return { err: "“" + s + "” is not an amount in rupees" };
    }
    var parts = t.replace(/,/g, "").split(".");
    if (parts[0].length > 15) return { err: "“" + s + "” is too large" };
    return { v: BigInt(parts[0]) * 100n + BigInt(((parts[1] || "") + "00").slice(0, 2)) };
  }

  // Interest rate "18" or "18.5" -> basis points.
  function parseRate(s) {
    var t = s == null ? "" : String(s).trim();
    if (!/^\d{1,2}(\.\d{1,2})?$/.test(t)) return null;
    var p = t.split(".");
    return BigInt(p[0]) * 100n + BigInt(((p[1] || "") + "00").slice(0, 2));
  }

  function divRound(n, d) { // n >= 0, d > 0: round half up
    return (2n * n + d) / (2n * d);
  }

  function groupIN(digits) {
    if (digits.length <= 3) return digits;
    return digits.slice(0, -3).replace(/\B(?=(\d{2})+$)/g, ",") + "," + digits.slice(-3);
  }
  function fmtPlain(p) { // "1,23,456.78", no symbol
    var neg = p < 0n, a = neg ? -p : p;
    return (neg ? "−" : "") + groupIN((a / 100n).toString()) + "." + (a % 100n).toString().padStart(2, "0");
  }
  function fmtMoney(p) { return p < 0n ? "−₹" + fmtPlain(-p) : "₹" + fmtPlain(p); }
  function fmtRatio(e, f) { // E/F as a percentage, 4 decimals, display only
    if (f === 0n) return "—";
    var x = divRound(e * 1000000n, f), s = x.toString().padStart(5, "0");
    return s.slice(0, -4) + "." + s.slice(-4) + "%";
  }

  // ---------- dates ----------
  function parseDate(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s == null ? "" : s).trim());
    if (!m) return null;
    var y = +m[1], mo = +m[2], d = +m[3], t = Date.UTC(y, mo - 1, d), b = new Date(t);
    if (b.getUTCFullYear() !== y || b.getUTCMonth() !== mo - 1 || b.getUTCDate() !== d) return null;
    return Math.round(t / DAY_MS);
  }
  function fmtDate(n) { var i = new Date(n * DAY_MS).toISOString(); return i.slice(8, 10) + "-" + i.slice(5, 7) + "-" + i.slice(0, 4); }
  function addMonths(n, k) { // calendar months, day clamped to month end
    var d = new Date(n * DAY_MS), y = d.getUTCFullYear(), m = d.getUTCMonth() + k;
    var ty = y + Math.floor(m / 12), tm = ((m % 12) + 12) % 12;
    var last = new Date(Date.UTC(ty, tm + 1, 0)).getUTCDate();
    return Math.round(Date.UTC(ty, tm, Math.min(d.getUTCDate(), last)) / DAY_MS);
  }
  function monthIdx(ym) { var p = ym.split("-"); return +p[0] * 12 + (+p[1] - 1); }
  function idxYm(i) { return Math.floor(i / 12) + "-" + String((i % 12) + 1).padStart(2, "0"); }
  function dayIdx(n) { var d = new Date(n * DAY_MS); return d.getUTCFullYear() * 12 + d.getUTCMonth(); }
  function monthLabel(ym) { var p = ym.split("-"); return MONTHS[+p[1] - 1] + " " + p[0]; }
  function fyMonths(startYear) { var out = [], i0 = startYear * 12 + 3; for (var i = 0; i < 12; i++) out.push(idxYm(i0 + i)); return out; }
  function fyName(startYear) { return startYear + "-" + String((startYear + 1) % 100).padStart(2, "0"); }

  // ---------- Rule 42, one month ----------
  function blankMonth(m) {
    if (!m) return true;
    if ((m.e || "").trim() || (m.f || "").trim() || m.nonBiz) return false;
    return HEADS.every(function (h) {
      var x = (m.h || {})[h] || {};
      return FIELDS.concat("filed").every(function (k) { return !(x[k] || "").trim(); });
    });
  }

  // E and F as typed for a month: {e, f} | {none:true} (no turnover) | {err}
  function turnover(m) {
    var e = parseAmount(m.e), f = parseAmount(m.f), errs = [];
    if (e.blank) errs.push("E (exempt turnover) is blank: type 0 if there was none");
    else if (e.err) errs.push("E: " + e.err);
    if (f.blank) errs.push("F (total turnover in the State) is blank: type 0 only if there was no turnover at all");
    else if (f.err) errs.push("F: " + f.err);
    if (errs.length) return { err: errs };
    if (f.v === 0n && e.v === 0n) return { none: true, e: 0n, f: 0n };
    if (f.v === 0n) return { err: ["E is more than 0 but F is 0: F is the total turnover and includes E"] };
    if (e.v > f.v) return { err: ["E (" + fmtMoney(e.v) + ") is more than F (" + fmtMoney(f.v) + "): F is the total turnover in the State and includes the exempt part"] };
    return { e: e.v, f: f.v };
  }

  // The E/F that applies to month `ym` of the year starting `startYear` (Rule 42(1)(i) second proviso, same in 43(1)(g)).
  function ratioFor(state, startYear, ym) {
    var m = (state.months || {})[ym] || {}, own = turnover(m);
    if (own.err) return { err: own.err };
    if (!own.none) return { e: own.e, f: own.f, from: ym, own: own };
    var months = fyMonths(startYear);
    for (var i = months.indexOf(ym) - 1; i >= 0; i--) {
      var t = turnover((state.months || {})[months[i]] || {});
      if (!t.err && !t.none) return { e: t.e, f: t.f, from: months[i], own: own };
    }
    var y = (state.years || {})[startYear] || {}, pe = parseAmount(y.prevE), pf = parseAmount(y.prevF);
    if (!pe.blank && !pf.blank && !pe.err && !pf.err && pf.v > 0n && pe.v <= pf.v)
      return { e: pe.v, f: pf.v, from: "before", own: own };
    return { err: ["No turnover this month and no earlier period with turnover: enter E and F of the last period before April " + startYear + " (in the year settings), or this month's E/F cannot be worked out"] };
  }

  function computeMonth(state, startYear, ym) {
    var m = (state.months || {})[ym];
    if (blankMonth(m)) return { status: "empty", errors: [], warnings: [] };
    var errors = [], warnings = [], heads = {}, used = 0;
    var ratio = ratioFor(state, startYear, ym);
    if (ratio.err) errors = errors.concat(ratio.err);
    HEADS.forEach(function (h) {
      var x = (m.h || {})[h] || {}, v = {}, bad = false, any = false;
      FIELDS.concat("filed").forEach(function (k) {
        var p = parseAmount(x[k]);
        if (p.err) { errors.push(HEAD_NAME[h] + " " + k.toUpperCase().replace("FILED", "reversed as filed") + ": " + p.err); bad = true; }
        if (!p.blank) any = any || k !== "filed";
        v[k] = p.blank || p.err ? (k === "filed" ? null : 0n) : p.v;
      });
      var r = { used: any, t: v.t, t1: v.t1, t2: v.t2, t3: v.t3, t4: v.t4, filed: v.filed };
      if (any && !(x.t || "").trim()) { errors.push(HEAD_NAME[h] + ": T (total credit) is blank but its parts are not"); bad = true; }
      if (any) used++;
      r.c1 = v.t - (v.t1 + v.t2 + v.t3);
      if (!bad && r.c1 < 0n) { errors.push(HEAD_NAME[h] + ": T1 + T2 + T3 (" + fmtMoney(v.t1 + v.t2 + v.t3) + ") is more than T (" + fmtMoney(v.t) + ")"); bad = true; }
      r.c2 = r.c1 - v.t4;
      if (!bad && r.c2 < 0n) { errors.push(HEAD_NAME[h] + ": T4 (" + fmtMoney(v.t4) + ") is more than C1 (" + fmtMoney(r.c1) + ")"); bad = true; }
      r.bad = bad;
      heads[h] = r;
    });
    var anyC2 = HEADS.some(function (h) { return !heads[h].bad && heads[h].c2 > 0n; });
    if (anyC2 && m.nonBiz !== "yes" && m.nonBiz !== "no")
      errors.push("Answer whether common credit this month is partly used for non-business purposes (it decides D2)");
    if (!used) warnings.push("No input credit entered for this month: the Rule 42 figures are zero. Only capital goods (Rule 43) can give a reversal.");
    if (ratio.from && ratio.from !== ym)
      warnings.push("No turnover this month: E/F is taken from " + (ratio.from === "before" ? "the last period before April " + startYear + " (year settings)" : monthLabel(ratio.from)) + ", as rule 42(1)(i) provides.");
    if (errors.length) return { status: "error", errors: errors, warnings: warnings, heads: heads };
    HEADS.forEach(function (h) {
      var r = heads[h];
      r.d1 = divRound(r.c2 * ratio.e, ratio.f);
      r.d2 = m.nonBiz === "yes" ? divRound(r.c2 * RULES.D2_PERCENT, 100n) : 0n;
      r.c3 = r.c2 - r.d1 - r.d2;
      if (r.c3 < 0n) warnings.push(HEAD_NAME[h] + ": D1 + D2 is more than the common credit C2. The rule's formula does this when almost all turnover is exempt and D2 applies; check the figures with your adviser before you file.");
    });
    return { status: "ok", errors: [], warnings: warnings, heads: heads, ratio: ratio, nonBiz: m.nonBiz, in4A: m.in4A !== false };
  }

  // ---------- Rule 43, capital goods ----------
  var USES = { common: "Common use from the invoice date", fromTaxable: "Taxable-only, later moved to common use", fromExempt: "Exempt-only or non-business, later moved to common use" };

  function checkAsset(a) {
    var errors = [], warnings = [], A = {}, any = false;
    var inv = parseDate(a.inv);
    if (inv === null) errors.push("invoice date is missing or not a real date");
    HEADS.forEach(function (h) {
      var p = parseAmount((a.a || {})[h]);
      if (p.err) errors.push(HEAD_NAME[h] + ": " + p.err);
      A[h] = p.v || 0n;
      if (p.v > 0n) any = true;
    });
    if (!any && !errors.length) errors.push("enter the tax on the invoice for at least one tax head");
    if (!USES[a.use]) errors.push("choose how the asset is used");
    var moved = null;
    if (a.use === "fromTaxable" || a.use === "fromExempt") {
      moved = parseDate(a.moved);
      if (moved === null) errors.push("enter the date it moved to common use");
      else if (inv !== null && moved <= inv) errors.push("the date it moved to common use must be after the invoice date");
    }
    if (errors.length) return { errors: errors, warnings: warnings };
    var invIdx = dayIdx(inv), last = invIdx + RULES.LIFE_MONTHS - 1, start = moved === null ? invIdx : dayIdx(moved);
    if (start > last) warnings.push("moved to common use after its five-year life ended: no Rule 43 reversal");
    var out = { errors: [], warnings: warnings, A: A, inv: inv, moved: moved, invIdx: invIdx, startIdx: start, lastIdx: last, quarters: 0, tie: {} };
    if (a.use === "fromExempt") {
      var q = 1;
      while (addMonths(inv, 3 * q) < moved) q++;
      var pts = BigInt(q) * RULES.TIE_POINTS_PER_QUARTER;
      if (pts > 100n) pts = 100n;
      out.quarters = q;
      out.tiePoints = pts;
      HEADS.forEach(function (h) { out.tie[h] = divRound(A[h] * pts, 100n); });
    }
    return out;
  }

  // Share of A in life month k (1..60): cumulative rounding, so the 60 shares add up to A exactly.
  function share(A, k) {
    var n = BigInt(RULES.LIFE_MONTHS);
    return divRound(A * BigInt(k), n) - divRound(A * BigInt(k - 1), n);
  }

  function assetInMonth(c, ym) {
    var i = monthIdx(ym), k = i - c.invIdx + 1, r = { k: k, inTc: false, tm: {}, tie: {} };
    r.inTc = i >= c.startIdx && i <= c.lastIdx;
    HEADS.forEach(function (h) {
      r.tm[h] = r.inTc ? share(c.A[h], k) : 0n;
      r.tie[h] = c.moved !== null && c.tiePoints !== undefined && i === dayIdx(c.moved) && c.startIdx <= c.lastIdx ? c.tie[h] : 0n;
    });
    return r;
  }

  function assetSchedule(a) {
    var c = checkAsset(a);
    if (c.errors.length) return { errors: c.errors, rows: [] };
    var rows = [];
    for (var k = 1; k <= RULES.LIFE_MONTHS; k++) { var ym = idxYm(c.invIdx + k - 1); rows.push(Object.assign({ ym: ym }, assetInMonth(c, ym))); }
    return { errors: [], rows: rows, check: c };
  }

  // Te for one month (Rule 43(1)(g)). Tr's definition was deleted in 2020: Tm is used in its place.
  function rule43Month(state, ym, ratio) {
    var assets = state.assets || [], errors = [], heads = {}, lines = [];
    HEADS.forEach(function (h) { heads[h] = { tc: 0n, tm: 0n, te: 0n, tie: 0n }; });
    assets.forEach(function (a, n) {
      var c = checkAsset(a);
      if (c.errors.length) { errors.push("Capital good " + (n + 1) + (a.desc ? " (" + a.desc + ")" : "") + ": " + c.errors.join("; ")); return; }
      var r = assetInMonth(c, ym), hit = false;
      HEADS.forEach(function (h) {
        if (r.inTc) { heads[h].tc += c.A[h]; heads[h].tm += r.tm[h]; hit = true; }
        if (r.tie[h] > 0n) { heads[h].tie += r.tie[h]; hit = true; }
      });
      if (hit) lines.push({ n: n, desc: a.desc || "", k: r.k, inTc: r.inTc, tm: r.tm, tie: r.tie, quarters: c.quarters });
    });
    if (errors.length) return { errors: errors, heads: heads, lines: lines };
    if (ratio) HEADS.forEach(function (h) { heads[h].te = divRound(heads[h].tm * ratio.e, ratio.f); });
    return { errors: [], heads: heads, lines: lines };
  }

  // Same thing typed twice doubles a reversal: flag assets that look alike.
  function norm(s) { return String(s || "").toLowerCase().replace(/[^a-z0-9]/g, ""); }
  function lookAlikes(assets) {
    var out = [];
    for (var i = 0; i < assets.length; i++) for (var j = i + 1; j < assets.length; j++) {
      var a = assets[i], b = assets[j], sameAmt = HEADS.every(function (h) { return norm((a.a || {})[h]) === norm((b.a || {})[h]); });
      if ((a.inv || "") === (b.inv || "") && (sameAmt || (norm(a.desc) && norm(a.desc) === norm(b.desc)))) out.push([i, j]);
    }
    return out;
  }

  // ---------- the month in GSTR-3B Table 4(B)(1) ----------
  function month4B(state, startYear, ym) {
    var r42 = computeMonth(state, startYear, ym);
    if (r42.status !== "ok") return { status: r42.status, errors: r42.errors, r42: r42 };
    var r43 = rule43Month(state, ym, r42.ratio);
    if (r43.errors.length) return { status: "error", errors: r43.errors, r42: r42, r43: r43 };
    var heads = {};
    HEADS.forEach(function (h) {
      var a = r42.heads[h], b = r43.heads[h];
      var x = { inelig: r42.in4A ? a.t1 + a.t2 + a.t3 : 0n, r42: a.d1 + a.d2, te: b.te, tie: b.tie };
      x.total = x.inelig + x.r42 + x.te + x.tie;
      heads[h] = x;
    });
    return { status: "ok", errors: [], r42: r42, r43: r43, heads: heads };
  }

  // ---------- Rule 42(2): the year-end recalculation ----------
  function trueUp(state, startYear) {
    var months = fyMonths(startYear), blockers = [], rs = [];
    months.forEach(function (ym) {
      var r = computeMonth(state, startYear, ym);
      if (r.status === "empty") blockers.push(monthLabel(ym) + ": not entered");
      else if (r.status === "error") blockers.push(monthLabel(ym) + ": " + r.errors[0]);
      rs.push(r);
    });
    if (blockers.length) return { status: "blocked", blockers: blockers };
    var ey = 0n, fy = 0n;
    rs.forEach(function (r) { ey += r.ratio.own.e; fy += r.ratio.own.f; });
    if (fy === 0n) return { status: "blocked", blockers: ["The year's total turnover F is 0: there is nothing to apportion"] };
    var y = (state.years || {})[startYear] || {}, heads = {}, filedMonths = 0;
    var pay = parseDate(y.payDate), apr1 = parseDate((startYear + 1) + "-04-01"), bp = parseRate(y.rate);
    var interestErr = null, days = null;
    if (!(y.payDate || "").trim()) interestErr = "Enter the date you will pay the excess to work out interest";
    else if (pay === null) interestErr = "The payment date is not a real date";
    else if (pay < apr1) interestErr = "The payment date is before 1 April " + (startYear + 1) + ": the true-up is made after the year ends";
    else if (bp === null) interestErr = "The interest rate is not a percentage such as 18";
    else days = BigInt(pay - apr1 + 1);
    rs.forEach(function (r) { if (HEADS.some(function (h) { return r.heads[h].filed !== null; })) filedMonths++; });
    HEADS.forEach(function (h) {
      var c2 = 0n, c2nb = 0n, monthly = 0n;
      rs.forEach(function (r) {
        var x = r.heads[h];
        c2 += x.c2;
        if (r.nonBiz === "yes") c2nb += x.c2;
        monthly += x.filed !== null ? x.filed : x.d1 + x.d2;
      });
      var d1 = divRound(c2 * ey, fy), d2 = divRound(c2nb * RULES.D2_PERCENT, 100n), diff = d1 + d2 - monthly;
      var o = { c2: c2, c2nb: c2nb, d1: d1, d2: d2, final: d1 + d2, monthly: monthly, diff: diff, interest: null };
      if (diff > 0n && days !== null) o.interest = divRound(diff * bp * days, 10000n * 365n);
      heads[h] = o;
    });
    return {
      status: "ok", e: ey, f: fy, heads: heads, filedMonths: filedMonths, days: days, interestErr: interestErr,
      apr1: apr1, pay: pay, draft: !y.rateOk
    };
  }

  // ---------- stored data ----------
  // Every value is kept as typed text. A number or other non-text value (a spreadsheet export, a hand edit)
  // is refused with where it is, never blanked: a blank amount would silently drop a reversal.
  function str(x, where) {
    if (x === undefined || x === null) return "";
    if (typeof x !== "string") throw new Error(where + " holds " + JSON.stringify(x) + " where this tool keeps text in quotes");
    return x;
  }
  function obj(x, where) {
    if (x === undefined || x === null) return {};
    if (typeof x !== "object" || Array.isArray(x)) throw new Error(where + " is damaged");
    return x;
  }
  // Refuses anything that is not this tool's own shape, so a damaged file never opens as empty.
  function validateState(o) {
    if (!o || typeof o !== "object" || o.v !== 1) return { err: "not a working file from this tool (no version 1 marker)" };
    if (typeof o.months !== "object" || o.months === null || Array.isArray(o.months)) return { err: "the months section is missing or damaged" };
    if (!Array.isArray(o.assets)) return { err: "the capital-goods list is missing or damaged" };
    if (typeof o.years !== "object" || o.years === null) return { err: "the year settings are missing or damaged" };
    var s = { v: 1, months: {}, years: {}, assets: [] };
    try {
      for (var ym in o.months) {
        if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(ym)) return { err: "a month key “" + ym + "” is not a month" };
        var mw = "month " + ym, m = obj(o.months[ym], mw), mh = obj(m.h, mw + " tax heads");
        var n = { e: str(m.e, mw + " E"), f: str(m.f, mw + " F"), nonBiz: m.nonBiz === "yes" || m.nonBiz === "no" ? m.nonBiz : "", in4A: m.in4A !== false, h: {} };
        HEADS.forEach(function (h) { var x = obj(mh[h], mw + " " + HEAD_NAME[h]), z = {}; FIELDS.concat("filed").forEach(function (k) { z[k] = str(x[k], mw + " " + HEAD_NAME[h] + " " + k); }); n.h[h] = z; });
        s.months[ym] = n;
      }
      for (var y in o.years) {
        if (!/^\d{4}$/.test(y)) return { err: "a year key “" + y + "” is not a year" };
        var yw = "year " + y, w = obj(o.years[y], yw);
        s.years[y] = { prevE: str(w.prevE, yw + " earlier E"), prevF: str(w.prevF, yw + " earlier F"), payDate: str(w.payDate, yw + " payment date"),
          rate: w.rate === undefined ? RULES.INTEREST_50_1 : str(w.rate, yw + " interest rate"), rateOk: w.rateOk === true };
      }
      for (var i = 0; i < o.assets.length; i++) {
        var a = o.assets[i], aw = "capital good " + (i + 1);
        if (!a || typeof a !== "object") return { err: aw + " is damaged" };
        var aa = obj(a.a, aw + " amounts");
        s.assets.push({ id: str(a.id, aw + " id") || "a" + i, desc: str(a.desc, aw + " description"), inv: str(a.inv, aw + " invoice date"), use: USES[a.use] ? a.use : "", moved: str(a.moved, aw + " move date"),
          a: { igst: str(aa.igst, aw + " IGST"), cgst: str(aa.cgst, aw + " CGST"), sgst: str(aa.sgst, aw + " SGST") } });
      }
    } catch (e) { return { err: e.message }; }
    return { state: s };
  }
  function emptyState() { return { v: 1, months: {}, years: {}, assets: [] }; }

  return {
    RULES: RULES, HEADS: HEADS, HEAD_NAME: HEAD_NAME, FIELDS: FIELDS, USES: USES,
    parseAmount: parseAmount, parseRate: parseRate, divRound: divRound, fmtMoney: fmtMoney, fmtPlain: fmtPlain, fmtRatio: fmtRatio,
    parseDate: parseDate, fmtDate: fmtDate, addMonths: addMonths, monthLabel: monthLabel, fyMonths: fyMonths, fyName: fyName, idxYm: idxYm,
    turnover: turnover, ratioFor: ratioFor, computeMonth: computeMonth, checkAsset: checkAsset, share: share,
    assetSchedule: assetSchedule, rule43Month: rule43Month, lookAlikes: lookAlikes, month4B: month4B, trueUp: trueUp,
    validateState: validateState, emptyState: emptyState
  };
});
