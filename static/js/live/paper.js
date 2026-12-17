// The paper grain shared by the still scenes and the lamp: a 160 px tile of grey noise, laid
// over the page as a pattern. Randomness comes in as an argument, so the tile is the same for the same rnd.

export const GRAIN = 160;

// fills `canvas` (GRAIN x GRAIN) with opaque grey noise and returns it
export function grainTile(canvas, rnd) {
  canvas.width = canvas.height = GRAIN;
  const x = canvas.getContext('2d'), d = x.createImageData(GRAIN, GRAIN);
  for (let i = 0; i < d.data.length; i += 4) {
    const v = rnd(0, 255);
    d.data[i] = d.data[i + 1] = d.data[i + 2] = v;
    d.data[i + 3] = 255;
  }
  x.putImageData(d, 0, 0);
  return canvas;
}

// `band` ({ top, bottom }, page px) limits the fill to those rows; the pattern stays on page coordinates, so the grain
// does not move when the band does
export function drawGrain(g, tile, W, H, alpha, band) {
  const top = band ? band.top : 0, bottom = band ? band.bottom : H;
  g.save();
  g.globalAlpha = alpha;
  g.fillStyle = g.createPattern(tile, 'repeat');
  g.fillRect(0, top, W, bottom - top);
  g.restore();
}
