// Where saves live. localStorage today; the interface is small so a cloud
// store, Steam Cloud or a native file can replace it later. Some embeds (for
// example sandboxed iframes) block localStorage, so fall back to memory.
export interface SaveStorage {
  readonly persistent: boolean;
  read(): string | null;
  write(text: string): void;
  clear(): void;
}

export const SAVE_KEY = 'gods-computer.save';

export function memoryStorage(initial: string | null = null): SaveStorage {
  let value = initial;
  return {
    persistent: false,
    read: () => value,
    write: (text) => {
      value = text;
    },
    clear: () => {
      value = null;
    },
  };
}

export function browserStorage(key = SAVE_KEY): SaveStorage {
  try {
    const ls = window.localStorage;
    const probe = key + '.probe';
    ls.setItem(probe, '1');
    ls.removeItem(probe);
    return {
      persistent: true,
      read: () => ls.getItem(key),
      write: (text) => ls.setItem(key, text),
      clear: () => ls.removeItem(key),
    };
  } catch {
    return memoryStorage();
  }
}
