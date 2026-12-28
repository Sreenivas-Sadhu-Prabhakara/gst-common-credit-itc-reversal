"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const C = require("../assets/calc.js");

const P = (rupees) => C.parseAmount(rupees).v; // "1,000.50" -> paise
function month(e, f, heads, extra) {
  const h = {};
  for (const k of C.HEADS) h[k] = Object.assign({ t: "", t1: "", t2: "", t3: "", t4: "", filed: "" }, (heads || {})[k] || {});
  return Object.assign({ e: e, f: f, nonBiz: "no", in4A: true, h: h }, extra || {});
}
function st(months, assets, years) { return { v: 1, months: months || {}, years: years || {}, assets: assets || [] }; }

// ---- Hazard 6: a typed number read wrongly (trap 25) ----
test("amounts accept Indian and international grouping only", () => {
  assert.equal(P("1,00,000"), 10000000n);
  assert.equal(P("100,000"), 10000000n);
  assert.equal(P("12,34,567.5"), 123456750n);
  assert.equal(P("1,234,567.89"), 123456789n);
  assert.equal(P("₹ 500"), 50000n);
  assert.equal(P("0.01"), 1n);
  for (const bad of ["1,5", "1,00,00", "80,50", "1,0000", ",100"]) assert.match(C.parseAmount(bad).err, /comma|not an amount/, bad);
  assert.match(C.parseAmount("1.234").err, /two decimals/);
  assert.match(C.parseAmount("-5").err, /negative/);
  assert.match(C.parseAmount("12a").err, /not an amount/);
  assert.equal(C.parseAmount("  ").blank, true);
});

// ---- Rule 42 core, worked by hand ----
test("rule 42 month: C1, C2, D1, D2, C3 and Table 4(B)(1) match a hand calculation", () => {
  // T 1,00,000; T1 5,000; T2 10,000; T3 2,000 -> C1 83,000; T4 33,000 -> C2 50,000; E/F = 3,00,000/12,00,000 = 25%
  const s = st({ "2025-04": month("3,00,000", "12,00,000", { cgst: { t: "1,00,000", t1: "5000", t2: "10000", t3: "2000", t4: "33000" } }, { nonBiz: "yes" }) });
  const r = C.computeMonth(s, 2025, "2025-04");
  assert.equal(r.status, "ok", r.errors.join());
  const x = r.heads.cgst;
  assert.equal(x.c1, P("83000")); assert.equal(x.c2, P("50000"));
  assert.equal(x.d1, P("12500")); assert.equal(x.d2, P("2500")); assert.equal(x.c3, P("35000"));
  const b = C.month4B(s, 2025, "2025-04").heads.cgst;
  assert.equal(b.inelig, P("17000")); assert.equal(b.r42, P("15000")); assert.equal(b.total, P("32000"));
  // T1-T3 not in Table 4(A): only D1 + D2 is reversed
  s.months["2025-04"].in4A = false;
  assert.equal(C.month4B(s, 2025, "2025-04").heads.cgst.total, P("15000"));
});

test("D1 rounds half up to the paisa, once", () => {
  const r = (c2, e, f) => C.computeMonth(st({ "2025-04": month(e, f, { igst: { t: c2 } }) }), 2025, "2025-04").heads.igst.d1;
  assert.equal(r("100", "1", "3"), 3333n);   // 33.333..
  assert.equal(r("200", "1", "3"), 6667n);   // 66.666..
  assert.equal(r("0.03", "1", "2"), 2n);     // 1.5 paise -> 2
  assert.equal(r("0.01", "1", "3"), 0n);     // 0.33 paise -> 0, a real zero
});

