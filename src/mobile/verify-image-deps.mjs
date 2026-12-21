import { readFileSync } from 'node:fs';
const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
const lock = JSON.parse(readFileSync('package-lock.json', 'utf8'));
for (const name of Object.keys({ ...pkg.dependencies, typescript: true })) {
  const locked = lock.packages?.['node_modules/' + name]?.version;
  const installed = JSON.parse(readFileSync('node_modules/' + name + '/package.json', 'utf8')).version;
  if (!locked || installed !== locked) throw new Error('Dependency mismatch: ' + name);
}
