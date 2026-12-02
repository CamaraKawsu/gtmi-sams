# Demo data

The live site has no demo accounts by default. To show the system with real-looking data, set these on Render (Environment) and redeploy:

- `SEED_DEMO` = `true`
- `DEMO_PASSWORD` = a password of at least 10 characters

On the next start the system adds, once and only what is missing:

- Student `demo.student@gtmi.demo`: matric `DEMO/CTE/001`, in class `CTE-DEMO` (CTE, active), with 4 published modules, 1 in progress and the rest not started, plus 12 weeks of attendance (about 92%).
- Lecturer `demo.lecturer@gtmi.demo`, teaching those modules.

Demo students (matric starting `DEMO/`) are left out of the finance report. To switch off, remove `SEED_DEMO`; the demo records stay until deleted from the Students screen. Do not give the demo password to anyone outside the demo.

- Administrator `demo.admin@gtmi.demo`: a full ADMIN account for showing the supervisor the admin side. It can see and change real data, so give it only to people you trust, and remove `SEED_DEMO` and deactivate the account (Users screen or database) when the review is over.
