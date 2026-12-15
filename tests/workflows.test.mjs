import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const site = readFileSync('.github/workflows/site.yml', 'utf8');
const links = readFileSync('.github/workflows/links.yml', 'utf8');

test('site.yml triggers, concurrency and the unchanged-data stop', () => {
  assert.match(site, /cancel-in-progress: true/);
  for (const t of ['notion', 'package-tag', 'timer']) assert.ok(site.includes(t));
  assert.match(site, /repository_dispatch:\s*\n\s*types: \[notion, package-tag, timer\]/);
  assert.doesNotMatch(site, /lookup-only/);
  assert.match(site, /actions\/cache\/restore@v6/);
  assert.match(site, /key: site-last-\$\{\{ github\.run_id \}\}\s+restore-keys: site-last-\s/);
  assert.match(site, /actions\/cache\/save@v6/);
  assert.match(site, /NOW: \$\{\{ github\.sha \}\} \$\{\{ steps\.data\.outputs\.hash \}\}/);
  assert.match(site, /same != 'true' \|\| github\.event_name == 'workflow_dispatch'/);
  assert.doesNotMatch(site, /data-\$\{\{ github\.sha/);
  assert.match(site, /workflow_dispatch/);
  assert.match(site, /push:\s*\n\s*branches: \[main\]/);
  assert.doesNotMatch(site, /pages|deploy/i);
  assert.match(site, /nothing changed/);
  assert.match(site, /--out data --img static\/img\/notion/);
});

test('site.yml notifies through one issue only after a real build', () => {
  assert.match(site, /permissions:\s*\n\s*contents: read\s*\n\s*issues: write/);
  const step = site.slice(site.indexOf('- name: Notify'));
  assert.match(step, /if: steps\.seen\.outputs\.same != 'true' \|\| github\.event_name == 'workflow_dispatch'/);
  assert.match(step, /continue-on-error: true/);
  assert.match(step, /notify\.mjs --prev \.site-last\/data --next data/);
  assert.match(step, /GITHUB_TOKEN: \$\{\{ secrets\.GITHUB_TOKEN \}\}/);
  assert.ok(site.indexOf('- name: Notify') > site.indexOf('zola build'));
  assert.match(site, /\.site-last\/marker/);
  assert.match(site, /cp data\/known-issues\.json data\/faq\.json data\/live\.json \.site-last\/data\//);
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

test('notify-site.yml fires for tags that contain a slash', () => {
  assert.match(readFileSync('worker/notify-site.yml', 'utf8'), /tags: \['\*\*'\]/);
});

test('inbox.yml listens for inbox, can write issues and keeps payload values out of run', () => {
  const y = readFileSync('.github/workflows/inbox.yml', 'utf8');
  assert.match(y, /types: \[inbox\]/);
  assert.match(y, /issues: write/);
  assert.match(y, /timeout-minutes: 5/);
  assert.match(y, /^ {10}INBOX_TYPE: \$\{\{ github\.event\.client_payload\.type \}\}$/m);
  const uses = y.split('\n').filter((l) => l.includes('client_payload'));
  assert.equal(uses.length, 2);
  for (const l of y.split('\n').filter((x) => /^\s*run:/.test(x))) assert.ok(!l.includes('${{'), l);
});
