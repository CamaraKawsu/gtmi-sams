# GTMI SAMS — Smart Academic Management System

Final year project, BSc Computer Science, University of The Gambia.
Kawsu Camara — 22316063. Supervisor: Mr. Abdourahman Baldeh.

Named and scoped for the Gambia Telecommunications and Multimedia Institute
(GTMI) specifically — not framed as a generic system for every TVET
institution — on the advice of the supervising lecturer, since the design,
grading model, and transcript format are all validated against GTMI's own
documents, not a general claim about institutions this project never
obtained data from.

Academic administration at Gambian TVET institutions runs on disconnected
spreadsheets. Results are compiled by hand, transcripts are typed one at a
time, and no record exists of who changed a score. This is a web-based system
that connects registration, attendance, assessment, results, and transcripts
into one place, built for modest hardware and unreliable connections.

---

## Get it running

You need Node.js 20 or newer, Docker, and Git.

```bash
# 1. Start MySQL
docker compose up -d

# 2. Install and configure
npm install
cp .env.example .env
```

Open `.env` and replace both JWT secrets with long random strings. Generate
them with:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

```bash
# 3. Create the database tables
npx prisma migrate dev --name init

# 4. Load synthetic data
npm run seed

# 5. Run
npm run dev
```

Check it: <http://localhost:4000/api/health>

Sign in with `admin@sams.local` / `ChangeMe123!`. Change these before the
system goes anywhere near real data.

```bash
npm test              # grading engine tests
npx prisma studio     # browse the database in a GUI
```

---

## What is already here

| Piece | File | State |
|---|---|---|
| Data model | `prisma/schema.prisma` | Complete — read the design notes at the bottom |
| Grading engine | `src/lib/grading.js` | Working, 20 passing tests, matched against real transcripts |
| Authentication | `src/routes/auth.js` | JWT + refresh, Argon2id, rate limited |
| Access control | `src/middleware/auth.js` | Server-enforced by role |
| Audit trail | `src/lib/audit.js` | Working, wired into every write below |
| Students API | `src/routes/students.js` | Full CRUD — **copy this file as your pattern** |
| Programmes API | `src/routes/programmes.js` | List and create |
| Courses API | `src/routes/courses.js` | Full CRUD |
| Offerings API | `src/routes/offerings.js` | Create, list, self-service registration, roster |
| Scores API | `src/routes/scores.js` | Bulk grid upsert, publish-and-freeze workflow |
| Fee engine | `src/lib/fee.js` | Working, 12 tests validated against real Fee Sheet rows |
| Fees API | `src/routes/fees.js` | Record payments, per-student position, dashboard |
| Attendance API | `src/routes/attendance.js` | Weekly sessions, bulk class marking |
| Transcript template | `templates/transcript.html` | Matches the real GTMI layout, values verified |
| Synthetic data | `prisma/seed.js` | 40 students, real DIT 303 modules, fees, scores |

---

## Rolling enrolment (no semesters)

GTMI admits students throughout the year. Applicants are approved into the
programme's open **class** (cohort, e.g. `DIT-2026-02`, status FORMING). When
about 20 are admitted the admin presses **Start class**: the system sets the
start date, calculates the end date from the programme duration (CTE and CIT
3 months, DIT 6 months), creates the module offerings and registers every
student. Students admitted to a class that is already running are registered
for its modules immediately. A finished class is marked COMPLETED.
`COHORT_MIN_STUDENTS` (default 20) sets the threshold.

## First sign-in and live smoke test

Accounts created or reset by an admin get a random one-time password and are
flagged `mustChangePassword`. Until the person chooses their own password
(8+ characters, a letter and a number) the server refuses every other request
with `PASSWORD_CHANGE_REQUIRED`. Seed accounts are not flagged.

`npm run smoke` runs checks against the RUNNING server and its real database:
sign-in as admin, instructor and a throwaway student, the forced password
change, role boundaries, classes, offerings, attendance and the student portal.
Start the server first (`npm start`), run it in a second terminal, and fix
anything marked FAIL before a demo.

