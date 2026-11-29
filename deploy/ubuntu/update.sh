#!/usr/bin/env bash
# Updates the app: backup, stop, new code, build, start, check. Do not run it during an exam.
#   sudo bash /opt/quiz/deploy/ubuntu/update.sh
set -euo pipefail
umask 022
cd "$(dirname "$0")/../.."

echo '1/5 Backup'
sudo -u quiz node deploy/backup.mjs

echo '2/5 Stop'
systemctl stop quiz
trap 'echo "UPDATE FAILED. The app is stopped. Fix the problem above and run this again, or start the old build with: systemctl start quiz" >&2' ERR

echo '3/5 New code'
if [ -d .git ]; then git pull --ff-only; else echo 'No git folder: copy the new files here before running this.'; fi

echo '4/5 Install and build'
npm ci
npm run build

echo '5/5 Start (database updates run first) and check'
systemctl start quiz
node deploy/healthcheck.mjs
echo 'Updated.'
