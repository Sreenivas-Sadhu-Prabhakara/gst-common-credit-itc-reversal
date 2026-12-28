# GST common-credit reversal calculator (CGST Rules 42 & 43)

A free, offline, single-page tool. It works out how much common input tax credit (ITC) an Indian GST-registered business must reverse when it makes both taxable and exempt supplies. Part of **Open MSME**, open-source tools for micro and small businesses in India and the Philippines.

## What it does

- **Rule 42, every month.** You enter T, T1, T2, T3 and T4 for each tax head (IGST, CGST, SGST/UTGST), plus the month's exempt turnover E and total turnover in the State F. The tool works out C1, C2, D1 = (E/F) × C2, D2 = 5% of C2 (only when you answer that common credit is partly used for non-business purposes) and C3. Each step is printed with its numbers.
- **Rule 43, every month.** A list of common-use capital goods, each with the tax on its invoice (A). Each asset gets a 60-month schedule starting with its invoice month. Tm = Tc ÷ 60 and Te = (E/F) × Tm. An asset moved from exempt-only use to common use adds a one-time Tie at 5 percentage points for every quarter, or part of a quarter, before the move.
- **GSTR-3B Table 4(B)(1).** For each month and head: D1 + D2, Te, Tie, and T1 + T2 + T3 if Table 4(A) shows the whole of T. Together these make the figure to type into 4(B)(1).
- **Rule 42(2) year-end true-up.** D1 and D2 are worked out again from the year's C2, E and F and compared with the monthly reversals (or with what you say you actually filed). The excess is reversed with section 50(1) interest from 1 April to the payment date. A shortfall is claimed back. Capital goods are not trued up.
- A month with no turnover uses the last earlier period's E/F, and says which period it used. Results can be printed, and the working can be exported and imported as a JSON file.

## Who it is for

Small manufacturers, traders, clinics, builders (not apartment construction, see below) and agri-traders who make both taxable and exempt or nil-rated supplies. Also their accountants.

## Rules it implements

| Rule | What the tool uses | Source | Read on |
|---|---|---|---|
| CGST Rules, rule 42(1) | C1 = T − (T1+T2+T3); C2 = C1 − T4; D1 = (E/F) × C2; C3 = C2 − (D1+D2); per tax head; a month with no turnover uses the last earlier period's E/F | https://taxinformation.cbic.gov.in/content/html/tax_repository/gst/rules/cgst_rules/active/chapter5/rule42_v1.00.html | 2026-12-29 (and law_check of 2026-12-22) |
| CGST Rules, rule 42(1)(j) | D2 = 5% of C2, only with non-business use | same | 2026-12-29 |
| CGST Rules, rule 42(2) | Year-end recalculation by the September return; interest on an excess from 1 April to payment, at the section 50(1) rate | same | 2026-12-29 |
| CGST Rules, rule 43(1)(c)–(i) | Life five years from the invoice; Tm = Tc/60; Te = (E/F) × Tm, with the deleted term Tr read as Tm; per tax head | https://taxinformation.cbic.gov.in/content/html/tax_repository/gst/rules/cgst_rules/active/chapter5/rule43_v1.00.html | 2026-12-29 |
| CGST Rules, rule 43(1)(c) first proviso | Tie = 5 percentage points of A per quarter or part of a quarter of exempt-only use | same | 2026-12-29 |
| Notification 13/2017-Central Tax, 28 June 2017 | Section 50(1) interest 18% a year (editable; marked DRAFT until the operator confirms it) | https://gstcouncil.gov.in/sites/default/files/2024-04/notfctn-13-central-tax-english.pdf | 2026-12-29 |
| Circular 170/02/2022-GST, 6 July 2022, para 4.3(B) | Rule 42 and 43 reversals and section 17(5) credit go in GSTR-3B Table 4(B)(1) | https://www.gstcouncil.gov.in/sites/default/files/2024-06/cir-170-02-2022-cgst.pdf | 2026-12-29 |

All these figures live in one file, `assets/rules.js`.

## Install and run

It is a static page with no build step, no dependencies and no network calls. Serve the folder and open it:

```sh
python3 -m http.server 8137
```

Then visit <http://localhost:8137/>. Tests: `node --test`.

## Scope and accuracy

What the tool decides on its own, all of it also stated on the page:

- **Te uses Tm in place of Tr.** Tr's definition was deleted from rule 43 in 2020, and this is the practical reading.
- **The 60 months run from the invoice month** through the 59 months after it. Each month's share is rounded so that the 60 shares add up to A exactly.
- **Tie is shown in Table 4(B)(1)** in the month of the move, taken as the month the credit is claimed. The rule says it is "added to the output tax liability", so ask your adviser where it belongs.
- **Interest days** count both 1 April and the payment day, on a 365-day year.
- **A year-end credit back is shown for Table 4(A)(5).** The circular names that row only for reclaims of 4(B)(2) reversals, not for this true-up, so it is marked as unverified.
- **Rule 43's "applicable interest"** on Te is not worked out, because the rule does not say from when it runs.
- **Rounding:** each division rounds half up to the paisa, once per tax head. Money is held as whole paise (BigInt), never as floating point.

What it does not do:

- Construction of apartments (Schedule II paragraph 5(b)), where E/F is by carpet area per project.
- Compensation cess, rule 38 (banks), and the 4(B)(2) and 4(D) rows.
- Deciding what counts as exempt supply. You type E and F; section 17(3) and the rules' Explanations decide what belongs in them.
- Quarterly (QRMP) tax periods: periods are months.
- Years before 2020-21.
- Filing anything. It is a working paper and does not make anyone compliant.

The CGST, IGST and UTGST Amendment Bills 2026 (introduced 21 December 2026) are not law. The tool follows the rules in force today.

## Your data

Everything is stored in the browser's local storage for this page's address, on this device. Anyone using that browser profile can read it. Nothing is sent anywhere. Other tabs of the same browser share the data; other devices do not, so use Export and Import. The tool asks for no GSTIN, name or invoice number (the description field is free text: keep identifiers out of it if you share the export). A stored working that cannot be read is refused with a message and is never silently replaced.

MIT licensed.
