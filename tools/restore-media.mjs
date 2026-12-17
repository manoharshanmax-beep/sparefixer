import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const destination = 'assets/images';
mkdirSync(root + destination, {recursive: true});
for (const name of readdirSync(root + 'media').sort()) {
  if (/^[a-z]+(?:-\d+)?\.tar$/.test(name)) {
    execFileSync('tar', ['-xf', 'media/' + name, '-C', destination], {cwd: root});
  }
}
