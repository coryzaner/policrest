#!/usr/bin/env node
/**
 * Split src/recovered/platform.js into domain ESM modules using acorn.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "acorn";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const source = readFileSync(join(root, "src/recovered/platform.js"), "utf8");
if (!source.includes("handleAuth") || source.split("\n").length < 1000) {
  console.error("src/recovered/platform.js is not the recovered bundle; restore it before splitting.");
  process.exit(1);
}
const lines = source.split("\n");

const modules = [
  { file: "src/runtime/shared.js", start: 1, end: 685, comment: "Shared schemas, cookies, and crypto helpers." },
  { file: "src/auth/entra.js", start: 686, end: 994, comment: "Microsoft Entra ID session and sign-in handlers." },
  { file: "src/workspace/sharepoint.js", start: 995, end: 1282, comment: "Microsoft Graph and SharePoint policy storage." },
  { file: "src/trust/api.js", start: 1283, end: 1568, comment: "Public and admin Trust Center APIs." },
  { file: "src/portal/training.js", start: 1569, end: 2000, comment: "Employee portal policies and training." },
  { file: "src/scim/api.js", start: 2001, end: 2447, comment: "SCIM 2.0 user provisioning." },
  { file: "src/connectors/aws-sigv4.js", start: 2448, end: 2893, comment: "AWS SigV4 signer (aws4fetch) and workspace OIDC issuer." },
  { file: "src/connectors/aws.js", start: 2894, end: 3682, comment: "Read-only AWS connector checks." },
  { file: "src/connectors/azure.js", start: 3683, end: 4197, comment: "Read-only Azure connector checks." },
  { file: "src/connectors/m365.js", start: 4198, end: 5142, comment: "Microsoft 365 and Entra ID connector checks." },
  { file: "src/connectors/intune.js", start: 5143, end: 5552, comment: "Intune and Defender connector checks." },
  { file: "src/connectors/email.js", start: 5553, end: 5781, comment: "Email DNS connector and planned connector stubs." },
  { file: "src/assessments/api.js", start: 5782, end: 6477, comment: "Customer assessments and scoring helpers." },
  { file: "src/workspace/api.js", start: 6478, end: 6966, comment: "Shared workspace persistence and membership." },
  { file: "src/connectors/api.js", start: 6967, end: 7328, comment: "Connector run, schedule, and admin APIs." },
  { file: "src/ai/handlers.js", start: 7329, end: 8232, comment: "AI providers, structured output, and offline rules." },
  { file: "src/http/routes.js", start: 8233, end: lines.length, comment: "HTTP routing, CSRF, and Worker fetch/scheduled entry." },
];

function walk(node, visit) {
  if (!node || typeof node !== "object") return;
  visit(node);
  for (const value of Object.values(node)) {
    if (Array.isArray(value)) value.forEach((child) => walk(child, visit));
    else if (value && typeof value.type === "string") walk(value, visit);
  }
}

function declaredNames(ast) {
  const names = new Set();
  for (const node of ast.body) {
    if (node.type === "FunctionDeclaration" || node.type === "ClassDeclaration") names.add(node.id.name);
    if (node.type === "VariableDeclaration") {
      for (const decl of node.declarations) collectPattern(decl.id, names);
    }
  }
  names.delete("y");
  names.delete("sa");
  names.delete("eE");
  return names;
}

function collectPattern(node, names) {
  if (!node) return;
  if (node.type === "Identifier") names.add(node.name);
  else if (node.type === "ObjectPattern") node.properties.forEach((p) => collectPattern(p.value ?? p.argument, names));
  else if (node.type === "ArrayPattern") node.elements.forEach((el) => collectPattern(el, names));
  else if (node.type === "RestElement") collectPattern(node.argument, names);
  else if (node.type === "AssignmentPattern") collectPattern(node.left, names);
}

function usedNames(ast, candidates) {
  const used = new Set();
  walk(ast, (node) => {
    if (node.type === "Identifier" && candidates.has(node.name)) used.add(node.name);
  });
  return used;
}

function relativeImport(fromFile, toFile) {
  const fromParts = dirname(fromFile).split("/");
  const toParts = toFile.split("/");
  while (fromParts.length && toParts.length && fromParts[0] === toParts[0]) {
    fromParts.shift();
    toParts.shift();
  }
  const prefix = fromParts.length ? `${fromParts.map(() => "..").join("/")}/` : "./";
  return prefix + toParts.join("/");
}

const chunks = modules.map((mod) => {
  const body = lines
    .slice(mod.start - 1, mod.end)
    .filter((line) => !line.startsWith("import ") && !/^export \{/.test(line));
  const text = body.join("\n");
  const ast = parse(text, { ecmaVersion: "latest", sourceType: "module" });
  return { ...mod, lines: body, text, ast, names: declaredNames(ast) };
});

const owner = new Map();
for (const chunk of chunks) {
  for (const name of chunk.names) {
    if (owner.has(name)) console.error(`duplicate ${name}: ${owner.get(name)} and ${chunk.file}`);
    owner.set(name, chunk.file);
  }
}

for (const chunk of chunks) {
  const needed = new Map();
  const candidates = new Set([...owner.keys()].filter((name) => !chunk.names.has(name)));
  for (const name of usedNames(chunk.ast, candidates)) {
    const from = owner.get(name);
    if (!needed.has(from)) needed.set(from, []);
    needed.get(from).push(name);
  }
  const imports = [];
  if (chunk.file !== "src/runtime/shared.js") {
    const helper = [];
    if (candidates.has("y") === false && /(?<![\w$])y(?![\w$])/.test(chunk.text)) helper.push("y");
    // y is not in owner because we deleted it from shared names; detect usage directly.
  }
  if (chunk.file !== "src/runtime/shared.js") {
    const shared = [];
    if (/(?<![\w$])y(?![\w$])/.test(chunk.text)) shared.push("y");
    if (/(?<![\w$])sa(?![\w$])/.test(chunk.text)) shared.push("sa");
    if (/(?<![\w$])eE(?![\w$])/.test(chunk.text)) shared.push("eE");
    if (shared.length) imports.push(`import { ${shared.join(", ")} } from "../runtime/shared.js";`);
  }
  for (const [from, names] of [...needed.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    if (from === "src/runtime/shared.js" && chunk.file !== "src/runtime/shared.js") {
      imports.push(`import { ${names.sort().join(", ")} } from "${relativeImport(chunk.file, from)}";`);
    } else if (from !== "src/runtime/shared.js") {
      imports.push(`import { ${names.sort().join(", ")} } from "${relativeImport(chunk.file, from)}";`);
    }
  }
  const exports = [...chunk.names];
  if (chunk.file === "src/runtime/shared.js") exports.push("y", "sa", "eE");
  if (chunk.file === "src/http/routes.js") exports.push("que");
  const originalImports = chunk.file === "src/runtime/shared.js"
    ? lines.slice(chunk.start - 1, chunk.end).filter((line) => line.startsWith("import "))
    : [];
  const out = [
    `/** ${chunk.comment} */`,
    ...originalImports,
    ...imports,
    originalImports.length || imports.length ? "" : null,
    ...chunk.lines,
    "",
    `export { ${[...new Set(exports)].sort().join(", ")} };`,
    "",
  ].filter((line) => line !== null);
  const dest = join(root, chunk.file);
  mkdirSync(dirname(dest), { recursive: true });
  writeFileSync(dest, out.join("\n"));
  console.log(`${chunk.file}: ${chunk.names.size} names`);
}

mkdirSync(join(root, "src/app"), { recursive: true });
writeFileSync(
  join(root, "src/app/worker.js"),
  `/** Policrest Worker entry. Domain modules live under src/. */\nimport { que } from "../http/routes.js";\nexport default que;\n`,
);
writeFileSync(
  join(root, "src/recovered/platform.js"),
  `/** Compatibility re-export. The recovered bundle now lives in domain modules under src/. */\nexport { default } from "../app/worker.js";\n`,
);
