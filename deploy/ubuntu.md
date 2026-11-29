# Ubuntu server (24.04)

Read [README.md](README.md) first. Not yet tried on a real server.

## 1. Programs

- `sudo apt install mariadb-server` (24.04 gives 10.11).
- Node 22 or newer, installed so that `/usr/bin/node` is it (the NodeSource package does this). If it is elsewhere, change the path in the `.service` files.
- Caddy, from its official instructions, or the nginx the college already runs (`nginx.conf` here).

## 2. Database

```
sudo mariadb
CREATE DATABASE quiz CHARACTER SET utf8mb4;
CREATE USER 'quiz'@'localhost' IDENTIFIED BY 'a-long-password';
CREATE USER 'quiz'@'127.0.0.1' IDENTIFIED BY 'a-long-password';
GRANT ALL ON quiz.* TO 'quiz'@'localhost';
GRANT ALL ON quiz.* TO 'quiz'@'127.0.0.1';
```

Use letters and numbers in the password, so it needs no escaping inside `DATABASE_URL`.

## 3. The app

```
sudo adduser --system --group --home /var/lib/quiz quiz
sudo mkdir -p /opt/quiz /var/lib/quiz/photos /var/lib/quiz/files /var/backups/quiz
sudo chown -R quiz:quiz /var/lib/quiz /var/backups/quiz
sudo chmod 700 /var/backups/quiz
# copy the project into /opt/quiz, then:
cd /opt/quiz
sudo npm ci
sudo npm run build
sudo cp .env.example .env && sudo nano .env
sudo chown root:quiz .env && sudo chmod 640 .env
```

In `.env`: the settings listed in README.md, with `PHOTO_DIR=/var/lib/quiz/photos`, `FILE_DIR=/var/lib/quiz/files`, `BACKUP_DIR=/var/backups/quiz`, `MYSQLDUMP=mariadb-dump`, `MYSQL=mariadb`.

## 4. Services

```
sudo cp deploy/ubuntu/*.service deploy/ubuntu/*.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now quiz quiz-health.timer quiz-backup.timer
sudo -u quiz node server/src/db/setup-faculty.js EMP001 "Full Name"
```

Messages: `journalctl -u quiz`. Backup results: `journalctl -u quiz-backup`.

## 5. HTTPS and firewall

Put your name in `deploy/Caddyfile`, copy it to `/etc/caddy/Caddyfile`, then `sudo systemctl reload caddy`.

```
sudo ufw allow OpenSSH
sudo ufw allow 80,443/tcp
sudo ufw enable
```

## 6. Check

- `node deploy/healthcheck.mjs` says nothing and succeeds.
- `sudo systemctl start quiz-backup` then look in `/var/backups/quiz`, and try a restore (README.md).
- Open the site on a phone, sign in, and start a trial proctored quiz.

## Updating

Not during an exam: `sudo bash /opt/quiz/deploy/ubuntu/update.sh`
