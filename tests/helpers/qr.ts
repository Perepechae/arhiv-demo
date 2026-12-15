import type { Locator } from '@playwright/test';
import { PNG } from 'pngjs';
import jsQR from 'jsqr';

// Decode the pixels visitors actually scan, rather than a hidden URL attribute.
export async function decodeQr(locator: Locator): Promise<string | null> {
  const png = PNG.sync.read(await locator.screenshot());
  return jsQR(new Uint8ClampedArray(png.data), png.width, png.height)?.data ?? null;
}
