// Layout check: opens the built site (dist/) in headless Chrome at several widths, DE and RU,
// and fails when an element sticks out of the screen or out of the card/box it sits in.
// No extra dependencies: Chrome is driven over the DevTools protocol with Node's built-in WebSocket.
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { extname, join, normalize } from "node:path";

const DIST = new URL("../dist/", import.meta.url).pathname;
const WIDTHS = [320, 360, 375, 768, 1280];
const PAGES = ["/", "/ru/", "/impressum/", "/datenschutz/"];
const CHROMES = [process.env.CHROME, "google-chrome", "chromium", "chromium-browser", "/snap/bin/chromium"].filter(Boolean);

if (!existsSync(join(DIST, "index.html"))) {
  console.error("dist/ is missing: run `npm run build` first");
  process.exit(1);
}

const TYPES = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".avif": "image/avif", ".woff2": "font/woff2", ".ico": "image/x-icon", ".xml": "application/xml", ".txt": "text/plain" };

const server = createServer((req, res) => {
  let path = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname));
  let file = join(DIST, path);
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, "index.html");
  if (!file.startsWith(DIST) || !existsSync(file)) {
    res.writeHead(404);
    return res.end();
  }
  res.writeHead(200, { "Content-Type": TYPES[extname(file)] ?? "application/octet-stream" });
  res.end(readFileSync(file));
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const origin = `http://127.0.0.1:${server.address().port}`;

const profile = mkdtempSync(join(tmpdir(), "layout-check-"));
const chrome = await launchChrome();
const debugPort = await waitFor(() => {
  const portFile = join(profile, "DevToolsActivePort");
  return existsSync(portFile) ? readFileSync(portFile, "utf8").split("\n")[0] : null;
});
const targets = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json();
const page = targets.find((t) => t.type === "page");
const cdp = await connect(page.webSocketDebuggerUrl);

await cdp.send("Page.enable");
await cdp.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });

