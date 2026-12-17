import { test } from 'node:test';
import assert from 'node:assert/strict';
import { releases, unityLabel, kiVersions } from '../tools/data/versions.mjs';

const R = ['1.0.4', '1.0.3', '1.0.2', '1.0.1', '1.0.0'];
const F = ['7.0.2', '7.0.1', '7.0.0'];

test('releases keeps plain x.y.z tags only, strips v and sorts descending', () => {
  assert.deepEqual(releases(['v1.9.10', '1.9.14', 'latest', '1.0', '1.9.9']), ['1.9.14', '1.9.10', '1.9.9']);
  assert.deepEqual(releases(['1.9.9', '1.10.0', 'v1.9.10', '7.0.3']), ['7.0.3', '1.10.0', '1.9.10', '1.9.9']);
});
test('a 0.x version is not a release: nobody can have it (the store sells 1.0.0 and up)', () => {
  assert.deepEqual(releases(['0.9.14', 'v0.9.15', '0.10.0']), []);
  assert.deepEqual(releases(['0.9.15', '1.0.0', 'v1.0.1']), ['1.0.1', '1.0.0']);
  assert.deepEqual(releases(['v0.9.14', '0.9.13']), []);
});
test('tags with a pre-release suffix are not releases', () => {
  assert.deepEqual(releases(['v1.0.5-beta', 'v1.0.4-beta', 'v0.9.9-alpha', 'v1.0.0-beta', 'latest']), []);
  assert.deepEqual(releases(['v1.0.0-rc.1', 'v1.0.0-', 'v1.0.0']), ['1.0.0']);
  assert.deepEqual(releases(['v1.0.4-beta', 'v1.0.4', '1.0.3']), ['1.0.4', '1.0.3']);
  assert.deepEqual(releases(['v1.0.4', 'v1.0.4-beta']), ['1.0.4']);
});
test('a product without releases: no version, affects all versions, nothing to warn about', () => {
  let r = kiVersions({ status: 'investigating', first: '', fix: '' }, []);
  assert.deepEqual(r, { status: 'investigating', version: '—', affects: 'all versions', fix: '—', warnings: [] });
  r = kiVersions({ status: 'planned', first: '', fix: '1.0.0' }, []);
  assert.deepEqual(r, { status: 'planned', version: '—', affects: 'all versions', fix: 'planned for 1.0.0', warnings: [] });
});
test('investigating grows to the last tag', () => {
  const r = kiVersions({ status: 'investigating', first: '1.0.2', fix: '' }, R);
  assert.deepEqual(r, { status: 'investigating', version: '1.0.4', affects: '1.0.2 – 1.0.4', fix: '—', warnings: [] });
});
test('planned for an unreleased version', () => {
  const r = kiVersions({ status: 'planned', first: '1.0.0', fix: '1.0.5' }, R);
  assert.equal(r.status, 'planned'); assert.equal(r.affects, '1.0.0 – 1.0.4');
  assert.equal(r.fix, 'planned for 1.0.5'); assert.deepEqual(r.warnings, []);
});
test('planned for an already released version warns once', () => {
  const r = kiVersions({ status: 'planned', first: '1.0.0', fix: '1.0.3' }, R);
  assert.equal(r.affects, '1.0.0 – 1.0.4'); assert.equal(r.fix, 'planned for 1.0.3');
  assert.equal(r.warnings.length, 1); assert.equal(typeof r.warnings[0], 'string');
});
test('planned without a fix version', () => {
  assert.equal(kiVersions({ status: 'planned', first: '1.0.0', fix: '' }, R).fix, '—');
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
  const r = kiVersions({ status: 'fixed', first: '1.0.2', fix: '1.0.5' }, R);
  assert.equal(r.status, 'planned'); assert.equal(r.fix, 'planned for 1.0.5');
  assert.equal(r.affects, '1.0.2 – 1.0.4'); assert.equal(r.version, '1.0.4');
});
test('fixed without a fix version warns', () => {
  const r = kiVersions({ status: 'fixed', first: '1.0.2', fix: '' }, R);
  assert.equal(r.status, 'fixed'); assert.equal(r.fix, '—'); assert.equal(r.warnings.length, 1);
});
test('first equal to the last tag gives a single version', () => {
  assert.equal(kiVersions({ status: 'investigating', first: '1.0.4', fix: '' }, R).affects, '1.0.4');
});
test('unityLabel', () => {
  assert.equal(unityLabel('6000.0'), '6.0+'); assert.equal(unityLabel('6000.3'), '6.3+');
  assert.equal(unityLabel('2022.3'), '2022.3+'); assert.equal(unityLabel(''), '');
});
test('fixed whose first version is not before the fix warns and shows only the first version', () => {
  const r = kiVersions({ status: 'fixed', first: '1.0.4', fix: '1.0.3' }, R);
  assert.equal(r.warnings.length, 1); assert.match(r.warnings[0], /not older/);
  assert.equal(r.affects, '1.0.4'); assert.equal(r.version, '1.0.4'); assert.equal(r.fix, 'in 1.0.3');
});
test('fixed with no release below the fix version warns', () => {
  const r = kiVersions({ status: 'fixed', first: '', fix: '1.0.0' }, R);
  assert.equal(r.warnings.length, 1); assert.match(r.warnings[0], /no release lies below/);
  assert.equal(r.version, '—'); assert.equal(r.fix, 'in 1.0.0');
});

test('a product without releases treats a first affected version as unversioned and does not warn', () => {
  let r = kiVersions({ status: 'investigating', first: '1.0.2', fix: '' }, []);
  assert.deepEqual(r, { status: 'investigating', version: '—', affects: 'all versions', fix: '—', warnings: [] });
  r = kiVersions({ status: 'fixed', first: '1.0.2', fix: '1.0.0' }, []);
  assert.deepEqual(r, { status: 'planned', version: '—', affects: 'all versions', fix: 'planned for 1.0.0', warnings: [] });
  r = kiVersions({ status: 'wontfix', first: '1.0.2', fix: '' }, []);
  assert.deepEqual(r, { status: 'wontfix', version: '—', affects: 'all versions', fix: 'not planned', warnings: [] });
});
