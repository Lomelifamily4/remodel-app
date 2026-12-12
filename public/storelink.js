/* Reads a store product link without visiting the store's page (stores block that).
   Home Depot, Lowe's and Floor & Decor put the product name and item number in the link itself.
   Any other https link is kept as is, with the store name taken from the web address. */
(function (root) {
  const STORES = [
    { host: /(^|\.)homedepot\.com$/, name: "Home Depot", re: /\/p\/(?:([^/]+)\/)?(\d{9})(?:[/?#]|$)/ },
    { host: /(^|\.)lowes\.com$/, name: "Lowe's", re: /\/pd\/(?:([^/]+)\/)?(\d{6,12})(?:[/?#]|$)/ },
    { host: /(^|\.)flooranddecor\.com$/, name: "Floor & Decor", re: /\/([^/]+?)-(\d{6,12})\.html/ },
  ];
  const tidy = (slug) => decodeURIComponent(String(slug || ""))
    .replace(/[-_+]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 140);
  function parseStoreLink(input) {
    const raw = String(input || "").trim();
    const m = raw.match(/https?:\/\/[^\s<>"']+/i);
    if (!m) return null;
    let u; try { u = new URL(m[0]); } catch (e) { return null; }
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    u.protocol = "https:";
    const host = u.hostname.toLowerCase().replace(/^www\./, "").replace(/^m\./, "");
    const out = { url: u.toString().slice(0, 1000), store: null, name: null, item_no: null, known: false };
    for (const s of STORES) {
      if (!s.host.test(host)) continue;
      out.store = s.name; out.known = true;
      const p = u.pathname.match(s.re);
      if (p) { out.item_no = p[2]; out.name = p[1] ? tidy(p[1]) : null; }
      return out;
    }
    const base = host.split(".").slice(-2, -1)[0] || host;
    out.store = base.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
    return out;
  }
  // A product link from what's printed on the shelf tag, so nobody has to type a web address.
  function storeLinkFor(f) {
    const store = String((f && f.store) || "").toLowerCase(), no = String((f && f.internet_no) || "").replace(/\D/g, "");
    const words = encodeURIComponent(String((f && (f.model || f.name)) || "").trim().slice(0, 80));
    if (/home ?depot/.test(store)) return no.length === 9 ? "https://www.homedepot.com/p/" + no : (no || words) ? "https://www.homedepot.com/s/" + (no || words) : null;
    if (/lowe/.test(store)) return (no || words) ? "https://www.lowes.com/search?searchTerm=" + (no || words) : null;
    if (/floor/.test(store)) return words ? "https://www.flooranddecor.com/search?q=" + words : null;
    return null;
  }
  root.parseStoreLink = parseStoreLink; root.storeLinkFor = storeLinkFor;
  if (typeof module !== "undefined") module.exports = { parseStoreLink, storeLinkFor };
})(typeof window !== "undefined" ? window : globalThis);
