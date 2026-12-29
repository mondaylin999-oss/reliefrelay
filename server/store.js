import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DATA_DIR = path.join(__dirname, "..", "data");
export const SEED_PATH = path.join(DATA_DIR, "seed.json");
export const RUNTIME_PATH = path.join(DATA_DIR, "runtime.json");

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

export function readSeed() {
  return JSON.parse(fs.readFileSync(SEED_PATH, "utf8"));
}

export function loadState() {
  if (!fs.existsSync(RUNTIME_PATH)) {
    const seed = readSeed();
    saveState(seed);
    return seed;
  }
  return JSON.parse(fs.readFileSync(RUNTIME_PATH, "utf8"));
}

export function saveState(state) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = `${RUNTIME_PATH}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2));
  fs.renameSync(tmp, RUNTIME_PATH);
}

export function resetState() {
  const seed = clone(readSeed());
  saveState(seed);
  return seed;
}

export function newId(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}