## Finance and EMIS — real, working, and explicitly BONUS

**Decision recorded:** this stays out of the marked deliverable. Section 5 of
the proposal already lists fee and financial management as out of scope, and
EMIS/MoBSE compliance was never in the proposal at all — adding either as
Core this late would risk the project timeline for no gain in front of an
examiner, who is marking against the proposal you had approved, not against
what a real institution happens to also need. Everything below is left in
place, tested, and working, purely because it was already built correctly.
**Do not extend it, route it into the frontend, or demo it as a feature
before every Core item in Section 5 is finished.** If you finish early, it's
a genuinely strong "beyond the brief" addition to show at your defence.

A second real document (`GTMI_DIT_FinalPrint...xlsx`) turned out to be a full
finance and compliance system already in production use for DIT Class Group
4: a Fee Sheet, a Payment Dashboard, weekly attendance registers, and — this
part the proposal never anticipated — EMIS/MoBSE regulatory export sheets
(Student Enrolment, Staff Register, Programme register, Institution register,
Scholarship register, Graduation register). This is a real national
reporting requirement, not an internal convenience.

**`src/lib/fee.js`** reproduces the sheet's own logic, one function per
formula column, and is tested against real rows from the workbook:
`computeTotalPaid`, `computeBalance`, `computeFeeStatus`. The status rule has
a precedence worth knowing, confirmed from a real edge case in the data — a
student paid 9,000 of 9,500 and flagged sponsored still shows **SPONSORED**,
not NOT SETTLED:

```
1. SETTLED    if totalPaid >= feeAmount
2. SPONSORED  if the student has an active scholarship
3. NOT SETTLED otherwise
```

The spreadsheet hardcodes exactly two payment slots per student ("Payment 1",
"Payment 2") — an Excel layout limit, not a business rule. The schema's
`Payment` model instead allows any number of payments per student, and
`computeTotalPaid` sums whatever is there; it reduces to the sheet's own
arithmetic when there happen to be only one or two.

`computeAttendancePercentage` confirms something easy to get wrong: the real
workbook guide states Late "counts toward attendance total" — i.e. counts as
attended, the same as Present. Only Absent reduces the percentage.

**New Prisma models**, documented inline in `schema.prisma`: `FeeStructure`,
`Payment`, `Scholarship`, `InstitutionProfile`, `EmisProfile`,
`GraduationRecord`. `Programme` gained ISCED-level and field-of-education
columns and `Lecturer` gained the EMIS staff fields, both taken directly from
the real register layouts.

**Not built, and staying that way:** an EMIS/MoBSE export endpoint that
reproduces the Student Enrolment, Staff Register, Programme, Institution, and
Graduation sheets exactly. Real, evidenced demand — GTMI already produces
these by hand — but it's a domain the proposal never budgeted for. The schema
is left in place (`InstitutionProfile`, `EmisProfile`, `GraduationRecord`) so
it costs one route file if you ever come back to it, but that route file is
not part of this project's plan.

`src/routes/students.js` is the template for every other resource. It shows
pagination, Zod validation, role checks, soft delete, and audit-inside-a-
transaction. Follow it for anything not listed above.

### API reference for what's built

