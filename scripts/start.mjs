import { spawn } from "node:child_process";
import path from "node:path";
import { startBackend, backend } from "./backend.mjs";

const frontend = path.resolve(backend, "../frontend");
const api = startBackend();
const web = spawn(process.execPath, [path.join(frontend, "node_modules/next/dist/bin/next"), "start"], {
  cwd: frontend, stdio: "inherit", windowsHide: true,
});
let stopping = false;
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  api.kill();
  web.kill();
  process.exitCode = code;
}
for (const child of [api, web]) {
  child.on("error", (error) => { console.error(error.message); stop(1); });
  child.on("exit", (code) => stop(code ?? 1));
}
process.on("SIGINT", () => stop());
process.on("SIGTERM", () => stop());
