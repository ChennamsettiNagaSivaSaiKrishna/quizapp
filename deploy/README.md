# Running the app on a server

- [Ubuntu](ubuntu.md)
- [Windows Server](windows.md)
- [Railway](railway.md)

None of these has been tried on a real server yet. The backup, restore and health check programs have been tried on Windows with MySQL 8 and MariaDB 10.4.

## What every server needs

- Node 22 or newer, and MariaDB 10.11+ or MySQL 8.
- **HTTPS with a certificate the students' phones trust.** Browsers allow the camera only then. The simplest way is a public name (for example `quiz.yourcollege.edu`) pointing to the server, with Caddy in front. A made-up local name would need a certificate installed on every phone.
- Only ports 80 and 443 open to others. The app listens on `127.0.0.1` behind the proxy.
- Outgoing internet, for the Codeforces check (or set `CODEFORCES_EVERY_MIN=0`).
- One copy of the app only: sign-in limits and caches are held in its memory.

## Settings (`.env` in the app folder)

Copy `.env.example`. For a server set `NODE_ENV=production`, `HOST=127.0.0.1`, `TRUST_PROXY=1`, `DATABASE_URL`, a new `JWT_SECRET`, `DEFAULT_PASSWORD`, `PHOTO_DIR`, `FILE_DIR` and `BACKUP_DIR`.

Keep `.env` private: it holds the database password and the sign-in secret.

## Backups

Faculty can also download everything from the Backup page in the app, and restore that file there. It needs no server access. It does not hold `.env`, and one file may be up to 2 GB.

`node deploy/backup.mjs` saves the database, proctoring photos, team files and coding screenshots into a new folder in `BACKUP_DIR`, reads the dump back and compares every copied file. Folders older than `BACKUP_KEEP_DAYS` (14) are removed, but the newest three always stay.

- Put `BACKUP_DIR` on another disk, and copy a backup off the server now and then.
- `.env` is not in the backup. Keep a copy of it somewhere safe.
- With MySQL use MySQL's `mysqldump`; with MariaDB use MariaDB's. Set `MYSQLDUMP` and `MYSQL` if they are not on the PATH.
- A backup holds personal data (names, photos). Limit who can read it.

### Restoring

```
node deploy/restore.mjs <backup folder>          # checks it and changes nothing
node deploy/restore.mjs <backup folder> --yes    # replaces the database and folders
```

Stop the app first. The old photo and file folders are renamed, not deleted.

**Test a restore** after the first setup and once a term: create an empty database `quiz_trial`, then run the restore with `DATABASE_URL`, `PHOTO_DIR` and `FILE_DIR` pointing at it and at two spare folders.

## Load

`scripts/load-test.mjs` makes every student sign in, start the same proctored quiz, answer, check in and submit. Measured on the development laptop (8 threads, 24 GB; server, database and pretend students all on it), 200 students arriving within 2 seconds:

| | All threads | Server held to 1 thread |
|---|---|---|
| Finished | 200 of 200 | 200 of 200 |
| Signed in (half / 95% / last) | 9 s / 19 s / 21 s | 24 s / 45 s / 47 s |
| Saving an answer, 95% | under 0.02 s | under 0.02 s |
| App memory at most | about 230 MB | about 260 MB |

These are not figures for your server. Run it there before the first real exam:

```
TEST_DATABASE_URL=mysql://root:password@127.0.0.1:3306 node scripts/load-test.mjs
```

It creates and drops only the database `quiz_load_test`.

- **Sign-in is the slow part**, by design: each password check is deliberately heavy. Ask students to sign in a few minutes before the exam. On 4 or more cores set `HASH_WORKERS=4`.
- **The first proctored exam downloads about 7.8 MB** to each device (face and phone checks), about 1.6 GB for 200 students. It is kept afterwards. This matters on slow Wi-Fi and on hosting that charges for traffic.
