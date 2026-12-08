const ALPHANUM = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/**
 * Generates a 6-character uppercase alphanumeric join code.
 */
export function generateJoinCode(): string {
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += ALPHANUM[Math.floor(Math.random() * ALPHANUM.length)];
  }
  return code;
}
