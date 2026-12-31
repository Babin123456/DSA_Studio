export const CUSTOM_BACKGROUND_ACCEPT = "image/png,image/jpeg,image/webp";
export const ALLOWED_BACKGROUND_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);
export const MAX_BACKGROUND_BYTES = 10 * 1024 * 1024;
export const MAX_BACKGROUND_DIMENSION = 1920;
export const CUSTOM_BACKGROUND_SYNC_KEY = "dsa-studio-custom-background-updated";

const DB_NAME = "dsa-studio-custom-background";
const STORE_NAME = "backgrounds";
const ACTIVE_KEY = "active";

export interface StoredCustomBackground {
  blob: Blob;
  name: string;
  width: number;
  height: number;
  updatedAt: number;
}

export interface ProcessedCustomBackground {
  blob: Blob;
  previewUrl: string;
  name: string;
  width: number;
  height: number;
}

export function validateBackgroundFile(file: File): void {
  if (file.size === 0) {
    throw new Error("This image file is empty. Choose a valid PNG, JPEG, or WebP image.");
  }
  if (!ALLOWED_BACKGROUND_TYPES.has(file.type)) {
    throw new Error("Unsupported file format. Choose a PNG, JPEG, or WebP image.");
  }
  if (file.size > MAX_BACKGROUND_BYTES) {
    throw new Error("This image is too large. Choose an image under 10 MB.");
  }
}

export function computeTargetDimensions(
  width: number,
  height: number,
  maxDimension = MAX_BACKGROUND_DIMENSION,
): { width: number; height: number } {
  if (width <= 0 || height <= 0) return { width: 0, height: 0 };
  if (width <= maxDimension && height <= maxDimension) return { width, height };
  const scale = maxDimension / Math.max(width, height);
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

function loadImageElement(file: File): Promise<{
  width: number;
  height: number;
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void;
  release: () => void;
}> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    let released = false;
    const release = () => {
      if (!released) {
        released = true;
        URL.revokeObjectURL(objectUrl);
      }
    };
    const img = new Image();
    img.onload = () => {
      const width = img.naturalWidth;
      const height = img.naturalHeight;
      resolve({
        width,
        height,
        draw: (ctx, w, h) => {
          ctx.drawImage(img, 0, 0, w, h);
          release();
        },
        release,
      });
    };
    img.onerror = () => {
      release();
      reject(new Error("Could not read this image. Try another PNG, JPEG, or WebP file."));
    };
    img.src = objectUrl;
  });
}

async function convertOffscreenCanvas(
  canvas: OffscreenCanvas,
  fallbackType: string,
): Promise<Blob> {
  try {
    return await canvas.convertToBlob({ type: "image/webp", quality: 0.85 });
  } catch {
    try {
      return await canvas.convertToBlob({ type: fallbackType, quality: 0.85 });
    } catch {
      throw new Error("Could not process this image. Try a smaller file.");
    }
  }
}

async function resizeImage(file: File): Promise<{ blob: Blob; width: number; height: number }> {
  if (typeof createImageBitmap === "function") {
    let bitmap: ImageBitmap;
    try {
      bitmap = await createImageBitmap(file);
    } catch {
      throw new Error("Could not read this image. Try another PNG, JPEG, or WebP file.");
    }
    try {
      if (bitmap.width <= 0 || bitmap.height <= 0) {
        throw new Error("Could not read this image. Try another PNG, JPEG, or WebP file.");
      }
      const target = computeTargetDimensions(bitmap.width, bitmap.height);
      if (target.width === bitmap.width && target.height === bitmap.height) {
        return { blob: file, width: target.width, height: target.height };
      }

      if (typeof OffscreenCanvas === "function") {
        const canvas = new OffscreenCanvas(target.width, target.height);
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("Could not process this image. Try a smaller file.");
        ctx.drawImage(bitmap, 0, 0, target.width, target.height);
        const blob = await convertOffscreenCanvas(canvas, file.type);
        return { blob, width: target.width, height: target.height };
      }

      const canvas = document.createElement("canvas");
      canvas.width = target.width;
      canvas.height = target.height;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Could not process this image. Try a smaller file.");
      ctx.drawImage(bitmap, 0, 0, target.width, target.height);
      const blob = await canvasToBlob(canvas, file.type);
      return { blob, width: target.width, height: target.height };
    } finally {
      bitmap.close();
    }
  }

  const decoded = await loadImageElement(file);
  try {
    if (decoded.width <= 0 || decoded.height <= 0) {
      throw new Error("Could not read this image. Try another PNG, JPEG, or WebP file.");
    }
    const target = computeTargetDimensions(decoded.width, decoded.height);
    if (target.width === decoded.width && target.height === decoded.height) {
      return { blob: file, width: target.width, height: target.height };
    }

    const canvas = document.createElement("canvas");
    canvas.width = target.width;
    canvas.height = target.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Could not process this image. Try a smaller file.");
    decoded.draw(ctx, target.width, target.height);
    const blob = await canvasToBlob(canvas, file.type);
    return { blob, width: target.width, height: target.height };
  } finally {
    decoded.release();
  }
}

