// Creates the first faculty account.
//   npm run setup:faculty -- EMP001 "Full Name"
import { randomBytes } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { loadConfig } from '../config.js';
import { hashPassword } from '../lib/password.js';
import { passwordProblem } from '../lib/passwordRules.js';
import { normaliseRegId } from '../lib/regId.js';
import { createPool } from './pool.js';

export async function createFirstFaculty(db, { regId, name, password }) {
  const id = normaliseRegId(regId);
  if (!id) throw new Error('The ID must be 4-24 characters: A-Z 0-9 - _');
  const cleanName = String(name || '').trim();
  if (!cleanName || cleanName.length > 120) throw new Error('Give a name of up to 120 characters');
  const problem = passwordProblem(password);
  if (problem) throw new Error(`Password: ${problem}`);

  const [[{ total }]] = await db.query("SELECT COUNT(*) AS total FROM users WHERE role = 'faculty'");
  if (total > 0) throw new Error('A faculty account already exists. Add more from the Faculty screen.');

  await db.execute(
    "INSERT INTO users (reg_id, role, name, password_hash, must_change_password) VALUES (?, 'faculty', ?, ?, 1)",
    [id, cleanName, await hashPassword(password)],
  );
  return id;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [regId = process.env.SETUP_FACULTY_ID, name = process.env.SETUP_FACULTY_NAME] = process.argv.slice(2);
  if (!regId || !name) {
    console.error('Usage: npm run setup:faculty -- <employee ID> "<full name>"');
    process.exit(1);
  }
  const config = loadConfig();
  const generated = config.defaultPassword ? null : `Q${randomBytes(9).toString('base64url')}7`;
  const db = createPool(config);
  try {
    const id = await createFirstFaculty(db, { regId, name, password: config.defaultPassword || generated });
    console.log(`Created faculty account ${id}.`);
    console.log(generated ? `One-time password: ${generated}` : 'Sign in with the DEFAULT_PASSWORD you set.');
    console.log('You will be asked to change it at first sign-in.');
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  } finally {
    await db.end();
  }
}
