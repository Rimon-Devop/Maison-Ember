# ADR-020: Reports
Status: **accepted under the owner's standing approval, 26 Dec 2026**.

## Decisions
1. **Every number is computed when somebody asks,** from the same rows the other pages use. There are no stored totals that could go out of date. A report covers at most 92 days, which keeps this fast enough.
2. **One report has one currency.** It covers one restaurant, or all restaurants of one currency in which the person has the right. Pounds and euros are never converted or added up.
3. **A day is a day on the restaurant's own clock.** A day on which the clocks change has 23 or 25 hours, also in the open hours.
4. **Table use** is the booked time of all tables divided by the time they could be used. Closed dates and blocked tables are left out. A group at two tables counts for both. Time outside the opening hours does not count. With no open hours the answer is "N/A", not zero.
5. **The number of guests is a separate figure.** Two guests at a table for four use the whole table.
6. **Money** is what guests paid minus what they got back, on the day each happened. A deposit or an online payment counts when it is captured. The line that later moves it to a bill does not count again. A voucher counts when it is used, not when it is issued.
7. **The average order** uses finished orders only, with tax and after discounts.
8. **CSV files** have fixed columns without guest names. Text that a spreadsheet could read as a formula gets an apostrophe in front. Each download is recorded. The database makes the file, so its rules cannot be skipped.
9. **One colour for one measure.** Charts have a single measure and axis, can be read with a keyboard, and have the same numbers in a table.
10. **Demos start with four weeks of invented history.** Otherwise their reports would be empty. The history follows from the date and the table, so every demo looks alike. It holds no names.
11. **"Guest list" is no longer announced in the staff menu.** No requirement asks for it, and a list of guests would keep more personal data than the site needs.

## Known limits
Opening hours and tables have no history, so past days use today's. Table use counts the planned time of a visit, not the time at which guests really left.
