import { FRAMEWORKS } from "./data.js";
import { state, save, user } from "./store.js";
import { CATALOG } from "./catalog.js";
import { api } from "./ai.js";

// Where policy documents live. "local" keeps them in this browser; SharePoint stores
// Markdown files in a document library via the Worker's Graph proxy.
export const PROVIDERS = [
  { id: "local", name: "This browser", desc: "Policies stay in this browser's storage. Nothing leaves your device.", icon: "dashboard" },
  { id: "sharepoint", name: "SharePoint", desc: "Save policies as documents in a SharePoint library, and map existing Word or Markdown policies from it.", icon: "building" },
  { id: "onedrive", name: "OneDrive", desc: "Personal OneDrive folder.", soon: true, icon: "file" },
  { id: "gdrive", name: "Google Drive", desc: "Shared drive folder.", soon: true, icon: "file" },
  { id: "r2", name: "Cloudflare R2", desc: "Private object storage bucket.", soon: true, icon: "layers" },
];

export const settings = () => (state.settings ??= { policyStorage: "local", sharepoint: { siteUrl: "", library: "Documents", folder: "Policies", driveId: "", siteName: "", siteWebUrl: "" } });
export const spReady = () => settings().policyStorage === "sharepoint" && Boolean(settings().sharepoint.driveId);
export const storageLabel = () => {
  const s = settings();
  return s.policyStorage === "sharepoint" && s.sharepoint.driveId ? `SharePoint · ${s.sharepoint.siteName} / ${s.sharepoint.library}/${s.sharepoint.folder}` : "This browser";
};

