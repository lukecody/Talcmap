// Writes pack files into the origin private file system. Runs in a worker because the
// synchronous access handle, the only way to write that every browser with OPFS supports, exists
// only there. One message in, one reply out.

interface WriteMessage {
  id: number;
  op: 'write';
  root: string;
  folder: string;
  name: string;
  data: Blob;
}

interface SyncHandle {
  truncate(size: number): void;
  write(data: Uint8Array, options?: { at: number }): number;
  flush(): void;
  close(): void;
  getSize(): number;
  read(data: Uint8Array, options?: { at: number }): number;
}

interface FileHandle extends FileSystemFileHandle {
  createSyncAccessHandle(): Promise<SyncHandle>;
  move?(name: string): Promise<void>;
}

async function fill(handle: FileHandle, data: Blob): Promise<void> {
  const access = await handle.createSyncAccessHandle();
  try {
    access.truncate(0);
    let at = 0;
    const reader = (data.stream() as ReadableStream<Uint8Array>).getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      let written = 0;
      while (written < value.length) {
        const n = access.write(value.subarray(written), { at: at + written });
        if (n <= 0) throw new Error('The device is out of space.');
        written += n;
      }
      at += value.length;
    }
    access.flush();
  } finally {
    access.close();
  }
}

async function copy(from: FileHandle, to: FileHandle): Promise<void> {
  await fill(to, await from.getFile());
}

async function write(message: WriteMessage): Promise<void> {
  const top = await (
    await navigator.storage.getDirectory()
  ).getDirectoryHandle(message.root, {
    create: true,
  });
  const dir = await top.getDirectoryHandle(message.folder, { create: true });
  // The new contents may be slices of the old file, so the old file stays untouched until the
  // new one is complete.
  const tempName = `${message.name}.new`;
  const temp = (await dir.getFileHandle(tempName, { create: true })) as FileHandle;
  try {
    await fill(temp, message.data);
    try {
      await dir.removeEntry(message.name);
    } catch {
      // There was no earlier file.
    }
    let moved = false;
    if (typeof temp.move === 'function') {
      try {
        await temp.move(message.name);
        moved = true;
      } catch {
        moved = false;
      }
    }
    if (!moved) {
      await copy(temp, (await dir.getFileHandle(message.name, { create: true })) as FileHandle);
      await dir.removeEntry(tempName);
    }
  } catch (error) {
    try {
      await dir.removeEntry(tempName);
    } catch {
      // Nothing to tidy.
    }
    throw error;
  }
}

self.onmessage = (event: MessageEvent<WriteMessage>) => {
  const message = event.data;
  write(message).then(
    () => self.postMessage({ id: message.id }),
    (error: unknown) =>
      self.postMessage({
        id: message.id,
        error: error instanceof Error ? error.message : String(error),
      }),
  );
};
