#!/usr/bin/env node
// PotatoKit 一致性檢查：沒有建置工具，這些事原本都要靠人記得，這裡改成機器幫忙看。
//
//   node scripts/check.mjs             檢查（和 HEAD 比較，看有沒有忘了改 sw.js 的 VERSION）
//   node scripts/check.mjs --fix       同上，忘了改 VERSION 時自動加 1
//   node scripts/check.mjs --since REF 改成和 REF 比較（CI 用）
//
// 檢查項目：
//   1. sw.js 的 PRECACHE：網站檔案都有列進去、列的檔案都存在
//   2. sw.js 的 VERSION：網站檔案有改，VERSION 就要跟著改
//   3. 翻譯：繁中與英文的 key 一致；HTML、JS 用到的 key 都有定義
//   4. 每頁的 canonical 與 og:url 一致、指向自己，而且都列在 sitemap.xml
//   5. manifest.webmanifest 的 shortcuts 都指到存在的工具
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SITE = "https://alanwei0502.github.io/potatokit/";
const args = process.argv.slice(2);
const FIX = args.includes("--fix");
const SINCE = args.includes("--since") ? args[args.indexOf("--since") + 1] : "HEAD";

const errors = [];
const fail = (msg) => errors.push(msg);
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
const exists = (f) => fs.existsSync(path.join(ROOT, f));
const git = (...a) => execFileSync("git", a, { cwd: ROOT, encoding: "utf8" });

function walk(dir) {
  return fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((d) => {
    const p = `${dir}/${d.name}`;
    if (d.name.startsWith(".")) return [];
    return d.isDirectory() ? walk(p) : [p];
  });
}

// ---------- 1. PRECACHE ----------
const sw = read("sw.js");
let VERSION = sw.match(/const VERSION = "(v\d+)";/)?.[1];
if (!VERSION) fail('sw.js：找不到 const VERSION = "vN";');
const PRECACHE = vm.runInNewContext(sw.match(/const PRECACHE = (\[[\s\S]*?\]);/)[1]);

const toolDirs = fs.readdirSync(path.join(ROOT, "tools")).filter((d) => !d.startsWith("."));
const mustCache = [
  "./", "index.html", "manifest.webmanifest",
  ...walk("assets").filter((f) => /\.(js|css)$/.test(f) || /\.avif$/.test(f) || f.startsWith("assets/icons/")),
  ...toolDirs.flatMap((d) => [`tools/${d}/`, ...walk(`tools/${d}`)]),
];
for (const f of mustCache) if (!PRECACHE.includes(f)) fail(`sw.js PRECACHE 少了 ${f}`);
for (const f of PRECACHE) {
  if (f === "./" || f.endsWith("/")) { if (!exists(f === "./" ? "index.html" : f + "index.html")) fail(`sw.js PRECACHE 的 ${f} 沒有 index.html`); }
  else if (!exists(f)) fail(`sw.js PRECACHE 列了不存在的檔案 ${f}`);
}
const dup = PRECACHE.filter((f, i) => PRECACHE.indexOf(f) !== i);
if (dup.length) fail(`sw.js PRECACHE 重複：${dup.join(", ")}`);

// ---------- 2. VERSION ----------
try {
  const changed = git("diff", "--name-only", SINCE).split("\n").filter(Boolean);
  const untracked = git("ls-files", "--others", "--exclude-standard").split("\n").filter(Boolean);
  const site = [...changed, ...untracked].filter((f) => PRECACHE.includes(f));
  const oldVersion = git("show", `${SINCE}:sw.js`).match(/const VERSION = "(v\d+)";/)?.[1];
  if (site.length && oldVersion === VERSION) {
    if (FIX) {
      const next = "v" + (Number(VERSION.slice(1)) + 1);
      fs.writeFileSync(path.join(ROOT, "sw.js"), sw.replace(`const VERSION = "${VERSION}";`, `const VERSION = "${next}";`));
      console.log(`sw.js VERSION ${VERSION} → ${next}`);
      VERSION = next;
    } else {
      fail(`網站檔案有改（${site.slice(0, 3).join("、")}${site.length > 3 ? "…" : ""}），但 sw.js 的 VERSION 還是 ${VERSION}。執行 node scripts/check.mjs --fix 自動加 1`);
    }
  }
} catch (e) {
  console.warn(`（略過 VERSION 檢查：${String(e.message).split("\n")[0]}）`);
}

