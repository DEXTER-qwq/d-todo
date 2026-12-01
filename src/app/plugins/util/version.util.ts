/** Dotted numeric versions only; a leading "v" and pre-release/build suffixes are ignored. */
const parseVersion = (version: string): number[] | null => {
  const core = version.trim().replace(/^v/i, '').split(/[-+]/)[0];
  return /^\d+(\.\d+)*$/.test(core) ? core.split('.').map(Number) : null;
};

/**
 * Compares dotted numeric versions ("1.10.0" > "1.9.2"). Returns null when
 * either side is not numeric, so a caller never claims an update it cannot prove.
 */
export const compareVersions = (a: string, b: string): number | null => {
  const pa = parseVersion(a);
  const pb = parseVersion(b);
  if (!pa || !pb) {
    return null;
  }
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) {
      return Math.sign(diff);
    }
  }
  return 0;
};
