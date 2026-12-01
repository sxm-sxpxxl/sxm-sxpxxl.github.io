import { test } from 'node:test';
import assert from 'node:assert/strict';
import { releases, unityLabel, kiVersions } from '../tools/data/versions.mjs';

const R = ['0.9.14', '0.9.13', '0.9.12', '0.9.11', '0.9.10'];
const F = ['7.0.2', '7.0.1', '7.0.0'];

test('releases keeps plain x.y.z tags only, strips v and sorts descending', () => {
  assert.deepEqual(releases(['v0.9.10', '0.9.14', 'latest', '1.0', '0.9.9']), ['0.9.14', '0.9.10', '0.9.9']);
  assert.deepEqual(releases(['0.9.9', '0.10.0', 'v0.9.10']), ['0.10.0', '0.9.10', '0.9.9']);
});
test('tags with a pre-release suffix are not releases', () => {
  assert.deepEqual(releases(['v0.9.15-beta', 'v0.9.14-beta', 'v0.8.5-alpha', 'v0.9.10-beta', 'latest']), []);
  assert.deepEqual(releases(['v1.0.0-rc.1', 'v1.0.0-', 'v1.0.0']), ['1.0.0']);
  assert.deepEqual(releases(['v0.9.14-beta', 'v0.9.14', '0.9.13']), ['0.9.14', '0.9.13']);
  assert.deepEqual(releases(['v0.9.14', 'v0.9.14-beta']), ['0.9.14']);
});
test('a product without releases: no version, affects all versions, nothing to warn about', () => {
  let r = kiVersions({ status: 'investigating', first: '', fix: '' }, []);
  assert.deepEqual(r, { status: 'investigating', version: '—', affects: 'all versions', fix: '—', warnings: [] });
  r = kiVersions({ status: 'planned', first: '', fix: '1.0.0' }, []);
  assert.deepEqual(r, { status: 'planned', version: '—', affects: 'all versions', fix: 'planned for 1.0.0', warnings: [] });
});
test('investigating grows to the last tag', () => {
  const r = kiVersions({ status: 'investigating', first: '0.9.12', fix: '' }, R);
  assert.deepEqual(r, { status: 'investigating', version: '0.9.14', affects: '0.9.12 – 0.9.14', fix: '—', warnings: [] });
});
test('planned for an unreleased version', () => {
  const r = kiVersions({ status: 'planned', first: '0.9.10', fix: '0.9.15' }, R);
  assert.equal(r.status, 'planned'); assert.equal(r.affects, '0.9.10 – 0.9.14');
  assert.equal(r.fix, 'planned for 0.9.15'); assert.deepEqual(r.warnings, []);
});
test('planned for an already released version warns once', () => {
  const r = kiVersions({ status: 'planned', first: '0.9.10', fix: '0.9.13' }, R);
  assert.equal(r.affects, '0.9.10 – 0.9.14'); assert.equal(r.fix, 'planned for 0.9.13');
  assert.equal(r.warnings.length, 1); assert.equal(typeof r.warnings[0], 'string');
});
test('planned without a fix version', () => {
  assert.equal(kiVersions({ status: 'planned', first: '0.9.10', fix: '' }, R).fix, '—');
});
test('wontfix without first affects all versions', () => {
  const r = kiVersions({ status: 'wontfix', first: '', fix: '' }, R);
  assert.deepEqual(r, { status: 'wontfix', version: '—', affects: 'all versions', fix: 'not planned', warnings: [] });
});
test('fixed with a released fix ends at the previous version', () => {
  const r = kiVersions({ status: 'fixed', first: '7.0.0', fix: '7.0.2' }, F);
  assert.deepEqual(r, { status: 'fixed', version: '7.0.1', affects: '7.0.0 – 7.0.1', fix: 'in 7.0.2', warnings: [] });
});
test('fixed without the fix tag shows as planned', () => {
  const r = kiVersions({ status: 'fixed', first: '0.9.12', fix: '0.9.15' }, R);
  assert.equal(r.status, 'planned'); assert.equal(r.fix, 'planned for 0.9.15');
  assert.equal(r.affects, '0.9.12 – 0.9.14'); assert.equal(r.version, '0.9.14');
});
test('fixed without a fix version warns', () => {
  const r = kiVersions({ status: 'fixed', first: '0.9.12', fix: '' }, R);
  assert.equal(r.status, 'fixed'); assert.equal(r.fix, '—'); assert.equal(r.warnings.length, 1);
});
test('first equal to the last tag gives a single version', () => {
  assert.equal(kiVersions({ status: 'investigating', first: '0.9.14', fix: '' }, R).affects, '0.9.14');
});
test('unityLabel', () => {
  assert.equal(unityLabel('6000.0'), '6.0+'); assert.equal(unityLabel('6000.3'), '6.3+');
  assert.equal(unityLabel('2022.3'), '2022.3+'); assert.equal(unityLabel(''), '');
});
test('fixed whose first version is not before the fix warns and shows only the first version', () => {
  const r = kiVersions({ status: 'fixed', first: '0.9.14', fix: '0.9.13' }, R);
  assert.equal(r.warnings.length, 1); assert.match(r.warnings[0], /not older/);
  assert.equal(r.affects, '0.9.14'); assert.equal(r.version, '0.9.14'); assert.equal(r.fix, 'in 0.9.13');
});
test('fixed with no release below the fix version warns', () => {
  const r = kiVersions({ status: 'fixed', first: '', fix: '0.9.10' }, R);
  assert.equal(r.warnings.length, 1); assert.match(r.warnings[0], /no release lies below/);
  assert.equal(r.version, '—'); assert.equal(r.fix, 'in 0.9.10');
});

test('a product without releases treats a first affected version as unversioned and does not warn', () => {
  let r = kiVersions({ status: 'investigating', first: '0.9.12', fix: '' }, []);
  assert.deepEqual(r, { status: 'investigating', version: '—', affects: 'all versions', fix: '—', warnings: [] });
  r = kiVersions({ status: 'fixed', first: '0.9.12', fix: '1.0.0' }, []);
  assert.deepEqual(r, { status: 'planned', version: '—', affects: 'all versions', fix: 'planned for 1.0.0', warnings: [] });
  r = kiVersions({ status: 'wontfix', first: '0.9.12', fix: '' }, []);
  assert.deepEqual(r, { status: 'wontfix', version: '—', affects: 'all versions', fix: 'not planned', warnings: [] });
});
