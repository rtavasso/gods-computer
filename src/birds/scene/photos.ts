// Your photos: drawn by the renderer at the moment of the shot, kept in
// memory for this session and in IndexedDB between sessions (JPEG blobs, by
// photo id). Avian and the journal read them through one ImageSource that
// also draws everyone else's posts and the species pictures.
import type { ImageSource } from '../avian/model.ts';

const DB = 'gods-computer.birds.photos';
const STORE = 'photos';

function openDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') return resolve(null);
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export class PhotoStore {
  private mem = new Map<string, CanvasImageSource>();
  private loading = new Set<string>();
  private missing = new Set<string>();
  private db: Promise<IDBDatabase | null>;
  /** Called for a photo with no stored image (taken while away, or lost): the scene can draw it again. */
  onMissing: ((id: string) => void) | null = null;

  constructor(persist = true) {
    this.db = persist ? openDb() : Promise.resolve(null);
  }

  /** Keep a freshly drawn photo. */
  put(id: string, canvas: HTMLCanvasElement): void {
    this.mem.set(id, canvas);
    this.missing.delete(id);
    void this.db.then((db) => {
      if (!db) return;
      canvas.toBlob(
        (blob) => {
          if (!blob) return;
          try {
            db.transaction(STORE, 'readwrite').objectStore(STORE).put(blob, id);
          } catch {
            // storage full: the session copy still shows
          }
        },
        'image/jpeg',
        0.86,
      );
    });
  }

  has(id: string): boolean {
    return this.mem.has(id);
  }

  /** The image now, or null while it loads (asks IndexedDB the first time). */
  get(id: string): CanvasImageSource | null {
    const m = this.mem.get(id);
    if (m) return m;
    if (this.loading.has(id) || this.missing.has(id)) return null;
    this.loading.add(id);
    void this.db.then((db) => {
      if (!db) {
        this.loading.delete(id);
        this.missing.add(id);
        this.onMissing?.(id);
        return;
      }
      try {
        const req = db.transaction(STORE, 'readonly').objectStore(STORE).get(id);
        req.onsuccess = () => {
          const blob = req.result as Blob | undefined;
          if (!blob) {
            this.loading.delete(id);
            this.missing.add(id);
            this.onMissing?.(id);
            return;
          }
          void createImageBitmap(blob).then(
            (bmp) => {
              this.mem.set(id, bmp);
              this.loading.delete(id);
            },
            () => {
              this.loading.delete(id);
              this.missing.add(id);
              this.onMissing?.(id);
            },
          );
        };
        req.onerror = () => {
          this.loading.delete(id);
          this.missing.add(id);
          this.onMissing?.(id);
        };
      } catch {
        this.loading.delete(id);
        this.missing.add(id);
        this.onMissing?.(id);
      }
    });
    return null;
  }

  /** Forget photos the roll dropped. */
  drop(ids: readonly string[]): void {
    if (!ids.length) return;
    for (const id of ids) {
      this.mem.delete(id);
      this.missing.delete(id);
    }
    void this.db.then((db) => {
      if (!db) return;
      try {
        const st = db.transaction(STORE, 'readwrite').objectStore(STORE);
        for (const id of ids) st.delete(id);
      } catch {
        // ignore
      }
    });
  }

  /** Forget everything (a new game). */
  clear(): void {
    this.mem.clear();
    this.missing.clear();
    void this.db.then((db) => {
      if (!db) return;
      try {
        db.transaction(STORE, 'readwrite').objectStore(STORE).clear();
      } catch {
        // ignore
      }
    });
  }
}

/** Real photos first; a stand-in drawing (`fallback`) only while a lost photo is being drawn again. */
export function compositeImages(store: PhotoStore, fallback: ImageSource): ImageSource {
  return {
    photo(id) {
      return store.get(id);
    },
    generated(seed, speciesId) {
      return fallback.generated(seed, speciesId);
    },
    species(speciesId) {
      return fallback.species(speciesId);
    },
  };
}
