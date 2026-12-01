import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const site = readFileSync('.github/workflows/site.yml', 'utf8');
const links = readFileSync('.github/workflows/links.yml', 'utf8');

test('site.yml triggers, concurrency and the unchanged-data stop', () => {
  assert.match(site, /cancel-in-progress: true/);
  for (const t of ['notion', 'package-tag', 'timer']) assert.ok(site.includes(t));
  assert.match(site, /repository_dispatch:\s*\n\s*types: \[notion, package-tag, timer\]/);
  assert.match(site, /lookup-only: true/);
  assert.match(site, /workflow_dispatch/);
  assert.match(site, /push:\s*\n\s*branches: \[main\]/);
  assert.doesNotMatch(site, /pages|deploy/i);
  assert.match(site, /nothing changed/);
  assert.match(site, /--out data --img static\/img\/notion/);
});

test('links.yml runs the check on the links event', () => {
  assert.match(links, /types: \[links\]/);
  assert.match(links, /check-links\.mjs/);
  assert.match(links, /build-data\.mjs/);
});

test('both workflows are read-only and time-boxed', () => {
  for (const y of [site, links]) {
    assert.match(y, /permissions:\s*\n\s*contents: read/);
    const jobs = (y.match(/^  [\w-]+:\s*\n    runs-on/gm) || []).length;
    const limits = (y.match(/timeout-minutes: 15/g) || []).length;
    assert.ok(jobs >= 1);
    assert.equal(limits, jobs);
  }
});