```
POST /api/auth/login                          { email, password }
POST /api/auth/refresh
POST /api/auth/logout

GET  /api/students?page=&pageSize=&search=    admin, lecturer
GET  /api/students/:id                        own record if student
POST /api/students                            admin
PATCH/DELETE /api/students/:id                admin

GET  /api/programmes
POST /api/programmes                          admin

GET  /api/cohorts                             admin, lecturer — classes, with admitted count
POST /api/cohorts                             admin — open a forming class
POST /api/cohorts/:id/start                   admin — needs ~20 students (or force);
                                               creates one offering per module,
                                               registers everyone, sets end date
POST /api/cohorts/:id/complete                admin — class finished

GET  /api/courses?programmeId=
GET  /api/courses/:id
POST /api/courses                             admin
PATCH/DELETE /api/courses/:id                 admin

GET  /api/offerings?cohortId=&lecturerId=     lecturer sees only their own
GET  /api/offerings/:id
POST /api/offerings                           admin — defaults components to
                                               GTMI's Assessment(60)+Exam(40)
POST /api/offerings/:id/register              admin or the student themself
GET  /api/offerings/:id/registrations         admin, lecturer — roster + scores

POST /api/scores                              admin, lecturer — bulk upsert,
                                               { scores: [{registrationId,
                                               componentId, rawScore}] }
POST /api/scores/offerings/:offeringId/publish  admin — freezes Results,
                                                 completes nothing by itself; the class is
                                                 closed with POST /api/cohorts/:id/complete

POST /api/fees/payments                       admin — record one payment
GET  /api/fees/students/:studentId             admin — one student's fee position
GET  /api/fees/dashboard?programmeId=          admin — the Payment Dashboard, live

POST /api/attendance/sessions                  admin, lecturer
POST /api/attendance/sessions/:id/mark         admin, lecturer — bulk, one
                                                request per class register
GET  /api/attendance/offerings/:offeringId/students/:registrationId
                                                admin, lecturer — % attended
```

---

## Build order — what's left (Core only — see the Bonus section above for
## what to deliberately leave alone until this list is done)

1. ~~Courses, offerings, registrations~~ — done, see above
2. ~~Attendance~~ — done, see the API reference above
3. **Results publishing** — wire `computeModuleTotal` / `computeAggregateAward`
   from `grading.js` to real `Score` rows, write the publish-and-freeze
   endpoint that creates immutable `Result` rows, freeze the class's results
4. **Score entry frontend** — the grid UI that calls `POST /api/scores` in
   one bulk request per save, not one request per cell
5. **Transcript rendering endpoint** — fill `templates/transcript.html` from
   a published `Result` and serve it; add Puppeteer for batch PDF generation
6. **Frontend shell** — React with Vite in a `client/` folder alongside this
   one; auth, role-based dashboards, the offerings/roster/score-entry screens

Everything after that is Secondary (timetable, reports, offline sync,
alerts — Section 5 of the proposal), and fees/EMIS/graduation are Bonus, not
Core. Do not start Secondary or Bonus work before this list is finished.

---

## Rules that are easy to break

**Never hard-delete an academic record.** Set `deletedAt` and filter
`deletedAt: null` in every query. A registrar will eventually need a record you
thought was finished with.

**A missing score is not a zero.** `Score.rawScore` is nullable. Null means the
lecturer has not entered it yet; zero means the student scored nothing.
Conflating them fails real students.

**A published result is frozen.** Never recompute a published result from live
scores — a typo corrected in 2027 would silently change a transcript printed in
2026. `Result` stores its own copy of the credit hours and the grading scheme.

**Access control belongs on the server.** Hiding a menu item in React is not
security. Every route gets `requireRole`, and you will test this directly in
Week 11 by calling endpoints with a student token.

**Audit and write go in the same transaction.** Otherwise you get changes with
no record, or records of changes that were rolled back.

---

## The grading model — confirmed against real GTMI transcripts

GTMI does **not** use GPA or CGPA. Confirmed by reading the official CTE, CIT,
and DIT transcript templates: every module is marked Assessment (60) + Exam
(40) = Total (100), banded into FAIL (0–79) / PASS (80–89) / CREDIT (90–95) /
DISTINCTION (96–100), and a student's Overall Award is the plain average of
their module totals, banded the same way. No credit-hour weighting, because
GTMI programmes are short standalone certificates and diplomas, not
multi-year degrees carried forward across terms.

`src/lib/grading.js` was rebuilt around this and now exports
`computeModuleTotal`, `computeAggregateAward`, and the `GTMI_SCALE` constant.
Two of its tests (`grading.test.js`) reproduce the exact printed aggregate and
award from a real DIT and a real CTE transcript — 93.4 → A → CREDIT, and
94.9 → A → CREDIT — so if you ever edit the engine and those two tests break,
it no longer matches an issued transcript. Treat that as a hard stop.

