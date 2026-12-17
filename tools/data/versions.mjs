// Package releases, the Unity label and the Known issues version rules, all worked out from plain strings.
const parse = (v) => v.split('.').map(Number);
export const cmpVersion = (a, b) => {
  const x = parse(a), y = parse(b);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i];
  return 0;
};
const DASH = ' – ';

// A tag is `v?X.Y.Z` with an optional pre-release suffix (-alpha, -beta, -rc.1); anything else is not a tag of ours.
// Only a plain tag (no suffix) is a release.
export function parseTag(tag) {
  const m = /^v?(\d+\.\d+\.\d+)(-[0-9A-Za-z.]+)?$/.exec(String(tag).trim());
  return m ? { version: m[1], plain: !m[2] } : null;
}

// the plain versions, newest first; pre-release tags are never releases, and neither is a 0.x version: the packages
// reach their users from 1.0.0 on, so nobody has a 0.x to report a bug against
export function releases(tagNames) {
  const out = [];
  for (const t of tagNames || []) {
    const p = parseTag(t);
    if (p && p.plain && Number(p.version.split('.')[0]) >= 1 && !out.includes(p.version)) out.push(p.version);
  }
  return out.sort((a, b) => cmpVersion(b, a));
}

export function unityLabel(unity) {
  const m = /^(\d+)\.(\d+)/.exec(String(unity || '').trim());
  if (!m) return '';
  const major = Number(m[1]);
  return (major >= 6000 ? `${major / 1000}.${m[2]}` : `${m[1]}.${m[2]}`) + '+';
}

export function kiVersions({ status, first, fix }, rels) {
  const warnings = [];
  const list = [...(rels || [])].sort((a, b) => cmpVersion(b, a));
  const latest = list[0] || '—';
  first = (first || '').trim().replace(/^v/, ''); fix = (fix || '').trim().replace(/^v/, '');
  if (!list.length) first = ''; // nothing is released: every issue affects all versions
  const released = fix && list.includes(fix);
  let out = status, version = latest, fixText = '—';

  if (status === 'wontfix') fixText = 'not planned';
  else if (status === 'planned' || status === 'fixed') {
    if (!fix) {
      if (status === 'fixed') warnings.push('status is Fixed but no fix version is set');
    } else if (status === 'fixed' && released) {
      fixText = `in ${fix}`;
      version = list.find((r) => cmpVersion(r, fix) < 0) || '—';
      if (!list.some((r) => cmpVersion(r, fix) < 0)) warnings.push(`no release lies below the fix version ${fix}`);
      if (first && cmpVersion(first, fix) >= 0) {
        warnings.push(`first affected version ${first} is not older than the fix version ${fix}`);
        version = first;
      }
    } else {
      out = 'planned'; fixText = `planned for ${fix}`;
      if (released) warnings.push(`planned for ${fix}, but that version is already released`);
    }
  }

  let affects;
  if (!first) { affects = 'all versions'; if (status === 'wontfix') version = '—'; }
  else {
    if (!list.includes(first)) warnings.push(`first affected version ${first} has no release tag`);
    affects = version !== '—' && cmpVersion(first, version) < 0 ? `${first}${DASH}${version}` : first;
    if (version === '—') version = first;
  }
  return { status: out, version, affects, fix: fixText, warnings };
}
