import { readdir, rm, mkdir, cp } from "node:fs/promises";
import { resolve } from "node:path";
const root=resolve(import.meta.dirname,".."),dist=resolve(root,"dist");
await rm(dist,{recursive:true,force:true});await mkdir(dist,{recursive:true});
for(const name of await readdir(root)){
 if (/\.(html|css|js|xml)$/.test(name)||["_headers","robots.txt"].includes(name))
  await cp(resolve(root,name),resolve(dist,name));
}
for(const name of ["img","fonts","admin"]) await cp(resolve(root,name),resolve(dist,name),{recursive:true});
console.log("Sublivo: archivos públicos preparados en dist/.");
