// Keeps track of avatar photos still on their way, so a receipt isn't snapshotted with a blank
// circle where someone's picture hasn't arrived yet.

const loading = new Set<symbol>();

/** Marks one photo as loading; call the returned function once it has arrived, failed or gone away. */
export function trackPhoto() {
  const id = Symbol();
  loading.add(id);
  return () => { loading.delete(id); };
}

/** Resolves once no photo is loading, or after `timeoutMs` so one stuck photo can't block sharing. */
export async function waitForPhotos(timeoutMs = 5000) {
  const deadline = Date.now() + timeoutMs;
  while (loading.size > 0 && Date.now() < deadline) await new Promise((r) => setTimeout(r, 100));
  // A moment for the last one to be drawn.
  await new Promise((r) => setTimeout(r, 100));
}