// ---------- 3. 翻譯 ----------
// 在沙盒裡跑 core.js 與各工具的 i18n.js，收集註冊的 key
const dictKeys = {};
for (const lang of ["zh-Hant", "en"]) {
  const noop = () => {};
  const ctx = {
    console, setTimeout: noop, CustomEvent: class {},
    localStorage: { getItem: () => lang, setItem: noop },
    navigator: { languages: [lang] },
    document: {
      documentElement: { dataset: {}, setAttribute: noop, removeAttribute: noop },
      addEventListener: noop, getElementById: () => null, querySelector: () => null,
    },
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(read("assets/core.js"), ctx, { filename: "assets/core.js" });
  for (const d of toolDirs) if (exists(`tools/${d}/i18n.js`)) vm.runInContext(read(`tools/${d}/i18n.js`), ctx, { filename: `tools/${d}/i18n.js` });
  dictKeys[lang] = new Set(ctx.PotatoKit.keys(lang));
}
for (const k of dictKeys["zh-Hant"]) if (!dictKeys.en.has(k)) fail(`翻譯：英文少了 ${k}`);
for (const k of dictKeys.en) if (!dictKeys["zh-Hant"].has(k)) fail(`翻譯：繁中少了 ${k}`);

const prefixes = new Set([...dictKeys["zh-Hant"]].map((k) => k.split(".")[0]));
const htmlPages = ["index.html", "404.html", ...toolDirs.map((d) => `tools/${d}/index.html`)].filter(exists);
const used = new Map(); // key → 第一個用到的檔案
const use = (k, f) => { if (!used.has(k)) used.set(k, f); };
for (const f of htmlPages) {
  const html = read(f);
  for (const m of html.matchAll(/data-i18n="([^"]+)"/g)) use(m[1], f);
  for (const m of html.matchAll(/data-i18n-attr="([^"]+)"/g)) {
    for (const pair of m[1].split(";")) { const k = pair.split(":")[1]?.trim(); if (k) use(k, f); }
  }
}
// JS：完整的字串常值，前綴是已知的 key 前綴（結尾是「.」的是動態組 key 的前半段，略過）
const jsFiles = [...walk("assets"), ...toolDirs.flatMap((d) => walk(`tools/${d}`))].filter((f) => f.endsWith(".js") && !f.endsWith("/i18n.js"));
for (const f of jsFiles) {
  for (const m of read(f).matchAll(/(["'])([a-z][\w-]*(?:\.[\w-]+)+)\1/g)) {
    if (prefixes.has(m[2].split(".")[0]) && !/\.(js|css|html|png|avif|jpg)$/.test(m[2])) use(m[2], f);
  }
}
for (const [k, f] of used) if (!dictKeys["zh-Hant"].has(k)) fail(`翻譯：${f} 用到 ${k}，但沒有定義`);

// ---------- 4. canonical／og:url／sitemap ----------
const sitemap = exists("sitemap.xml") ? read("sitemap.xml") : "";
for (const f of htmlPages.filter((f) => f !== "404.html")) {
  const html = read(f);
  const canonical = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
  const og = html.match(/<meta property="og:url" content="([^"]+)"/)?.[1];
  const expect = SITE + f.replace(/index\.html$/, "");
  if (canonical !== expect) fail(`${f}：canonical 應該是 ${expect}（目前 ${canonical}）`);
  if (og !== canonical) fail(`${f}：og:url 和 canonical 不一致`);
  if (!sitemap.includes(`<loc>${expect}</loc>`)) fail(`sitemap.xml 少了 ${expect}`);
}

// ---------- 5. manifest shortcuts ----------
const manifest = JSON.parse(read("manifest.webmanifest"));
for (const s of manifest.shortcuts || []) if (!exists(s.url + "index.html")) fail(`manifest shortcuts：${s.url} 不存在`);

// ---------- 結果 ----------
if (errors.length) {
  console.error(`✗ ${errors.length} 個問題：\n` + errors.map((e) => "  - " + e).join("\n"));
  process.exit(1);
}
console.log(`✓ 檢查通過（${VERSION}，${PRECACHE.length} 個快取檔案，${used.size} 個翻譯 key）`);
