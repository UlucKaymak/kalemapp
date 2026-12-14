const IMAGE_EXT_RE = /\.(png|jpe?g|webp|gif|svg|avif|bmp|ico)$/i;

function extensionForImageMime(mime: string, fallbackName?: string): string {
  if (fallbackName) {
    const m = fallbackName.match(/\.([a-z0-9]{2,5})$/i);
    if (m) return m[1].toLowerCase();
  }
  const normalized = (mime || '').toLowerCase();
  if (normalized.includes('jpeg') || normalized.includes('jpg')) return 'jpg';
  if (normalized.includes('webp')) return 'webp';
  if (normalized.includes('gif')) return 'gif';
  if (normalized.includes('svg')) return 'svg';
  if (normalized.includes('avif')) return 'avif';
  if (normalized.includes('bmp')) return 'bmp';
  return 'png';
}

export function isImageFile(file: File): boolean {
  return (
    file.type.toLowerCase().startsWith('image/') ||
    IMAGE_EXT_RE.test(file.name || '')
  );
}

/**
 * Extracts pasted files reliably across macOS/Windows Electron & browsers.
 * Chromium/Electron often populates `clipboardData.items` with image blobs
 * while leaving `clipboardData.files` empty (e.g. "Copy Image" or screenshots).
 */
export function extractClipboardFiles(
  clipboardData: DataTransfer | null | undefined,
  opts?: { imagesOnly?: boolean }
): File[] {
  if (!clipboardData) return [];
  const results: File[] = [];
  const seenKeys = new Set<string>();

  const pushUnique = (file: File | null) => {
    if (!file) return;
    if (opts?.imagesOnly && !isImageFile(file)) return;
    const key = `${file.name}|${file.size}|${file.type}|${file.lastModified}`;
    if (seenKeys.has(key)) return;
    seenKeys.add(key);
    results.push(file);
  };

  if (clipboardData.items && clipboardData.items.length > 0) {
    for (let i = 0; i < clipboardData.items.length; i++) {
      const item = clipboardData.items[i];
      if (item.kind === 'file') {
        pushUnique(item.getAsFile());
      }
    }
  }

  if (clipboardData.files && clipboardData.files.length > 0) {
    for (let i = 0; i < clipboardData.files.length; i++) {
      pushUnique(clipboardData.files[i]);
    }
  }

  return results;
}

/**
 * Reads the first image blob from the OS clipboard using the Async Clipboard API.
 * Returns null if the clipboard has no image or permission is unavailable.
 */
export async function readImageFromClipboard(
  prefix = 'pasted'
): Promise<File | null> {
  if (typeof navigator === 'undefined' || !navigator.clipboard?.read) {
    return null;
  }
  try {
    const items = await navigator.clipboard.read();
    for (const item of items) {
      const imageType = item.types.find((t) => t.startsWith('image/'));
      if (!imageType) continue;
      const blob = await item.getType(imageType);
      if (!blob || blob.size === 0) continue;
      const ext = extensionForImageMime(imageType);
      return new File([blob], `${prefix}-${Date.now()}.${ext}`, {
        type: imageType,
      });
    }
  } catch {
    return null;
  }
  return null;
}

export function fileToDataUrl(file: File): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      typeof reader.result === 'string'
        ? resolve(reader.result)
        : reject(new Error('Failed to read file as data URL'));
    reader.onerror = () => reject(reader.error || new Error('File read failed'));
    reader.readAsDataURL(file);
  });
}

export async function uploadImageFileToAsset(
  file: File,
  saveAsset: (payload: {
    fileName: string;
    base64Data: string;
  }) => Promise<{ relativePath: string; fileName: string; url: string }>,
  prefix = 'image'
): Promise<{ relativePath: string; fileName: string; url: string }> {
  const base64Data = await fileToDataUrl(file);
  const ext = extensionForImageMime(file.type, file.name);
  const fileName =
    file.name && file.name.trim() && !/^image\.(png|jpe?g)$/i.test(file.name.trim())
      ? file.name
      : `${prefix}-${Date.now()}.${ext}`;
  return saveAsset({ fileName, base64Data });
}