// ---- Hazard 3: heads kept apart, impossible splits refused ----
test("each tax head is worked separately and impossible splits are refused", () => {
  const s = st({ "2025-04": month("1", "4", { igst: { t: "400" }, cgst: { t: "100", t4: "100" }, sgst: { t: "100", t4: "20" } }) });
  const r = C.computeMonth(s, 2025, "2025-04");
  assert.equal(r.heads.igst.d1, P("100")); assert.equal(r.heads.cgst.d1, 0n); assert.equal(r.heads.sgst.d1, P("20"));
  const bad1 = C.computeMonth(st({ "2025-04": month("1", "4", { cgst: { t: "100", t1: "60", t2: "50" } }) }), 2025, "2025-04");
  assert.equal(bad1.status, "error"); assert.match(bad1.errors.join(), /T1 \+ T2 \+ T3.*more than T/);
  const bad2 = C.computeMonth(st({ "2025-04": month("1", "4", { cgst: { t: "100", t4: "101" } }) }), 2025, "2025-04");
  assert.match(bad2.errors.join(), /T4.*more than C1/);
  const bad3 = C.computeMonth(st({ "2025-04": month("5", "4", { cgst: { t: "100" } }) }), 2025, "2025-04");
  assert.match(bad3.errors.join(), /more than F/);
  const bad4 = C.computeMonth(st({ "2025-04": month("1", "4", { cgst: { t1: "10" } }) }), 2025, "2025-04");
  assert.match(bad4.errors.join(), /T \(total credit\) is blank/);
});

// ---- Hazard 1: a month with no turnover ----
test("a no-turnover month uses the last earlier period's E/F, never zero", () => {
  const s = st({
    "2025-04": month("10", "100", { cgst: { t: "1000" } }),
    "2025-05": month("0", "0", { cgst: { t: "1000" } })
  });
  const may = C.computeMonth(s, 2025, "2025-05");
  assert.equal(may.status, "ok");
  assert.equal(may.ratio.from, "2025-04");
  assert.equal(may.heads.cgst.d1, P("100"));
  assert.match(may.warnings.join(), /taken from April 2025/);
  // April with no turnover and nothing earlier: refused, not zero
  const s2 = st({ "2025-04": month("0", "0", { cgst: { t: "1000" } }) });
  const apr = C.computeMonth(s2, 2025, "2025-04");
  assert.equal(apr.status, "error"); assert.match(apr.errors.join(), /last period before April 2025/);
  s2.years = { 2025: { prevE: "1", prevF: "4" } };
  const apr2 = C.computeMonth(s2, 2025, "2025-04");
  assert.equal(apr2.ratio.from, "before"); assert.equal(apr2.heads.cgst.d1, P("250"));
});

