// Test-only loopback endpoint. The HTTP fixture checks a random access-key id,
// not SigV4. It must never be used for customer files or as a storage provider.
import { createServer } from "node:https";
import { certificate } from "./tls.mjs";
import path from "node:path";
import os from "node:os";
import fs from "node:fs/promises";
import { once } from "node:events";
import { randomBytes, randomUUID } from "node:crypto";
import { S3Client } from "@aws-sdk/client-s3";

export async function openStorage({mode="http-fixture",binary=process.env.PP_LAB_RUSTFS}={}) {
  const Bucket = "pp-" + randomBytes(8).toString("hex") + "-sandbox";
  const region = "us-east-1";
  const credentials = { accessKeyId: randomBytes(10).toString("hex"), secretAccessKey: randomBytes(20).toString("hex") };
  if(mode==="rustfs") return (await import("./rustfs.mjs")).openRustFS({binary,Bucket,region,credentials});
  if(mode!=="http-fixture") throw Error("Unknown test storage mode");
  const files = new Map();
  const failures = new Set();
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),"pp-http-"));
  let serve;
  try {
    const {caFile,keyFile,cert,requestHandler}=await certificate(dir);
    serve=createServer({cert,key:await fs.readFile(keyFile)},handle);
    serve.listen(0,"127.0.0.1");
    await once(serve,"listening");
    const endpoint = "https://127.0.0.1:" + serve.address().port;
    const client = new S3Client({endpoint, region, credentials, forcePathStyle:true, maxAttempts:1,requestHandler});
    return {
      mode:"http-fixture",client,Bucket,endpoint,credentials,region,caFile,
      failOnce:kind=>failures.add(kind),
      keys:()=>Array.from(files.keys()),
      async close(){
        client.destroy();
        await cleanup();
        files.clear();
      }
    };
  } catch(e) { await cleanup(); throw e; }

  async function cleanup() {
    serve?.closeAllConnections();
    if (serve?.listening) await new Promise(resolve=>serve.close(resolve));
    await fs.rm(dir,{recursive:true,force:true});
  }

  async function handle(req,res) {
    const fail = (n,code) => {
      res.writeHead(n, { "Content-Type":"application/xml", "x-amz-request-id":randomUUID() });
      res.end("<Error><Code>" + code + "</Code><Message>Local rehearsal</Message></Error>");
    };
    const url = req.url.split("?")[0];
    const prefix = "/" + Bucket + "/";
    const key = url.slice(prefix.length);
    if (!url.startsWith(prefix) || !/^[a-z0-9._-]{1,128}$/i.test(key)) return fail(400,"InvalidRequest");
    if (!req.headers.authorization?.includes("Credential="+credentials.accessKeyId+"/")) return fail(403,"AccessDenied");
    const row = files.get(key);
    if (req.method === "PUT") {
      let size = 0;
      const buffers = [];
      try {
        for await (const bytes of req) {
          size += bytes.length;
          if (size > 180*1024*1024) return fail(413,"EntityTooLarge");
          buffers.push(bytes);
        }
      } catch { return res.destroy(); }
      if (failures.delete("put")) return fail(503,"ServiceUnavailable");
      if (req.headers["if-none-match"] === "*" && files.has(key)) return fail(412,"PreconditionFailed");
      const etag = '"' + randomUUID() + '"';
      const metadata = Object.fromEntries(Object.entries(req.headers).filter(([key])=>key.startsWith("x-amz-meta-")));
      files.set(key, {etag, bytes:Buffer.concat(buffers), metadata, mime:req.headers["content-type"]});
      if (failures.delete("response")) return res.destroy();
      res.writeHead(200, {etag});
      return res.end();
    }
    if (req.method === "DELETE") {
      if (failures.delete("delete")) return fail(503,"ServiceUnavailable");
      if(req.headers["if-match"] && req.headers["if-match"] !== row?.etag) return fail(412,"PreconditionFailed");
      files.delete(key);
      res.writeHead(204);
      return res.end();
    }
    if (!row) return fail(404,"NoSuchKey");
    if (!["GET","HEAD"].includes(req.method)) return fail(405,"MethodNotAllowed");
    res.writeHead(200, {
      "Content-Type":row.mime || "application/octet-stream",
      "Content-Length":row.bytes.length, etag:row.etag, ...row.metadata
    });
    res.end(req.method==="GET"? row.bytes:undefined);
  }
}