The old GPA/CGPA functions (`computeGpa`, `computeCgpa`) are kept in the file
only in case a university-style partner programme is added later; DIT, CIT
and CTE do not use them. **Update Section 4 and Section 6 of your proposal**
to say "aggregate score and award classification" rather than "GPA/CGPA
computation" — this is a real finding worth stating explicitly in your report:
an initial design assumption was corrected once the real transcript document
was obtained, which is exactly the kind of evidence Section 10 asks for.

One data-quality finding already surfaced by the tests: the real CTE
transcript shows a module with an exam mark of 41 against a stated maximum of
40 (module 2, "Operating System Fundamentals"). `computeModuleTotal` allows
this through by default with a console warning rather than silently
"correcting" it — pass `{ strict: true }` to enforce the caps instead. Keep
this discrepancy for your Week 9 accuracy-validation chapter; it is direct
evidence that manual entry produces exactly the kind of error the project
exists to catch.

Still open, and still needing the registry's answer via the Grading Rules
Questionnaire in the Week 1 Starter Pack:
- The letter for a FAIL band — no sample transcript shows a failing module,
  so `"F"` in `GTMI_SCALE` is a placeholder.
- Whether a failing module is excluded from the aggregate average or dragged
  into it as-is (affects the Overall Award for a borderline student).
- Confirm the printed aggregate (93.4) is one decimal place and unrounded
  before the award band is applied — that's the current assumption.

`templates/transcript.html` is a print-ready HTML rebuild of the real
transcript layout, with `{{double-brace}}` placeholders for your backend to
fill. It has been checked against real DIT and CTE sample data and reproduces
the figures exactly. Open it in a browser and Print → Save as PDF to see it;
Puppeteer will render it the same way for batch generation in Week 10.

---

## Stack

Node.js · Express · MySQL 8 · Prisma · Argon2id · JWT · Zod · Docker.
Frontend will be React with Vite, TanStack Query, and Tailwind.

All free and open-source, no licensing cost, runs on a low-spec local server
so the institution is not dependent on continuous internet access.

## Dashboard, at-risk list and unpublish

- **Dashboard** (first screen): admin sees active students, running/forming classes, applications to review, average attendance, students below 85% or close to it, results published, and students per programme. Instructors see only their own classes' attendance. Endpoint: `GET /api/dashboard`.
- **Unpublish results** (admin, Scores screen): `POST /api/scores/offerings/:id/unpublish` removes a course's published totals so a wrong mark can be corrected and published again. A written reason is required and is saved with the removed figures in the audit log. Blocked once the class is COMPLETED.

## Public programmes page (apply.html)

- Two tracks: **ICT Programmes** (Level 1 CTE, Level 2 CIT, Level 3 DIT) and **Cisco Networking Academy** (IT Essentials, CCNA). Each card shows duration, fee, what you will learn, all modules, and the class that is forming ("Group 2 · 2026: 8 of 20 places filled").
- Page copy for each programme lives in `src/lib/catalog.js`. Fees and durations come from the database; if none is set the page says "on request".
- Add the Cisco programmes to an existing database with `npm run add:cisco` (safe to repeat). A fresh `npm run seed` already includes them. Then set their fee and duration on the Programmes screen.
- The page script is `frontend/js/apply.js`. Inline `<script>` blocks are blocked by the server's Content-Security-Policy, and a test guards against adding one.

## Academic year view and wrap-up period

- **Classes** is grouped by academic year (January to December, the year in the class code). Year tabs sit at the top, are built from the data plus the current year, and so update themselves: a new year's tab appears as soon as its first class is opened, and the current year is always selected first. A summary line shows running, forming and completed classes and students admitted for the selected year.
- **Official durations** are CTE 3 months, CIT 3 months and DIT 6 months. The end date is start + duration. Because public holidays and interruptions are made up afterwards, running classes also show **"wrap-up until"** (end date + 2 weeks). Change the 2 weeks with `COHORT_WRAP_UP_DAYS` in `.env`; it never changes the official end date.
- The public programmes page shows the official duration only, with a small note that classes may run about 2 weeks over to make up public holidays.

