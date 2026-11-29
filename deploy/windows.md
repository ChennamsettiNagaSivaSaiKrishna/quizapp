# Windows Server

Read [README.md](README.md) first. The two programs it uses for backup and restore have been tried on Windows; these install and update scripts have not been run.

## 1. Programs

- Node 22 or newer (the installer from nodejs.org, for all users).
- MariaDB 10.11+ or MySQL 8, running as a service.
- Caddy for Windows (`caddy.exe`, for example in `C:\caddy`).

## 2. Database

In the database's command line:

```
CREATE DATABASE quiz CHARACTER SET utf8mb4;
CREATE USER 'quiz'@'127.0.0.1' IDENTIFIED BY 'a-long-password';
GRANT ALL ON quiz.* TO 'quiz'@'127.0.0.1';
```

## 3. The app

Copy the project to `C:\quiz\app`, then in an administrator PowerShell:

```
cd C:\quiz\app
npm ci
npm run build
Copy-Item .env.example .env
notepad .env
```

In `.env`: the settings listed in README.md, with `PHOTO_DIR=C:\quiz\data\photos`, `FILE_DIR=C:\quiz\data\files`, `LOG_FILE=C:\quiz\data\logs\server.log`, `BACKUP_DIR=D:\quiz-backups`, and `MYSQLDUMP` and `MYSQL` set to the full paths of the database's `mysqldump.exe` and `mysql.exe`.

Let only administrators read `.env`, plus the app's account:

```
icacls .env /inheritance:r /grant:r "*S-1-5-32-544:F" "*S-1-5-18:F" "*S-1-5-19:R"
```

## 4. Run by itself

```
powershell -ExecutionPolicy Bypass -File deploy\windows\install.ps1 -Data C:\quiz\data -Backups D:\quiz-backups -OpenFirewall
node server\src\db\setup-faculty.js EMP001 "Full Name"
```

This makes three scheduled tasks: **Quiz app** (starts with the computer, restarts if it fails), **Quiz health** (every two minutes) and **Quiz backup** (02:00). `-OpenFirewall` allows ports 80 and 443 in; leave it out if someone else manages the firewall. Do not open port 3000 or the database's port.

## 5. HTTPS

Put your name in `C:\caddy\Caddyfile` (copy `deploy\Caddyfile`), then run Caddy as a service:

```
sc.exe create caddy start= auto binPath= "C:\caddy\caddy.exe run --config C:\caddy\Caddyfile"
sc.exe start caddy
```

## 6. Check

- Start the **Quiz backup** task by hand, look in `D:\quiz-backups`, and try a restore (README.md).
- Restart the server and see that the site comes back by itself.
- Open the site on a phone, sign in, and start a trial proctored quiz.

## Updating

Not during an exam, in an administrator PowerShell: `powershell -ExecutionPolicy Bypass -File deploy\windows\update.ps1`
