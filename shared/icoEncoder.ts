/**
 * Pure binary Windows `.ico` encoder (PNG-in-ICO format, Vista/10/11+)
 * and macOS `.app` bundle path resolver.
 * Zero external dependencies — safe to run in both Electron main and unit tests.
 */

export interface IcoImageEntry {
  /** Pixel width & height (square: e.g., 16, 32, 48, 256). 256 is encoded as 0 per ICO spec. */
  size: number;
  /** Raw PNG bytes for this icon size */
  png: Uint8Array;
}

/**
 * Packs one or more square PNG buffers into a standard multi-size Windows `.ico` file buffer.
 * Follows the Microsoft ICO format: 6-byte ICONDIR header + 16-byte ICONDIRENTRY per image + PNG payloads.
 */
export function buildIcoBuffer(entries: IcoImageEntry[]): Uint8Array {
  const valid = entries.filter((e) => e.size > 0 && e.size <= 256 && e.png.byteLength > 0);
  if (valid.length === 0) {
    throw new Error('buildIcoBuffer requires at least one valid PNG entry');
  }

  const headerSize = 6;
  const dirEntrySize = 16;
  const dataStart = headerSize + valid.length * dirEntrySize;
  const totalBytes = valid.reduce((sum, e) => sum + e.png.byteLength, dataStart);

  const out = new Uint8Array(totalBytes);
  const view = new DataView(out.buffer, out.byteOffset, out.byteLength);

  // ICONDIR header
  view.setUint16(0, 0, true); // Reserved (must be 0)
  view.setUint16(2, 1, true); // Image type: 1 = icon (.ICO)
  view.setUint16(4, valid.length, true); // Number of images

  let offset = dataStart;
  for (let i = 0; i < valid.length; i++) {
    const entry = valid[i];
    const base = headerSize + i * dirEntrySize;
    const dimByte = entry.size >= 256 ? 0 : entry.size;

    out[base + 0] = dimByte; // Width (0 means 256)
    out[base + 1] = dimByte; // Height (0 means 256)
    out[base + 2] = 0; // Color palette (0 for PNG)
    out[base + 3] = 0; // Reserved
    view.setUint16(base + 4, 1, true); // Color planes
    view.setUint16(base + 6, 32, true); // Bits per pixel
    view.setUint32(base + 8, entry.png.byteLength, true); // Image data size in bytes
    view.setUint32(base + 12, offset, true); // Offset from beginning of file

    out.set(entry.png, offset);
    offset += entry.png.byteLength;
  }

  return out;
}

/**
 * Given a macOS executable path like `/Applications/Kalemlique.app/Contents/MacOS/Kalemlique`,
 * returns the enclosing `.app` bundle path (`/Applications/Kalemlique.app`).
 * Returns `null` for non-bundle paths or Electron's development `Electron.app` binary so
 * dev sessions never overwrite Electron's own icon.
 */
export function resolveMacAppBundlePath(execPath: string | null | undefined): string | null {
  if (!execPath) return null;
  const normalized = execPath.replace(/\\/g, '/');
  const match = normalized.match(/^(.+?\.app)\/Contents\/MacOS\/[^/]+$/);
  if (!match) return null;
  const bundlePath = match[1];
  const baseName = bundlePath.split('/').pop() || '';
  if (baseName.toLowerCase() === 'electron.app') {
    return null;
  }
  return bundlePath;
}
