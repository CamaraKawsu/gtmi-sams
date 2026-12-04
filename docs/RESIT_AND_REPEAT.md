# Resit and repeat

Source: GTMI Rules and Regulations, sections 12 and 13, and the registrar's rule for CTE.

| Module score (whole marks) | Decision | Fee |
|---|---|---|
| 80 and above | Pass | none |
| 66 to 79 | Resit examination | D 500 |
| 0 to 65, CIT and DIT (and other module-based programmes) | Repeat the module (re-register) | D 1,000 per module |
| 0 to 65, CTE | Repeat the whole course | the full course fee again (D 3,500) |
| 0 to 65, VED, GRD, MMD, CYS | Repeat the whole course by readmission | the full course fee again |

- Scores are whole marks: 65 is a repeat, 66 is the first resit mark.
- The fee is paid in full, at the bank, before the resit assessment or re-registration.
- The decision is shown only on **published** results, never on a draft preview.
- Cisco programmes (ITE, CCNA) are marked inside Cisco's own system, so GTMI does not flag them.
- The student sees a RESIT or REPEAT tag with the fee next to the failed module, and a "What you need to do next" box with the total. The admin results grid shows the same tags. Repeating the whole course (CTE) is one fee, not one per module.
- Not yet built: recording the resit or repeat fee as a payment and tracking the resit attempt itself. For now the office records the bank payment in Fees and payments.
- Rule lives in `src/lib/policies.js` (`remedialFor`), tested in `src/lib/policies.test.js`.

## Fee tracking (built)
The office records a resit or repeat fee in **Fees and payments → Resit and repeat fees** (admin only). It is stored in its own table (`RemedialFee`), never in tuition payments, so it cannot change a student's tuition balance. The amount must match the rule exactly and each failed module can be paid once. These payments appear in the Finance report and Excel workbook. The migration `20261203000000_remedial_fees` creates the table on the next deploy; check the Render log for it.

A whole-course repeat pays the course fee only. The D200 application fee is not charged again.
