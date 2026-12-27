// Read a request body with an early abort once the limit is exceeded.
// Declared content-length is client-controlled and untrusted — it only
// short-circuits the obviously-oversized case; the cap is enforced on the
// actual bytes as they arrive, so a lying or absent length cannot force
// unbounded buffering.
export async function readBodyWithLimit(req: Request, maxBytes: number): Promise<Uint8Array | null> {
  const declared = Number(req.headers.get("content-length") ?? "0")
  if (declared > maxBytes) {
    return null
  }
  if (!req.body) {
    return new Uint8Array()
  }
  const reader = req.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) {
        break
      }
      total += value.byteLength
      if (total > maxBytes) {
        await reader.cancel().catch(() => {})
        return null
      }
      chunks.push(value)
    }
  } finally {
    reader.releaseLock()
  }
  const buf = new Uint8Array(total)
  let off = 0
  for (const c of chunks) {
    buf.set(c, off)
    off += c.byteLength
  }
  return buf
}
