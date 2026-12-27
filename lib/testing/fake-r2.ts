import { createHash, createHmac } from "node:crypto";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import type { R2Config } from "@/lib/storage-config";

// A stand-in for R2 that checks request signatures (AWS Signature Version 4) on its
// own, without the library the app signs with. For tests only.

const sha256 = (data: string | Buffer) => createHash("sha256").update(data).digest("hex");
const hmac = (key: string | Buffer, data: string) => createHmac("sha256", key).update(data).digest();
const encode = (value: string) => encodeURIComponent(value).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

export async function startFakeR2(port = 0) {
  const keys = { accessKeyId: "test-key", secretAccessKey: "test-secret" };
  const files = new Map<string, Buffer>();
  const requests: string[] = [];

  function problem(method: string, url: URL, headers: Record<string, string>, body: Buffer): string | null {
    const query = url.searchParams;
    const linked = query.has("X-Amz-Signature");
    const auth = /Credential=([^,]+), ?SignedHeaders=([^,]+), ?Signature=(\w+)/.exec(headers.authorization ?? "");
    const [credential, signedHeaders, signature] = linked
      ? [query.get("X-Amz-Credential") ?? "", query.get("X-Amz-SignedHeaders") ?? "", query.get("X-Amz-Signature")]
      : auth?.slice(1) ?? [];
    if (!credential || !signedHeaders) return "AccessDenied";
    const [id, day, region, service] = credential.split("/");
    const time = (linked ? query.get("X-Amz-Date") : headers["x-amz-date"]) ?? "";
    const payload = linked ? "UNSIGNED-PAYLOAD" : headers["x-amz-content-sha256"];
    const canonical = [
      method,
      url.pathname,
      [...query].filter(([name]) => name !== "X-Amz-Signature").map(([a, b]) => `${encode(a)}=${encode(b)}`).sort().join("&"),
      ...signedHeaders.split(";").map((name) => `${name}:${headers[name] ?? ""}`),
      "",
      signedHeaders,
      payload,
    ].join("\n");
    const scope = `${day}/${region}/${service}/aws4_request`;
    const key = ["aws4_request"].reduce(hmac, hmac(hmac(hmac(`AWS4${keys.secretAccessKey}`, day), region), service));
    const expected = hmac(key, ["AWS4-HMAC-SHA256", time, scope, sha256(canonical)].join("\n")).toString("hex");
    if (id !== keys.accessKeyId || signature !== expected) return "SignatureDoesNotMatch";
    if (linked) {
      const start = Date.parse(time.replace(/(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z/, "$1-$2-$3T$4:$5:$6Z"));
      if (Date.now() > start + Number(query.get("X-Amz-Expires")) * 1000) return "ExpiredRequest";
    } else if (payload !== "UNSIGNED-PAYLOAD" && payload !== sha256(body)) return "XAmzContentSHA256Mismatch";
    return null;
  }

  const server = createServer(async (request, response) => {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(chunk as Buffer);
    const body = Buffer.concat(chunks);
    const url = new URL(request.url ?? "/", "http://localhost");
    const method = request.method ?? "GET";
    const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "PUT", "Access-Control-Allow-Headers": "content-type" };
    const send = (status: number, headers = {}, content?: Buffer | string) => response.writeHead(status, { ...cors, ...headers }).end(content);
    if (method === "OPTIONS") return send(204);

    requests.push(`${method} ${url.pathname}`);
    const error = problem(method, url, request.headers as Record<string, string>, body);
    if (error) return send(403, {}, `<Error><Code>${error}</Code></Error>`);
    const key = url.pathname.replace(/^\/test-bucket\//, "");
    const stored = files.get(key);
    if (method === "PUT") {
      if (request.headers["content-length"] === undefined) return send(411, {}, "<Error><Code>MissingContentLength</Code></Error>");
      files.set(key, body);
      return send(200, { ETag: `"${createHash("md5").update(body).digest("hex")}"` });
    }
    if (method === "DELETE") {
      files.delete(key);
      return send(204);
    }
    if (!stored) return send(404, {}, "<Error><Code>NoSuchKey</Code></Error>");
    const type = url.searchParams.get("response-content-type") ?? "application/octet-stream";
    const disposition = url.searchParams.get("response-content-disposition");
    return send(200, { "Content-Type": type, "Content-Length": stored.byteLength, ...(disposition && { "Content-Disposition": disposition }) }, method === "HEAD" ? undefined : stored);
  });
  await new Promise<void>((resolve) => server.listen(port, "127.0.0.1", resolve));
  const config: R2Config = { endpoint: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, bucket: "test-bucket", ...keys };
  return { config, files, requests, close: () => new Promise((resolve) => { server.closeAllConnections(); server.close(resolve); }) };
}
