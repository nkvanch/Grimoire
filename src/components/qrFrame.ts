// Reads the room code from one camera picture on the device itself (2026-12-09, the owner: replace Google's ML Kit, which reported
// usage to Google). QrScannerModal takes a small JPEG; this decodes it in JavaScript and looks for a QR code. Nothing is sent anywhere.
import { decode } from 'jpeg-js';
import jsQR from 'jsqr';

/** A room code: 7 letters or digits. */
export const ROOM_CODE = /^[0-9A-Z]{7}$/;

/** The room code in a QR code on this JPEG (base64), or null when there is none. Throws on a picture that is not a JPEG. */
export function roomCodeFromJpeg(base64: string): string | null {
  const bytes = Uint8Array.from(atob(base64), c => c.charCodeAt(0));
  const image = decode(bytes, { useTArray: true, formatAsRGBA: true, maxResolutionInMP: 4 });
  const pixels = new Uint8ClampedArray(image.data.buffer, image.data.byteOffset, image.data.length);
  const raw = jsQR(pixels, image.width, image.height)?.data.trim().toUpperCase() ?? '';
  return ROOM_CODE.test(raw) ? raw : null;
}
