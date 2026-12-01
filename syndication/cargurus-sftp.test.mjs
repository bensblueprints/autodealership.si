import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,writeFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createHash,randomBytes} from "node:crypto";
import ssh2 from "ssh2";
import {uploadCarGurus} from "./cargurus-sftp.mjs";

test("scheduled transport on port 2122 verifies the host key and replaces complete files", async () => {
  const folder=await mkdtemp(join(tmpdir(),"cargurus-sftp-"));
  const keys=ssh2.utils.generateKeyPairSync("ed25519");
  const rawKey=ssh2.utils.parseKey(keys.public).getPublicSSH();
  const password=randomBytes(16).toString("hex"), files=new Map(), handles=new Map();
  let rejectRename=false;
  const server=new ssh2.Server({hostKeys:[keys.private]},client=>{
    client.on("error",()=>{}).on("authentication",a=>a.method==="password" && a.password===password ? a.accept() : a.reject(["password"]));
    client.on("ready",()=>client.on("session",accept=>accept().on("sftp",open=>{
      const f=open();
      f.on("OPEN",(id,name)=>{
        const h=randomBytes(8);files.set(name,Buffer.alloc(0));handles.set(h.toString("hex"),name);f.handle(id,h);
      }).on("WRITE",(id,h,offset,buf)=>{
        const file=handles.get(h.toString("hex")); const out=Buffer.alloc(Math.max(files.get(file).length,offset+buf.length));
        files.get(file).copy(out);buf.copy(out,offset);files.set(file,out);f.status(id,0);
      }).on("CLOSE",(id,h)=>{handles.delete(h.toString("hex"));f.status(id,0);})
        .on("RENAME",(id,old,name)=>{
          if(rejectRename){f.status(id,4);return;}files.set(name,files.get(old));files.delete(old);f.status(id,0);
        }).on("REMOVE",(id,name)=>{files.delete(name);f.status(id,0);});
    })));
  });
  try {
    await writeFile(join(folder,"password"),password);
    await new Promise((resolve,reject)=>{server.once("error",reject);server.listen(2122,"127.0.0.1",resolve);});
    const config={host:"127.0.0.1",username:"fixture",passwordFile:join(folder,"password"),hostFingerprint:"SHA256:"+createHash("sha256").update(rawKey).digest("base64").replace(/=+$/,"")};
    for(const contents of ["first complete CSV","updated complete CSV"]) {
      await uploadCarGurus(config,"test.csv",Buffer.from(contents));
      assert.equal(files.get("test.csv").toString(),contents);
    }
    rejectRename=true;
    await assert.rejects(uploadCarGurus(config,"test.csv",Buffer.from("replacement")));
    await assert.rejects(uploadCarGurus({...config,hostFingerprint:"SHA256:"+"X".repeat(43)},"test.csv",Buffer.from("wrong key")));
    assert.deepEqual([...files.keys()],["test.csv"]);assert.equal(files.get("test.csv").toString(),"updated complete CSV");
  } finally {
    if(server.address()) await new Promise(resolve=>server.close(resolve));
    await rm(folder,{recursive:true,force:true});
  }
});
