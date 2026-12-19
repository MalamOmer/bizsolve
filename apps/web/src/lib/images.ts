/** Shrinking pictures on the phone before they are saved, so they sync quickly on slow networks. */

/**
 * Returns the picture as a data URL no longer than maxChars, trying each size in turn (longest side, in pixels).
 * PNG keeps logos sharp; photos go straight to JPEG, which is far smaller.
 */
export async function shrinkImage(file: File, opts: { sizes: number[]; maxChars: number; photo?: boolean }): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error('That file is not a picture.'));
      i.src = url;
    });
    for (const size of opts.sizes) {
      const scale = Math.min(1, size / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext('2d')!;
      if (opts.photo) {
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const tries = opts.photo
        ? [canvas.toDataURL('image/jpeg', 0.7), canvas.toDataURL('image/jpeg', 0.5)]
        : [canvas.toDataURL('image/png'), canvas.toDataURL('image/jpeg', 0.8)];
      for (const out of tries) if (out.length <= opts.maxChars) return out;
    }
    throw new Error('The picture is too big. Pick a smaller one.');
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** The most a receipt photo may be, in characters of its data URL. The server allows a little more. */
export const MAX_RECEIPT_PHOTO = 150_000;

/** The most a product photo may be. Kept small because every product syncs to every phone. */
export const MAX_ITEM_PHOTO = 45_000;