const problems = [];
for (const width of WIDTHS) {
  await cdp.send("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: width < 768 });
  for (const path of PAGES) {
    const loaded = cdp.once("Page.loadEventFired");
    await cdp.send("Page.navigate", { url: origin + path });
    await loaded;
    await new Promise((r) => setTimeout(r, 300));
    const { result } = await cdp.send("Runtime.evaluate", { expression: `(${inspect})()`, returnByValue: true });
    for (const p of result.value) problems.push(`${width}px ${path}: ${p}`);
  }
}

cdp.close();
chrome.kill();
server.close();
rmSync(profile, { recursive: true, force: true });

if (problems.length) {
  console.error(`${problems.length} layout problem(s):`);
  problems.forEach((p, i) => console.error(`${i + 1}. ${p}`));
  process.exit(1);
}
console.log(`ok: no overflow (${PAGES.length} pages × ${WIDTHS.length} widths)`);

// Runs inside the page. Returns human-readable problems.
function inspect() {
  const TOLERANCE = 1;
  const viewport = document.documentElement.clientWidth;
  const out = [];
  const label = (el) => {
    const cls = typeof el.className === "string" && el.className.trim() ? "." + el.className.trim().split(/\s+/)[0] : "";
    const text = (el.innerText || el.getAttribute("aria-label") || "").trim().replace(/\s+/g, " ").slice(0, 40);
    return `<${el.tagName.toLowerCase()}${cls}>${text ? ` "${text}"` : ""}`;
  };
  const skip = (el) => {
    for (let a = el; a && a !== document.body; a = a.parentElement) {
      const cs = getComputedStyle(a);
      if (cs.position === "absolute" || cs.position === "fixed") return true;
      if (a.closest("dialog:not([open])")) return true;
      if (cs.clip !== "auto" || cs.clipPath !== "none") return true;
    }
    return false;
  };
  const scrollsBetween = (el, box) => {
    for (let a = el.parentElement; a && a !== box; a = a.parentElement) {
      if (/(auto|scroll|hidden)/.test(getComputedStyle(a).overflowX)) return true;
    }
    return false;
  };
  const isBox = (el) => {
    if (/^(HTML|BODY|MAIN|SECTION|HEADER|FOOTER|NAV)$/.test(el.tagName)) return false;
    const cs = getComputedStyle(el);
    const border = parseFloat(cs.borderLeftWidth) > 0 || parseFloat(cs.borderRightWidth) > 0;
    const background = cs.backgroundColor !== "rgba(0, 0, 0, 0)" && cs.backgroundColor !== "transparent";
    return border || background;
  };
  const reported = new Set();
  for (const el of document.body.querySelectorAll("*")) {
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height || el instanceof SVGElement && !(el instanceof SVGSVGElement)) continue;
    if (skip(el)) continue;
    if (r.right > viewport + TOLERANCE && !scrollsBetween(el, document.body)) {
      if (![...reported].some((p) => p.contains(el))) {
        out.push(`${label(el)} sticks out of the screen by ${Math.round(r.right - viewport)}px`);
        reported.add(el);
      }
      continue;
    }
    let box = el.parentElement;
    while (box && !isBox(box)) box = box.parentElement;
    if (!box || scrollsBetween(el, box)) continue;
    const b = box.getBoundingClientRect();
    const over = Math.max(b.left - r.left, r.right - b.right);
    if (over > TOLERANCE && ![...reported].some((p) => p.contains(el))) {
      out.push(`${label(el)} sticks out of ${label(box)} by ${Math.round(over)}px`);
      reported.add(el);
    }
  }
  // Text that runs into other text (e.g. a long word overflowing its grid cell into the next one).
  const hiddenInClosedDetails = (el) => {
    const d = el.closest("details");
    return d && !d.open && !el.closest("summary");
  };
  const texts = [...document.body.querySelectorAll("*")].filter((el) => {
    if (skip(el) || hiddenInClosedDetails(el)) return false;
    const r = el.getBoundingClientRect();
    return r.width && r.height && [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
  });
  // only the element's own text nodes, so visually hidden helper text inside it does not count
  const boxes = texts.map((el) => {
    const rects = [...el.childNodes].filter((n) => n.nodeType === 3 && n.textContent.trim()).flatMap((n) => {
      const range = document.createRange();
      range.selectNodeContents(n);
      return [...range.getClientRects()];
    });
    return rects;
  });
  for (let i = 0; i < texts.length; i++) {
    for (let j = i + 1; j < texts.length; j++) {
      if (texts[i].contains(texts[j]) || texts[j].contains(texts[i])) continue;
      const hit = boxes[i].some((a) => boxes[j].some((b) => {
        const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        return w > 2 && h > Math.min(a.height, b.height) / 2;
      }));
      if (hit) out.push(`${label(texts[i])} overlaps ${label(texts[j])}`);
    }
  }
  return out;
}

async function launchChrome() {
  for (const bin of CHROMES) {
    const proc = spawn(bin, ["--headless=new", "--disable-gpu", "--no-first-run", "--no-default-browser-check", "--hide-scrollbars", `--user-data-dir=${profile}`, "--remote-debugging-port=0", "about:blank"], { stdio: "ignore" });
    const ok = await new Promise((resolve) => {
      proc.once("error", () => resolve(false));
      setTimeout(() => resolve(true), 300);
    });
    if (ok) return proc;
  }
  console.error("Chrome not found: set CHROME=/path/to/chrome");
  process.exit(1);
}

async function waitFor(fn, timeout = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const value = fn();
    if (value) return value;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("Chrome did not start");
}

function connect(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    let id = 0;
    const pending = new Map();
    const listeners = new Map();
    ws.onerror = reject;
    ws.onmessage = ({ data }) => {
      const msg = JSON.parse(data);
      if (msg.id && pending.has(msg.id)) {
        const { res, rej } = pending.get(msg.id);
        pending.delete(msg.id);
        msg.error ? rej(new Error(msg.error.message)) : res(msg.result);
      } else if (msg.method && listeners.has(msg.method)) {
        listeners.get(msg.method).forEach((fn) => fn(msg.params));
        listeners.delete(msg.method);
      }
    };
    ws.onopen = () =>
      resolve({
        send: (method, params = {}) =>
          new Promise((res, rej) => {
            pending.set(++id, { res, rej });
            ws.send(JSON.stringify({ id, method, params }));
          }),
        once: (method) =>
          new Promise((res) => listeners.set(method, [...(listeners.get(method) ?? []), res])),
        close: () => ws.close(),
      });
  });
}
