# The self-hosted server (Oracle Cloud, Always Free)

Everything that runs on the server is in this directory, copied from the
machine itself. Change it here first, then install it there.

## What runs, and how it connects

```
visitor ─▶ Cloudflare (DNS, TLS, firewall rules, edge cache for build files)
             │  Cloudflare Tunnel: the server dials OUT, no web port is open
             ▼
         cloudflared ─▶ nginx 127.0.0.1:8081 ─▶ live slot, two copies (one per CPU):
                          (per-page limits,       "blue" 127.0.0.1:3001 + 3011, or
                           real client IP,        "green" 127.0.0.1:3002 + 3012
                           analytics relay)       │   (the other slot is the rollback)
                                                     ▼
                                           libsql-server 127.0.0.1:8080 (the database)
                                           libsql-server 127.0.0.1:8082 (the H-1B LCA filings)
GitHub Actions ─(tunnel hosts, signed token)─▶ libsql-server   (ingest jobs)
GitHub Actions ─(ssh, deploy key)─▶ permtracker-deploy       (new releases)
```

| piece | unit / file | notes |
|---|---|---|
| database | `permtracker-db.service` | libsql-server 0.24.33 (official image build of 2026-08-23), JWT logins: `"a":"ro"` reads, `"a":"rw"` writes |
| database in RAM | retired Oct 29 2026 | `permtracker-dbcache` (`vmtouch -l`) held the main database file in memory to keep used memory above Oracle's idle line (the rule reclaims an A1 instance whose p95 CPU, network AND memory are all under 20% for 7 days). Retired by the owner's call: CPU alone keeps the server clear (p95 47%, median 20%, Oct 22 to 28 2026), and the lock held 4.2 GB a memory-short server needed (2 GB free, 2 GB of swap in use). The morning report still fails on the idle rule if memory and CPU both fall under 20%. Reads come from the system's file cache. |
| H-1B LCA database | `permtracker-db-lca.service` (127.0.0.1:8082, `/srv/permtracker/db-lca/`) | the `lca_cases` table in a file of its own since Oct 19 2026, so the main file fits the 6 GB RAM lock again: same sqld build, signing key, caps and drop-ins as `permtracker-db`. The clients route any statement naming `lca_cases` here (`DATABASE_LCA_URL`; `src/lib/db/lcaRoute.ts`, `scripts/lib_db.py`), and the main file keeps `lca_case_numbers` (number and received date) for the nightly reads that can't reach it. Built Oct 19 from the main file read-only (3,754,961 rows and eight indexes, 2.47 GB, 12 minutes; sqld rebuilt its log in 66 s on first start). GitHub reaches it as `db-lca.permtracker.app`; the deploy's build through a second tunnel port (the deploy key's `permitopen` allows 8080 and 8082) once the repository variable `ORACLE_DB_LCA` is `on`. The old copy leaves the main file in two steps: renamed to `lca_cases_retired` for a day, so a reader still pointed at the main file fails loudly, then dropped and compacted offline in a night window by `bin/permtracker-db-compact` (preconditions, a rollback copy of the file, before and after counts; sqld rebuilds its log and snapshots; `test_db_compact.py`), about 16 minutes with the database stopped, its integrity check after. Its busy check asks for services only (`--type=service`): every batch job has a timer that reads "active waiting" all day, and matching those made its Oct 20 2026 dry run refuse |
| case index | `/srv/permtracker/db-search/search.db` (a SQLite file in WAL mode, no database server) | the full search's index (`case_search`, `lca_search` and their words tables) in a file of its own since Dec 2 2026, so a rebuild or a heavy search never holds the lock the pages read behind. The web copies read it directly (`DATABASE_SEARCH_LOCAL_PATH` in `production.env`) and the builder writes it directly (the same name in `uscis.env`): sqld's replication log and snapshots would have doubled its 8.5 GB. Caught up every 15 minutes (`permtracker-uscis@search-catchup`) and checked against what could have changed in the night (`@search-nightly`, `--nightly`: 2:05, 3:05 and 3:55 AM for a file loaded since, 5:40 AM for the day). Rebuilt from the other two, so no backup. See "The case index" below |
| immigration court cases | `/srv/permtracker/db-courts/courts.db` (a SQLite file, no database server) | every decided and waiting case in EOIR's monthly file as a row, about 7.5 million in 0.5 GB, since Dec 2026. The court figures' monthly job writes it beside the live one and renames it into place (`DATABASE_COURTS_LOCAL_PATH` in `uscis.env`); the web copies read it directly (the same setting in `production.env`). See "The court cases" below |
| website | `permtracker-web@blue`, `@green`, `@blue2`, `@green2` | Next.js standalone build. Node builds a page on one CPU, so the live slot runs TWO copies, `@<slot>` and `@<slot>2`, the second from its own copy of the release (`<release>.w2`); nginx splits pages between them by a hash of the URL (`hash "$uri?$pt_args_no_rsc" consistent`, so a page and its click data land on the same copy and its cache). The other slot is the instant rollback. Added Oct 2 2026 after a scraper filled the one copy's 64 in-flight slots four times in an hour |
| list budgets, one count for every copy | `/var/lib/permtracker-paging/list-paging.sqlite`, set by `systemd/dropins/list-paging-web.conf` (installed as `/etc/systemd/system/permtracker-web@.service.d/list-paging.conf`) | How much of the case lists one address may read in an hour and a day (`src/lib/net/deepPaging.ts`) is counted in one small SQLite file. Every web copy in either slot shares it. So a script gets one allowance however nginx spreads its pages, and a deploy or a restart forgets nothing. Before Nov 30 2026 each copy counted in its own memory, and a script got twice the allowance. systemd makes the folder (permtracker, 0750) and keeps it writable under `ProtectSystem=strict`. The drop-in sets `LIST_PAGING_DB_PATH`. Rows from past days are swept and about 20,000 addresses are kept at most, a few MB. A file that can't be opened or written never costs a page. The copy counts in memory, tries the file again a minute later and logs one `[list-paging]` line. Install: `install -m 644 /srv/permtracker/repo/v2/scripts/oracle/systemd/dropins/list-paging-web.conf /etc/systemd/system/permtracker-web@.service.d/list-paging.conf && systemctl daemon-reload`. Each copy reads it when it next starts, and a deploy starts the new slot's two. Removing the drop-in and restarting the copies puts the count back in memory |
| front door | `nginx/permtracker.conf` | loopback only; the rate limits Vercel's firewall used to enforce (nothing under `/_next/` counts, as on Vercel); verified crawlers exempt via the `x-pt-verified-bot` header Cloudflare sets, and the site's own audit scripts via `x-permtracker-audit` matching the key in `/etc/nginx/permtracker-audit-key.conf` (root, 600; never in this repo). Since Nov 29 2026 the data routes the site's pages read (`location ~ ^/api/(perm-cases|...)`) answer a JSON 403 to a client that says it's a script, or that carries a browser label without the fetch headers every current browser sends (`$pt_api_refuse`), and add a per-address rate of their own (`pt_data`); verified crawlers, the audit key and this machine (127.0.0.1) pass. A script of ours that reads them from outside sends the audit key (`lib_audit.audit_headers()`) |
| the whole site, every week | `permtracker-site-audit.timer` (9:30 PM Eastern), `scripts/site_audit.py`, `perm_docs['site_audit']` | Since Nov 21 2026 (once installed): every page in the sitemap read through nginx on this machine, a seventh a night, so its plan (every page but the employer pages, and 1 in 50 of those) is read each week. Sunday night closes the week. See "The site audit" below |
| page speed, every hour | `permtracker-perf` (`.timer` at :17), `perm_docs['server_perf']`, `/var/lib/permtracker-perf/perf.jsonl`; once a day `perm_docs['assistant_fetches']` (the pages people's AI assistants fetched the Eastern day before, from the main log, for the morning report; `health/assistants-day` marks the day counted) | Since Oct 21 2026 the server takes four readings each hour and keeps them 30 days: page builds and cached answers by page type (the main log's timing fields), the pre-load share (the defense log), the database's costliest statements over the hour (the admin stats, against the last snapshot) and each database server's running totals (connections, statements, rows and processor time, `sqld` in `perf.jsonl`; the difference between two hours is what that hour did), and a 30-second CPU profile of the live first copy through its inspector, named from the build's source maps (library code with the file of ours that called it). The morning report's "Page speed" section judges it: a file of ours over 25% of the busy CPU, a copy busy over 85%, employer pages over 1.5 s typical or 5 s at the slow end, cached pages over 0.2 s, pre-loads over 40%, a statement averaging over a second, or twice the week's usual; and a report over 3 hours old means the job stopped. A reading that fails is recorded with its reason; the job fails (and the alarm emails) only when it can't write its report. It skips a deploy, refuses a second inspector and closes the one it opened, reconnecting to close it if the profiler didn't. It also keeps each database server's running totals (connections, statements, writes, reads, processor time) and its write log's size, and the report says what each did since the last reading (sqld counts no checkpoints; a write log that keeps growing is one not finishing). `sudo permtracker-perf --dry-run` prints a run without writing (`test_perf.py`) |
| build times and slow statements | the main log's `rt=`, `urt=`, `nc=` fields; `permtracker-db-stats` | Since Oct 21 2026 nginx's main log (`pt_main`) ends each line with its own time, the app's time and Next's cache answer (HIT, STALE or MISS), so a slow page build shows in the log. sqld's admin API on 127.0.0.1:9097 (key in `/etc/permtracker/db-admin.env`, root 600, read through `EnvironmentFile` so `ps` never shows it) keeps a count, total time and rows read per statement; `sudo permtracker-db-stats` prints the costliest (`--mean`, `--rows`). On Oct 21 it showed the database wasn't the slow part: statements took milliseconds while the web copies ran the CPU near 100%, 75% of it rereading and word-counting every article on every page build (fixed in `getAllPosts`, read once per process). Profile a live copy the same way: `kill -USR1 <pid>` opens its inspector on 127.0.0.1:9229, the DevTools protocol's Profiler takes a sample, and `process._debugEnd()` closes it again |
| edge cache | Cloudflare Cache Rule "PERM Tracker edge cache" + nginx `$pt_cdn_cc` | Cloudflare keeps copies only of pages the site marks shareable (`s-maxage`); nginx hands it `Cloudflare-CDN-Cache-Control: max-age=600, stale-while-revalidate=3600`, so a refreshed page shows at the edge within ~10 min and visitors never wait on a refresh. Employer, law firm and job pages get a day of `stale-while-revalidate` (Oct 21 2026, HTML only; navigation data keeps the hour), because crawlers ask for the same ones day after day (17,243 of Googlebot's 30,309 on Oct 20 it had asked for on Oct 19). Smart Tiered Cache is on (free). Never `/api`, `/ingest`, or anyone with a `__convexAuth` cookie. Sep 28 from Florida: cached pages 0.11-0.17 s vs Vercel's 0.20-0.29 s; live lookups, API and signed-in requests measured uncached |
| control panel | Cockpit 360 (`cockpit-ws`, `cockpit-system`, `cockpit-bridge` only, no network manager) | listens on `127.0.0.1:9090` only (`systemd/dropins/cockpit-localhost.conf`, installed as `/etc/systemd/system/cockpit.socket.d/permtracker.conf`); the owner opens it from a Mac with the `PERM Tracker Server.command` launcher, an SSH tunnel to port 19090. Signs in as the owner's admin account (sudo group). To reach it from anywhere later: enable Cloudflare Access on the account, then route a hostname to `http://127.0.0.1:9090` behind an Access policy. The tunnel drops when the Mac sleeps or changes network; running the launcher again reopens it. Metrics history: PCP 7.1.1 (installed from Cockpit Sep 29 2026), `pmcd` on localhost:44321 only and `pmlogger` once a minute, 14 days kept, low priority via `systemd/dropins/resources-pcp.conf`; `pmproxy` (network export) and `pmie` (alert rules) disabled. Don't install realmd: it joins Active Directory domains, which this server has none of |
| the way in | `systemd/cloudflared.service` | remotely managed Cloudflare Tunnel `permtracker-oracle`; runs as its own `cloudflared` user; token in `/etc/cloudflared/token` (root:cloudflared 440). Its routes (the apex, www, db and, since Oct 19 2026, db-lca; staging was removed Sep 28 2026) are set in Cloudflare, not here. Cloudflare's rule 2 lets both database hosts skip the browser checks and the flood limit |
| deploys | `bin/permtracker-deploy` | the only command the deploy key can run: `deploy <id>`, `rollback`, `status` |
| crons | `permtracker-cron@*.timer` | the crons Vercel used to run (off since Sep 28 2026), calling the same routes with `CRON_SECRET`, on Eastern time since Oct 31 2026 (on UTC they ran an hour earlier every winter, the 4:10 AM sweep landing on the 3:15 AM backup; the weekday hourly DOL read stays on UTC because Convex's :10 and :25 reads follow it), plus the weekday hourly DOL and bulletin read and the 10:40 AM ET pending pass (Oct 7 2026); `src/app/api/cron/dispatch/__tests__/route.test.ts` holds each timer to `jobs.ts` |
| watched cases | `permtracker-watched.timer` (every 5 minutes; `bin/permtracker-watched`) | asks DOL about the cases someone has an alert on: every run Mon to Fri 7 AM to 9 PM Eastern, the half-hour runs otherwise; reads the list from Convex's `GET /watched-cases` and asks for the alert sweeps through `POST /watched-cases/sweep`, both with `/srv/permtracker/secrets/watched_cases_secret` (the same value as `WATCHED_CASES_SECRET` on Convex production). Added Oct 7 2026; replaced the hourly GitHub dispatch |
| USCIS fetches | `permtracker-uscis@*.timer` | the three USCIS jobs the Mac ran until Sep 28 2026, same Eastern times (`www.uscis.gov` answers this server; since Nov 18 2026 `i485` also loads USCIS's monthly report to Congress, `ingest_uscis_monthly_forms.py`), plus `h1b-hub` (USCIS's H-1B Employer Data Hub, the 20th of each month) and `sevp` (ICE's top-200 OPT and CPT employer lists, the 22nd), both added Oct 1 2026; `reference` (O*NET, BLS pay and projections, DOL's wage tables, Census places, BEA price parities, the 14th) and `visa-issuances` (State's monthly issuances, Tuesdays), added Oct 5 2026; `backtests` (the PERM and wage-request estimate backtests again, 7:05 AM ET daily, the second clock behind GitHub's nightly run) and `h2b-groups` (DOL's H-2B assignment-group lists and each group's timing, 8:45 AM ET daily), added Oct 8 2026; `policy-watch` (every policy source the server can read, every 30 minutes day and night: OIRA's review lists, the Federal Register and its public inspection list, the White House's presidential actions, USCIS's newsroom and Policy Manual; each step has its own time limit and failure row, and one that wrote something asks nginx to rebuild the policy page on both web copies), added Oct 27 2026 |
| DOL sweeps | `permtracker-sweep@*.timer`, `bin/permtracker-sweep` (Eastern times) | the per-case PERM and wage-request status sweeps and the daily freshness check, moved here from GitHub's runners on Nov 7 2026 (flag.dol.gov answers this server; GitHub's Actions terms are for building, testing and shipping): `case-status-full` 4:10 AM, `case-status-pending` 10:40 AM weekdays, 3:40 PM and (since Nov 11 2026, `case-status-evening.timer`) 8:10 PM daily, `case-status-active` every 15 minutes on weekdays 7 AM to 7:45 PM (since Nov 19 2026: only the pending cases DOL is deciding now, about 19,000 in 3.5 minutes, then the day's pages; it skips a run when one of the four passes is due within 15 minutes, and the shared lock skips it while one runs), `pwd-pending` 5:40 AM, `pwd-full` Sundays 6:40 AM, `pwd-active` 3:10 PM weekdays, `ingest-health` 6 AM. Same scripts, order, time limits and failure rows as the workflows they replace; pages expire through nginx; one sweep of each kind at a time (flock); the batch resource limits. Once a pass's pages are expired (and the sweep's own pages purged from Cloudflare), `scripts/indexnow_submit.py` tells IndexNow about the public ones (since Nov 20 2026: robots.txt read through nginx, withheld names left out, each page at most once in 4 hours, 10,000 a day, the ledger in `health/indexnow.json`); it never fails the pass, and each outcome is a row in `ingest_runs` (`indexnow_submit.py --answer` or `--paths`) that the morning health check reads. `case-status-docs` has no timer: `permtracker-deploy` starts it after a release goes live (below). The old `permtracker-cron@dispatch-{case-status-*,pwd-*,ingest-health}` timers stay disabled. Still on GitHub and dispatched from here: processing times (its reads of www.dol.gov and State refuse this server), the morning report and newsworthy (both email through Convex, and this server holds no Convex deploy key), the Convex backup (same reason) |
| IndexNow | `permtracker-indexnow-sitemap.timer` (7:20 AM Eastern), `scripts/indexnow_sitemap.py` | the catch-all behind the deploy's and the sweeps' pings: the sitemap's new and re-dated pages, newest first, handed to `indexnow_submit.py` (its robots, withheld-name, four-hour and daily-cap rules); a page it didn't tell keeps its old date in `/srv/permtracker/health/indexnow-sitemap.json`, so the next run names it again. The first run only records the dates. Install: copy both unit files to `/etc/systemd/system/`, `systemctl daemon-reload`, `systemctl enable --now permtracker-indexnow-sitemap.timer`; started Dec 2 2026 |
| health | `permtracker-health.timer` | every 10 minutes: memory, CPU, disk, backup age, service states, the live copy, and the people shown a refusal page (below) into `perm_docs['server_health']`, with 7 days of samples in `/srv/permtracker/health/` for Oracle's idle rule. The morning report's "server" section judges it |
| is it big enough | `/__pt/busy-seen` in `nginx/permtracker.conf`, `/var/log/permtracker-busy/seen.log`, `conf/logrotate-permtracker-busy` | both refusal pages carry a 1-pixel image that only a browser drawing the page asks for, so its log counts PEOPLE shown "busy for a moment" (the server was full) or "one moment" (their own address asked too fast), not the scripts turned away. Crawler and headless user agents are left out. The health check counts a person as one address plus browser, per day for 7 days; the morning report prints the week and warns at 10 people shown "busy" in a day, or 3 or more on 3 days running: that's the time to add CPUs. The folder is `root:permtracker 751`: the group reads it without `adm`, and the `x` for others lets nginx's workers (`www-data`) reopen their files after the nightly rotation. At 750 they couldn't ("Permission denied" in nginx's error log at every rotation since Oct 3), kept writing to the rotated `.1` files, and the defense and this count read empty files until the next deploy restarted nginx's workers; fixed Oct 7 2026, 12:56 AM EDT. Added Oct 2 2026 |
| gap backfill | `permtracker-gap-backfill.service` | started Oct 3 2026, runs until done: asks DOL about every number on its counter, back to Oct 1 2019, that no table holds and the miss ledger hasn't settled, one prefix at a time (`scripts/backfill_serial_gaps.py`). One request every 1.5 s, paused 3:45 to 7:45 AM and 3:15 to 6:15 PM Eastern while the sweeps ask DOL, half an hour's wait after a refusal, progress in `perm_docs['gap_backfill']` (`--status`). It takes every day from 87 days old back (the nightly gap sweep takes the newest 90, so the two overlap and no day is left out), and once the history is done it stays up and sweeps, once a day, the days that just aged out of the nightly window. A sibling, `scripts/sync_published_live.py` on the nightly full pass, puts every case DOL's published files hold into the live tables where it can still change |
| watchdog | `permtracker-watchdog.timer` | every 2 minutes; restarts a piece that runs but stops answering (see below). Its failure counts live in `/run/permtracker/watchdog.state` (memory) since Oct 10 2026, so it keeps counting on a full disk |
| alarm | `permtracker-alarm.timer`, `bin/permtracker-alarm` (root) | every 5 minutes: emails the owner (ALERT_TO in `/etc/permtracker/defend.env`, through the server's Resend key) the moment the disk is under 25 GB free or would be full within 24 hours at the last two hours' rate (unless the page-cache cap would stop that fall with 20 GB still free, its own tight line; once on, the disk alarm clears only 5 GB or 6 hours past its line, after it switched on and off five times on Oct 19 to 20 2026), under 10 GB (critical), under 500 MB of memory available or swap moving over 100 pages a second with under 2 GB available (swap that only holds old pages is no alarm; once on, it clears 256 MB above its lines with swap under half its rate, after it emailed five times on Oct 28 2026 with the database locked in RAM), a job or service of ours is `failed` in systemd, the health sampler is silent 30 minutes, the page-cache cap hasn't finished in 2.5 hours, the nightly backup is over 30 hours old, or nothing has reached the journal on disk for an hour (journald kept its log in memory from the Oct 10 2026 disk-full to the Nov 4 reboot, which erased 25 days of it; the alarm runs `journalctl --flush` first, added Nov 4 2026). Each alarm emails when it starts, every 6 hours while it lasts and once when it clears, 12 emails a day at most; since Nov 23 2026 a timed job's reminder goes only once a newer run has failed again (one failed daily run had sent 5 emails), a unit's email carries the job's own failure lines from its journal and what to do, and the disk and memory lines appear only on their own alarms. It fixes first: the disk alarm starts the page-cache cap at once; the critical one also deletes the route cache of every release the live slot doesn't run from. Since Dec 30 2026 it also reads the front door's log (`lib/front_log.py`, shared with the defense, the health sampler and the hourly reading): one part of the site answering people with at least 5 errors (500) in 10 minutes from 3 networks, a fifth of what they asked it for, pages once two checks in a row read it (a setting had broken the sign-in check on one copy for 70 minutes while every other check stayed green). Its memory is `/run/permtracker/alarm.json`, so it works when the disk is full (added Oct 10 2026, after the disk filled). Since Dec 13 2026 it also keeps a copy at `/var/lib/permtracker-alarm/alarm.json`, best effort, read only when /run is empty in a new boot, so the Sunday restart no longer sends every alarm already on as new (it did at 1:33 AM Dec 13); the disk and memory alarms start only when two checks in a row read them (single 5-minute readings under 25 GB sent 16 pushed starts Dec 3 to 13); and a timed job pages after two failed runs in a row and 30 minutes of failing (a 20-minute DOL outage paged two frequent jobs Dec 11). Install: `install -m 755 /srv/permtracker/repo/v2/scripts/oracle/bin/permtracker-alarm /usr/local/sbin/permtracker-alarm`, then `sha1sum` both, and `permtracker-alarm --dry-run`. Since Nov 23 2026 (the owner's call, replacing Oct 10's email only) each alarm also pushes to the owner's phone beside its email, once when it starts and once when it clears (`lib/phone_push.py`, installed as `/usr/local/lib/permtracker/phone_push.py`; the topic in `/etc/permtracker/phone.env`): urgent for a service systemd stopped restarting, high for the rest, and a timed job only after two failed runs in a row; 12 pushes a day at most, urgent ones excepted; a failed push is tried again next run and the next email says so; `--dry-run`; `test_alarm.py`, `test_phone_push.py`. Since Nov 24 2026 each alarm's channel, push level and reminder hours come from the routing list (next row): a timed job's first failed run waits for the morning report, kept a day in the alarm's memory as `events` for the health sampler to copy (`alarmEvents24h`) |
| alert routing | `scripts/data/alert_routes.json`, read through `lib/alert_routes.py` | where every alert goes (phone and email, the morning report, email, or the admin page only), one row per kind, read by the alarm, the defense, the site audit, the ingest check, the morning report and Convex, and listed on `/admin#monitor`. Install beside the phone push: `install -m 644 /srv/permtracker/repo/v2/scripts/oracle/lib/alert_routes.py /usr/local/lib/permtracker/alert_routes.py` and `install -m 644 /srv/permtracker/repo/v2/scripts/data/alert_routes.json /usr/local/lib/permtracker/alert_routes.json` (the server's checkout is read when the installed copy is missing). A list that can't be read sends every alarm by email and phone, as before it; `scripts/test_alert_routes.py` |
| watched from outside | Convex cron `server-watch` (`convex/serverWatch.ts`, every 15 minutes, only where `SERVER_WATCH=on`) | reads `perm_docs['server_health']` through the database host and emails the admin when the report is over 35 minutes old, the database doesn't answer, or the disk is 90% full; start, every 6 hours, recovery. Off the server, so it works when the server can't report at all |
| backups | `permtracker-backup.timer` | 3:15 AM Eastern: full SQL dump, read from the live file with `sqlite3 -readonly` at the job's low priority (inside the database server until Dec 22 2026, which turned visitors away for 26 minutes), zstd, checked to end in COMMIT, newest 4 kept (7 until Dec 13 2026), `backups/LAST_OK`. Once the dump is written, the file is compressed again harder before it leaves (Dec 25 2026: zstd level 12 with a long window, one thread, nice 19 and idle disk, 45 minutes at most) and takes the local copy's place under the same name once it reads back the same; if it's stopped, fails or comes out no smaller, the level 6 file goes off-site that night instead, and the job's log says which. `zstd -dc` opens either. `backups/DUMPING` stands only while the dump is being read: the sample's load waits for that, not for the compressing. The copy sent to R2 `db/` is sealed with the backup key's public half (since Nov 4 2026; `.sql.zst.cms`, checksum in `backups/OFFSITE_SHA`); the local copies stay plain. The monthly restore test compares R2's sealed copy with that checksum and loads the local plain copy of the same night, because only the owner's Mac opens a sealed one: open one there with the command below now and then. The LCA database is dumped the same way only when it changed (its data file's size and time and its log's size are the signature), newest 2 kept here, to R2 `lca/`, `backups/LCA_OK`; the morning report warns when it changed more than 30 hours after its newest copy |
| sealed server copy | `permtracker-backup-server.timer` | 3:35 AM Eastern, as root: the env files, secrets, the database signing key, tunnel token, R2 key, nginx, SSH, fail2ban and the installed scripts and units, sealed with the backup key's public half (CMS, AES-256-GCM) and copied to R2 `server/`; refuses to write a copy missing any of them; `backups/SERVER_OK` |
| USCIS sandbox traffic | `permtracker-uscis@uscis-sandbox.timer` | 10:15 AM Eastern daily, added Nov 7 2026: while `USCIS_ENV=sandbox`, asks the site's own `/api/uscis-case-status` for one staging receipt (200) and one the sandbox doesn't hold (404), with `x-pt-uscis-sandbox` carrying the site's REVALIDATE_SECRET (sandbox keys answer nobody else). USCIS wants 5 consecutive calendar days of that before production; the run rows are the dated record. Without sandbox keys it does nothing. **Order when the keys arrive:** `USCIS_CLIENT_ID` and `USCIS_CLIENT_SECRET` may go in the env file any time; `USCIS_ENV=sandbox` only once a deploy carrying `uscisPublic` is live, or the public page would offer lookups on test keys. Since Dec 8 2026 every Case Status and processing-times request also carries USCIS's `demo_id` header, set as `USCIS_DEMO_ID` in the app's env (developer support asks for it before booking the production demo; with none set, no header goes out). |
| The receipt check, by hand | no timer | `sudo -u permtracker permtracker-uscis uscis-receipt-check ["the status last told"]` (Dec 25 2026), for USCIS's demo: asks the sandbox about one number it holds and one it doesn't through the site's `/api/uscis-receipt-check`, prints what an alert run would decide, sends nothing and records no run. It answers only while `USCIS_DEMO_OPEN=on` is in the app's env, which also opens `/admin/uscis-calls` and the admin's own sandbox lookup; unset, all three are shut. Turning it on or off needs both web copies restarted; the link on `/admin` can take an hour to follow, so open `/admin/uscis-calls` directly. If the demo comes after `USCIS_ENV` is `production`, the sandbox's own pair goes in `USCIS_SANDBOX_CLIENT_ID` and `USCIS_SANDBOX_CLIENT_SECRET` |
| Layoff notices from the Archive | `permtracker-uscis@warn-archive.timer` | 11:20 AM Eastern, `ingest_warn.py --runner server`: Louisiana, New Mexico, Missouri and Nevada, the four states read only through the Internet Archive. The Archive throttles GitHub's shared runners (HTTP 429 on every daily run Oct 25 to Nov 1 2026) and answers this server, so these four load here and GitHub's run skips them (`--runner github`). The reader names itself to the Archive, waits 6 s between requests and a minute, then four, after a refusal; Louisiana and New Mexico ask for each year's file by its own name (a search of the folder took 24 s and is what the Archive refuses when busy). A refused day is a warning; the state's own freshness row is the alarm. |
| The USCIS case-status sample | `permtracker-uscis@uscis-sample.timer` | 7:00 AM Eastern, after the sample's morning files, and 3:40 AM as a catch-up, `ingest_uscis_sample.py load /srv/permtracker/inbox/uscis-sample` (Nov 25 2026; 7:00 AM since Nov 26): loads what changed in the files that arrive each morning (`ubuntu:permtracker`, 2750, files 640); a later file the same day loads too |
| The sample's history, counted before the night's load | `permtracker-uscis@uscis-history-count.timer` | 12:20 AM Eastern, `ingest_uscis_sample.py history <folder> --count-only` (Dec 25 2026): reads the evening's `sample-history.csv` once and stores what's counted from it (step times aside, which wait for a whole load); it never writes the history or cases tables. The 1:50 AM load's history step finds the figures in `loaded/history-figures.json` and starts at its writes. When a newer file came after the count (one lands at about 2:30 AM), it writes the counted one, kept as `loaded/counted-history.csv.gz` (about 210 MB until it's written), and the newer one is counted that evening (Dec 26 2026). Only a count that failed makes it read the file itself. Each part prints its minutes. Install: `cp /srv/permtracker/repo/v2/scripts/oracle/systemd/permtracker-uscis@uscis-history-count.timer /etc/systemd/system/ && systemctl daemon-reload && systemctl enable --now permtracker-uscis@uscis-history-count.timer`, with the runner itself copied to `/usr/local/bin/permtracker-uscis` Then, on Wednesdays or when `loaded/base-asked` is there, `ingest_uscis_sample.py base <folder>` (Dec 26 2026) makes the file the next load diffs against from the cases table itself, about 10 minutes of reads that never pass 1:30 AM, so anything a load missed is written that night. To ask for it: `sudo -u permtracker touch /srv/permtracker/inbox/uscis-sample/loaded/base-asked`. |
| A typed number's answer in minutes | `permtracker-uscis-typed.path` (starts `permtracker-uscis@uscis-typed`) | every few minutes the sample sends `typed-cases.csv` (the newest answer of each number typed into the lookup and of the numbers around it, answered since its last send) to `/srv/permtracker/inbox/uscis-sample-typed` (`ubuntu:permtracker`, 2770); the path unit runs `ingest_uscis_sample.py typed`, which puts each row in place and never deletes or records a move (the night's load does both) (Nov 29 2026). Install: `cp /srv/permtracker/repo/v2/scripts/oracle/systemd/permtracker-uscis-typed.path /etc/systemd/system/ && systemctl daemon-reload && systemctl enable --now permtracker-uscis-typed.path` |
| An asked block's figures in minutes | `permtracker-uscis-blocks.path` (starts `permtracker-uscis@uscis-blocks`) | once a block someone asked for is walked (or many more of its numbers were answered), the sample sends `block-figures.json` (each block's entry as the morning's `sample-figures.json` holds it, no receipt number) to `/srv/permtracker/inbox/uscis-sample-blocks` (`ubuntu:permtracker`, 2770). The job loads the typed lane's newest file, then `ingest_uscis_sample.py blocks` writes only those blocks' rows (the card counted from their cases in the table; a block whose cases haven't arrived waits, in a red run row), expires and purges only their pages, and tells Convex about a block every number of which is checked once its live page prints the new count (`block_update.py --blocks --check-pages`). After each full sample load, `blocks --after-load` puts back a block the load's export read before its walk was over (Dec 14 2026). The sample's side runs only while `blocks-lane.on` exists in its folder. Install: `install -d -o ubuntu -g permtracker -m 2770 /srv/permtracker/inbox/uscis-sample-blocks && cp /srv/permtracker/repo/v2/scripts/oracle/systemd/permtracker-uscis-blocks.path /etc/systemd/system/ && systemctl daemon-reload && systemctl enable --now permtracker-uscis-blocks.path`, and install the runner (`bin/permtracker-uscis`) |
| AI answers | `permtracker-uscis@ai-answers.timer` | Mondays 6:45 AM Eastern, `check_ai_answers.py` (Nov 25 2026): ten fixed questions people ask, put to Gemini with Google Search (the app's Google key, read by name from `app/env/production.env`); `perm_docs['ai_answer_checks']` says which answers cite this site, and the morning report prints it. Free up to 500 grounded requests a day. |
| Community sheets | `permtracker-uscis@community-sheets.timer` | hourly at 25 past (moved from GitHub's hourly ingest on Nov 23 2026, so the log stays here): `ingest_community_sheets.py --parse /srv/permtracker/app/env/community-sheets-parse.json`. Each sheet's parse settings are in that file (root:permtracker 640; its copy in the private git); the public `scripts/data/community_sheets.json` holds what the site shows. `permtracker-uscis quarter-report` rebuilds the newest quarter's report by hand and refreshes its pages, in the night window; `permtracker-uscis entity-facets` rebuilds every entity's state facet and the older years' facets by hand (the monthly ingest does it on the 20th), in the night window |
| Immigration court figures | `permtracker-uscis@eoir-courts.timer`, `systemd/dropins/eoir-courts-limit.conf` | the 12th at 11:40 PM Eastern, `ingest_eoir_courts.py` (Dec 6 2026): EOIR's monthly case file, discovered on its FOIA Library page, a 4.6 GB zip read by Range requests and never saved; only its proceedings, applications and representatives (about 1.2 GB) are streamed, into court totals in `perm_docs['eoir_courts']` (no judge, person or case), the judges' figures in `perm_docs['eoir_judges']`, and since Dec 14 2026 every decision of the ten years counted by year, court, judge, outcome, in absentia, representation, custody, case type and nationality in `eoir_decision_counts` (with three smaller copies and `eoir_decision_names`, swapped in with one transaction), which the master search reads. Its pending and completions must sit within 10% of EOIR's own published FY2026 totals, and the counts must add up to its series, or nothing is written. A file unchanged since the last load stops after a few kilobytes, so a load that must write the counts from a file already loaded runs once by hand with `--force`. Where `DATABASE_COURTS_LOCAL_PATH` is set the same read also writes the case rows ("The court cases" below). The job allows itself 3 hours, so its unit's start limit is raised to 4: install the drop-in as `/etc/systemd/system/permtracker-uscis@eoir-courts.service.d/limit.conf`, copy the timer, `systemctl daemon-reload`, `systemctl enable --now permtracker-uscis@eoir-courts.timer`, and install the runner (`bin/permtracker-uscis`) |
| Appeals to the Board of Immigration Appeals | `permtracker-uscis@eoir-appeals.timer` | the 13th at 12:40 AM Eastern, an hour after the court figures, `ingest_eoir_appeals.py` (Dec 23 2026): the appeals table of the same monthly EOIR file (about 43 MB read), into `perm_docs['eoir_appeals']`: how many wait, how many are filed and decided a year, the share decided within 90, 180 and 365 days and how they end, by kind of appeal, by who filed and by custody (no person or case). Its filed and decided counts must sit within 5% of EOIR's own for the last five full years, or nothing is written. Copy the timer, install the runner (`bin/permtracker-uscis`), `systemctl daemon-reload`, `systemctl enable --now permtracker-uscis@eoir-appeals.timer` |
| Immigration court hearing rooms | `permtracker-uscis@eoir-hearing-links.timer` | 5:50 AM Eastern daily, `ingest_eoir_hearing_links.py` (Dec 21 2026): EOIR's hearing directory, found from the link on EOIR's home page, read in two requests ten seconds apart (justice.gov's crawl delay): each judge's Webex room and phone access code, court by court, with EOIR's one dial-in number, into `perm_docs['eoir_hearing_links']`, which each court page shows under "Join a hearing by video or phone". A page that no longer reads as the directory writes nothing; a court its map of base city codes doesn't know records `partial`, naming it. Copy the timer, install the runner (`bin/permtracker-uscis`), `systemctl daemon-reload`, `systemctl enable --now permtracker-uscis@eoir-hearing-links.timer` |
| Supreme Court immigration cases | `permtracker-uscis@supreme-court.timer` | Thursdays 5:20 AM Eastern, `build_supreme_court_cases.py --recent 3` (Dec 24 2026): the Court's newest three granted and noted lists into `supreme_court_cases`, for /policy-changes. Before the timer is enabled, one full run by hand (from any machine), since the weekly one reads only recent terms. Then copy the timer, install the runner (`bin/permtracker-uscis`), `systemctl daemon-reload`, `systemctl enable --now permtracker-uscis@supreme-court.timer`. |
| ICE detention | `permtracker-uscis@ice-detention.timer` | 6:05 AM Eastern each Monday, `ingest_ice_detention.py` (Dec 21 2026): ICE's detention statistics workbooks, every fiscal year since FY2019, into perm_docs['ice_detention'] for /ice-detention. |
| Border encounters | `permtracker-uscis@cbp-encounters.timer` | 6:15 AM Eastern each Monday, `ingest_cbp_encounters.py` (Dec 21 2026): CBP's nationwide encounter files into `cbp_encounters` and perm_docs['cbp_encounters'] for /border-encounters. |
| Land border waits | `permtracker-uscis@border-waits.timer` | every 15 minutes, `ingest_border_waits.py` (Dec 29 2026): CBP's feed (`bwt.cbp.gov/api/bwtnew`) into `border_wait_now`, `border_wait_crossings`, `border_wait_readings` (every changed figure, kept; about 60 MB a year) and `border_wait_hours` (the sum and count behind each usual wait). It deletes nothing. |
| Agencies' own lists | `permtracker-uscis@agency-lists.timer` | 5:55 AM Eastern daily, `watch_agency_lists.py` (Dec 29 2026): the pages where an agency lists its forms or reports (`scripts/data/agency_lists.json`), each name compared with what this side says about it, into `perm_docs['agency_lists']` (USCIS's data list isn't walked twice: the daily quarterly run keeps its file names in `perm_docs['uscis_data_files']`); the morning report names what's new or gone. |
| Refugee admissions | `permtracker-uscis@refugees.timer` | 10:05 AM Eastern daily, `ingest_refugee_admissions.py` (Dec 29 2026): the State Department's monthly report from `rpc.state.gov/admissions-and-arrivals/` into `perm_docs['refugee_admissions']`, for /refugee-admissions. |
| Airport passport-control waits | `permtracker-uscis@airport-waits.timer` | 6:40 AM Eastern daily, `ingest_airport_waits.py daily` (Dec 29 2026): CBP's Airport Wait Times (`awt.cbp.gov/api/waitTime`), the months holding the last week, into `airport_wait_days` and `airport_wait_hours`. The history (May 2023 on) is read once on a Mac with `history --cache DIR` and stored with `load --cache DIR`, never from the server. |
| Employers' open jobs | `permtracker-uscis@job-boards.timer`, `permtracker-uscis@careers-links.timer` | 8:45 AM Eastern daily, `ingest_job_boards.py` (Dec 26 2026): the job lists in `scripts/data/job_boards.json` into `job_openings` and `job_lists`, for each employer's page and `/sponsor-finder?view=jobs`; a list that refuses is written to `job_boards_stopped` and not asked again. Sundays 9:05 AM Eastern, `ingest_careers_links.py`: whether each careers page in `scripts/data/careers_pages.json` still opens, into `careers_links`; the site shows no link unseen for 14 days. Each creates its own tables. Install: `cp /srv/permtracker/repo/v2/scripts/oracle/systemd/permtracker-uscis@{job-boards,careers-links}.timer /etc/systemd/system/ && systemctl daemon-reload && systemctl enable --now permtracker-uscis@job-boards.timer permtracker-uscis@careers-links.timer`, with the runner itself copied to `/usr/local/bin/permtracker-uscis` first. |
| Pages read in a browser | no timer here: loaded by hand | travel.state.gov, egov.uscis.gov and Search Console refuse scripts or need a sign-in, so their pages are read in a browser and what's copied is loaded here: `permtracker-uscis bulletin-tables <file> <YYYY-MM>`, `iv-tool <file|archive>`, `state-page <nvc|wait-times|news> <file>`, `state-page issuances <file> <YYYY-MM> <fsc|post>` and `embassy-notices <file>`. usembassy.gov answers scripts with 403 like travel.state.gov, so the 20 embassies' Visas feeds (`scripts/data/embassy_feeds.json`) come the same way (Nov 4 2026). Every firing also records a heartbeat, due or not, with `permtracker-uscis browser-check <name> <note>` (script `browser-timer:<name>` in `ingest_runs`), and the health check's `check_browser_timers` warns when one hasn't checked in within its interval plus a day, or couldn't read its page (a note starting "could not read"). A browser job can stop unnoticed, so that warning is how anyone learns to start it again (Nov 3 2026). |
| Database memory refresh | `permtracker-db-refresh.timer` | 1:35 AM Eastern, `bin/permtracker-db-refresh`. sqld's own memory grows about 200 to 260 MB a day while it runs (Oct 21 to Nov 1 2026 it reached 4.1 GB in memory and 1.4 GB in swap, and the server's swap was 3.8 of 4 GB full). Once a night it reads sqld's memory in RAM plus swap and restarts it only past 4 GB (`DB_REFRESH_LIMIT_MB`), never during a deploy, then waits up to 5 minutes for a read and a write to answer; one it can't confirm fails the unit, which `permtracker-alarm` emails. `--dry-run` changes nothing. |
| Oracle disk copies | `permtracker-disk-copies.timer` | 3:45 AM Eastern, `bin/permtracker-disk-copies` with Oracle's Python library in `/opt/permtracker-oci`. Oracle's own schedule (`permtracker-daily-keep3`, assigned to the boot disk) makes one copy a night at about 2 AM; this job makes none. It checks last night's copy exists (26 hours) and is marked free (`orcl-cloud.free-tier-retained`), deletes down to 3 (billed copies first), and fails (so `permtracker-alarm` emails) on no fresh copy, a billed one, or more than 5 held; `--dry-run` and `--list` change nothing. Owner's call, Oct 13 2026: the one copy the job made itself, that morning, Oracle billed with three held, while every scheduled copy inside the five was free. It also re-attaches the schedule if it's ever detached. The server signs in as itself (dynamic group `permtracker-server`, policy `permtracker-disk-copies`; no key stored). **Since Oct 13 2026, 7:02 AM EDT, that policy grants `manage all-resources in tenancy`** (owner's call, for the most room to act, after the risk was named: a break-in to this internet-facing server would control the whole Oracle account). The disk's ID is in `/etc/permtracker/disk-copies.env`; `backups/DISKCOPY_OK` |
| sealed Convex copy | `convex-backup.yml`, dispatched by `permtracker-cron@dispatch-convex-backup` (3:50 AM Eastern) | GitHub exports Convex (accounts, cases, subscriptions), seals it on the runner and hands only the sealed file to `permtracker-deploy convex-backup`, which keeps 7 and copies it to R2 `convex/`; `backups/CONVEX_OK` |
| page-cache cap | `permtracker-prune.timer` (runs as `permtracker`) | every 30 minutes (:05, :35): pages Next rendered after a deploy (in `.next/server/app` and, since Next 16.3, `.next/server/route-cache`) are removed least recently used first above 60 GB for the live slot, 6 GB for the standby and 0 for older releases, each slot's budget split between its two copies (8 / 0 / 0 below 20 GB free); the folder releases share counts as one more live copy, and gets all the room once the copies keep none of their own; a removed page is simply rendered again. Since Dec 26 2026 it keeps a list of what it has read (`health/prune-pages.json`, read whole again every 6 hours or with the file deleted), so a run lists names and reads only new pages, and looks again at each page before removing it. It waits up to 25 minutes while a release is building or going live, and after every 20 pages rests one and a half times as long as it worked, until the disk is under 25 GB free. Never give it a kernel cap (`IOReadIOPSMax` and the like): a capped process can stop with the disk's journal open, and every other writer waits behind it (Dec 25 2026); `health/prune.json` |
| pages kept across releases | `v2/page-cache.cjs`; the folder `/srv/permtracker/app/page-cache` (permtracker, 0750); `systemd/dropins/page-cache-web.conf` (installed as `/etc/systemd/system/permtracker-web@.service.d/page-cache.conf`) | the site's own page cache (Dec 30 2026): each drawn page on disk as one compressed `.zst`, about a seventh of the size of the files Next writes, in one folder every release shares. Each slot writes its own half. A page this release hasn't drawn yet is the last release's, served at once while the new one is drawn behind it, so a release no longer starts with no pages (on Dec 30 one answer in nine took over 3 seconds in the three minutes after a release). An earlier page is never served once the withheld names changed, its page was refreshed (for an hour after a gentle refresh, `src/lib/refreshPages.ts`, it still is), it's three days old, or it answered anything but 200; a release that corrects something no reader may see again raises `NOTHING_BEFORE` in `page-cache.cjs`. **The switch is `PAGE_CACHE_DIR`**, in a copy's own file first (`app/env/green2.env`), then in `production.env`; it takes effect when that copy restarts or at the next release. Install `bin/permtracker-prune`, the drop-in and the folder before it. To start with no kept pages, stop the copies' writes by taking the switch out, then remove the folder's two halves |

## What repairs itself, and what cannot grow

| failure | what happens | proven |
|---|---|---|
| a process exits or is killed | systemd restarts it: `permtracker-db`, both web copies and `cloudflared` always, nginx on failure (drop-ins in `systemd/dropins/`), and none of them ever stops retrying (`StartLimitIntervalSec=0`) | nginx, tunnel and database each killed with `kill -9` on Sep 28: back in seconds, site 200 throughout |
| a process runs but stops answering | `permtracker-watchdog.timer` (every 2 min) checks the database, both web copies, nginx (its own `/__pt/nginx-alive`, never the app through it: a full app answers 503 and isn't a dead nginx) and the tunnel's `/ready`; after 3 failed checks in a row it restarts that piece, at most once per 30 min, and logs it to `health/repairs.log`. A database whose write lock is stuck (a failed write check, then on two 5-second readings under 1 MB written with 4 or more of sqld's threads using the processor, Dec 30 2026) is restarted at once, twice at most in 30 minutes; after that only the usual rule, and `repairs.log` says it stopped. Bytes still moving means a slow writer, which waits as above. Before any database restart the journal (`journalctl -u permtracker-watchdog`) gets the signs, the units running and connected by name alone, and sqld's counters. It writes `repairs.log` as the `permtracker` account, so a link in `health/` can't lead root's writes elsewhere. Two database restarts in 10 minutes, or one given up, raise the `db-restarts` alarm. While `health/deploying` is under 20 minutes old it leaves the web copies and nginx to the deploy (Oct 3 2026, 3:16 PM EDT: a warm-up filled the app and the old check restarted nginx mid-deploy); `test_watchdog.py` runs the real script against both cases | a web copy frozen with `SIGSTOP`: restarted on the third check, answering 200 |
| the machine reboots | every unit is enabled and comes back (measured: 30 s) | Sep 28 |
| security fixes | unattended-upgrades (Ubuntu security, plus `pkg.cloudflare.com` and `deb.nodesource.com`, see `conf/`); needrestart restarts whatever still runs old code, of our units only the site's copies and the two databases, never a job mid-run (`conf/needrestart-auto.conf`, installed as `/etc/needrestart/conf.d/permtracker.conf`); a restart only when an update requires one, and only on Sundays at 1:30 AM Eastern (`systemd/permtracker-weekly-reboot.timer`, `bin/permtracker-weekly-reboot`, since Nov 15 2026; `conf/apt-reboot-permtracker.conf` turns off unattended-upgrades' own reboot). It waits up to 20 minutes for the upgrade, the 1:35 AM database refresh or a release to finish, else skips to next Sunday and fails the unit. Each restart is about a minute off the tunnel, which Googlebot can catch: the nightly reboots of Nov 13 and 14 failed a Search Console validation. The upgrade itself runs in the ten minutes after 1:00 AM Eastern, summer and winter (`systemd/dropins/apt-upgrade-before-reboot.conf`, installed as `/etc/systemd/system/apt-daily-upgrade.timer.d/permtracker.conf`, then `systemctl daemon-reload` and `systemctl restart apt-daily-upgrade.timer`), so it is done before that reboot: with Ubuntu's hour of random delay it landed after the reboot about half the nights and restarted the site's services again | dry run lists all origins |
| the disk | journald capped at 1 GB and 30 days; nginx logs rotate daily, 14 kept; the refusal-page log daily, 10 kept, 50 MB at most, 6 a minute per address; releases 3 kept (each with its second copy), build files 21 days; backups 7 kept; health samples and repairs 7 days; Oracle disk copies 4 kept by `permtracker-disk-copies` since Oct 12 2026. Oracle's own `permtracker-daily-keep3` policy (unassigned, still defined) kept every copy past its 3-day expiry, and Oracle billed each copy past the 5 it marks "Always free" against the trial credit (the any-spend alarm fired at $0.08); the owner deleted the four billed copies (Oct 9 to 12) on Oct 12 | |
| the disk's size | 150 GB of Oracle's free 200 GB, on purpose (owner's call, Sep 28 2026). The allowance covers every disk on the account and a server's boot disk is at least 50 GB, so the 50 GB left is room to start a second free server: a rebuild with no downtime, or a rescue of this one by attaching its disk to a temporary server. A disk grows while the server runs and never shrinks, so growing it spends that room for good. Grow it only when ordinary use nears the alarm's 25 GB line, and only with the owner's yes: back up the boot volume first (Oracle's advice), resize it in the console, rescan as Oracle's "Resizing a Volume" page says, then `growpart /dev/sda 1` and `resize2fs /dev/sda1` (`lsblk` first: `sda1` is the 149 GB ext4 root). A bigger disk wouldn't have prevented Oct 10: at 3.5 GB an hour, 55 GB is 16 hours | Sep 28 |
| the disk stalling while files are deleted | the root filesystem is mounted `nodiscard` (`/etc/fstab`, Dec 28 2026) and `fstrim.timer` tells Oracle's disk about freed space once a week instead of at every delete. The page-cache clean-up deletes tens of thousands of files an hour, and each delete used to wait on the disk | Two days side by side: page loads refused fell from 0.78% to 0.47% at rest and from 1.28% to 0.89% while the clean-up ran |
| the page cache | `permtracker-prune` keeps each slot's rendered pages inside its budget (live 60 GB, standby 6 GB, split 30 + 30 and 3 + 3 between the two copies since Oct 10 2026; 8 and 0 below 20 GB free) (measured Sep 29 2026: the live release held 13 GB after 7 hours; a full crawl would reach about 69 GB per release) | Sep 29: 12 GB freed on its first run. **Oct 10 2026: the disk filled to 100%** (about 5:20 to 8:27 AM EDT): Next 16.3 had moved rendered pages to `.next/server/route-cache`, the cap read only `.next/server/app` and reported 0 pages since Oct 7, and old releases kept their caches; 58 GB freed by hand, `ROOTS` now names both folders (`test_prune.py`) |
| memory and CPU | the backup's own share in `systemd/dropins/backup-share.conf` (a long dump keeps the database's log from being folded, so it's never starved); shares between groups in `systemd/dropins/slice-*.conf` (Dec 22 2026: the site's slice 400, the sweeps' and USCIS jobs' 25 each, ssh sessions 20; a unit's own CPUWeight only orders it inside its slice, so check `cat /sys/fs/cgroup/system.slice/*/cpu.weight`); within them, drop-ins in `systemd/dropins/resources-*.conf`: the database is last in line for the out-of-memory killer (-900) and first for CPU and disk; each web copy is squeezed past 3 GB and restarted past 3.5 GB; the RAM lock was the first thing killed if memory ran out (retired Oct 29 2026, above); every job yields CPU and disk and stops at 4 GB; every job has a time limit | Sep 29 |
| traffic | nginx (`nginx/permtracker.conf`, checked by `test_nginx_conf.py` in CI): per address 600 pages a minute, 1,200 background pre-loads, 120 case lookups (pre-loads never count: a pre-load answers the loading shell and never asks DOL; since Nov 29 2026 a USCIS receipt lookup, any query on `/uscis-case-status`, and each receipt block's list of checked numbers count as lookups too, under every lookup limit below, `$pt_is_lookup`), 240 API calls; a person over a rate is SLOWED first (two-stage `delay=`) and only far past it gets a page that reloads itself (429, Retry-After 30; JSON under `/api`, and under `/v1` the API's own problem document, `@pt_slow_down_v1` and `@pt_busy_v1`, since Nov 14 2026). In flight at once: 64 for the app, 32 per address, 16 background pre-loads from everyone together (Oct 20 2026: 9,397 of 10,791 browser requests in 35 minutes were pre-loads, and a refused one costs the reader nothing), 24 case lookups from everyone together (so a scraper walking case numbers can't fill the app; added Oct 2 2026; the lookup in each of the app's five languages, `/zh`, `/es`, `/pt-br`, `/ko` and `/vi` before `/perm-case-status`, carries every lookup limit since Oct 29 2026, installed 6:50 AM EDT), 30 lookups a minute together under the one frozen label `Windows ... Chrome/151.0.0.0` (Oct 7 2026: a scraper on 2,153 residential addresses passed Cloudflare's checks under it and held both web copies at 90% CPU; people report current Chrome), 12 for search engines, 4 for other crawlers (503, Retry-After 15), 12 for people's AI assistants (ChatGPT-User, Claude-User, Perplexity-User, Meta-ExternalFetcher and DuckAssistBot, when Cloudflare verifies them; Oct 22 2026: in the crawlers' 4, 26.9% of ChatGPT's fetches for people got a 503 on Oct 21), 240 a minute with a burst past the first 8 waiting its turn at 4 a second; a search engine's burst past the first 8 waits its turn at 3 a second instead of being refused (Oct 21 2026: Googlebot sent 40 to 60 at once each minute and the cap refused most of each burst). Crawlers: Google and Bing 180 a minute per family, outside the shared pool; others 90 each and 180 together, except Meta's AI crawler (`meta-externalagent`), 30 a minute since Oct 2 2026 (it had been the biggest load that wasn't a person: a median 73 pages a minute from 110 addresses); PerplexityBot (Oct 19 2026), ClaudeBot and Applebot (Oct 20 2026) at 30 a minute each too. Cloudflare in front: a browser check for Tencent Cloud (AS132203; a scraper there filled every app slot on Oct 2 2026, 2:42 to 2:46 AM EDT) and for every case lookup, one rule since Oct 7 2026 (the free plan allows 5 custom rules, all 5 were used, and the defense's own rule had nowhere to go: every attempt answered 400 from Oct 6), and a one-click check for Windows Chrome reporting version 151 or 80 to 139 (the same scraper on residential proxies minutes later; real Windows Chrome on 80 to 139 ran 19 pageviews in 3 days), both skipped by verified crawlers, a flood backstop of 500 requests per 10 s per address, security level low, a passed challenge lasts 30 minutes (Oct 2 2026; it had been a week, which let a headless browser that passed once keep reading). Public images, build files and the root icons (`favicon.ico`, `icon-192.png`, `icon-512.png`, `icon.svg`, `badge-72.png`, `apple-touch-icon.png`, a day cached; added Oct 2 2026, about 1,800 needless app requests in 5 hours before) are served from disk, outside every limit, and so is `robots.txt`, from the live release's built file (Oct 24 2026: Googlebot was refused it 10 to 41 times a day from Oct 17 to 21 while the search engines' 12 slots were full, and Google stops crawling a site for up to 12 hours while its robots.txt fails). `sw.js` stays with the app: a service worker's security policy comes from its own response headers. Email links (`/prefs`, `/unsubscribe`, every alert's confirm and unsubscribe) go from nginx straight to the Convex backend with only the headers it needs, marked never-stored and unframeable (Oct 2 2026: they had been relayed through Next, and Cloudflare had been keeping them up to 2 hours). Analytics (`/ingest/`) goes from nginx straight to PostHog, never through the app (Oct 2 2026; it had stacked 11 close listeners per request in Node and flooded the log with MaxListenersExceededWarning). The public API (`/v1`, Oct 2 2026) holds at most 24 of the app's 64 slots; the MCP server (`/mcp`) has its own cap of 48 and is unbuffered, because an assistant's notification stream can stay open for hours and must not hold a render slot. Each key's plan (a minute, a day, a month) is enforced in the app (`src/lib/api/`), and Cloudflare's rule 2 lets `/v1` and `/mcp` skip its browser checks and Under Attack Mode (ruleset version 5, Oct 2 2026), because no program can pass a browser check | Sep 29: 40 simultaneous pre-loads from one address all answered where 30 had been refused; 12 real case loads in a row all answered |
| automatic defense | `permtracker-defend.timer` (every minute), `bin/permtracker-defend`, `/etc/permtracker/defend.env` (root, 600: `CF_ZONE_ID`, `ALERT_TO`, and `CF_API_TOKEN` once the owner makes one; Zone WAF and Zone Settings edit on permtracker.app only), the request log `/var/log/permtracker-busy/defend.log` (nginx `pt_defend`, two days kept) | Trouble is people being turned away, not traffic: 5 people drawing the busy page in 10 minutes (2 until Oct 3 2026), or the app full (2% and 20+ page requests answered 503) 3 minutes running, counting browsers only: a crawler past its own cap gets the same 503, and counting those nearly set off Under Attack Mode on Oct 7 2026 with nobody turned away. Then it finds the source over 5 minutes of unverified page requests (a network from Cloudflare's `x-pt-asn` header, or one exact browser label, at 30% and 300+; never a whole consumer ISP or our own hosts), or failing both, one part of the site (its first path segment) drawing 60% and 60+ of the page requests turned away, never `/api`, `/embed` or an emailed-link route (Oct 12 2026: a scraper on about 70,000 addresses and 335 browser labels asked for employer pages 96% of the time). The request log records `$request_uri`: a turned-away request's `$uri` is the busy page's `/503.html`, which had hidden the section. It adds ONE custom rule (ref `pt-autodefend`): a managed challenge. That rule needs a free slot: the free plan allows 5 custom rules, 4 are used since Oct 7 2026, so adding a sixth by hand blocks the defense again (Cloudflare answers 400, the defense stays off and retries every minute, and only `health/repairs.log` says so). Still in trouble 10 minutes later, or no single source: Under Attack Mode (custom rule 2 skips the security level for crawlers, assistants, previews, unsubscribe and sign-in POSTs, revalidation and the database host). Under Attack Mode lasts at most an hour, and after any episode, whether it hit the hour or ended calmly, it may not return for three hours (a scraper that passes Cloudflare's checks would otherwise keep every visitor behind it). 30 calm minutes: rule removed, security level restored; when the same source comes back within 10 minutes of its rule coming off, the rule holds twice as long as the last time (60, then 120 calm minutes, no longer; Nov 23 2026). Since Nov 24 2026 the routing list keeps the defense on the admin page (`defense.rule`, `defense.attack`): no email or push. A kind the list sends by email is told twice an episode, its first such action and a summary when it ends with each time it acted and the source, with a push beside each when it goes by phone (Nov 23 2026: switching on and off had sent 12 emails in one evening); 8 emails and 8 pushes an Eastern day at most. Every change is written to `health/repairs.log` (the morning email) and kept in `/var/lib/permtracker-defend/defend.json`. Without a token, or with `health/defend.off`, it only watches and logs what it would have done. Added Oct 2 2026, live from 7:09 AM EDT with a token the owner's Cloudflare login made (`permtracker-defend`: Zone WAF Edit and Zone Settings Edit on permtracker.app only); `test_defend.py` |
| the database folder | the engine keeps its own log and snapshots next to the data; `server_health` records both sizes and the morning report warns past 3x the data file | 1.97x on Sep 28 (one snapshot from the import) |

Everything above is reported: the morning email's "server" section reads `perm_docs['server_health']`,
including any repair in the last 24 hours.

## Whose folder is whose

The site and the loads run as `permtracker`, which can't use sudo. A link it plants in a folder it can write must never
steer a root job (the watchdog, the alarm, the defense, the deploy and the rest), so:

| folder | owner | who writes |
|---|---|---|
| `/srv/permtracker` | `root:permtracker` 1771 | the account may add its own files; the sticky bit keeps it from renaming or removing `app` |
| `/srv/permtracker/app` (`active`, `live`, `staged`) | `root:permtracker` 751 | root |
| `app/slots`, `app/incoming` | `root:permtracker` 750 | root |
| `app/env` | `root:permtracker` 750 | root |
| `app/releases`, `app/shared`, `app/exports`, `app/page-cache`, `health`, `backups` and the rest | `permtracker` | the account; a root job writes, deletes or reads a key there as the account (`runuser`, or `lib/site_files.py`) |

What only root needs is in `/var/lib/permtracker-defend` and `/var/lib/permtracker-perf`. `test_root_writes.py` reads
every root job and fails on a write, delete, key read or run of code under the account's folders done as root.

On a new machine, after the folders are made: `chown root:permtracker /srv/permtracker && chmod 1771 /srv/permtracker &&
chown root:permtracker /srv/permtracker/app /srv/permtracker/app/slots /srv/permtracker/app/incoming &&
chmod 751 /srv/permtracker/app && chmod 750 /srv/permtracker/app/slots /srv/permtracker/app/incoming`.

## Reloading nginx: a refused reload looks like success

nginx keeps its OLD rules when it refuses a reload, and `systemctl reload nginx` still exits 0; `nginx -t` cannot
catch the commonest cause, a rate-limit zone whose key changed (`limit_req "x" uses the "$a" key while previously
it used the "$b" key` in `/var/log/nginx/error.log`). Measured Sep 29 2026. Rename the zone instead, and count a
reload only when new worker processes appear: `permtracker-deploy` does exactly that before it records a traffic
switch (`reload_nginx`). Install scripts at the path their unit names (`grep ExecStart`): a prune script copied
to `/usr/local/sbin` while the timer ran `/usr/local/bin` would have kept the old budget. Keep a replaced
script's old copy in `/var/backups/permtracker-old-scripts/` (root 700), away from the live one: nine
`*.bak` copies sat on the command path until Oct 18 2026. Git holds every version anyway.

## What nginx keeps itself

Four addresses that say nothing about a visitor are answered from nginx's own store (`permtracker.conf`, the notes above
the server block; `test_nginx_conf.py`): resized pictures (`/_next/image`, `/var/cache/permtracker-pictures`, at most
1 GB, so a release no longer resizes them all again), PostHog's settings file, `/api/sweep-stamp` and
`/api/flag-notice` (`/var/cache/permtracker-small`). `bin/permtracker-pictures` runs from `permtracker-deploy`: at each
switch it drops the kept sizes of a picture replaced or removed under its name, and after a release it makes the new
pictures' usual sizes ahead. To install, the script first:

    install -m 755 /srv/permtracker/repo/v2/scripts/oracle/bin/permtracker-pictures /usr/local/bin/
    cp /srv/permtracker/repo/v2/scripts/oracle/nginx/permtracker.conf /etc/nginx/conf.d/ && nginx -t && systemctl reload nginx
    install -m 755 /srv/permtracker/repo/v2/scripts/oracle/bin/permtracker-deploy /usr/local/sbin/

Count the reload as taken only when new worker processes appear (above). To empty the pictures' store:
`find /var/cache/permtracker-pictures -type f -delete`.

## Deploy, roll back, see the state

Pushing to the deploy branch runs `.github/workflows/oracle-deploy.yml`: build on
`ubuntu-24.04-arm` (prerendering through an ssh tunnel to the database with the
read-only token), then `permtracker-deploy` starts the release on the idle copy,
waits for `/api/health` and `/perm-queue` to answer, and only then points nginx
at it. A failed health check leaves traffic where it was.

**After a release is live, the stored documents are rebuilt** (since Nov 10 2026). The queue census, the stage
figures, the employer map and the rest are written at the end of each sweep, so right after a deploy they are still
the last sweep's, built by the rules of the release before. A release that changed how one is built printed the old
figure under its new words until the next sweep. So the deploy's last act is
`systemctl start --no-block permtracker-sweep@case-status-docs.service`: the sweep runner's `case-status-docs` job
reads the scripts at `origin/main`, runs `ingest_case_status_direct.py --docs` (every document, dated the day of the
last complete sweep, nothing asked of DOL), the builders every pass runs, the full pass's table-only summaries and the
filings by day, then expires the sweep's pages. About ten minutes on a quiet disk; over half an hour right after a
release, while the old build's page cache is deleted beside it (Nov 12 2026: the employer map's read of the LCA
table took 21 minutes, so that step has an hour).
- It waits until the release is 15 minutes old, 20 minutes at most (`SETTLE_MIN` and `SETTLE_MAX_MIN` in
  `bin/permtracker-sweep`): until then the page cache is empty and every page read reaches the database (Dec 26 2026).
  It waits before it takes the lock, so the daytime passes carry on.
- It can't fail a deploy: it starts in the background after the site has answered, and a failure to start is a log line.
- It can't block a sweep: it shares the case sweeps' lock, so it does nothing when a case sweep is due within 80
  minutes (`DOCS_GIVE_WAY` in `bin/permtracker-sweep`), and its unit is stopped at 75
  (`systemd/dropins/sweep-docs-limit.conf`, installed as
  `/etc/systemd/system/permtracker-sweep@case-status-docs.service.d/limit.conf`).
- A step that fails ends the unit red, where the health check's `systemctl --failed` sees it, and leaves the pages
  unexpired. `scripts/oracle/test_sweep_runner.py` holds all of this.
- By hand: `sudo systemctl start permtracker-sweep@case-status-docs.service`, then
  `journalctl -u permtracker-sweep@case-status-docs.service -n 60`.

**The site goes live at night** (owner's call, Oct 18 2026): a push outside 1 to 5 AM Eastern builds and stops,
and `permtracker-cron@dispatch-night-deploy.timer` (2 AM Eastern; not `Persistent`, so a missed
night never ships at midday) dispatches `when=night`, which ships main only if something the site is built from
changed since the release the server is running (`scripts/deploy_plan.py` decides, and the run's plan step says
why). An urgent fix: `gh workflow run oracle-deploy.yml -f when=now`. Each deploy empties the page cache, and on
Oct 17 to 18 eight of the thirteen people shown the busy page came within an hour of one (fifteen deploys that Saturday).

A deploy first makes its own room (`make_room`, since Nov 13 2026): it runs the page-cache cap with
`--standby-only`, which drops the idle slot's rendered pages (up to 6 GB) and never opens a live folder. The caches
at their budgets leave about 35 GB free (30 until Nov 24 2026) and a release needs about 5 GB more for a few minutes; that night one took
the disk to 23.5 GB, under the alarm's 25 GB line, and the alarm emailed about a release working as designed. The
release replaces the idle slot minutes later, so nothing is lost. A first version asked the cap to refit every
budget (`--keep-free 40`): that walks the live caches, 8 to 13 minutes at midday, and ran past the step's 5-minute
limit, so it's gone. A cap that fails never stops a deploy.

A deploy copies the release to `<release>.w2` (hard links, the built pages included since Dec 25 2026; only the cache
folder is a real copy, and the refreshed pages' folder, `.next/server/route-cache`, starts empty), starts BOTH copies of the idle slot, checks both, warms them
(the core pages and the 300 busiest employers, two at a time, 4 minutes at most), points nginx at both, asks the
site through nginx (127.0.0.1:8081: the health route and the homepage, up to six rounds 10 s apart), then stops the
old slot's second copy. If no round answers, it switches back to the old slot (both its copies are still running)
and exits 6. A release that fails a check is never left where a rollback would go: the idle slot gets back the
release it held before, its first copy running again if it was (`restore_idle`, since Nov 4 2026; before that a
failed build sat in the rollback slot). A rollback switches to the other slot's first copy at once, then starts its second copy
and moves traffic onto both. `second` starts a missing second copy for the live slot (used once, Oct 2 2026).
Refresh calls (`/api/revalidate-*`) go to the first copy and nginx mirrors them to the second, because each copy
keeps its own memory of which pages are stale.

```bash
ssh <admin> sudo permtracker-deploy status
ssh <admin> sudo permtracker-deploy rollback     # back to the other slot, instantly
journalctl -u permtracker-web@blue -f            # a copy's log
```

### Convex: deploying, and rolling back

`pnpm convex:deploy` (from `v2/`, `scripts/convex_deploy.sh`) refuses unless the branch is `main`, nothing tracked
is changed and nothing untracked sits under `convex/`, HEAD is what `origin/main` holds, and GitHub's Tests run
passed for HEAD itself; then it runs `npx convex deploy -y` and sets `DEPLOYED_COMMIT` and `DEPLOYED_AT` on the
production deployment (`npx convex env get DEPLOYED_COMMIT --prod`). `--check` runs the checks alone. Until Nov 4
2026 nothing recorded which commit Convex ran.

**Rolling Convex back**: Convex keeps no older version to switch to, so deploy an older commit's functions from a
worktree of it. A schema change that removed a field or table must be undone first, or the older code won't deploy.

```bash
git worktree add /tmp/convex-rollback <good sha> && cd /tmp/convex-rollback/v2
pnpm install --offline && npx convex deploy -y
npx convex env set DEPLOYED_COMMIT <good sha> --prod
cd - && git worktree remove /tmp/convex-rollback
```

## Secrets

Every secret's name and place is kept in the owner's private notes, never in this public file.

## The case index

The full search reads `case_search`, `lca_search` and `uscis_receipts` from their own file, `/srv/permtracker/db-search/search.db`
(Dec 2 2026), a SQLite file in WAL mode that no database server holds: the web copies read it directly
(`DATABASE_SEARCH_LOCAL_PATH`, src/lib/db/localReads.ts) and the builder writes it directly
(scripts/lib_local_db.open_search_file). On Dec 2 sqld, given the finished file, began copying all of it into its
replication log on its first start and then compacting that into a snapshot, about 17 GB beside 8.5 GB of data; the
file is why there's no sqld here. It's built whole away from the server and put in place, then kept current:

1. On the Mac, from the night's dumps (`/srv/permtracker/backups/db-*.sql.zst` and the newest `lca-*.sql.zst`),
   restored into `main.db` and `lca.db` in one folder: `python3 scripts/build_case_index.py --local DIR`, then
   `--local DIR --indexes` (about 7 and 3 minutes on the new Mac), and the columns added since:
   `--local DIR --report-places`, `--local DIR --family report`. Without them a search by a reported case's place fails
   while `REPORT_PLACES_ON` (src/lib/search/reportPlaces.ts) is true. `PRAGMA quick_check` on `DIR/search.db`, then
   `PRAGMA journal_mode=WAL` on it.
2. Here: upload it beside the old one as `search.db.new` (owner permtracker), compare checksums, then
   `mv search.db.new search.db` (a rename: each web copy's reader notices the new file on its next read) and remove
   any `search.db-wal`/`-shm` left from the old file first, with no catch-up running
   (`systemctl stop permtracker-uscis@search-catchup.timer` for the move).
3. Catch up from the dump's time: `permtracker-uscis search-catchup` covers two hours; for a longer gap run
   `python3 scripts/build_case_index.py --changed-since-hours N` with the runner's settings, then let the night's
   comparison find what DOL's files changed.

The receipts are brought up to date at 10:35 PM (`@search-receipts`, `--nightly --family uscis`): triggers on the
sample's three tables say which receipts changed (`receipt_changes`, scripts/lib_receipt_changes.py), those are read by
number, and a thirteenth of all of them beside. The day a receipt was last checked isn't kept in the index; a page reads
it from the sample's table. `--family uscis` alone compares everything, by hand.

A new layout of a table is written beside the old one, never over it, and stops while under 28 GB of the disk is free:
the table (`--family uscis` for the receipts, which carries on where it stopped), then `--indexes`, then the release that
reads it. Once that release has been live a day, `python3 scripts/shrink_search_file.py <the file>` says which replaced
parts it would drop, and `--apply` drops them and gives their space back. No release from before the layout can search
the file after that. The file keeps its length: `du` shows what it takes, `ls` doesn't.

The morning report shows the file's size and its write-ahead log's, and warns past 1 GB of log (checkpoints have
stopped). The ingest health check fails when the index stops catching up.

## The court cases

`ingest_eoir_courts.py` writes a second thing from its one read of EOIR's file: a row for every decision of the ten
fiscal years and every case still waiting, in `/srv/permtracker/db-courts/courts.db` (`scripts/lib_eoir_cases.py`). The
web copies read it directly, read-only (`DATABASE_COURTS_LOCAL_PATH`, src/lib/db/localReads.ts), so a slow list of court
cases never holds up a page. It's in SQLite's rollback mode, which a read-only service opens with no writable folder,
and it's rebuilt whole every month, so it isn't in the backups.

1. Make the folder: `install -d -o permtracker -g permtracker /srv/permtracker/db-courts`.
2. Add `DATABASE_COURTS_LOCAL_PATH=/srv/permtracker/db-courts/courts.db` to `/srv/permtracker/app/env/uscis.env` (the
   job that writes it) and `production.env` (the web copies, from their next start).
3. `systemctl start permtracker-uscis@eoir-courts`: with no case file yet, it reads the month's file whole even when the
   counts are already loaded, so it needs no `--force`.

It won't start with under 28 GB free, and it holds the rows against the counts in every combination, year by year, and
against each court's pending cases: any difference, and last month's file stays, with the run red. Until the file is
there the site says the cases are being added and keeps showing the counts.

## Restore a backup

```bash
zstd -dc /srv/permtracker/backups/db-<stamp>.sql.zst | sqlite3 /tmp/restore.db
# stop permtracker-db, put restore.db at data.sqld/dbs/default/data
# (remove wallog, to_compact, data-wal, data-shm), start permtracker-db
# The LCA database likewise: lca-<stamp>.sql.zst, permtracker-db-lca,
# /srv/permtracker/db-lca/data.sqld/dbs/default/data. sqld rebuilds a missing
# log from the file on start (66 s for 2.47 GB, Oct 19 2026).
# Then restart the site's running copies, one at a time, so none keeps answers read from the database that was
# replaced: `systemctl list-units 'permtracker-web@*'` names them, `systemctl restart permtracker-web@<copy>` each,
# waiting for `curl -s localhost:<its port>/api/health` between two. The same after permtracker-db-compact rolls back.
```

The sealed copies open only with the backup key's private half (on the owner's
Mac). Fetch one from R2 (`server/` or `convex/`) or from
`/srv/permtracker/backups/`, then:

```bash
K=<the backup key's private half, on the owner's Mac>
# the server: secrets and config, as a tar of absolute paths
openssl cms -decrypt -binary -inform DER -in server-<stamp>.tar.zst.cms -inkey $K | zstd -dc | tar -tvf -
# the database: the nightly dump (sealed since Nov 4 2026), checked without writing it out
openssl cms -decrypt -binary -inform DER -in db-<stamp>.sql.zst.cms -inkey $K | zstd -t
# Convex: the export zip, then import it (read the prompt; --replace overwrites)
openssl cms -decrypt -binary -inform DER -in convex-<stamp>.zip.cms -inkey $K -out convex.zip
npx convex import --prod --replace convex.zip
```

**Opened once, Nov 4 2026, 5:28 PM EST** (the first time a sealed copy was opened): that morning's Convex export
decrypted with the Mac's key into a 211-file zip holding 72 tables (283 accounts, 368 cases, 596 case alerts), then
deleted. The server's sealed tar was opened too (first on Oct 18, below; again Nov 4 2026, 8:25 PM EST: that
morning's copy listed 428 entries, the env files, secrets, the database signing key, the tunnel token, nginx, SSH
and the installed scripts and units, none empty, names only, then deleted). An import of a Convex copy into a
deployment hasn't been tried; a monthly drill can only run on the Mac, which alone holds the key.

Layers, newest first: Oracle's own disk backups (3 days, whole machine), the
nightly database dump (7 here), the sealed server and Convex copies (7 here),
the same three in R2, and the weekly sealed dump of the tables DOL
cannot give back (GitHub artifact, 90 days, `backup-observations.yml`; opened with the same key).

## The site audit

A weekly plan of the sitemap, read by the server itself (`scripts/site_audit.py`). Ahrefs' free audit stops at 5,000
pages; this reads every page but the employer pages, and a fixed 1 in `EMPLOYER_SAMPLE` of those.

- It reads from 9:30 PM to 12:45 AM Eastern, a seventh of the plan a night (each page's night comes from its path),
  after the pages that failed last time and those the sitemap says changed. A night that runs out of time leaves the
  rest to the next nights, which read anything over a week old after their own.
- It goes gently: two requests at a time and four a second at most, through nginx on 127.0.0.1:8081. It waits while
  a deploy or a DOL sweep runs, or while the load is past 1.5 a CPU.
- It checks the status and any redirect, the time, the HTML's size, the title and description lengths, the
  canonical, noindex, JSON-LD that doesn't parse or names no `@type`, and every internal link, which gives the orphans.
- The morning report's "Site audit" section shows the counts. The owner gets an email only when a weekly count grows
  or a new kind of problem appears, through the mail Worker.

Install it as root, once. A deploy doesn't install units.

```bash
cp /srv/permtracker/repo/v2/scripts/oracle/systemd/permtracker-site-audit.{service,timer} /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now permtracker-site-audit.timer
systemctl list-timers permtracker-site-audit.timer
# The hourly speed job leaves the audit's own requests out of its readings (since Nov 21 2026).
cp /usr/local/sbin/permtracker-perf "/var/backups/permtracker-old-scripts/permtracker-perf.$(date +%F)"
install -m 755 /srv/permtracker/repo/v2/scripts/oracle/bin/permtracker-perf /usr/local/sbin/permtracker-perf
```

The service reads `/etc/permtracker/owner-mail.env` as the systemd credential `owner-mail`, so that file must exist
(it does for the alarm). `PERMTRACKER_AUDIT_KEY` in `uscis.env` is optional: it lets the front door skip its
per-address limits for this job, and without it four a second sits well under the 600 a minute nginx allows one
address. Until the timer is installed, the morning report's server section lists it among the timers not enabled.

To use it, run it as the `permtracker` user with the jobs' settings:

```bash
sudo -u permtracker bash -c 'set -a; . /srv/permtracker/app/env/uscis.env; cd /srv/permtracker/repo/v2 && python3 scripts/site_audit.py --report'
sudo -u permtracker bash -c 'set -a; . /srv/permtracker/app/env/uscis.env; cd /srv/permtracker/repo/v2 && python3 scripts/site_audit.py --list orphan'
sudo -u permtracker bash -c 'set -a; . /srv/permtracker/app/env/uscis.env; cd /srv/permtracker/repo/v2 && python3 scripts/site_audit.py --paths /soc-codes/x'
```

`--list` takes any family, such as `error`, `redirect`, `orphan`, `title_long`, `desc_short`, `slow`, `big`, `noindex`
or `non_canonical` (`--help` lists them all). `--paths` reads pages again right after a fix and stores what it sees.
To run a whole night by hand: `systemctl start permtracker-site-audit.service`. Its log:
`journalctl -u permtracker-site-audit.service -n 80`.

## Switch day (only on the owner's go)

1. Pause the GitHub ingest dispatches (Vercel's crons) and wait for running jobs.
2. Final copy from Turso (`bin/run-import.sh`), row counts compared table by table.
3. GitHub secrets `TURSO_DATABASE_URL` / `TURSO_AUTH_TOKEN` point at the database
   host with the read-write token; `REVALIDATE_SECRET` gets the server's value.
4. **Convex reads the database itself** (alert sweeps, the digest, employer follows: `convex/lib/publicMirror.ts`).
   Set Convex prod `TURSO_DATABASE_URL=https://db.permtracker.app` and `TURSO_AUTH_TOKEN` to the server's
   read-only token, moved from `secrets/db_ro.jwt` by pipe, never printed. Convex only ever reads.
5. `permtracker.app` and `www` DNS records become proxied CNAMEs to the tunnel (add both to the tunnel's routes),
   and both hostnames join `http.host in {...}` in the edge-cache rule.
   On the server: `SENTRY_ENVIRONMENT=production`. In the repo: `oracle-deploy.yml` triggers on `main`, and
   Vercel's Git connection is removed so a push deploys once.
6. Enable the timers here; remove Vercel's crons; move the Mac's launchd jobs.
7. The privacy policy and terms on this branch already name Oracle and Cloudflare in place of
   Vercel and BotID; set both pages' "Last Updated" to the switch date in the same deploy.
   **The one deploy merges three branches**: `build/sep28-fixes`, `fix/email-postal-address`
   and this one. **Ship the site before `npx convex deploy`**: that batch makes a new password
   account need a one-time pass from a passed Turnstile check (`convex/lib/turnstilePass.ts`).
   A new page against the old backend gets no pass and sends none, which the old backend
   doesn't check; the old page against the new backend would be refused. Then sign up once
   with a fresh address to prove it.
   The human check's widget moved to its current Cloudflare account on Sep 28 2026; the steps are in the owner's
   private notes.
8. **After every settings change, run `check_settings.py`** (`ssh permtracker 'sudo /usr/bin/python3 -' <
   v2/scripts/oracle/check_settings.py`) and expect all PASS. It scans every env file for copy artifacts
   and asks each service whether it accepts its key. Set values with `printf %s` or `tr -d '\n'`, never
   `echo`: on Sep 28 nine values copied from Vercel carried a stray `\n` and every AI key was rejected.
   Values set in GitHub or Convex on switch day get the same treatment and a live check afterwards.
9. Check Google sign-in (Convex sends Google back to permtracker.app, so it can
   only be tested on the real domain). Rollback: point the two DNS records back
   to Vercel.

## If this server or the Oracle account is gone

Nothing that can't be rebuilt lives only here. Accounts, cases and
subscriptions are in Convex; the code is on GitHub; the domain, DNS, tunnel and
backups are on Cloudflare. What stops: every page, the API, case-status alerts
and the data jobs (their clocks are this server's timers).

**How we'd hear:** Cloudflare's notification "PERM Tracker server connection
changed (Oracle tunnel)" (`tunnel_health_event` on tunnel `permtracker-oracle`,
emails on any status change, set Oct 5 2026), then the review routine's "NO
daily report arrived" the next morning.

**R2 keeps copies until a newer one lands.** Each copy is locked for 3 days (7 until Dec 7 2026).
Older ones are removed only by `bin/permtracker-r2-prune`, which the three
backup jobs run right after a new copy's upload and size check: the newest 4
and the first copy of the newest month stay, nothing under 4 days old is
touched, and nothing goes unless the copy just uploaded is the newest
listed (`lib/r2_keep.py`, `test_r2_keep.py`). The bucket's own "delete after
15 days" rule was removed Oct 5 2026: a dead server uploads nothing, so it
would have emptied the bucket 15 days later. The bucket's size against the
free 10 GB is `backups/OFFSITE_SIZE`, which the morning report reads. It leaves out `archive-days/` (since Nov 30 2026), the archive's days once they're older than three days on the server. Since Dec 14 2026 (400 days before) they share the free 10 GB: the archive counts this bucket's other copies first, keeps the newest days that fit under 9 GB in all, removes an older one only once its details are kept elsewhere, and deletes nothing there but a day's file or a probe. Measured Oct 18 2026: 55 objects,
6.2 GB, the steady size (15 nightly and 3 monthly copies of each of the three kinds; a database dump is
about 390 MB, the server and Convex copies about 13 and 14 MB). It grows only as the dump grows, and the
morning report warns before the free 10 GB.

**Rebuilding elsewhere** (never rehearsed yet): copy the newest `db/`,
`server/` and `convex/` objects from R2 to the owner's Mac; on the new Linux
machine install sqld, nginx, Node and cloudflared and this directory's files;
open the sealed server copy with the backup key (secrets, env files, the
database signing key, the tunnel token); load the dump as in "Restore a
backup"; start cloudflared with the SAME tunnel token, so DNS and every
`db.permtracker.app` URL in GitHub and Convex stay as they are; update the
GitHub secrets `ORACLE_HOST`, `ORACLE_KNOWN_HOSTS` and the deploy key; deploy;
run each nightly job once by hand.

**Rehearsed from R2, Nov 24 2026:** the owner's Mac alone read the bucket and rebuilt the data. It listed and
downloaded the newest `db/`, `server/` and `convex/` objects through R2's S3 API (curl `--aws-sigv4`). The R2 key has
a copy kept off the server on that Mac, so the bucket stays readable with this server gone. All
three opened with the backup key. Loaded into a fresh SQLite file, the database dump took 87 s with no errors, and
`integrity_check` said ok: 123 tables, from the same 398,736,359 bytes the server recorded. Still untested: the
rebuild on a new machine.

**Pieces this repository doesn't name** go in the sealed server copy through `/etc/permtracker/backup-extra.list`, one
path a line. Each listed path must exist, as the named ones must, and the list itself is in the copy.

**What was checked, Oct 18 2026:** every script, unit, drop-in and the nginx file installed on the server
matched this directory byte for byte (65 files plus 19 drop-ins; the Cockpit drop-in was the one missing,
added that day), and the owner's Mac key opened that night's sealed server copy (the env files, units and
scripts listed) and sealed Convex copy (65 tables). What's still untested is the rebuild itself on a new machine.

