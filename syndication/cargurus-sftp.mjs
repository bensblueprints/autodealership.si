import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { promisify } from "node:util";
import ssh2 from "ssh2";

export function validateCarGurusRoutes(config) {
  if (config?.providerApproved !== true || !config.host || !config.username ||
      !/^SHA256:[A-Za-z0-9+/]{43}$/.test(config.hostFingerprint || "") ||
      !(config.privateKeyFile || config.passwordFile)) throw Error("Provider approval or SFTP settings missing.");
  if (!Array.isArray(config.dealers)) throw Error("Missing approved dealer routes.");
  const files = new Set(), sites = new Set(), ids = new Set();
  for (const route of config.dealers) {
    if (!/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/.test(route.siteId) ||
        !/^[a-z0-9][a-z0-9_-]{0,63}$/i.test(route.dealerId) ||
        typeof route.file !== "string" || !/^\/?(?:[a-z0-9_-][a-z0-9_.-]*\/)*[a-z0-9_-][a-z0-9_.-]*\.csv(?:\.gz)?$/i.test(route.file) ||
        sites.has(route.siteId) || ids.has(route.dealerId.toLowerCase()) || files.has(route.file.replace(/^\//,"").toLowerCase()))
      throw Error("Invalid or duplicate CarGurus dealer mapping.");
    sites.add(route.siteId); ids.add(route.dealerId.toLowerCase()); files.add(route.file.replace(/^\//,"").toLowerCase());
  }
}

export async function uploadCarGurus(config, file, contents) {
  const conn = new ssh2.Client();
  const options = {host:config.host,port:2122,username:config.username,readyTimeout:15000,
    hostVerifier:key => "SHA256:" + createHash("sha256").update(key).digest("base64").replace(/=+$/,"") === config.hostFingerprint};
  if (config.privateKeyFile) options.privateKey = await readFile(config.privateKeyFile);
  else options.password = (await readFile(config.passwordFile,"utf8")).replace(/\r?\n$/,"");
  return new Promise((resolve,reject) => {
    let complete = false;
    const finish = error => {
      if (complete) return;
      complete = true;
      clearTimeout(timeout);
      conn.destroy();
      if (error) reject(error); else resolve();
    };
    const timeout = setTimeout(() => finish(Error("SFTP transfer timed out")),90000);
    conn.on("error",finish).on("close",() => finish(Error("SFTP connection closed")));
    conn.once("ready", async () => {
      let sftp;
      const temp = file + "." + randomUUID() + ".part";
      try {
        sftp = await promisify(conn.sftp.bind(conn))();
        await promisify(sftp.writeFile.bind(sftp))(temp,contents,{flag:"wx"});
        try {
          await promisify(sftp.ext_openssh_rename.bind(sftp))(temp,file);
        } catch (error) {
          if (error.code !== 8 && error.message !== "Server does not support this extended request") throw error;
          // Some servers support replacement directly; never unlink the prior feed.
          await promisify(sftp.rename.bind(sftp))(temp,file);
        }
        finish();
      } catch (error) {
        if (sftp && !complete) await promisify(sftp.unlink.bind(sftp))(temp).catch(()=>{});
        finish(error);
      }
    });
    try { conn.connect(options); } catch (error) { finish(error); }
  });
}
