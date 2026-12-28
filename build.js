import { mkdirSync, copyFileSync } from "node:fs";

// Only the browser assets belong in Vercel's static output.
mkdirSync("dist", {recursive:true});
copyFileSync("azure_gpt_tpom_rpm_limit_check.html", "dist/index.html");
for (const file of ["client.js", "limits.js"]) copyFileSync(file, "dist/" + file);
