const merchants = [
  [/\b(?:metro|metropolitano)\b/, 'metropolitano.webp'],
  [/\b3a\b/, '3A.png'],
  [/\bepic\s*games\b/, 'EpicGames.webp'],
  [/\b(?:chat[\s-]*gpt|gpt|open[\s-]*ai)\b/, 'GPT.png'],
  [/\bkfc\b/, 'KFC.webp'],
  [/\boxxo\b/, 'Oxxo.png'],
  [/\b(?:utp|universidad tecnologica del peru)\b|^\s*pension\s*$/, 'UTP.jpg'],
  [/\bmass\b/, 'Mass.jpg'],
  [/\bprecio\s*uno\b/, 'PrecioUno.jpg'],
  [/\bspotify\b/, 'Spotify.webp'],
  [/\bsteam\b/, 'Steam.png'],
  [/\btambo\b/, 'Tambo.png'],
  [/\bvega\b/, 'Vega.png'],
];

export function merchantLogo(transaction) {
  if (transaction.type !== 'expense' || transaction.transferGroup || transaction.transferTo) return null;
  const description = (transaction.description || '').normalize('NFD')
    .replace(/\p{M}/gu, '').toLowerCase();
  return merchants.find(([pattern]) => pattern.test(description))?.[1] ?? null;
}
