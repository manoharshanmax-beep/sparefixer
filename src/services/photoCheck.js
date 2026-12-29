// Whether a photo shows enough to recognise a part. Pure, covered by `npm test`.
// `grey` holds one brightness from 0 to 255 for every pixel, `w` wide. Answers { bad } when it is of no use, { warn } when it may be blurred.
export function judge(grey, w) {
  const n = grey.length, mean = grey.reduce((a, b) => a + b, 0) / n, spread = Math.sqrt(grey.reduce((a, b) => a + (b - mean) ** 2, 0) / n);
  if (grey.filter((x) => x > 50).length < n * 0.02) return { bad: 'This photo is too dark. Take it again with more light.' };
  if (spread < 6) return { bad: 'Nothing can be seen in this photo. Take it again.' };
  // How strongly neighbouring pixels differ: a blurred photo has no sharp edges.
  let sum = 0, square = 0, count = 0;
  for (let i = w; i < n - w; i++) { if (i % w === 0 || i % w === w - 1) continue; const d = 4 * grey[i] - grey[i - 1] - grey[i + 1] - grey[i - w] - grey[i + w]; sum += d; square += d * d; count++; }
  return square / count - (sum / count) ** 2 < 45 ? { warn: 'This photo looks blurred. If the part cannot be recognised, take it again.' } : {};
}
