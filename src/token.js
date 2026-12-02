const b64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export const nuovoToken = () => b64url(crypto.getRandomValues(new Uint8Array(32)));

export async function impronta(token) {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// confronto a tempo costante sulle impronte SHA-256 (stessa lunghezza, qualunque input)
export async function uguali(a, b) {
  const [x, y] = await Promise.all([impronta(String(a)), impronta(String(b))]);
  let d = 0;
  for (let i = 0; i < x.length; i++) d |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return d === 0;
}