function canvasToBlob(canvas: HTMLCanvasElement, fallbackType: string): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (webpBlob) => {
        if (webpBlob) {
          resolve(webpBlob);
          return;
        }
        canvas.toBlob(
          (fallbackBlob) => {
            if (fallbackBlob) resolve(fallbackBlob);
            else reject(new Error("Could not process this image. Try a smaller file."));
          },
          fallbackType,
          0.85,
        );
      },
      "image/webp",
      0.85,
    );
  });
}

export async function prepareCustomBackground(file: File): Promise<ProcessedCustomBackground> {
  validateBackgroundFile(file);
  // Yield one tick so UI state (e.g. processing indicator) renders before image decoding.
  await new Promise((resolve) => setTimeout(resolve, 0));
  const { blob, width, height } = await resizeImage(file);
  const previewUrl = URL.createObjectURL(blob);
  return { blob, previewUrl, name: file.name, width, height };
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB is unavailable."));
      return;
    }
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Failed to open storage."));
  });
}

function notifyBackgroundSync() {
  try {
    localStorage.setItem(CUSTOM_BACKGROUND_SYNC_KEY, String(Date.now()));
  } catch {
    // Ignore storage notification failures
  }
}

export async function loadCustomBackground(): Promise<StoredCustomBackground | null> {
  if (typeof indexedDB === "undefined") return null;
  const db = await openDatabase();
  try {
    return await new Promise<StoredCustomBackground | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).get(ACTIVE_KEY);
      req.onsuccess = () => {
        const result = req.result as StoredCustomBackground | undefined;
        if (result && result.blob instanceof Blob) resolve(result);
        else resolve(null);
      };
      req.onerror = () => reject(req.error ?? new Error("Failed to read background."));
      tx.onerror = () => reject(tx.error ?? new Error("Failed to read background."));
      tx.onabort = () => reject(tx.error ?? new Error("Failed to read background."));
    });
  } finally {
    db.close();
  }
}

export async function saveCustomBackground(record: StoredCustomBackground): Promise<void> {
  let db: IDBDatabase | null = null;
  try {
    db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db!.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(record, ACTIVE_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () =>
        reject(
          new Error(
            "Could not save this image on this device. Free up browser storage and try again.",
          ),
        );
      tx.onabort = () =>
        reject(
          new Error(
            "Could not save this image on this device. Free up browser storage and try again.",
          ),
        );
    });
    notifyBackgroundSync();
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("Could not save")) throw error;
    throw new Error(
      "Could not save this image on this device. Free up browser storage and try again.",
    );
  } finally {
    db?.close();
  }
}

export async function deleteCustomBackground(): Promise<void> {
  let db: IDBDatabase | null = null;
  try {
    db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db!.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(ACTIVE_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(new Error("Could not remove the saved background. Try again."));
      tx.onabort = () => reject(new Error("Could not remove the saved background. Try again."));
    });
    notifyBackgroundSync();
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("Could not remove")) throw error;
    throw new Error("Could not remove the saved background. Try again.");
  } finally {
    db?.close();
  }
}
