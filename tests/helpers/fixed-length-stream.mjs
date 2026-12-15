// Stand-in for Cloudflare's FixedLengthStream: passes chunks through, counts bytes,
// errors the stream when more than the declared length arrives or when it closes with fewer.
class FixedLengthStream extends TransformStream {
  constructor(length) {
    let seen = 0;
    super({
      transform(chunk, controller) {
        seen += chunk.byteLength;
        if (seen > length) throw new TypeError('Attempted to write more bytes than the declared length');
        controller.enqueue(chunk);
      },
      flush() {
        if (seen < length) throw new TypeError('Stream closed before the declared length was written');
      },
    });
  }
}

globalThis.FixedLengthStream = FixedLengthStream;
