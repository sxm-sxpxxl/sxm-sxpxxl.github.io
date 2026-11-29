// Carousel arithmetic without a DOM.

// the frame index wrapped into 0..n-1, for steps past either end
export function wrapIndex(i, n) {
  return ((i % n) + n) % n;
}

// the side a new frame comes from: an arrow has its own side, also when it wraps round; a dot lies where `to - from` points
export function sideOf(from, to, arrow) {
  return arrow === -1 || arrow === 1 ? arrow : to > from ? 1 : -1;
}
