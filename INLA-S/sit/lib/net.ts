import type { Page, Request } from "@playwright/test";

export type NetEntry = {
  seq: number;
  method: string;
  url: URL;
  body: unknown;
  status?: number;
  endSeq?: number;
  failed?: string;
};

const API_HOST = /\.execute-api\.[a-z0-9-]+\.amazonaws\.com$/;
const S3_HOST = /(^|\.)s3[.-]([a-z0-9-]+\.)?amazonaws\.com$/;

/**
 * Ghi mọi request tới API Gateway và S3 theo thứ tự bắt đầu (`seq`) và kết thúc (`endSeq`).
 * `endSeq` của request A nhỏ hơn `seq` của B nghĩa là B bắt đầu sau khi A đã có phản hồi.
 */
export class NetLog {
  readonly entries: NetEntry[] = [];
  private counter = 0;
  private byRequest = new Map<Request, NetEntry>();

  constructor(page: Page) {
    page.on("request", (req) => {
      const url = new URL(req.url());
      if (!API_HOST.test(url.hostname) && !S3_HOST.test(url.hostname)) return;
      if (req.method() === "OPTIONS") return;
      let body: unknown = undefined;
      try {
        body = req.postDataJSON();
      } catch {
        body = undefined;
      }
      const entry: NetEntry = { seq: ++this.counter, method: req.method(), url, body };
      this.entries.push(entry);
      this.byRequest.set(req, entry);
    });
    page.on("requestfinished", async (req) => {
      const entry = this.byRequest.get(req);
      if (!entry) return;
      entry.endSeq = ++this.counter;
      entry.status = (await req.response())?.status();
    });
    page.on("requestfailed", (req) => {
      const entry = this.byRequest.get(req);
      if (!entry) return;
      entry.endSeq = ++this.counter;
      entry.failed = req.failure()?.errorText ?? "failed";
    });
  }

  /** Mốc hiện tại: dùng `since(mark)` để chỉ xét request phát sinh sau thao tác. */
  mark(): number {
    return this.counter;
  }

  since(mark = 0): NetEntry[] {
    return this.entries.filter((e) => e.seq > mark);
  }

  api(method: string, path: RegExp, mark = 0): NetEntry[] {
    return this.since(mark).filter((e) => API_HOST.test(e.url.hostname) && e.method === method && path.test(e.url.pathname));
  }

  presign(action: "put" | "get" | "delete", mark = 0): NetEntry[] {
    return this.api("POST", /\/storage\/presign$/, mark).filter((e) => (e.body as { action?: string })?.action === action);
  }

  s3(method: "PUT" | "GET" | "DELETE", mark = 0): NetEntry[] {
    return this.since(mark).filter((e) => S3_HOST.test(e.url.hostname) && e.method === method);
  }
}

export const isS3Host = (hostname: string) => S3_HOST.test(hostname);
export const isApiHost = (hostname: string) => API_HOST.test(hostname);

/** Object key của một request S3 (path-style hoặc virtual-hosted). */
export function s3Key(entry: NetEntry): string {
  const path = decodeURIComponent(entry.url.pathname.replace(/^\//, ""));
  return entry.url.hostname.startsWith("s3.") || entry.url.hostname.startsWith("s3-") ? path.split("/").slice(1).join("/") : path;
}
