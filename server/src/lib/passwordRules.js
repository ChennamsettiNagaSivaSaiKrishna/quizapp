// Common passwords that would otherwise pass the letter + number rule.
const COMMON = new Set(
  (
    'password1 password12 password123 password1234 passw0rd passw0rd1 p@ssw0rd p@ssword1 pass1234 pass12345 ' +
    'qwerty12 qwerty123 qwerty1234 qwertyui1 1qaz2wsx 1q2w3e4r 1q2w3e4r5t q1w2e3r4 q1w2e3r4t5 zaq12wsx ' +
    'abc12345 abcd1234 abcde123 abc123456 a1b2c3d4 a1234567 a12345678 aa123456 12345678a 123456789a ' +
    '1234567a 123456ab 123abc456 asdf1234 asdfgh123 zxcvbn123 iloveyou1 iloveyou123 welcome1 welcome123 ' +
    'welcome@1 admin123 admin1234 admin@123 letmein1 letmein123 monkey123 dragon123 football1 cricket123 ' +
    'sunshine1 princess1 superman1 batman123 master123 hello123 hello1234 test1234 test12345 demo1234 ' +
    'student1 student123 student@123 faculty123 college123 college1 india123 india@123 krishna123 ' +
    'changeme1 changeme123 secret123 computer1 internet1 samsung123 summer2024 summer2025 summer2026 ' +
    'winter2025 winter2026 qwerty@123 password@1 password@123'
  ).split(' '),
);

/** Returns why a new password is not acceptable, or null when it is. */
export function passwordProblem(password, { regId, forbidden = [] } = {}) {
  if (typeof password !== 'string') return 'Enter a password';
  if (password.length < 8 || password.length > 72) return 'Use 8 to 72 characters';
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) return 'Use at least one letter and one number';
  const lower = password.toLowerCase();
  if (COMMON.has(lower)) return 'That password is too common';
  if (regId && lower.includes(String(regId).toLowerCase())) return 'Do not use your ID in the password';
  if (forbidden.some((word) => word && word === password)) return 'Choose a password of your own';
  return null;
}
