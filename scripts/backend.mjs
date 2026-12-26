import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const backend = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../backend");
const localPython = path.join(backend, "kyungnam", process.platform === "win32" ? "Scripts/python.exe" : "bin/python");
export function startBackend(args = ["-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", "8000"]) {
  return spawn(process.env.PYTHON || (existsSync(localPython) ? localPython : "python"), args, {
    cwd: backend, stdio: "inherit", windowsHide: true,
  });
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const child = startBackend(process.argv.length > 2 ? process.argv.slice(2) : undefined);
  child.on("error", (error) => { console.error(error.message); process.exitCode = 1; });
  child.on("exit", (code) => { process.exitCode = code ?? 1; });
}