async function call(path, body) {
  const res = await fetch(`/api/storage/sharepoint/${path}`, body === undefined ? {} : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  if (!res.ok) { const d = await res.json().catch(() => ({})); throw new Error(d.error || `SharePoint request failed (${res.status})`); }
  return res;
}
export const spStatus = async () => { try { return await (await call("status")).json(); } catch { return { signedIn: false, connected: false, unavailable: true }; } };
export const spDisconnect = () => call("disconnect", {});
export async function spResolve(siteUrl, library) {
  const r = await (await call("resolve", { siteUrl, library })).json();
  Object.assign(settings().sharepoint, { siteUrl, siteName: r.siteName, siteWebUrl: r.siteWebUrl, siteId: r.siteId, listId: r.listId, driveId: r.driveId, library: r.library, columnsReady: false });
  save();
  return r;
}
export async function spList() {
  const s = settings().sharepoint;
  return (await (await call("list", { driveId: s.driveId, folder: s.folder })).json()).files;
}
export async function spRead(itemId) {
  const res = await call("read", { driveId: settings().sharepoint.driveId, itemId });
  const name = decodeURIComponent(res.headers.get("x-filename") ?? "document");
  return { name, text: await extractText(name, new Uint8Array(await res.arrayBuffer())) };
}

export async function spSetupColumns() {
  const s = settings().sharepoint;
  const r = await (await call("setup-columns", { siteId: s.siteId, listId: s.listId })).json();
  s.columnsReady = true; save();
  return r;
}

/** Plain text of a policy, used for AI mapping and metadata. */
export const policyText = (p) => p.text || (p.content
  ? [p.content.purpose, p.content.scope, ...p.content.policy_statements.map((x) => `${x.heading}: ${x.statement}`), ...p.content.roles.map((r) => `${r.role}: ${r.responsibility}`), p.content.exceptions, p.content.review_cadence].join("\n")
  : p.summary ?? "");

const fwName = (id) => FRAMEWORKS.find((f) => f.id === id)?.name ?? id;
const reqLabel = (m) => `${fwName(m.framework)} ${m.requirement_id}${(t => (t ? ` (${t})` : ""))(CATALOG.find((r) => r.framework === m.framework && r.id === m.requirement_id)?.title)}`;
const basis = (p) => `${p.title}|${policyText(p).length}|${(p.mappings ?? []).length}`;

/** AI-written search metadata (summary, keywords, audience, questions) for Copilot and SharePoint search. */
export async function generateMeta(p) {
  const { mode, result } = await api("/api/ai/policy-metadata", {
    title: p.title, text: policyText(p).slice(0, 12000) || p.title,
    frameworks: [...new Set((p.mappings ?? []).map((m) => fwName(m.framework)))],
  });
  p.meta = { ...result, mode, at: Date.now(), basis: basis(p) };
  save();
  return p.meta;
}
export const metaStale = (p) => !p.meta || p.meta.basis !== basis(p);

function fieldsFor(p) {
  const m = p.meta;
  return {
    Title: p.title,
    GrcPolicyId: p.id,
    GrcStatus: p.status,
    GrcOwner: user(p.owner).name,
    GrcNextReview: p.next ? `${p.next}T00:00:00Z` : null,
    GrcAudience: m?.audience ?? null,
    GrcFrameworks: [...new Set((p.mappings ?? []).map((x) => fwName(x.framework)))].join("; ") || null,
    GrcRequirements: (p.mappings ?? []).map((x) => `${reqLabel(x)} [${x.coverage}]`).join("\n").slice(0, 8000) || null,
    GrcSummary: m?.summary ?? null,
    GrcKeywords: m?.keywords.join("; ") ?? null,
    GrcQuestions: m?.questions_answered.join("\n") ?? null,
  };
}

const fileName = (p) => `${p.id} ${p.title}`.replace(/[\\/:*?"<>|#%]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 140) + ".md";

/** Saves one policy to SharePoint with Copilot/search metadata, and records where it went. */
export async function spSave(p) {
  const s = settings().sharepoint;
  if (metaStale(p)) await generateMeta(p).catch(() => null); // metadata is best-effort; the document still saves
  const doc = await (await call("save", { driveId: s.driveId, folder: s.folder, filename: fileName(p), content: policyMarkdown(p), fields: fieldsFor(p) })).json();
  p.doc = { provider: "sharepoint", id: doc.id, webUrl: doc.webUrl, synced: Date.now(), metadata: doc.metadata };
  save();
  return p.doc;
}

/** Markdown rendering of a policy, with metadata and framework mappings, used for storage and download. */
export function policyMarkdown(p) {
  const d = p.content, m = p.meta;
  const q = (v) => `"${String(v).replace(/"/g, "'")}"`;
  const lines = [
    "---", `id: ${p.id}`, `title: ${q(p.title)}`, `owner: ${user(p.owner).name}`, `status: ${p.status}`,
    `last_review: ${p.lastReview || ""}`, `next_review: ${p.next || ""}`,
    ...(m ? [`applies_to: ${q(m.audience)}`, `summary: ${q(m.summary)}`, `keywords: [${m.keywords.map(q).join(", ")}]`, `topics: [${m.topics.map(q).join(", ")}]`] : []),
    `frameworks: [${[...new Set((p.mappings ?? []).map((x) => q(fwName(x.framework))))].join(", ")}]`,
    "---", "", `# ${p.title}`, "",
  ];
  if (m) {
    // A plain-language preamble helps Copilot ground answers in the right document.
    lines.push(`> **Summary:** ${m.summary}`, ">", `> **Applies to:** ${m.audience} · **Owner:** ${user(p.owner).name} · **Status:** ${p.status}`, "");
  }
  if (d) {
    lines.push("## 1. Purpose", d.purpose, "", "## 2. Scope", d.scope, "", "## 3. Policy");
    d.policy_statements.forEach((s, i) => lines.push(`**3.${i + 1} ${s.heading}.** ${s.statement}`, ""));
    lines.push("## 4. Roles and responsibilities", ...d.roles.map((r) => `- **${r.role}:** ${r.responsibility}`), "", "## 5. Exceptions", d.exceptions, "", "## 6. Review", d.review_cadence, "");
  } else {
    lines.push(p.text || p.summary || "", "");
  }
  if (p.mappings?.length) {
    lines.push("## Framework mapping", "", "| Framework | Requirement | Coverage |", "|---|---|---|", ...p.mappings.map((x) => `| ${fwName(x.framework)} | ${reqLabel(x).replace(`${fwName(x.framework)} `, "")} | ${x.coverage} |`), "");
  }
  if (m) {
    lines.push("## Questions this policy answers", ...m.questions_answered.map((x) => `- ${x}`), "", `**Keywords:** ${m.keywords.join(", ")}`, "");
  }
  return lines.join("\n");
}

// ---------- text extraction (Markdown, text, Word .docx) ----------
export async function extractText(name, bytes) {
  if (/\.docx$/i.test(name)) return docxText(bytes);
  if (/\.(md|markdown|txt|text|csv)$/i.test(name)) return new TextDecoder().decode(bytes);
  throw new Error("Only .docx, .md and .txt files can be read for mapping");
}

/** Minimal ZIP reader: finds word/document.xml and inflates it with DecompressionStream. */
async function docxText(bytes) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error("Not a valid .docx file");
  let ptr = dv.getUint32(eocd + 16, true);
  const count = dv.getUint16(eocd + 10, true);
  for (let n = 0; n < count; n++) {
    if (dv.getUint32(ptr, true) !== 0x02014b50) break;
    const method = dv.getUint16(ptr + 10, true), size = dv.getUint32(ptr + 20, true);
    const nameLen = dv.getUint16(ptr + 28, true), extraLen = dv.getUint16(ptr + 30, true), commentLen = dv.getUint16(ptr + 32, true);
    const local = dv.getUint32(ptr + 42, true);
    const entry = new TextDecoder().decode(bytes.subarray(ptr + 46, ptr + 46 + nameLen));
    if (entry === "word/document.xml") {
      const start = local + 30 + dv.getUint16(local + 26, true) + dv.getUint16(local + 28, true);
      const data = bytes.subarray(start, start + size);
      const xml = method === 0 ? new TextDecoder().decode(data)
        : await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).text();
      return xml.replace(/<w:tab\/>/g, "\t").replace(/<\/w:p>/g, "\n").replace(/<[^>]+>/g, "")
        .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&")
        .replace(/\n{3,}/g, "\n\n").trim();
    }
    ptr += 46 + nameLen + extraLen + commentLen;
  }
  throw new Error("No document body found in the .docx file");
}
