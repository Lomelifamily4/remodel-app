# Monthly restore test (about 30 minutes)

**Why:** a backup only counts if it can be put back. Once a month, load the latest backup into a **separate scratch database** and check that every table comes back complete.

**Golden rule:** this test **never** touches the live Jamison database. The live Supabase project is `gnbafeeiscuryixdzdub` (its address starts with `https://gnbafeeiscuryixdzdub.supabase.co`). If the project you have open shows that address, **stop**: you're in the wrong place.

The restore files protect you too: they stop and change nothing unless the database has a table called `restore_scratch_marker`, which only ever gets created in the scratch database (step 3).

---

## Before you start
- [ ] Phone or computer with the app, and a computer browser for Supabase (easier on a bigger screen).
- [ ] 30 minutes.

## 1. Get the backup file
- [ ] In the app: **⚙ Settings → Back up now** → wait for **✓ Backup saved** → **Download a copy**.
- [ ] Write down the file name and the **rows** number it shows, for example `2027-01-05-0815.json · 47 tables · 1,240 rows`.
- (Or use last night's automatic copy: Cloudflare → R2 → `remodel-app-files` → `backups/nightly/`.)

## 2. Open the scratch database (never the live one)
- [ ] Supabase → **New project** → name it **remodel-restore-test** (free plan is fine). If it already exists from last month, open it.
- [ ] Check the address in **Project Settings → API**. It must **not** be `gnbafeeiscuryixdzdub`.

## 3. Mark it as scratch (first time only, or if you made a new project)
In the scratch project's **SQL Editor**, run:
```sql
create table if not exists public.restore_scratch_marker (made_at timestamptz default now());
insert into public.restore_scratch_marker default values;
```
- [ ] Never run this in the live project.

## 4. Build the app's tables in scratch (first time, or after the app's database changed)
- [ ] Open `supabase/schema.sql` from GitHub (repo Lomelifamily4/remodel-app) → copy all → paste into the scratch SQL Editor → **Run**.
- If Supabase shows the "enable RLS" pop-up, run it anyway (same false alarm as always).

## 5. Make the restore files
- [ ] Open **https://remodel-app.marc-lomeli.workers.dev/tools/restore.html**
- [ ] **Choose backup file** → pick the file from step 1. Nothing is uploaded; it all happens in your browser.
- [ ] It shows the tables and rows, then download links: `restore-part-1-of-N.sql` … `restore-part-N-of-N.sql`.

## 6. Run them in scratch, in order
- [ ] Open each file, copy all, paste into the **scratch** SQL Editor, **Run**. Part 1 first, then 2, and so on.
- Part 1 starts by emptying the scratch database (only possible because of the marker), then loads the backup.
- If you ever see **"STOP: this is not the scratch database"**, you're in the wrong project. Nothing was changed. Switch to scratch.

## 7. Check the result (the last part does it for you)
- [ ] The last part shows every table with **in_backup**, **restored** and **match**.
- [ ] **Pass:** every row says **match = true**, and the total matches the rows number from step 1.
- [ ] Spot check, in scratch:
```sql
select count(*) as agreements, (select count(*) from agreement_signatures) as signatures from agreements;
select created_at, left(body, 60) from messages order by created_at desc limit 3;
select name, status from store_finds order by created_at desc limit 3;
```
  These should look like what's in the app right now (latest messages, agreements, store finds).

## 8. Check the second copy of photos
- [ ] Cloudflare → R2 → **remodel-app-files-copy** → open 2–3 folders and confirm recent photos are there.
- [ ] Also confirm `backups/nightly/` there has last night's file.

## 9. Write it down
Add a line to the log below (or a note on your phone):

| Date | Backup file | Rows | Result | Time taken | Notes |
|---|---|---|---|---|---|
| | | | Pass / Fail | | |

## 10. Done
- [ ] Leave the scratch project as is (it pauses by itself), or delete it. It's only a test copy; the live data isn't affected either way.

---

### If something doesn't match
- Don't change anything in the live project.
- Send Claude a screenshot of the result table and the backup file name. Most likely causes: the app's database changed since step 4 (run the newest `schema.sql` in scratch and try again), or a table was added that the backup doesn't include yet (the app's tests are built to catch that).

### What this test doesn't cover
- **Sign-in accounts** are kept by Supabase Auth, not in these files. In a real recovery, people sign in again with the email code; the app knows who they are from the **members** table, which *is* in the backup.
- **Photos and files** are in R2 (two buckets) and in Supabase storage, not in the table backup. Step 8 checks those.
