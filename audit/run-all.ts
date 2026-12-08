import { execSync } from 'node:child_process';

const scripts = [
  'audit/math-audit.ts',
  'audit/api-audit.ts',
  'audit/spec-audit.ts',
];

let hasFailure = false;

for (const script of scripts) {
  console.log(`\n========================================`);
  console.log(`Running ${script}...`);
  console.log(`========================================`);
  try {
    execSync(`npx tsx ${script}`, { stdio: 'inherit' });
  } catch {
    hasFailure = true;
    console.error(`[AUDIT] ${script} exited with non-zero status (expected if findings exist).`);
  }
}

if (hasFailure) {
  console.log('\nAudit completed with findings (see output above).');
  process.exit(1);
} else {
  console.log('\nAll audit scripts passed cleanly.');
}
