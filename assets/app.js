/* Page wiring for the Rule 42/43 calculator. All arithmetic is in calc.js; this file only reads inputs and draws results. */
(function () {
  "use strict";
  var C = window.ItcCalc, R = C.RULES, KEY = "openmsme-itc-reversal-v1";
  var HN = C.HEAD_NAME, HEADS = C.HEADS;
  var state = C.emptyState(), locked = false, fy, ym, tab = "month";
  var $ = function (id) { return document.getElementById(id); };

  function el(tag, props, kids) {
    var n = document.createElement(tag);
    props = props || {};
    for (var k in props) {
      if (k === "text") n.textContent = props[k];
      else if (k === "class") n.className = props[k];
      else if (props[k] !== null && props[k] !== undefined && props[k] !== false) n.setAttribute(k, props[k] === true ? "" : props[k]);
    }
    (kids || []).forEach(function (c) { if (c !== null && c !== undefined) n.appendChild(typeof c === "string" ? document.createTextNode(c) : c); });
    return n;
  }
  function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); return n; }
  function list(cls, items, title) {
    if (!items.length) return null;
    return el("div", { class: cls }, [title ? el("strong", { text: title }) : null, el("ul", {}, items.map(function (t) { return el("li", { text: t }); }))]);
  }
  var money = C.fmtMoney, plain = C.fmtPlain;

  // ---------- storage ----------
  function showStore(nodes) { var b = clear($("store-msg")); (nodes || []).forEach(function (n) { b.appendChild(n); }); }
  function load() {
    var raw = null;
    try { raw = localStorage.getItem(KEY); } catch (e) { showStore([el("div", { class: "errors", text: "This browser does not allow local storage here, so nothing you type will be kept. Export before you close the page." })]); return; }
    if (raw === null) { state = C.emptyState(); locked = false; showStore([]); return; }
    var obj = null, why = null;
    try { obj = JSON.parse(raw); } catch (e) { why = "it is not readable JSON (cut off or damaged)"; }
    var v = why ? null : C.validateState(obj);
    if (why || v.err) {
      locked = true;
      var dl = el("button", { class: "btn ghost small", type: "button", text: "Download what is stored" });
      dl.addEventListener("click", function () { download(raw, "itc-reversal-damaged-copy.json"); });
      var fresh = el("button", { class: "btn ghost small danger", type: "button", text: "Start empty (stored copy is replaced)" });
      fresh.addEventListener("click", function () {
        if (!confirm("Replace the unreadable stored working with an empty one? Download it first if you may need it.")) return;
        try { localStorage.setItem(KEY, JSON.stringify(C.emptyState())); } catch (e) { return; }
        load(); buildAll();
      });
      showStore([el("div", { class: "errors" }, [
        el("strong", { text: "The working saved in this browser could not be opened: " + (why || v.err) + "." }),
        el("p", { text: "Nothing has been changed, and nothing will be saved until you choose. Download the stored copy to keep it, import a good file, or start empty." }),
        el("div", { class: "btnrow" }, [dl, fresh])])]);
      state = C.emptyState();
      return;
    }
    state = v.state; locked = false; showStore([]);
  }
  // Memory changes only after the save has worked.
  function update(fn) {
    if (locked) { flash("Not saved: the stored working could not be opened. Choose an option at the top of the page first.", true); return false; }
    var next = JSON.parse(JSON.stringify(state));
    fn(next);
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch (e) { flash("Not saved: the browser refused to store the working (" + e.message + "). Export a copy now.", true); return false; }
    state = next;
    return true;
  }
  function flash(t, bad) { var m = clear($("d-msg")); m.appendChild(el("p", { class: bad ? "errors" : "okmsg", text: t })); }
  function download(text, name) {
    var url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
    var a = el("a", { href: url, download: name });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }
  function blankHeads() { var h = {}; HEADS.forEach(function (k) { h[k] = { t: "", t1: "", t2: "", t3: "", t4: "", filed: "" }; }); return h; }
  function monthOf(s, k) { if (!s.months[k]) s.months[k] = { e: "", f: "", nonBiz: "", in4A: true, h: blankHeads() }; return s.months[k]; }
  function yearOf(s, y) { if (!s.years[y]) s.years[y] = { prevE: "", prevF: "", payDate: "", rate: R.INTEREST_50_1, rateOk: false }; return s.years[y]; }

  // ---------- year and month pickers ----------
  function setupPickers() {
    var now = new Date(), cur = now.getFullYear() * 12 + now.getMonth() - 1; // last month: the return usually being prepared
    var prevYm = C.idxYm(cur), py = +prevYm.slice(0, 4), pm = +prevYm.slice(5);
    var curFy = Math.max(2020, pm >= 4 ? py : py - 1), todayFy = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
    var sel = clear($("fy"));
    for (var y = Math.max(todayFy, curFy); y >= 2020; y--) sel.appendChild(el("option", { value: String(y), text: C.fyName(y) }));
    fy = curFy; ym = C.fyMonths(fy).indexOf(prevYm) >= 0 ? prevYm : C.fyMonths(fy)[0];
    sel.value = String(fy);
  }
  function fillMonths() {
    var sel = clear($("ym"));
    C.fyMonths(fy).forEach(function (k) { sel.appendChild(el("option", { value: k, text: C.monthLabel(k) })); });
    if (C.fyMonths(fy).indexOf(ym) < 0) ym = C.fyMonths(fy)[0];
    sel.value = ym;
  }

  // ---------- month inputs ----------
  var LABELS = { t: "T: total credit on inputs and services", t1: "T1: used only for non-business", t2: "T2: used only for exempt supplies", t3: "T3: blocked under section 17(5)", t4: "T4: used only for taxable (incl. zero-rated)", filed: "D1 + D2 reversed as filed (optional)" };
  function bindText(input, get, set) {
    input.value = get() || "";
    input.addEventListener("input", function () { var v = input.value; if (update(function (s) { set(s, v); })) renderResults(); });
  }
  function buildMonth() {
    var m = state.months[ym] || { e: "", f: "", nonBiz: "", in4A: true, h: blankHeads() };
    $("m-e").value = m.e; $("m-f").value = m.f; $("m-nb").value = m.nonBiz || ""; $("m-4a").checked = m.in4A !== false;
    var box = clear($("m-heads"));
    HEADS.forEach(function (h) {
      var fs = el("fieldset", { class: "head" }, [el("legend", { text: HN[h] })]);
      C.FIELDS.concat("filed").forEach(function (k) {
        var id = "m-" + h + "-" + k, inp = el("input", { type: "text", inputmode: "decimal", id: id, autocomplete: "off", placeholder: k === "t" ? "e.g. 1,00,000" : k === "filed" ? "blank = this tool's figure" : "0 if none" });
        inp.value = ((m.h || {})[h] || {})[k] || "";
        inp.addEventListener("input", function () { var v = inp.value; if (update(function (s) { monthOf(s, ym).h[h][k] = v; })) renderResults(); });
        fs.appendChild(el("div", { class: "field" }, [el("label", { for: id, text: LABELS[k] }), inp]));
      });
      box.appendChild(fs);
    });
    box.appendChild(el("p", { class: "fine", text: "Leave a whole tax head blank if you had no credit under it. \"Reversed as filed\" is only for the year-end true-up: if your filed return reversed a different D1 + D2 for this month, type it, and the true-up compares against what you filed." }));
  }

  // ---------- results: month ----------
  function wline(label, text) { return el("div", {}, [el("b", { text: label + " " }), text]); }
  function renderMonth() {
    var r = C.computeMonth(state, fy, ym), out = clear($("m-res"));
    if (r.status === "empty") { out.appendChild(el("p", { class: "fine", text: "Nothing entered for " + C.monthLabel(ym) + " yet." })); return; }
    var e = list("errors", r.errors, "Cannot work out this month yet:"); if (e) out.appendChild(e);
    var w = list("warns", r.warnings); if (w) out.appendChild(w);
    if (r.status !== "ok") return;
    var rt = r.ratio, src = rt.from === ym ? "this month" : rt.from === "before" ? "the last period before April " + fy : C.monthLabel(rt.from);
    out.appendChild(el("p", {}, ["E/F = " + plain(rt.e) + " ÷ " + plain(rt.f) + " = " + C.fmtRatio(rt.e, rt.f) + " (from " + src + ")"]));
    out.appendChild(el("p", { class: "fine", text: "All amounts are in ₹, rupees and paise." }));
    HEADS.forEach(function (h) {
      var x = r.heads[h];
      if (!x.used) return;
      out.appendChild(el("h3", { text: HN[h] }));
      out.appendChild(el("div", { class: "working" }, [
        wline("C1 = T − (T1 + T2 + T3) =", plain(x.t) + " − (" + plain(x.t1) + " + " + plain(x.t2) + " + " + plain(x.t3) + ") = " + plain(x.c1)),
        wline("C2 = C1 − T4 =", plain(x.c1) + " − " + plain(x.t4) + " = " + plain(x.c2)),
        wline("D1 = (E ÷ F) × C2 =", "(" + plain(rt.e) + " ÷ " + plain(rt.f) + ") × " + plain(x.c2) + " = " + plain(x.d1)),
        wline("D2 =", r.nonBiz === "yes" ? "5% × " + plain(x.c2) + " = " + plain(x.d2) : "0 (no non-business use)"),
        wline("C3 = C2 − D1 − D2 =", plain(x.c3) + " (credit kept)"),
        wline("Reverse D1 + D2 =", money(x.d1 + x.d2))
      ]));
    });
  }
  function renderYear() {
    var out = clear($("m-year")), rows = [];
    C.fyMonths(fy).forEach(function (k) {
      var b = C.month4B(state, fy, k), r = b.r42, st = r.status === "empty" ? "Not entered" : b.status === "ok" ? "Worked out" : "Needs fixing";
      var pick = el("button", { type: "button", class: "btn ghost small", text: C.monthLabel(k), "aria-label": "Open " + C.monthLabel(k) });
      pick.addEventListener("click", function () { ym = k; $("ym").value = k; buildMonth(); renderResults(); });
      var cells = [el("td", { "data-label": "Month" }, [pick]), el("td", { "data-label": "Status", class: r.status === "empty" ? "st-empty" : b.status === "ok" ? "st-ok" : "st-bad", text: st })];
      cells.push(el("td", { "data-label": "E/F used", class: "num", text: r.status === "ok" ? C.fmtRatio(r.ratio.e, r.ratio.f) + (r.ratio.from !== k ? " *" : "") : "—" }));
      HEADS.forEach(function (h) { cells.push(el("td", { "data-label": "Table 4(B)(1) " + HN[h], class: "num", text: b.status === "ok" ? plain(b.heads[h].total) : "—" })); });
      rows.push(el("tr", { class: k === ym ? "sel" : null }, cells));
    });
    var head = el("tr", {}, [el("th", { text: "Month" }), el("th", { text: "Status" }), el("th", { class: "num", text: "E/F used" })].concat(HEADS.map(function (h) { return el("th", { class: "num", text: "4(B)(1) " + HN[h] + " ₹" }); })));
    out.appendChild(el("div", { class: "tablewrap", tabindex: "0", role: "region", "aria-label": "The year at a glance" }, [el("table", { class: "grid stack" }, [el("thead", {}, [head]), el("tbody", {}, rows)])]));
    out.appendChild(el("p", { class: "fine", text: "* E/F taken from an earlier period because the month had no turnover. The 4(B)(1) total includes Rule 43 and, where ticked, T1 + T2 + T3." }));
  }

  // ---------- capital goods ----------
  function buildAssets() {
    var box = clear($("a-list"));
    if (!state.assets.length) box.appendChild(el("p", { class: "fine", text: "No capital goods listed. Add one for each common-use asset with GST credit on its invoice." }));
    state.assets.forEach(function (a, n) {
      var id = function (k) { return "a" + n + "-" + k; };
      var del = el("button", { class: "btn ghost small danger", type: "button", text: "Remove" });
      del.addEventListener("click", function () {
        if (!confirm("Remove capital good " + (n + 1) + (a.desc ? " (" + a.desc + ")" : "") + "? Its Rule 43 reversal stops in every month.")) return;
        if (update(function (s) { s.assets.splice(n, 1); })) { buildAssets(); renderResults(); }
      });
      var desc = el("input", { type: "text", id: id("desc"), autocomplete: "off", placeholder: "e.g. CNC lathe, invoice no." });
      bindText(desc, function () { return a.desc; }, function (s, v) { s.assets[n].desc = v; });
      var inv = el("input", { type: "date", id: id("inv") });
      bindText(inv, function () { return a.inv; }, function (s, v) { s.assets[n].inv = v; });
      var use = el("select", { id: id("use") }, [el("option", { value: "", text: "Choose how it is used" })].concat(Object.keys(C.USES).map(function (k) { return el("option", { value: k, text: C.USES[k] }); })));
      use.value = a.use || "";
      var movedF = el("div", { class: "field" }, [el("label", { for: id("moved"), text: "Date it moved to common use" })]);
      var moved = el("input", { type: "date", id: id("moved") });
      bindText(moved, function () { return a.moved; }, function (s, v) { s.assets[n].moved = v; });
      movedF.appendChild(moved);
      movedF.hidden = !(a.use === "fromTaxable" || a.use === "fromExempt");
      use.addEventListener("change", function () {
        var v = use.value;
        // A move date belongs to a "moved" use only: clear it when the use goes back to common.
        if (update(function (s) { s.assets[n].use = v; if (v === "common" || v === "") s.assets[n].moved = ""; })) {
          movedF.hidden = !(v === "fromTaxable" || v === "fromExempt"); if (movedF.hidden) moved.value = ""; renderResults();
        }
      });
      var amts = el("div", { class: "row3" }, HEADS.map(function (h) {
        var i = el("input", { type: "text", inputmode: "decimal", id: id(h), autocomplete: "off", placeholder: "0 if none" });
        bindText(i, function () { return (a.a || {})[h]; }, function (s, v) { s.assets[n].a[h] = v; });
        return el("div", { class: "field" }, [el("label", { for: id(h), text: HN[h] + " on the invoice (A) ₹" }), i]);
      }));
      box.appendChild(el("div", { class: "asset" }, [
        el("div", { class: "asset-head" }, [el("h3", { text: "Capital good " + (n + 1) }), del]),
        el("div", { class: "row2" }, [el("div", { class: "field" }, [el("label", { for: id("desc"), text: "What it is" }), desc]), el("div", { class: "field" }, [el("label", { for: id("inv"), text: "Invoice date" }), inv])]),
        el("div", { class: "row2" }, [el("div", { class: "field" }, [el("label", { for: id("use"), text: "Use" }), use]), movedF]),
        amts,
        el("div", { id: "a" + n + "-msg", class: "msgs" }),
        el("details", { class: "sched", id: "a" + n + "-sch" }, [el("summary", { text: "60-month schedule" }), el("div", { id: "a" + n + "-schbody" })])
      ]));
    });
  }
  function renderAssets() {
    var d = clear($("a-dups")), pairs = C.lookAlikes(state.assets);
    if (pairs.length) d.appendChild(list("warns", pairs.map(function (p) { return "Capital goods " + (p[0] + 1) + " and " + (p[1] + 1) + " look like the same invoice typed twice: each one listed adds its own reversal."; }), "Check for duplicates:"));
    state.assets.forEach(function (a, n) {
      var m = $("a" + n + "-msg"), body = $("a" + n + "-schbody");
      if (!m) return;
      clear(m); clear(body);
      var c = C.checkAsset(a);
      if (c.errors.length) { m.appendChild(list("errors", c.errors, "Not counted until fixed (and the months it touches are blocked):")); return; }
      var notes = ["Counts from " + C.monthLabel(C.idxYm(c.startIdx)) + " to " + C.monthLabel(C.idxYm(c.lastIdx)) + " (life month 1 is " + C.monthLabel(C.idxYm(c.invIdx)) + ")."].concat(c.warnings);
      if (c.quarters) notes.push("Tie = " + c.tiePoints + "% of A (" + c.quarters + " quarter" + (c.quarters > 1 ? "s" : "") + " or part before the move): " + HEADS.filter(function (h) { return c.A[h] > 0n; }).map(function (h) { return HN[h] + " " + money(c.tie[h]); }).join(", ") + ", added in " + C.monthLabel(C.idxYm(c.startIdx)) + ".");
      m.appendChild(list("fine", notes));
      var s = C.assetSchedule(a), rows = s.rows.map(function (r) {
        return el("tr", {}, [el("td", { "data-label": "Life month", class: "num", text: String(r.k) }), el("td", { "data-label": "Tax period", text: C.monthLabel(r.ym) }), el("td", { "data-label": "In Tc", text: r.inTc ? "Yes" : "No" })]
          .concat(HEADS.map(function (h) { return el("td", { "data-label": "Tm " + HN[h], class: "num", text: plain(r.tm[h]) }); })));
      });
      var head = el("tr", {}, [el("th", { class: "num", text: "Life month" }), el("th", { text: "Tax period" }), el("th", { text: "In Tc" })].concat(HEADS.map(function (h) { return el("th", { class: "num", text: "Tm " + HN[h] + " ₹" }); })));
      body.appendChild(el("p", { class: "fine", text: "Tm is this asset's 1/60 share. Te for a month = E/F of that month × the month's total Tm, under tab 1 and tab 3." }));
      body.appendChild(el("div", { class: "tablewrap", tabindex: "0", role: "region", "aria-label": "60-month schedule, capital good " + (n + 1) }, [el("table", { class: "grid stack" }, [el("thead", {}, [head]), el("tbody", {}, rows)])]));
    });
    var out = clear($("a-res")), r42 = C.computeMonth(state, fy, ym), ratio = r42.status === "ok" ? r42.ratio : null;
    var r = C.rule43Month(state, ym, ratio);
    if (r.errors.length) { out.appendChild(list("errors", r.errors, "Rule 43 cannot be worked out until these are fixed:")); return; }
    if (!r.lines.length) { out.appendChild(el("p", { class: "fine", text: "No listed capital good is in common use in " + C.monthLabel(ym) + "." })); return; }
    out.appendChild(el("ul", {}, r.lines.map(function (l) {
      return el("li", { text: "Capital good " + (l.n + 1) + (l.desc ? " (" + l.desc + ")" : "") + ": life month " + l.k + " of 60" + (l.inTc ? "" : ", not in Tc") + (HEADS.some(function (h) { return l.tie[h] > 0n; }) ? ", Tie added this month" : "") });
    })));
    if (!ratio) out.appendChild(el("div", { class: "warns", text: "Te needs this month's E/F: finish tab 1 for " + C.monthLabel(ym) + " first." }));
    out.appendChild(el("p", { class: "fine", text: "All amounts are in ₹, rupees and paise." }));
    HEADS.forEach(function (h) {
      var x = r.heads[h];
      if (x.tc === 0n && x.tie === 0n) return;
      out.appendChild(el("h3", { text: HN[h] }));
      out.appendChild(el("div", { class: "working" }, [
        wline("Tc =", plain(x.tc)),
        wline("Tm = Tc ÷ 60 =", plain(x.tm) + " (summed asset by asset)"),
        wline("Te = (E ÷ F) × Tm =", ratio ? "(" + plain(ratio.e) + " ÷ " + plain(ratio.f) + ") × " + plain(x.tm) + " = " + plain(x.te) : "needs E/F"),
        x.tie > 0n ? wline("Tie =", plain(x.tie)) : null
      ]));
    });
  }

  // ---------- Table 4(B) ----------
  function render4B() {
    var out = clear($("b-res")), b = C.month4B(state, fy, ym);
    if (b.status === "empty") { out.appendChild(el("p", { class: "fine", text: "Nothing entered for " + C.monthLabel(ym) + " under tab 1 yet. Even a month with only capital goods needs its E and F." })); return; }
    if (b.status !== "ok") { out.appendChild(list("errors", b.errors, "No Table 4(B)(1) figure until these are fixed:")); return; }
    var w = list("warns", b.r42.warnings); if (w) out.appendChild(w);
    var lines = [
      ["T1 + T2 + T3 (credit not available, shown in 4(A))", "inelig"],
      ["Rule 42: D1 + D2", "r42"],
      ["Rule 43: Te", "te"],
      ["Rule 43: Tie (moved from exempt-only use)", "tie"]
    ];
    var rows = lines.map(function (l) {
      return el("tr", {}, [el("td", { "data-label": "Line", text: l[0] })].concat(HEADS.map(function (h) { return el("td", { "data-label": HN[h] + " ₹", class: "num", text: plain(b.heads[h][l[1]]) }); })));
    });
    rows.push(el("tr", { class: "total" }, [el("td", { "data-label": "Line", text: "Table 4(B)(1) to type in" })].concat(HEADS.map(function (h) { return el("td", { "data-label": HN[h] + " ₹", class: "num", text: plain(b.heads[h].total) }); }))));
    var head = el("tr", {}, [el("th", { text: "Line" })].concat(HEADS.map(function (h) { return el("th", { class: "num", text: HN[h] + " ₹" }); })));
    out.appendChild(el("div", { class: "tablewrap", tabindex: "0", role: "region", "aria-label": "Table 4(B)(1) for the month" }, [el("table", { class: "grid stack" }, [el("thead", {}, [head]), el("tbody", {}, rows)])]));
    out.appendChild(el("p", { class: "fine", text: b.r42.in4A ? "T1 + T2 + T3 are included because you ticked that Table 4(A) shows the whole of T." : "T1 + T2 + T3 are left out because you said Table 4(A) does not include them." }));
    if (HEADS.some(function (h) { return b.heads[h].tie > 0n; })) out.appendChild(el("p", { class: "tag-reading", text: "Tie: the rule says it is added to the output tax liability. This tool puts it with the other Rule 43 figures in 4(B)(1). That is a reading of the rule, so ask your adviser." }));
  }

  // ---------- true-up ----------
  function renderTrueUp() {
    var y = state.years[fy] || { rate: R.INTEREST_50_1 }, out = clear($("t-res"));
    var t = C.trueUp(state, fy);
    if (t.status !== "ok") { out.appendChild(list("errors", t.blockers, "The true-up needs all twelve months worked out. Still missing:")); return; }
    out.appendChild(el("p", {}, ["Year's E/F = " + plain(t.e) + " ÷ " + plain(t.f) + " = " + C.fmtRatio(t.e, t.f)]));
    out.appendChild(el("p", { class: "fine", text: "All amounts are in ₹, rupees and paise." }));
    if (t.filedMonths) out.appendChild(el("p", { class: "fine", text: t.filedMonths + " month(s) use the amount you said was reversed as filed, in place of this tool's monthly figure." }));
    // A month edited after its return was filed would otherwise be counted at the new figure with no word.
    if (t.filedMonths < 12) out.appendChild(el("div", { class: "warns", text: (12 - t.filedMonths) + " month(s) are counted at this tool's current figure, as if that is what was reversed. If you changed a month after filing its return, type what you actually reversed under \"D1 + D2 reversed as filed\" for that month." }));
    var L = [["C2 for the year", "c2"], ["C2 in months with non-business use", "c2nb"], ["D1 for the year = E/F × C2", "d1"], ["D2 for the year = 5% × C2 of those months", "d2"], ["D1 + D2 for the year", "final"], ["Reversed month by month", "monthly"], ["Difference", "diff"]];
    var rows = L.map(function (l) { return el("tr", { class: l[1] === "diff" ? "total" : null }, [el("td", { "data-label": "Line", text: l[0] })].concat(HEADS.map(function (h) { return el("td", { "data-label": HN[h] + " ₹", class: "num", text: plain(t.heads[h][l[1]]) }); }))); });
    var head = el("tr", {}, [el("th", { text: "Line" })].concat(HEADS.map(function (h) { return el("th", { class: "num", text: HN[h] + " ₹" }); })));
    out.appendChild(el("div", { class: "tablewrap", tabindex: "0", role: "region", "aria-label": "Year-end true-up" }, [el("table", { class: "grid stack" }, [el("thead", {}, [head]), el("tbody", {}, rows)])]));
    if (t.interestErr && HEADS.some(function (h) { return t.heads[h].diff > 0n; })) out.appendChild(el("div", { class: "warns", text: t.interestErr + "." }));
    var sept = "September " + (fy + 1);
    HEADS.forEach(function (h) {
      var x = t.heads[h], p;
      if (x.diff > 0n) {
        p = el("p", { class: "answer" }, [HN[h] + ": reverse ", el("strong", { text: money(x.diff) }), " in Table 4(B)(1) of a return no later than the one for " + sept + ". "]);
        if (x.interest !== null) {
          p.appendChild(document.createTextNode("Interest at " + y.rate + "% for " + t.days + " days (1 April " + (fy + 1) + " to " + C.fmtDate(t.pay) + "): "));
          p.appendChild(el("strong", { text: money(x.interest) }));
          if (t.draft) p.appendChild(el("span", { class: "draft", text: "DRAFT: rate not confirmed" }));
        }
      } else if (x.diff < 0n) {
        p = el("p", { class: "answer" }, [HN[h] + ": claim back ", el("strong", { text: money(-x.diff) }), " as credit in a return no later than the one for " + sept + ". ", el("span", { class: "tag-reading", text: "Table 4(A)(5) is this tool's reading of where it goes. Check it." })]);
      } else p = el("p", { class: "answer", text: HN[h] + ": no difference." });
      out.appendChild(p);
    });
  }

  function renderPrev() {
    var y = state.years[fy] || {}, m = clear($("prev-msg"));
    var errs = [], e = C.parseAmount(y.prevE), f = C.parseAmount(y.prevF);
    if (e.err) errs.push("E: " + e.err); if (f.err) errs.push("F: " + f.err);
    if (!errs.length && !e.blank && !f.blank && e.v > f.v) errs.push("E is more than F");
    if (!errs.length && !e.blank && !f.blank && f.v === 0n) errs.push("F is 0: give the last period that had turnover");
    var l = list("errors", errs); if (l) m.appendChild(l);
  }

  function renderResults() {
    document.querySelectorAll("[data-month-name]").forEach(function (n) { n.textContent = C.monthLabel(ym); });
    document.querySelectorAll("[data-fy-name]").forEach(function (n) { n.textContent = C.fyName(fy); });
    ["m-e", "m-f"].forEach(function (id) { var p = C.parseAmount($(id).value); $(id).setAttribute("aria-invalid", String(!!p.err)); });
    renderMonth(); renderYear(); renderAssets(); render4B(); renderTrueUp(); renderPrev();
  }
  function buildYear() {
    var y = state.years[fy] || {};
    $("prevE").value = y.prevE || ""; $("prevF").value = y.prevF || "";
    $("t-pay").value = y.payDate || ""; $("t-rate").value = y.rate === undefined ? R.INTEREST_50_1 : y.rate; $("t-rateok").checked = !!y.rateOk;
  }
  function buildAll() { fillMonths(); buildYear(); buildMonth(); buildAssets(); renderResults(); }

  function rulesTable() {
    var s = R.sources, rows = [
      ["CGST Rules, rule 42(1)", "C1 = T − (T1 + T2 + T3); C2 = C1 − T4; D1 = (E/F) × C2; C3 = C2 − (D1 + D2); worked out separately per tax head; a month with no turnover takes the last earlier period's E/F", s.rule42],
      ["CGST Rules, rule 42(1)(j)", "D2 = " + R.D2_PERCENT + "% of C2, only where common inputs are partly used for non-business purposes", s.rule42],
      ["CGST Rules, rule 42(2)", "Year-end recalculation by the September return; interest on an excess from 1 April to payment, at the section 50(1) rate", s.rule42],
      ["CGST Rules, rule 43(1)(c)–(i)", "Useful life five years from the invoice; Tm = Tc ÷ " + R.LIFE_MONTHS + "; Te = (E/F) × Tm (the deleted Tr read as Tm); per tax head", s.rule43],
      ["CGST Rules, rule 43(1)(c) proviso", "Tie = " + R.TIE_POINTS_PER_QUARTER + " percentage points of A for every quarter or part of a quarter of exempt-only use", s.rule43],
      ["Notification 13/2017-Central Tax", "Section 50(1) interest " + R.INTEREST_50_1 + "% a year, from the original notification; editable and marked DRAFT until you confirm it", s.n13],
      ["Circular 170/02/2022-GST, para 4.3(B)", "Rule 42 and 43 reversals and section 17(5) credit go in GSTR-3B Table 4(B)(1)", s.c170]
    ];
    var tb = clear($("rules-table"));
    rows.forEach(function (r) {
      tb.appendChild(el("tr", {}, [el("td", { "data-label": "Rule", text: r[0] }), el("td", { "data-label": "Used", text: r[1] }), el("td", { "data-label": "Source" }, [el("a", { href: r[2].url, text: r[2].name }), " (" + R.checked + ")"])]));
    });
  }

  function showTab() {
    document.querySelectorAll("[data-tab]").forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.tab === tab)); });
    ["month", "assets", "table4b", "trueup", "help"].forEach(function (k) { $("p-" + k).hidden = k !== tab; });
  }

  // ---------- wiring ----------
  load();
  setupPickers();
  rulesTable();
  $("fy").addEventListener("change", function () {
    var mm = ym.slice(5); fy = +$("fy").value;
    ym = C.fyMonths(fy).filter(function (k) { return k.slice(5) === mm; })[0];
    buildAll();
  });
  $("ym").addEventListener("change", function () { ym = $("ym").value; buildMonth(); renderResults(); });
  [["m-e", "e"], ["m-f", "f"]].forEach(function (p) {
    $(p[0]).addEventListener("input", function () { var v = $(p[0]).value; if (update(function (s) { monthOf(s, ym)[p[1]] = v; })) renderResults(); });
  });
  $("m-nb").addEventListener("change", function () { var v = $("m-nb").value; if (update(function (s) { monthOf(s, ym).nonBiz = v; })) renderResults(); });
  $("m-4a").addEventListener("change", function () { var v = $("m-4a").checked; if (update(function (s) { monthOf(s, ym).in4A = v; })) renderResults(); });
  [["prevE", "prevE"], ["prevF", "prevF"]].forEach(function (p) {
    $(p[0]).addEventListener("input", function () { var v = $(p[0]).value; if (update(function (s) { yearOf(s, fy)[p[1]] = v; })) renderResults(); });
  });
  $("t-pay").addEventListener("change", function () { var v = $("t-pay").value; if (update(function (s) { yearOf(s, fy).payDate = v; })) renderResults(); });
  // A confirmed rate stops being confirmed the moment it is edited.
  $("t-rate").addEventListener("input", function () { var v = $("t-rate").value; if (update(function (s) { var y = yearOf(s, fy); y.rate = v; y.rateOk = false; })) { $("t-rateok").checked = false; renderResults(); } });
  $("t-rateok").addEventListener("change", function () { var v = $("t-rateok").checked; if (update(function (s) { yearOf(s, fy).rateOk = v; })) renderResults(); });
  $("a-add").addEventListener("click", function () {
    if (update(function (s) { s.assets.push({ id: "a" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), desc: "", inv: "", use: "", moved: "", a: { igst: "", cgst: "", sgst: "" } }); })) {
      buildAssets(); renderResults(); var d = $("a" + (state.assets.length - 1) + "-desc"); if (d) d.focus();
    }
  });
  document.querySelectorAll("[data-tab]").forEach(function (b) { b.addEventListener("click", function () { tab = b.dataset.tab; showTab(); }); });
  document.querySelectorAll("[data-print]").forEach(function (b) { b.addEventListener("click", function () { window.print(); }); });
  $("d-export").addEventListener("click", function () { download(JSON.stringify(state, null, 1), "itc-reversal-working.json"); flash("Exported. The file holds only the figures you typed, no names or GSTIN."); });
  $("d-import").addEventListener("change", function () {
    var f = this.files && this.files[0], input = this;
    if (!f) return;
    var rd = new FileReader();
    rd.onload = function () {
      input.value = "";
      var o; try { o = JSON.parse(rd.result); } catch (e) { flash("Not imported: “" + f.name + "” is not readable JSON. Nothing was changed.", true); return; }
      var v = C.validateState(o);
      if (v.err) { flash("Not imported: " + v.err + ". Nothing was changed.", true); return; }
      if (!confirm("Replace everything in this browser with the contents of “" + f.name + "”?")) return;
      try { localStorage.setItem(KEY, JSON.stringify(v.state)); } catch (e) { flash("Not imported: the browser refused to store it (" + e.message + ").", true); return; }
      load(); buildAll(); flash("Imported “" + f.name + "”.");
    };
    rd.onerror = function () { flash("Not imported: the file could not be read. Nothing was changed.", true); };
    rd.readAsText(f);
  });
  $("d-clear").addEventListener("click", function () {
    if (!confirm("Delete every month, capital good and setting stored in this browser? Export first if you may need them.")) return;
    try { localStorage.setItem(KEY, JSON.stringify(C.emptyState())); } catch (e) { flash("Not cleared: " + e.message, true); return; }
    load(); buildAll(); flash("Cleared.");
  });
  // Another tab of this browser saved: show its data rather than overwrite it with stale data from this one.
  window.addEventListener("storage", function (e) { if (e.key === KEY) { load(); buildAll(); flash("Updated from another tab of this browser."); } });
  showTab();
  buildAll();
})();
