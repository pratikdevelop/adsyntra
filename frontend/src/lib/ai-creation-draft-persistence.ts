const DATABASE_NAME = "adsyntra-draft-persistence";
const DATABASE_VERSION = 1;
const STORE_NAME = "drafts";
const BLOB_MARKER = "__adsyntraPersistedBlob";
const mediaBlobCache = new Map<string, Blob>();

type PersistedDraftRecord = {
  id: string;
  savedAt: number;
  payload: unknown;
};

function openDraftDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB is not available in this browser."));
      return;
    }
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        database.createObjectStore(STORE_NAME, { keyPath: "id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Unable to open draft storage."));
  });
}

async function encodeDraftValue(value: unknown, depth = 0, keyPath: string[] = []): Promise<unknown> {
  if (depth > 30) return null;
  const lastKey = keyPath[keyPath.length - 1] ?? "";
  const isMediaUrl =
    /^(thumbnailUrl|imageUrl|videoUrl|imageUrls)$/i.test(lastKey) ||
    (lastKey === "url" && (
      keyPath.some((key) => /^(media|motionSourceMedia|motionSceneMedia)$/i.test(key)) ||
      keyPath[0] === "creativeVariations"
    ));
  if (
    typeof value === "string" &&
    (
      value.startsWith("blob:") ||
      (isMediaUrl && (
        value.startsWith("https://") ||
        value.startsWith("http://") ||
        value.startsWith("data:")
      ))
    )
  ) {
    try {
      const cachedBlob = mediaBlobCache.get(value);
      if (cachedBlob) return { [BLOB_MARKER]: true, blob: cachedBlob, type: cachedBlob.type };
      const response = await fetch(value);
      if (!response.ok) return value;
      const blob = await response.blob();
      if (!blob.size) return value;
      mediaBlobCache.set(value, blob);
      return { [BLOB_MARKER]: true, blob, type: blob.type };
    } catch {
      // Keep an original URL when the host disallows browser-side copying.
      return value;
    }
  }
  if (Array.isArray(value)) {
    return Promise.all(value.map((item) => encodeDraftValue(item, depth + 1, keyPath)));
  }
  if (value && typeof value === "object") {
    if (value instanceof Blob) return { [BLOB_MARKER]: true, blob: value, type: value.type };
    const entries = await Promise.all(
      Object.entries(value as Record<string, unknown>).map(async ([key, item]) => [
        key,
        await encodeDraftValue(item, depth + 1, [...keyPath, key]),
      ] as const),
    );
    return Object.fromEntries(entries);
  }
  return value;
}

function decodeDraftValue(value: unknown, depth = 0): unknown {
  if (depth > 30) return null;
  if (Array.isArray(value)) return value.map((item) => decodeDraftValue(item, depth + 1));
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    if (record[BLOB_MARKER] === true && record.blob instanceof Blob) {
      return URL.createObjectURL(record.blob);
    }
    return Object.fromEntries(
      Object.entries(record).map(([key, item]) => [key, decodeDraftValue(item, depth + 1)]),
    );
  }
  return value;
}

export async function saveAiCreationDraft(draftId: string, payload: unknown): Promise<void> {
  const id = draftId.trim();
  if (!id) return;
  const encodedPayload = await encodeDraftValue(payload);
  const database = await openDraftDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, "readwrite");
      transaction.objectStore(STORE_NAME).put({
        id,
        savedAt: Date.now(),
        payload: encodedPayload,
      } satisfies PersistedDraftRecord);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error("Unable to save creative draft."));
      transaction.onabort = () => reject(transaction.error ?? new Error("Creative draft save was aborted."));
    });
  } finally {
    database.close();
  }
}

export async function loadAiCreationDraft<T>(draftId: string): Promise<T | null> {
  const id = draftId.trim();
  if (!id) return null;
  const database = await openDraftDatabase();
  try {
    const record = await new Promise<PersistedDraftRecord | undefined>((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, "readonly");
      const request = transaction.objectStore(STORE_NAME).get(id);
      request.onsuccess = () => resolve(request.result as PersistedDraftRecord | undefined);
      request.onerror = () => reject(request.error ?? new Error("Unable to load creative draft."));
    });
    return record ? decodeDraftValue(record.payload) as T : null;
  } finally {
    database.close();
  }
}

export async function deleteAiCreationDraft(draftId: string): Promise<void> {
  const id = draftId.trim();
  if (!id) return;
  const database = await openDraftDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, "readwrite");
      transaction.objectStore(STORE_NAME).delete(id);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error("Unable to delete creative draft."));
    });
  } finally {
    database.close();
  }
}
