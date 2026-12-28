/* Every statutory figure this tool uses, in ONE place, with where it comes from.
   Read against the official text on the date in `checked`. Change a figure here only from a new official source. */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.ItcRules = api;
})(this, function () {
  "use strict";
  var R42 = "https://taxinformation.cbic.gov.in/content/html/tax_repository/gst/rules/cgst_rules/active/chapter5/rule42_v1.00.html";
  var R43 = "https://taxinformation.cbic.gov.in/content/html/tax_repository/gst/rules/cgst_rules/active/chapter5/rule43_v1.00.html";
  return {
    checked: "2026-12-29",
    // Rule 42(1)(j): D2 = 5% of C2, only where common inputs are partly used for non-business purposes.
    D2_PERCENT: 5n,
    // Rule 43(1)(c) and (e): useful life five years from the invoice date; Tm = Tc / 60.
    LIFE_MONTHS: 60,
    // Rule 43(1)(c) first proviso: Tie at five percentage points for every quarter or part of a quarter.
    TIE_POINTS_PER_QUARTER: 5n,
    // Section 50(1) rate fixed by Notification 13/2017-Central Tax (28 June 2017). Read from the original
    // notification, not a consolidated text: the operator must confirm it before the interest figure loses DRAFT.
    INTEREST_50_1: "18",
    sources: {
      rule42: { name: "CGST Rules, rule 42", url: R42 },
      rule43: { name: "CGST Rules, rule 43", url: R43 },
      n13: { name: "Notification 13/2017-Central Tax, 28 June 2017 (section 50(1) rate)", url: "https://gstcouncil.gov.in/sites/default/files/2024-04/notfctn-13-central-tax-english.pdf" },
      c170: { name: "Circular 170/02/2022-GST, 6 July 2022, para 4.3(B): rules 42 and 43 reversals in Table 4(B)(1)", url: "https://www.gstcouncil.gov.in/sites/default/files/2024-06/cir-170-02-2022-cgst.pdf" }
    }
  };
});
