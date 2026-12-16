// the about tab: the lamp behind the page
import { lampScene } from '../live/lamp.js';

let off = [];

export function mount(root, ctx) {
  if (ctx.live) {
    ctx.live.use(lampScene({ pointer: ctx.live.pointer, canvas: ctx.live.canvas }));
    off.push(() => ctx.live.use(null));
  }
}
export function unmount() {
  for (const f of off) f();
  off = [];
}
