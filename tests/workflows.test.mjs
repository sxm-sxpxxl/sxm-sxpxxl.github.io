import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (f) => readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
const site = read('.github/workflows/site.yml');
const links = read('.github/workflows/links.yml');
const ci = read('.github/workflows/ci.yml');
const SHA = '8f5132b3522412d04e395e0b25f6d68613ad272a873e54a2b3ebf664873024a4';
const ZOLA = 'zola-v0.23.6-x86_64-unknown-linux-gnu.tar.gz';
const buildJob = site.slice(site.indexOf('\n  build:'), site.indexOf('\n  deploy:'));
const deployJob = site.slice(site.indexOf('\n  deploy:'));

test('site.yml triggers, concurrency and the unchanged-data stop', () => {
  assert.match(site, /cancel-in-progress: true/);
  for (const t of ['notion', 'package-tag', 'timer']) assert.ok(site.includes(t));
  assert.match(site, /repository_dispatch:\s*\n\s*types: \[notion, package-tag, timer\]/);
  assert.doesNotMatch(site, /lookup-only/);
  assert.match(site, /actions\/cache\/restore@v6/);
  assert.match(site, /key: site-last-\$\{\{ github\.run_id \}\}\s+restore-keys: site-last-\s/);
  assert.match(site, /actions\/cache\/save@v6/);
  assert.match(site, /NOW: \$\{\{ github\.sha \}\} \$\{\{ steps\.data\.outputs\.hash \}\}/);
  assert.match(site, /steps\.seen\.outputs\.skip != 'true'/);
  assert.doesNotMatch(site, /data-\$\{\{ github\.sha/);
  assert.match(site, /workflow_dispatch/);
  assert.match(site, /push:\s*\n\s*branches: \[main\]/);
  assert.match(site, /nothing changed/);
  assert.match(site, /--out data --img static\/img\/notion/);
});

test('site.yml notifies through one issue only after a real build', () => {
  assert.match(site, /^permissions:\s*\n {2}contents: read\s*\n {2}issues: write/m);
  const step = site.slice(site.indexOf('- name: Notify'));
  assert.match(step, /if: steps\.seen\.outputs\.skip != 'true'/);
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
  for (const y of [site, links, ci]) {
    assert.match(y, /^permissions:\s*\n {2}contents: read/m);
    const jobs = (y.match(/^  [\w-]+:\s*\n    (?:needs: .*\n    if: .*\n    )?runs-on/gm) || []).length;
    const limits = (y.match(/timeout-minutes: 15/g) || []).length;
    assert.ok(jobs >= 1);
    assert.equal(limits, jobs);
  }
});

test('site.yml has two jobs and build keeps its rights', () => {
  assert.equal((site.match(/^  [\w-]+:\s*\n(?: {4}.*\n)*? {4}runs-on/gm) || []).length, 2);
  assert.match(buildJob, /timeout-minutes: 15/);
  assert.match(deployJob, /timeout-minutes: 15/);
  assert.doesNotMatch(buildJob, /pages: write|id-token/);
});

// the tests read the committed fixtures in data/: they run before "Build the data" overwrites them with live data
test('site.yml runs the tests on the committed fixtures, before the live data and the upload', () => {
  const at = buildJob.indexOf('- name: Run the tests');
  assert.ok(at > 0, 'the test step exists');
  const step = buildJob.slice(at, buildJob.indexOf('\n      - ', at + 1));
  assert.match(step, /run: npm test/);
  assert.ok(buildJob.indexOf('setup-node') < at, 'node is set up first');
  assert.ok(at < buildJob.indexOf('- name: Build the data'), 'before the live data replaces the fixtures');
  assert.ok(at < buildJob.indexOf('- name: Upload the site'), 'tests come before the upload');
});

test('site.yml deploy publishes main only, after a real build', () => {
  assert.match(deployJob, /needs: build/);
  assert.match(deployJob, /if: github\.ref == 'refs\/heads\/main' && needs\.build\.outputs\.built == 'true'/);
  assert.match(deployJob, /permissions:\s*\n\s*pages: write\s*\n\s*id-token: write/);
  assert.match(deployJob, /environment:\s*\n\s*name: github-pages/);
  assert.match(deployJob, /actions\/deploy-pages@v5/);
  assert.match(buildJob, /actions\/upload-pages-artifact@v5\s*\n\s*with:\s*\n\s*path: public/);
  assert.match(buildJob, /built: \$\{\{ steps\.seen\.outputs\.skip != 'true' \}\}/);
});

test('site.yml never lets a push or the button fall into nothing changed', () => {
  const seen = buildJob.slice(buildJob.indexOf('id: seen'), buildJob.indexOf('- name: Nothing changed'));
  assert.match(seen, /github\.event_name/);
  assert.match(seen, /repository_dispatch/);
  assert.match(seen, /skip=true/);
  assert.match(buildJob, /Nothing changed\s*\n\s*if: steps\.seen\.outputs\.skip == 'true'/);
});

test('site.yml remembers the state only after the deploy', () => {
  assert.doesNotMatch(buildJob, /cache\/save@v6\s*\n\s*with:\s*\n\s*path: \.site-last\s*\n\s*key: site-last-/);
  assert.match(buildJob, /key: site-pending-\$\{\{ github\.run_id \}\}/);
  const restore = deployJob.indexOf('actions/cache/restore@v6');
  const dep = deployJob.indexOf('actions/deploy-pages@v5');
  const save = deployJob.indexOf('actions/cache/save@v6');
  assert.ok(dep > -1 && restore > dep && save > restore);
  assert.match(deployJob.slice(restore), /key: site-pending-\$\{\{ github\.run_id \}\}/);
  assert.match(deployJob.slice(save), /key: site-last-\$\{\{ github\.run_id \}\}/);
});

test('both workflows verify the zola archive before unpacking', () => {
  for (const y of [site, ci]) {
    assert.doesNotMatch(y, /\|\s*sudo tar/);
    const dl = y.indexOf(ZOLA);
    const chk = y.indexOf('sha256sum -c');
    const tar = y.indexOf('tar xzf');
    assert.ok(dl > -1 && chk > dl && tar > chk);
    assert.ok(y.includes(SHA + '  ' + ZOLA));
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
