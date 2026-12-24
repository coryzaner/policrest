import { FRAMEWORKS } from "./data.js";
import { CATALOG } from "./catalog.js";

const KEY = "policrest-framework-packs";

export function importedPacks() {
  try { return JSON.parse(localStorage.getItem(KEY) || "[]"); } catch { return []; }
}

export function applyImportedPacks() {
  for (const pack of importedPacks()) {
    if (!pack?.id || FRAMEWORKS.some((f) => f.id === pack.id)) continue;
    FRAMEWORKS.push({ id: pack.id, name: pack.name, full: pack.full || pack.name });
    for (const req of pack.requirements ?? []) CATALOG.push({ framework: pack.id, id: req.id, title: req.title });
  }
}

export function importPack(pack) {
  if (!pack?.id || !pack?.name || !Array.isArray(pack.requirements)) throw new Error("Pack needs id, name, and requirements.");
  const packs = importedPacks().filter((item) => item.id !== pack.id);
  packs.push(pack);
  localStorage.setItem(KEY, JSON.stringify(packs));
  applyImportedPacks();
}
