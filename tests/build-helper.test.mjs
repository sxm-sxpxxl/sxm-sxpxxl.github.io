import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const helper = pathToFileURL(join(dirname(fileURLToPath(import.meta.url)), 'helpers', 'site.mjs')).href;

test('buildWith removes its temporary copy of the site when the process ends', () => {
  const out = execFileSync(process.execPath, ['--input-type=module', '-e',
    `import { buildWith } from ${JSON.stringify(helper)}; console.log(buildWith({}));`], { encoding: 'utf8' }).trim();
  assert.match(out, /persona-/);
  assert.ok(!existsSync(out), `left behind: ${out}`);
  assert.ok(!existsSync(dirname(out)), `left behind: ${dirname(out)}`);
});
