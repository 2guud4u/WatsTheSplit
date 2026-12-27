// In-process HTTP client shared by the app-level tests: one cookie jar per
// instance, requests go straight to the app's fetch handler.
type Handler = (req: Request) => Promise<Response>

type Reply = { status: number; data: Record<string, unknown> }

const readReply = async (res: Response): Promise<Reply> => {
  const data: unknown = await res.json().catch(() => ({}))
  return { status: res.status, data: data && typeof data === "object" ? (data as Record<string, unknown>) : {} }
}

export class Dev {
  cookie = ""
  constructor(private app: Handler) {}

  private headers(extra: Record<string, string> = {}) {
    const headers: Record<string, string> = { ...extra }
    if (this.cookie) {
      headers.cookie = this.cookie
    }
    return headers
  }

  async req(method: string, path: string, body?: unknown) {
    const res = await this.app(
      new Request(`http://test${path}`, {
        method,
        headers: this.headers({
          "x-wts": "1",
          ...(body !== undefined && { "content-type": "application/json" }),
        }),
        body: body !== undefined ? JSON.stringify(body) : undefined,
      })
    )
    const sc = res.headers.get("set-cookie")
    if (sc) {
      this.cookie = sc.split(";")[0] ?? ""
    }
    return readReply(res)
  }
  get(p: string) {
    return this.req("GET", p)
  }
  post(p: string, b?: unknown) {
    return this.req("POST", p, b ?? {})
  }
  patch(p: string, b: unknown) {
    return this.req("PATCH", p, b)
  }
  put(p: string, b: unknown) {
    return this.req("PUT", p, b)
  }
  del(p: string, b?: unknown) {
    return this.req("DELETE", p, b ?? {})
  }
  async postRaw(p: string, buf: Uint8Array<ArrayBuffer>, contentType: string) {
    const res = await this.app(
      new Request(`http://test${p}`, {
        method: "POST",
        headers: this.headers({ "x-wts": "1", "content-type": contentType }),
        body: buf,
      })
    )
    return readReply(res)
  }
  raw(p: string) {
    return this.app(new Request(`http://test${p}`, { headers: this.headers() }))
  }
}
