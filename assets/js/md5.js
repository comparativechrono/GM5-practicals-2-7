/* MD5 (RFC 1321) of a file or bytes, a piece at a time, so that a large file does not stop the page.
   MG.md5(blobOrBytes, onProgress) → a promise of the hex digest. */
(function () {
  'use strict';
  const MG = (window.MG = window.MG || {});
  const S = [7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21];
  const K = new Int32Array(64);
  for (let i = 0; i < 64; i++) K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) | 0;
  class MD5 {
    constructor() {
      this.h = new Int32Array([0x67452301, 0xefcdab89 | 0, 0x98badcfe | 0, 0x10325476]);
      this.buf = new Uint8Array(64);
      this.n = 0; // bytes in buf
      this.len = 0; // total bytes
      this.w = new Int32Array(16);
    }
    block(b, o) {
      const w = this.w;
      for (let i = 0; i < 16; i++) w[i] = b[o + i * 4] | (b[o + i * 4 + 1] << 8) | (b[o + i * 4 + 2] << 16) | (b[o + i * 4 + 3] << 24);
      let [a, bb, c, d] = this.h;
      for (let i = 0; i < 64; i++) {
        let f, g;
        if (i < 16) {
          f = (bb & c) | (~bb & d);
          g = i;
        } else if (i < 32) {
          f = (d & bb) | (~d & c);
          g = (5 * i + 1) & 15;
        } else if (i < 48) {
          f = bb ^ c ^ d;
          g = (3 * i + 5) & 15;
        } else {
          f = c ^ (bb | ~d);
          g = (7 * i) & 15;
        }
        const t = d;
        d = c;
        c = bb;
        const x = (a + f + K[i] + w[g]) | 0;
        bb = (bb + ((x << S[i]) | (x >>> (32 - S[i])))) | 0;
        a = t;
      }
      this.h[0] = (this.h[0] + a) | 0;
      this.h[1] = (this.h[1] + bb) | 0;
      this.h[2] = (this.h[2] + c) | 0;
      this.h[3] = (this.h[3] + d) | 0;
    }
    update(bytes) {
      let i = 0;
      this.len += bytes.length;
      if (this.n) {
        while (this.n < 64 && i < bytes.length) this.buf[this.n++] = bytes[i++];
        if (this.n === 64) {
          this.block(this.buf, 0);
          this.n = 0;
        }
      }
      for (; i + 64 <= bytes.length; i += 64) this.block(bytes, i);
      while (i < bytes.length) this.buf[this.n++] = bytes[i++];
    }
    digest() {
      const bits = this.len * 8;
      const pad = new Uint8Array(this.n < 56 ? 64 - this.n : 128 - this.n);
      pad[0] = 0x80;
      const lenBytes = new Uint8Array(8);
      for (let i = 0; i < 8; i++) lenBytes[i] = Math.floor(bits / Math.pow(2, 8 * i)) & 0xff;
      this.update(pad.subarray(0, pad.length - 8));
      this.update(lenBytes);
      let hex = '';
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) hex += ((this.h[i] >>> (8 * j)) & 0xff).toString(16).padStart(2, '0');
      return hex;
    }
  }
  MG.md5 = async function (data, onProgress) {
    const m = new MD5();
    if (data instanceof Uint8Array) {
      m.update(data);
      return m.digest();
    }
    const STEP = 4 << 20;
    for (let at = 0; at < data.size; at += STEP) {
      const piece = new Uint8Array(await data.slice(at, Math.min(data.size, at + STEP)).arrayBuffer());
      m.update(piece);
      if (onProgress) onProgress(Math.min(1, (at + piece.length) / data.size));
      await new Promise((r) => setTimeout(r, 0));
    }
    return m.digest();
  };
})();