### Cisco programmes: courses and modules

Cisco Networking Academy structures each programme as **courses made of modules** (older versions of CCNA called the courses CCNA 1, 2, 3 or "semesters"; GTMI does not use semesters, so SAMS shows them as courses).

| Programme | Duration | Fee | Courses recorded in SAMS (register, marks, instructor) | Cisco modules inside |
|---|---|---|---|---|
| IT Essentials (ITE) | 4 months | 10,000 GMD | 1: IT Essentials | 14 |
| CCNA Networking (CCNA) | 6 months | 15,000 GMD | 3: CCNA 1 ITN, CCNA 2 SRWE, CCNA 3 ENSA | 17 + 16 + 14 = 47 |

The public page shows "1 course · 14 modules" and "3 courses · 47 modules" with a "View curriculum" list. `npm run add:cisco` sets these durations and fees (only where empty) and replaces any earlier topic-style rows that have no classes.

GTMI delivers Cisco Networking Academy courses in collaboration with Cisco: GTMI instructors teach, and each student has a Cisco Networking Academy account with online access to the course content, learning materials and exams. The public page says so on each Cisco card.

### Cisco certificates (hand-over tracking)

Marks and exams for Cisco courses stay in Cisco Networking Academy, so **SAMS does not take marks for Cisco courses** (the Scores screen hides them and the API refuses with a clear message). Cisco sends each certificate to GTMI, which prints it and hands it to the student. The **Certificates** screen (admin) tracks that:

