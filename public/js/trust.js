// Public Trust Center page: /trust/<slug>. The fictional demo company is rendered from
// this browser's demo data; real workspaces load their published snapshot from the API.
import { renderTrust, bindTrust } from "./trust-render.js";
import { hydrate, esc } from "./ui.js";

const slug = (location.pathname.match(/^\/trust\/([a-z0-9-]{1,40})\/?$/) ?? [])[1] ?? "";
const host = document.getElementById("trust");

function show(snapshot, demo, submit) {
  document.title = `${snapshot.org.name} · Trust Center`;
  host.innerHTML = renderTrust(snapshot, { demo });
  host.removeAttribute("aria-busy");
  hydrate(host, { animate: true });
  bindTrust(host, snapshot, submit);
}
function fail(msg) {
  host.removeAttribute("aria-busy");
  host.innerHTML = `<div class="tc"><section class="tc-hero"><h1>Trust Center unavailable</h1><p>${esc(msg)}</p></section></div>`;
}

(async () => {
  if (slug === "northwind-demo") {
    const [{ buildSnapshot }, store] = await Promise.all([import("./trust-model.js"), import("./store.js")]);
    await store.loadAutomation();
    return show(buildSnapshot(), true, async () => { await new Promise((r) => setTimeout(r, 400)); });
  }
  if (!slug) return fail("This address doesn't point to a Trust Center.");
  try {
    const res = await fetch(`/api/trust/${slug}`);
    const d = await res.json().catch(() => ({}));
    if (!res.ok) return fail(d.error || "This Trust Center isn't published.");
    show(d.snapshot, false, async (doc, fields) => {
      const r = await fetch(`/api/trust/${slug}/request`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ documentId: doc.id, ...fields }) });
      const x = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(x.error || "Couldn't send the request. Try again.");
    });
  } catch { fail("Couldn't load this page. Check your connection and try again."); }
})();
