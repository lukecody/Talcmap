// Identifiers for boards, talcs, phases and items.

/**
 * A new random id: the prefix followed by ten lower-case letters and digits. Unique enough within
 * a board (one chance in 3.6 thousand million million of a clash). Not for security.
 */
export function newId(prefix = 'i'): string {
  let s = '';
  while (s.length < 10) s += Math.random().toString(36).slice(2);
  return prefix + s.slice(0, 10);
}
