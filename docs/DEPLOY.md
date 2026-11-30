# Putting GTMI SAMS live (free): Render + TiDB Cloud

Plan: the website runs on **Render** (free web service, no card), and the data lives in **TiDB Cloud Starter** (free MySQL-compatible database, no card). Total cost: 0. Allow about 60 to 90 minutes the first time.

Free-tier limits to know (checked November 2026; they change, so recheck before the demo):
- Render free web services **sleep after 15 minutes without visitors** and take about a minute to wake. A free monitor (step 7) keeps it awake.
- Render gives 750 free hours a month, enough for one always-awake service.
- TiDB Starter free: 5 GiB storage and 50 million request units a month, which is far more than SAMS needs.

## 1. Put the project on GitHub
1. Create a free account at github.com and a **private** repository called `gtmi-sams`.
2. In the project folder (the one with `package.json`), run:
   ```
   git init
   git add .
   git commit -m "GTMI SAMS"
   git branch -M main
   git remote add origin https://github.com/YOUR-NAME/gtmi-sams.git
   git push -u origin main
   ```
3. Check that `.env` is NOT in the repository (it is listed in `.gitignore`). Never upload real passwords.

## 2. Create the database (TiDB Cloud)
1. Sign up at tidbcloud.com and create a **Starter** cluster (free). Pick a region near you.
2. Open the cluster, click **Connect**, choose **Prisma** or **General**, and note the host, port (4000), user and password. Generate the password and save it.
3. Create the database: open **SQL Editor** and run `CREATE DATABASE sams;`
4. Your connection string is:
   ```
   mysql://USER:PASSWORD@HOST:4000/sams?sslaccept=strict
   ```
   If the password has special characters (such as `@` or `#`), replace them with percent codes (`@` is `%40`, `#` is `%23`).

## 3. Create the website (Render)
1. Sign up at render.com with your GitHub account.
2. **New > Blueprint**, choose the `gtmi-sams` repository. Render reads `render.yaml`.
3. When asked for values, set:
   - `DATABASE_URL` = the connection string from step 2
   - `CLIENT_ORIGIN` and `VERIFY_BASE_URL` = leave blank for now
4. Click **Apply**. The first build takes about 5 to 10 minutes. On start it creates all the tables (`prisma migrate deploy`) and adds the Cisco programmes.
5. When it is live, copy the address (for example `https://gtmi-sams.onrender.com`). Then in Render, open the service > **Environment** and set both `CLIENT_ORIGIN` and `VERIFY_BASE_URL` to that address, with no trailing slash. Save; it restarts.

## 4. Check it is alive
Open `https://YOUR-ADDRESS/api/health?db=1`. You should see `{"ok":true,"db":true,...}`. Then open `https://YOUR-ADDRESS/apply.html`, the public page.

If `db` is false or the build fails, read the **Logs** tab in Render and send me the last 20 lines.

## 5. Create the real administrator
Render's free plan has no shell, so run this on your own computer, pointing at the live database. In Command Prompt, in the project folder:
```
set DATABASE_URL=mysql://USER:PASSWORD@HOST:4000/sams?sslaccept=strict
set ADMIN_EMAIL=you@example.com
set ADMIN_PASSWORD=a-long-password-of-your-choice
set ADMIN_NAME=Your Full Name
npm run create:admin
```
Then sign in at `https://YOUR-ADDRESS/` with that email and password. The live site has **no demo accounts**, so nobody can guess a default password.

## 6. Set up the real data
Sign in as admin and set the CTE, CIT and DIT fees, add instructors and so on. For the lecturer's demonstration you can add a few clearly fictitious students (use names such as "Demo Student") rather than real people's data.

## 7. Keep it awake (free)
1. Sign up at uptimerobot.com (free).
2. Add a monitor: type **HTTP(s)**, URL `https://YOUR-ADDRESS/api/health`, interval **5 minutes**.
3. This stops Render's free sleep, so the first visitor does not wait a minute.

## 8. Backups
- TiDB Starter free has no scheduled backups. Once a week, and before the demo, export the data: in TiDB Cloud use **Import / Export > Export** (or run `mysqldump` from your computer), and keep the file somewhere safe.
- The code is already backed up on GitHub.

## 9. After you change the code
Commit and push to GitHub (`git add .`, `git commit -m "message"`, `git push`). Render rebuilds automatically.

## If the TiDB migration fails
SAMS is built for MySQL 8. TiDB is MySQL-compatible but not identical, and I could not test against a TiDB account from here. If the build log shows a migration error from TiDB, do not fight it: use **Railway** instead, which runs real MySQL (its trial lasts 30 days, enough to reach the deadline). Send me the error and I will give you the Railway steps.

## Security checklist before sharing the link
- [ ] The site opens over `https://`
- [ ] No `.env` file in GitHub
- [ ] Admin password is long and not used anywhere else
- [ ] No `@sams.local` demo accounts exist on the live site
- [ ] `/api/health?db=1` shows `db: true`

## Email notices to students (optional)

The **Notify students** button on a class saves a notice (students see it when they sign in), gives WhatsApp
and call links, and sends email when an email service is connected. Without one, everything except the emails works.

Free option: **Brevo** (300 emails a day).
1. Create a Brevo account, verify your sender email, then open **SMTP & API** and copy the SMTP login and key.
2. In Render, open the service, then **Environment**, and add:
   - `SMTP_HOST` = `smtp-relay.brevo.com`
   - `SMTP_PORT` = `587`
   - `SMTP_USER` = your SMTP login
   - `SMTP_PASS` = your SMTP key
   - `MAIL_FROM` = `GTMI <your verified sender email>`
3. Save. Render redeploys. Open **Classes**, choose **Notify students**, and the email box becomes available.

## Bank receipts

Applicants can attach a photo or PDF of the bank receipt. It is stored in the database (photos are shrunk to
under 1.5 MB first). The admin sees it with **View the bank receipt** in the approval dialog.

## Online admission (two steps)
1. Applicant starts online (Step 1). Where the D200 application fee applies, they pay at the bank and upload the slip.
2. An administrator verifies the fee against the bank record on the Applications screen; the system issues an application code (GTMI-XXXX-XXXX) and sends it by email (if SMTP is set up) or by a ready-made WhatsApp message.
3. The applicant enters email + code under "Continue my application" (Step 2), completes details, uploads documents and the tuition slip (at least 50%).
4. The administrator approves, which places the student in a class group.

Optional setting: `PUBLIC_URL` (for example `https://gtmi-sams.onrender.com`) is the address placed in the code message.
Who pays the application fee is set in `src/lib/policies.js` (`ADMISSION_FEE_PROGRAMMES`).
