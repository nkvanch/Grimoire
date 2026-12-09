// The QR scanner reads the room code itself, without Google's ML Kit (2026-12-09). These pictures stand in for camera frames: a QR code
// drawn into a grey 640 x 480 JPEG, as the scanner gets after shrinking a photo.
import { encode } from 'jpeg-js';
import { roomCodeFromJpeg } from '../qrFrame';

type QrModule = { create(text: string): { modules: { size: number; get(row: number, col: number): number } } };
const QRCode = jest.requireActual<QrModule>('qrcode');

const W = 640;
const H = 480;
function picture(text: string | null, { dark = 0, light = 255 } = {}): string {
  const data = Buffer.alloc(W * H * 4, 128);
  const paint = (x: number, y: number, v: number) => {
    const i = (y * W + x) * 4;
    data[i] = data[i + 1] = data[i + 2] = v;
  };
  if (text) {
    const qr = QRCode.create(text).modules;
    const scale = 8;
    const quiet = 4;
    const side = (qr.size + quiet * 2) * scale;
    for (let y = 0; y < side; y++) {
      for (let x = 0; x < side; x++) {
        const row = Math.floor(y / scale) - quiet;
        const col = Math.floor(x / scale) - quiet;
        const on = row >= 0 && col >= 0 && row < qr.size && col < qr.size && qr.get(row, col) === 1;
        paint(150 + x, 60 + y, on ? dark : light);
      }
    }
  }
  return encode({ data, width: W, height: H }, 85).data.toString('base64');
}

it('reads a room code', () => {
  expect(roomCodeFromJpeg(picture('AB12CD3'))).toBe('AB12CD3');
});

it('reads a code written in lower case or with spaces as the room code', () => {
  expect(roomCodeFromJpeg(picture(' ab12cd3 '))).toBe('AB12CD3');
});

it('reads a light code on a dark ground', () => {
  expect(roomCodeFromJpeg(picture('ZX98YW7', { dark: 255, light: 0 }))).toBe('ZX98YW7');
});

it('ignores a QR code that is not a room code, and a picture with no QR code', () => {
  expect(roomCodeFromJpeg(picture('https://example.com/AB12CD3'))).toBeNull();
  expect(roomCodeFromJpeg(picture(null))).toBeNull();
});
