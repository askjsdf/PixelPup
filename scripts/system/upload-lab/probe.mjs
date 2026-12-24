import assert from "node:assert/strict";
import { randomBytes, createHash } from "node:crypto";
import { createServer } from "node:http";
import { once } from "node:events";
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { crc32, deflateSync } from "node:zlib";
import Uppy from "@uppy/core";
import Tus from "@uppy/tus";
import { Server } from "@tus/server";
import { FileStore } from "@tus/file-store";

const maxSize = 12 * 1024 * 1024;
const chunkSize = 1024 * 1024;
const sha = bytes => createHash("sha256").update(bytes).digest("hex");
function pngChunk(kind, bytes) {
  const chunk = Buffer.alloc(bytes.length + 12);
  chunk.writeUInt32BE(bytes.length);
  chunk.write(kind,4);
  bytes.copy(chunk,8);
  chunk.writeUInt32BE(crc32(chunk.subarray(4,-4)),bytes.length+8);
  return chunk;
}
function fixture() {
  const start = Buffer.from([137,80,78,71,13,10,26,10]);
  const header = pngChunk("IHDR", Buffer.from([0,0,0,1,0,0,0,1,8,2,0,0,0]));
  const frame = pngChunk("IDAT",deflateSync(Buffer.from([0,255,127,63])));
  const end = pngChunk("IEND",Buffer.alloc(0));
  const padding = pngChunk("ppUp", Buffer.alloc(maxSize-start.length-header.length-frame.length-end.length-12,65));
  const data = Buffer.concat([start,header,frame,padding,end]);
  // tus-js-client's Node transport consumes a Buffer. Uppy reads data.size.
  Object.defineProperty(data,"size",{value:data.length});
  return data;
}

const owner = randomBytes(24).toString("hex");
const other = randomBytes(24).toString("hex");
const headers = { "Tus-Resumable": "1.0.0", "X-Lab-Session": owner };
const directory = mkdtempSync(join(process.cwd(),"blobs-"));
const events = [];
const finished = [];
let interrupted = false;
const tus = new Server({
  path:"/files", maxSize, relativeLocation:true,
  datastore: new FileStore({directory}),
  onUploadFinish: async (_req, upload) => { finished.push(upload.id); },
});
const listener = createServer((req, res) => {
  // Synthetic per-owner boundary only. Never expose these files to GET.
  if (req.headers["x-lab-session"] !== owner || !["POST","HEAD","PATCH"].includes(req.method)) {
    res.writeHead(403).end();
    return;
  }
  const offset = Number(req.headers["upload-offset"]);
  events.push({method:req.method, url:req.url, offset, meta:req.headers["upload-metadata"]});
  if (!interrupted && req.method === "PATCH" && offset === 3*chunkSize) {
    interrupted = true;
    req.socket.destroy();
    return;
  }
  return tus.handle(req,res);
});
listener.listen(0,"127.0.0.1");
await once(listener,"listening");
const origin = "http://127.0.0.1:" + listener.address().port;
const endpoint = origin + "/files";
const uppy = new Uppy({restrictions:{maxFileSize:maxSize,allowedFileTypes:["image/png"]}});
try {
  const bytes = fixture();
  assert.equal(bytes.length,maxSize);
  uppy.use(Tus,{
    endpoint, headers:{"X-Lab-Session":owner}, chunkSize, retryDelays:[50,100], allowedMetaFields:[],
    removeFingerprintOnSuccess:true,
    onBeforeRequest(req) { assert.equal(new URL(req.getURL()).origin,origin); },
  });
  uppy.addFile({name:"fictional.png",type:"image/png",data:bytes});
  const result = await uppy.upload();
  assert.equal(result.failed.length,0,result.failed[0]?.error);
  assert.equal(result.successful.length,1);
  assert.equal(finished.length,1);
  assert.ok(interrupted);
  const methods = events.map(e=>e.method);
  assert.equal(methods.filter(m=>m==="POST").length,1);
  assert.ok(events.every(e=>!e.meta));
  const head = methods.indexOf("HEAD");
  assert.ok(head>0);
  assert.equal(events[head+1].method,"PATCH");
  assert.equal(events[head+1].offset,3*chunkSize);
  const path = "/files/" + finished[0];
  assert.ok(events.slice(1).every(e=>e.url===path));
  assert.equal(sha(readFileSync(join(directory,finished[0]))),sha(bytes));
  console.log("PASS · Uppy",Uppy.VERSION,"Tus",Tus.VERSION,"POST × 1, interrupted PATCH at 3 MiB, HEAD, resume at 3 MiB, one verified 12 MiB PNG");
  const headRes = await fetch(origin+path,{method:"HEAD",headers});
  assert.equal(headRes.status,200);
  assert.equal(Number(headRes.headers.get("upload-offset")),maxSize);
  const denied = await fetch(origin+path,{method:"HEAD",headers:{...headers,"X-Lab-Session":other}});
  assert.equal(denied.status,403);
  const read = await fetch(origin+path,{headers});
  assert.equal(read.status,403);
  const oversized = await fetch(endpoint,{method:"POST",headers:{...headers,"Upload-Length":String(maxSize+1)}});
  assert.equal(oversized.status,413);
  console.log("PASS · alternate session/GET denied, oversized POST refused");
} finally {
  uppy.destroy();
  listener.close();
  listener.closeAllConnections();
  await once(listener, "close");
  rmSync(directory,{recursive:true,force:true});
}
