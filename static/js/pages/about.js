// the about tab: the lamp behind the page, the magnifier over the portrait
import { lampScene } from '../live/lamp.js';
import { mountLens } from '../about/lens.js';
import { mountPhotos } from '../about/photos.js';

let off = [];

export function mount(root, ctx) {
  if (ctx.live) {
    ctx.live.use(lampScene({ pointer: ctx.live.pointer, canvas: ctx.live.canvas }));
    off.push(() => ctx.live.use(null));
  }
  const doc = root && root.ownerDocument;
  if (doc && doc.defaultView) {
    const lens = mountLens(root, { doc, win: doc.defaultView, reduced: ctx.reducedMotion });
    off.push(() => lens.stop());
    const photos = mountPhotos(root, { doc, reduced: ctx.reducedMotion, audio: ctx.audio });
    off.push(() => photos.stop());
  }
}
export function unmount() {
  for (const f of off) f();
  off = [];
}