// ---- Hazard 2: blanks are not zeros ----
test("blank E, F or the D2 answer stop the month instead of reading as 0", () => {
  const r = C.computeMonth(st({ "2025-04": month("", "100", { cgst: { t: "1000" } }) }), 2025, "2025-04");
  assert.equal(r.status, "error"); assert.match(r.errors.join(), /E \(exempt turnover\) is blank/);
  const r2 = C.computeMonth(st({ "2025-04": month("0", "", { cgst: { t: "1000" } }) }), 2025, "2025-04");
  assert.match(r2.errors.join(), /F \(total turnover/);
  assert.equal(C.computeMonth(st({}), 2025, "2025-04").status, "empty");
});

// ---- Hazard 4: D2 only on an explicit yes ----
test("the 5% D2 needs an explicit answer and applies only on yes", () => {
  const base = (nb) => st({ "2025-04": month("0", "100", { cgst: { t: "1000" } }, { nonBiz: nb }) });
  assert.match(C.computeMonth(base(""), 2025, "2025-04").errors.join(), /non-business/);
  assert.equal(C.computeMonth(base("no"), 2025, "2025-04").heads.cgst.d2, 0n);
  assert.equal(C.computeMonth(base("yes"), 2025, "2025-04").heads.cgst.d2, P("50"));
  // no common credit at all: the question is not needed
  assert.equal(C.computeMonth(st({ "2025-04": month("0", "100", { cgst: { t: "1000", t4: "1000" } }, { nonBiz: "" }) }), 2025, "2025-04").status, "ok");
});

test("D1 + D2 above C2 is flagged, not hidden", () => {
  const r = C.computeMonth(st({ "2025-04": month("100", "100", { cgst: { t: "1000" } }, { nonBiz: "yes" }) }), 2025, "2025-04");
  assert.equal(r.heads.cgst.c3, -P("50")); assert.match(r.warnings.join(), /more than the common credit/);
});

// ---- Hazard 5: capital goods schedule ----
const asset = (o) => Object.assign({ id: "x", desc: "Lathe", inv: "2025-04-10", use: "common", moved: "", a: { igst: "", cgst: "60,000", sgst: "" } }, o);

test("rule 43: Tm = A/60 from the invoice month for 60 months, Te = E/F x Tm", () => {
  const s = st({ "2025-04": month("1", "4", {}) }, [asset()]);
  const r = C.month4B(s, 2025, "2025-04");
  assert.equal(r.status, "ok", r.errors.join());
  assert.equal(r.r43.heads.cgst.tc, P("60000")); assert.equal(r.r43.heads.cgst.tm, P("1000")); assert.equal(r.r43.heads.cgst.te, P("250"));
  assert.equal(r.heads.cgst.total, P("250"));
  const sch = C.assetSchedule(asset()).rows;
  assert.equal(sch.length, 60); assert.equal(sch[0].ym, "2025-04"); assert.equal(sch[59].ym, "2030-03");
  assert.equal(C.rule43Month(s, "2030-04", { e: 1n, f: 4n }).heads.cgst.tm, 0n, "month 61 is outside the life");
  assert.equal(C.rule43Month(s, "2025-03", { e: 1n, f: 4n }).heads.cgst.tm, 0n, "before the invoice");
});

test("rule 43: the 60 monthly shares add up to the credit exactly", () => {
  for (const amt of ["1,000.01", "7", "0.59", "99,999.99"]) {
    const rows = C.assetSchedule(asset({ a: { igst: amt, cgst: "", sgst: "" } })).rows;
    assert.equal(rows.reduce((s, r) => s + r.tm.igst, 0n), P(amt), amt);
  }
});

test("rule 43: moved from exempt-only adds Tie at 5 points per quarter or part", () => {
  const one = C.checkAsset(asset({ inv: "2024-04-15", use: "fromExempt", moved: "2024-07-15" }));
  assert.equal(one.quarters, 1); assert.equal(one.tie.cgst, P("3000"));
  const two = C.checkAsset(asset({ inv: "2024-04-15", use: "fromExempt", moved: "2024-07-16" }));
  assert.equal(two.quarters, 2); assert.equal(two.tie.cgst, P("6000"));
  const s = st({ "2024-07": month("0", "100", {}) }, [asset({ inv: "2024-04-15", use: "fromExempt", moved: "2024-07-16" })]);
  const r = C.month4B(s, 2024, "2024-07");
  assert.equal(r.heads.cgst.tie, P("6000"));
  assert.equal(C.rule43Month(s, "2024-06", { e: 0n, f: 1n }).heads.cgst.tc, 0n, "not common before the move");
  assert.match(C.checkAsset(asset({ use: "fromTaxable", moved: "2025-04-10" })).errors.join(), /after the invoice date/);
});

test("a broken capital-goods row blocks the month's Table 4(B), it is not skipped", () => {
  const s = st({ "2025-04": month("1", "4", {}) }, [asset(), asset({ inv: "2025-02-30" })]);
  const r = C.month4B(s, 2025, "2025-04");
  assert.equal(r.status, "error"); assert.match(r.errors.join(), /Capital good 2.*not a real date/);
});

test("look-alike capital goods are flagged", () => {
  assert.deepEqual(C.lookAlikes([asset(), asset({ desc: "LATHE " }), asset({ inv: "2025-05-01", desc: "Press" })]), [[0, 1]]);
});

// ---- Hazard 6: the year-end true-up ----
function year(fOct) {
  const m = {};
  C.fyMonths(2025).forEach((ym, i) => { m[ym] = month(i < 6 ? "0" : "50", i < 6 ? "100" : fOct, { cgst: { t: "12,000" } }); });
  return m;
}

test("true-up: annual E/F against the monthly sum, excess with interest, hand-checked", () => {
  // Monthly D1: Apr-Sep 0, Oct-Mar 6 x 12,000 x 50/200 = 18,000. Annual E/F = 300/1,800 -> 1,44,000 / 6 = 24,000. Excess 6,000.
  // Interest 6,000 x 18% x 183/365 (1 Apr to 30 Sep 2026, both days) = 541.479.. -> 541.48
  const s = st(year("200"), [asset()], { 2025: { payDate: "2026-09-30", rate: "18", rateOk: true } });
  const t = C.trueUp(s, 2025);
  assert.equal(t.status, "ok", (t.blockers || []).join());
  const x = t.heads.cgst;
  assert.equal(x.monthly, P("18000")); assert.equal(x.final, P("24000")); assert.equal(x.diff, P("6000"));
  assert.equal(t.days, 183n); assert.equal(x.interest, P("541.48"));
  assert.equal(t.draft, false);
  // capital goods are not trued up (rule 43 has no yearly recalculation outside real estate)
  const t2 = C.trueUp(st(year("200"), [], { 2025: { payDate: "2026-09-30", rate: "18", rateOk: true } }), 2025);
  assert.equal(t2.heads.cgst.final, x.final); assert.equal(t2.heads.cgst.diff, x.diff);
});

test("true-up: an unconfirmed rate keeps it DRAFT; a credit back when monthly was higher", () => {
  const s = st(year("100"), [], { 2025: { payDate: "2026-09-30", rate: "18" } });
  // Monthly D1 Oct-Mar 6 x 6,000 = 36,000; annual 300/1,200 x 1,44,000 = 36,000: nothing either way
  const t = C.trueUp(s, 2025);
  assert.equal(t.draft, true); assert.equal(t.heads.cgst.diff, 0n);
  s.months["2025-10"].h.cgst.filed = "7,000"; // filed 1,000 more than the tool's 6,000
  assert.equal(C.trueUp(s, 2025).heads.cgst.diff, -P("1000"));
});

test("true-up is blocked by a missing or broken month, and names it", () => {
  const m = year("200"); delete m["2026-01"]; m["2025-05"].e = "1,5";
  const t = C.trueUp(st(m), 2025);
  assert.equal(t.status, "blocked");
  assert.ok(t.blockers.some((b) => /January 2026: not entered/.test(b)));
  assert.ok(t.blockers.some((b) => /May 2025: .*comma/.test(b)));
});

test("true-up refuses a payment date before the year has ended", () => {
  const t = C.trueUp(st(year("200"), [], { 2025: { payDate: "2026-03-31", rate: "18", rateOk: true } }), 2025);
  assert.match(t.interestErr, /before 1 April 2026/); assert.equal(t.heads.cgst.interest, null);
});

// ---- stored data ----
test("a damaged or foreign file is refused; a good one round-trips", () => {
  for (const bad of [null, {}, { v: 2 }, { v: 1, months: [], years: {}, assets: [] }, { v: 1, months: {}, years: {}, assets: {} }, { v: 1, months: { "2025-13": {} }, years: {}, assets: [] }])
    assert.ok(C.validateState(bad).err, JSON.stringify(bad));
  const s = st(year("200"), [asset()], { 2025: { payDate: "2026-09-30", rate: "18", rateOk: true } });
  const back = C.validateState(JSON.parse(JSON.stringify(s))).state;
  assert.deepEqual(C.trueUp(back, 2025).heads.cgst, C.trueUp(s, 2025).heads.cgst);
});

// Review: a file whose amounts are JSON numbers (a spreadsheet export, a hand edit) was "Imported"
// with every number blanked, so a capital good's CGST credit read as nothing and its reversal as 0.
test("a stored value that is not text is refused, never read as blank", () => {
  const good = () => JSON.parse(JSON.stringify(st({ "2026-08": month("0", "100", { cgst: { t: "500" } }) }, [asset()], { 2026: { rate: "18" } })));
  assert.ok(C.validateState(good()).state);
  const cases = [
    (o) => { o.assets[0].a.cgst = 100000; },
    (o) => { o.months["2026-08"].h.cgst.t = 48750.5; },
    (o) => { o.months["2026-08"].e = 780000; },
    (o) => { o.months["2026-08"].h = "cgst"; },
    (o) => { o.months["2026-08"] = 5; },
    (o) => { o.years["2026"].rate = 24; }
  ];
  for (const damage of cases) {
    const o = good(); damage(o);
    const v = C.validateState(o);
    assert.ok(v.err && !v.state, damage.toString());
  }
  assert.match(C.validateState(Object.assign(good(), { assets: [Object.assign(asset(), { a: { igst: "", cgst: 100000, sgst: "" } })] })).err, /100000/);
});

test("financial-year months run April to March", () => {
  assert.deepEqual([C.fyMonths(2025)[0], C.fyMonths(2025)[11]], ["2025-04", "2026-03"]);
  assert.equal(C.fyName(2025), "2025-26");
  assert.equal(C.fmtMoney(P("1,23,456.7")), "₹1,23,456.70");
});