1. Choose a Cisco class and select "Track this class's certificates" (one entry per student).
2. **Mark received** when the certificate arrives from Cisco (optional Cisco reference).
3. **Hand over…** when the student or a named representative collects it (the collector's name is required).

Every step is written to the audit log. The Dashboard shows how many certificates are ready to hand over and how many are still awaited. This adds a table: run `npx prisma migrate deploy` (migration `20261108230000_add_certificates`) and `npx prisma generate`.

## Payment, orientation and uniform rules (GTMI Student Rules and Regulations 2026)

SAMS enforces these rules from the official document (section numbers in brackets). Edit values in `src/lib/policies.js` or `.env`.

- **50% to join a class (6.1, 6.4).** Approving an application, enrolling a student directly, or placing a student with no class in one all require payments of at least 50% of the programme fee and the **bank deposit slip or transfer reference** (payments are made only at the bank, into the three official GTMI accounts; GTMI accepts no cash. Staff check the reference against the bank record. Students do not need to bring an official GTMI receipt). Below 50%, or with no receipt number, the server refuses and nothing is created. The programme needs a fee set first. `MIN_PAYMENT_PERCENT` in `.env` (default 50).
- **Orientation (1.4): CTE, CCNA and ITE only.** On **Classes**, an admin ticks who attended (Orientation button; the count shows in the Admitted column). **Start class is blocked until every admitted student has attended.** Change the list with `ORIENTATION_PROGRAMMES`.
- **Uniform (5.1, 5.2): CTE, CIT and DIT only.** Employed students (Government, Parastatal or recognised formal institution) are exempt with an official letter of employment; ticking "letter handed in" when approving or enrolling records the date. Cisco students are not in uniform. `UNIFORM_PROGRAMMES` in `.env`.
- **Public page** shows "Before you pay" (payment, uniform, employment proof, final payment, refunds, deferral), "Before your orientation session", and the resit and repeat fees (13). The application form has an employed checkbox (ICT programmes only) and a required "I have read the rules" box.
- **Not enforced by the system yet:** final payment one month before the course ends (6.2: `finalPaymentDue()` is ready), deferral re-admission fees (8), and resit/repeat fees (13). They are shown on the public page.
- Instructors are assigned per class when it is about to start, so the public page lists modules without instructor names.
- This needs `npx prisma migrate deploy` (migration `20261109090000_orientation_employment`) and `npx prisma generate`.


## Public page (v28): apply, pay at the bank, track, verify

`frontend/apply.html` (scripts in `frontend/js/apply.js`, required by the server's CSP):

- Hero, live "classes forming now" strip, GTMI background with real totals from `GET /api/public/stats` (zeros are hidden, nothing invented).
- **How to pay**: the three official bank accounts (copy buttons), a no-cash warning, and instructions. The application form can carry a payment declaration (bank, slip reference, amount, date) so staff verify faster.
- **Track my application**: reference (shown after applying) plus the email used, via `POST /api/public/track`. Shows stages and exactly why the applicant is waiting ("X of 20 admitted, Y more needed").
- **Verify a transcript**: code from the transcript, via `GET /api/public/verify/:code`. Also opens from the printed link `apply.html?verify=CODE`. Shows name, programme, serial and date only, never marks. Set `VERIFY_BASE_URL` to the public site address in production.
- **Transcript showcase** uses `frontend/img/transcript-sample.jpg` (a sample with a SAMPLE watermark).
- **Graduate stories** come only from `frontend/content/stories.json`. It ships empty, so the section stays hidden. Add real stories, with the graduate's permission:
  `[{"name":"Full name","programme":"DIT","role":"Network technician, Company","quote":"Their own words."}]`

## v29: official 2026 transcripts, trimmed public rules

- **Grades now match the official transcripts:** Fail 0-79 = F, Pass 80-89 = B, Credit 90-95 = B+, Distinction 96-100 = A+ (was A / A*). Migration `20261109150000_grade_letters` converts existing grading bands and published results. Run `npx prisma migrate deploy`.
- **Transcript print** (`GET /api/transcripts/:studentId/print`) uses the new design: logo, transcript number `GTMI/TR/<year>/<CODE>-G<group>-<seq>`, module competencies, start/end dates from the class, contact hours (CTE 72, CIT 144, DIT 240), grading table, signatories and a verification code. Wording per programme is in `src/lib/transcript-meta.js`. The two signature lines read "Course Coordinator" and "Registrar" (GTMI), with no names.
- `npm run add:cisco` now also keeps the official fees: ITE 10,000 GMD and CCNA 15,000 GMD (a new fee row is added if the latest one differs).
- **Public page:** history since 1991 and NAQAA accreditation, programme finder, fees at a glance, real transcript samples (`frontend/img/transcript-dit.jpg`, `transcript-cte.jpg`). Only the rules students need before orientation are shown; the rest are under "More student rules". Refunds, deferral and resit fees are deliberately not on the public page (they stay in the Student Rules and Regulations).

## v35: who prints what

- **CTE, CIT, DIT:** GTMI prints the official transcript from SAMS (`GET /api/transcripts/:studentId/print`), with a number and a verification code anyone can check on the public page.
- **ITE, CCNA (Cisco):** Cisco sends the certificate (modules, topics and skills covered). GTMI downloads it from Netacad and prints it; staff track it on the Certificates screen (Awaiting, Received, Handed over). SAMS does not print a transcript for Cisco students and says so if asked.

## v36: rounding and signatures

- **Rounding rule:** a decimal of .5 or above rounds up to the next whole mark before the grade is assigned (89.5 becomes 90, a Credit). Module totals, the programme average and the grading scheme (`roundBeforeGrade`, `decimalPlaces = 0`) all use it. Migration `20261112010000_round_half_up` updates existing grading schemes. Run `npx prisma migrate deploy`.
- Transcripts print **Course Coordinator** and **Registrar** on the signature lines, no names.


## v39: going live
See `docs/DEPLOY.md` for the free deployment (Render + TiDB Cloud). New in v39: `Dockerfile`, `render.yaml`, `.env.production.example`, `npm run create:admin` (first real administrator, no demo accounts), a production start-up check that refuses placeholder JWT secrets, and `/api/health?db=1`.

## v41
`npm run add:gtmi` creates CTE, CIT and DIT (modules, fees, open class, grading scale) on a new database. It runs automatically at start-up on the live site and is safe to repeat.
