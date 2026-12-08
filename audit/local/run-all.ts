import { execSync } from 'node:child_process';

const scripts = [
  'audit/local/perf-baseline.ts',
  'audit/local/scenario-1.ts',
  'audit/local/scenario-2.ts',
  'audit/local/scenario-3.ts',
  'audit/local/scenario-4.ts',
  'audit/local/scenario-5.ts',
];

for (const script of scripts) {
  console.log(`\n=== Running ${script} ===`);
  execSync(`npx tsx ${script}`, { stdio: 'inherit' });
}
