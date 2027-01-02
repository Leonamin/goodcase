#!/usr/bin/env node
// ui-check: 실행 중인 페이지를 순회하며 포커스·조작 기준점·강조색 역할 불변식을 계산된 스타일로 측정한다. 컴포넌트·파일 이름은 모른다.
// 사용: node check.mjs <url> [url...] [--crawl <css>] [--scope <css>] [--inject-css <css>] [--max 150]
//   --crawl <css>: 첫 url에서 selector에 맞는 a[href]를 모아 같은 출처의 페이지로 모두 검사
//   --scope <css>: 이 영역 안에서만 순회·검사(사이드바 등 제외)
//   --inject-css : 로드 후 마지막에 CSS 추가(로드 순서가 바뀐 상황 재현용)
// 불변식:
//   focus-clipped        : 포커스 링이 overflow 조상 경계를 넘음
//   focus-invisible      : 포커스 링도, 포커스 해제 대비 스타일 변화도 없음
//   tab-anchor-shift     : 같은 tablist의 탭을 전환할 때 탭 바의 화면 좌표·폭이 이동함
//   accent-role-collision: 한 구역 내 같은 채운 강조색이 실행 버튼과 선택 탭·읽기 전용 뱃지에 중복됨
// 근사 주의: 좌표 기반 근사(transform·clip-path 무시). 거짓 양성이 나오면 그 불변식만 고친다.
import { createRequire } from "node:module";

async function loadChromium() {
  const candidates = ["@playwright/test", "playwright", "playwright-core"];
  for (const base of [`${process.cwd()}/package.json`, import.meta.url]) {
    let req;
    try { req = createRequire(base); } catch { continue; }
    for (const pkg of candidates) {
      try {
        const mod = req(pkg);
        if (mod?.chromium) return mod.chromium;
      } catch { /* try next */ }
    }
  }
  for (const pkg of candidates) {
    try {
      const mod = await import(pkg);
      if (mod?.chromium) return mod.chromium;
    } catch { /* try next */ }
  }
  console.error("Playwright를 찾을 수 없습니다(@playwright/test 또는 playwright 필요).");
  process.exit(2);
}

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(name);
  return i < 0 ? fallback : args.splice(i, 2)[1];
};
const crawl = opt("--crawl");
const inject = opt("--inject-css");
const scope = opt("--scope");
const max = Number(opt("--max", 150));
let urls = args;
if (!urls.length) {
  console.error("usage: check.mjs <url...> [--crawl css] [--scope css] [--inject-css css] [--max n]");
  process.exit(2);
}

const HINTS = {
  "focus-clipped":
    "링이 overflow 컨테이너 경계를 넘는다. 컨테이너에 링 크기 이상 padding을 주거나, 해당 요소에 outline-offset:-2px(안쪽)를 쓰거나, 링 대신 배경·테두리 표시를 쓴다.",
  "focus-invisible":
    "포커스 시 링도 스타일 변화도 없다. :focus-visible 링 또는 배경·테두리 변화를 추가한다. outline:none이 있다면 전역 :focus-visible과의 특이도·로드 순서를 확인한다.",
  "tab-anchor-shift":
    "같은 계층의 탭을 바꿀 때 탭 바 위치나 폭이 움직인다. 패널 본문에 고정 높이나 min-height를 두고, 미사용 버튼은 숨기기보다 비활성화해 조작 기준점을 고정한다.",
  "accent-role-collision":
    "한 구역에서 진한 채운 강조색을 실행 버튼과 선택 탭·읽기 전용 뱃지에 같이 쓰고 있다. 진한 채움은 주요 실행 버튼 하나에만 남기고, 선택 상태·정보 뱃지는 연한 틴트나 테두리로 분리한다.",
};

// 페이지 안에서 실행: 현재 포커스 요소를 검사해 문제 목록을 돌려준다.
async function inspectFocus(scopeSel) {
  const frame = () => new Promise((r) => requestAnimationFrame(() => r()));
  const describe = (el) => {
    let s = el.tagName.toLowerCase();
    if (el.id) s += `#${el.id}`;
    const cls = [...el.classList].slice(0, 2).join(".");
    if (cls) s += `.${cls}`;
    const role = el.getAttribute("role");
    return role ? `${s}[role=${role}]` : s;
  };
  const active = document.activeElement;
  if (!active || active === document.body) return { done: true };
  if (scopeSel && !document.querySelector(scopeSel)?.contains(active)) return { done: true };
  const ring = (el) => {
    const c = getComputedStyle(el);
    const w = parseFloat(c.outlineWidth);
    if (c.outlineStyle === "none" || !w) return null;
    const off = parseFloat(c.outlineOffset) || 0;
    return { ext: off + w };
  };
  const problems = [];
  const label = describe(active);
  const r = active.getBoundingClientRect();
  const isTiny = r.width < 3 && r.height < 3; // sr-only 입력 등
  const ownRing = ring(active);

  // focus-clipped: 링 바깥 가장자리가 overflow 조상의 안쪽 영역을 넘는지
  if (ownRing && !isTiny) {
    const e = ownRing.ext;
    const box = { l: r.left - e, t: r.top - e, r: r.right + e, b: r.bottom + e };
    const pos = getComputedStyle(active).position;
    let waiting = pos === "absolute"; // 절대 위치는 containing block 아래 조상만 자른다
    for (let p = active.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
      if (pos === "fixed") break;
      if (waiting) {
        if (p === active.offsetParent) waiting = false;
        else continue;
      }
      const c = getComputedStyle(p);
      const clipX = c.overflowX !== "visible";
      const clipY = c.overflowY !== "visible";
      if (!clipX && !clipY) continue;
      const pr = p.getBoundingClientRect();
      const cl = pr.left + p.clientLeft, ct = pr.top + p.clientTop;
      const cr = cl + p.clientWidth, cb = ct + p.clientHeight;
      const over = [];
      if (clipX && box.l < cl - 0.5) over.push(`왼쪽 ${(cl - box.l).toFixed(1)}px`);
      if (clipX && box.r > cr + 0.5) over.push(`오른쪽 ${(box.r - cr).toFixed(1)}px`);
      if (clipY && box.t < ct - 0.5) over.push(`위 ${(ct - box.t).toFixed(1)}px`);
      if (clipY && box.b > cb + 0.5) over.push(`아래 ${(box.b - cb).toFixed(1)}px`);
      if (over.length)
        problems.push({ rule: "focus-clipped", el: label, detail: `${describe(p)} 경계 초과: ${over.join(", ")}` });
    }
  }

  // focus-invisible: 자신·:focus-within 조상의 링, 또는 포커스 해제 대비 스타일 변화
  if (!isTiny) {
    const chain = [active];
    for (let p = active.parentElement, n = 0; p && n < 3; p = p.parentElement, n++)
      if (p.matches(":focus-within")) chain.push(p);
    const hasRing = chain.some((el) => ring(el));
    const isDescendantMode = active.hasAttribute("aria-activedescendant");
    if (!hasRing && !isDescendantMode) {
      const props = ["backgroundColor", "borderTopColor", "borderRightColor", "borderBottomColor", "borderLeftColor", "boxShadow", "textDecorationLine", "color"];
      const snap = () => {
        const out = [];
        for (const el of [active, ...active.querySelectorAll("*"), ...[active.parentElement, active.nextElementSibling, active.previousElementSibling].filter(Boolean)]) {
          const c = getComputedStyle(el);
          out.push(props.map((k) => c[k]).join("|"));
        }
        return out.join("\n");
      };
      const before = snap();
      active.blur();
      await frame(); // React 상태 반영 대기
      const after = snap();
      active.focus({ preventScroll: true });
      await frame();
      if (before === after)
        problems.push({ rule: "focus-invisible", el: label, detail: "outline 없음, 스타일 변화 없음" });
    }
  }
  return { problems, key: label + r.x.toFixed(0) + r.y.toFixed(0), hasPopup: (active.getAttribute("aria-haspopup") || "false") !== "false" || active.getAttribute("role") === "combobox", isCombobox: active.getAttribute("role") === "combobox" };
}

// 페이지 안에서 실행: tablist 전환 시 기준점 이동과 구역 내 강조색 역할 충돌을 측정한다.
async function inspectLayoutAndAccent(scopeSel) {
  const frame = () => new Promise((r) => requestAnimationFrame(() => r()));
  const root = scopeSel ? document.querySelector(scopeSel) : document.body;
  if (!root) return { problems: [], tablists: 0 };

  const describe = (el) => {
    let s = el.tagName.toLowerCase();
    if (el.id) s += `#${el.id}`;
    const cls = [...el.classList].slice(0, 2).join(".");
    if (cls) s += `.${cls}`;
    const role = el.getAttribute("role");
    return role ? `${s}[role=${role}]` : s;
  };
  const visible = (el) => {
    const c = getComputedStyle(el);
    if (c.display === "none" || c.visibility === "hidden" || parseFloat(c.opacity) < 0.05) return false;
    const r = el.getBoundingClientRect();
    return r.width >= 4 && r.height >= 4;
  };
  const parseRgba = (str) => {
    const m = str && str.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)/);
    if (!m) return null;
    return { r: +m[1], g: +m[2], b: +m[3], a: m[4] === undefined ? 1 : +m[4] };
  };
  // 무채색·크림·연한 틴트가 아닌, 뚜렷한 채운 강조색인지 판별
  const isStrongAccent = (bg) => {
    const c = parseRgba(bg);
    if (!c || c.a < 0.75) return false;
    const max = Math.max(c.r, c.g, c.b);
    const min = Math.min(c.r, c.g, c.b);
    const chroma = max - min;
    const lum = (c.r * 0.299 + c.g * 0.587 + c.b * 0.114) / 255;
    return chroma >= 45 && lum <= 0.84;
  };

  const problems = [];

  // 1. tab-anchor-shift: 같은 tablist의 탭을 차례로 눌러 탭 바 좌표·폭 변동을 측정
  const tablists = [...root.querySelectorAll('[role="tablist"]')].filter(visible);
  for (const list of tablists) {
    const tabs = [...list.querySelectorAll('[role="tab"]')].filter((t) => visible(t) && !t.disabled);
    if (tabs.length < 2) continue;
    const initialTab = tabs.find((t) => t.getAttribute("aria-selected") === "true") ?? tabs[0];
    const base = list.getBoundingClientRect();
    for (const tab of tabs) {
      tab.click();
      await frame();
      await frame();
      const now = list.getBoundingClientRect();
      const shifts = [];
      if (Math.abs(now.top - base.top) > 2) shifts.push(`세로 ${(now.top - base.top) > 0 ? "+" : ""}${(now.top - base.top).toFixed(1)}px`);
      if (Math.abs(now.left - base.left) > 2) shifts.push(`가로 ${(now.left - base.left) > 0 ? "+" : ""}${(now.left - base.left).toFixed(1)}px`);
      if (Math.abs(now.width - base.width) > 4) shifts.push(`폭 ${(now.width - base.width) > 0 ? "+" : ""}${(now.width - base.width).toFixed(1)}px`);
      if (shifts.length) {
        const name = (tab.textContent || "").trim().slice(0, 20) || describe(tab);
        problems.push({
          rule: "tab-anchor-shift",
          el: describe(list),
          detail: `"${name}" 전환 시 탭 바 이동: ${shifts.join(", ")}`,
        });
      }
    }
    initialTab.click();
    await frame();
  }

  // 2. accent-role-collision:
  // 2-a) 같은 tablist 안에서 선택된 탭과 탭이 아닌 실행 버튼이 똑같은 진한 강조색을 공유하는지
  for (const list of tablists) {
    const selectedTabs = [...list.querySelectorAll('[role="tab"][aria-selected="true"]')].filter(visible);
    const actionBtns = [...list.querySelectorAll("button")].filter(
      (b) => visible(b) && b.getAttribute("role") !== "tab" && !b.disabled,
    );
    for (const tab of selectedTabs) {
      const bg = getComputedStyle(tab).backgroundColor;
      if (!isStrongAccent(bg)) continue;
      for (const btn of actionBtns) {
        if (getComputedStyle(btn).backgroundColor === bg) {
          problems.push({
            rule: "accent-role-collision",
            el: describe(list),
            detail: `선택 탭(${describe(tab)})과 실행 버튼(${describe(btn)})이 동일한 진한 강조색(${bg})을 공유`,
          });
        }
      }
    }
  }

  // 2-b) 같은 소형 컨테이너(알림·행 카드) 안에서 읽기 전용 뱃지와 실행 버튼이 같은 진한 강조색을 공유하며 높이가 다른지
  const interactiveSel = 'button, a[href], input, select, textarea, [role="button"], [role="tab"], [role="switch"]';
  const accented = [...root.querySelectorAll("*")].filter((el) => {
    if (!visible(el)) return false;
    const r = el.getBoundingClientRect();
    if (r.width > 360 || r.height > 72 || r.height < 14) return false;
    return isStrongAccent(getComputedStyle(el).backgroundColor);
  });
  const buttons = accented.filter((el) => el.matches(interactiveSel));
  const badges = accented.filter((el) => !el.matches(interactiveSel) && !el.closest(interactiveSel) && !el.querySelector(interactiveSel));

  for (const badge of badges) {
    const bg = getComputedStyle(badge).backgroundColor;
    const br = badge.getBoundingClientRect();
    for (const btn of buttons) {
      if (getComputedStyle(btn).backgroundColor !== bg) continue;
      const btr = btn.getBoundingClientRect();
      if (Math.abs(btr.height - br.height) < 6) continue;
      // 같은 작은 행/카드 조상을 공유하는지 확인
      let shared = null;
      for (let p = badge.parentElement; p && p !== root && p !== document.body; p = p.parentElement) {
        if (p.contains(btn)) {
          const pr = p.getBoundingClientRect();
          if (pr.width <= 680 && pr.height <= 160) shared = p;
          break;
        }
      }
      if (shared) {
        problems.push({
          rule: "accent-role-collision",
          el: describe(shared),
          detail: `읽기 전용 뱃지(${describe(badge)}, ${Math.round(br.height)}px)와 버튼(${describe(btn)}, ${Math.round(btr.height)}px)이 동일한 진한 강조색(${bg})을 공유`,
        });
      }
    }
  }

  return { problems, tablists: tablists.length };
}

const chromium = await loadChromium();
let browser;
try {
  browser = await chromium.launch();
} catch {
  browser = await chromium.launch({ args: ["--no-sandbox"] });
}
const found = new Map(); // rule|el|detail -> url
let visited = 0;
let checkedTablists = 0;

function recordProblems(list, label) {
  for (const p of list ?? []) {
    const k = `${p.rule}|${p.el}|${p.detail}`;
    if (!found.has(k)) found.set(k, label);
  }
}

async function walk(page, label) {
  const seen = new Set();
  const extra = await page.evaluate(inspectLayoutAndAccent, scope);
  checkedTablists += extra.tablists ?? 0;
  recordProblems(extra.problems, label);

  if (scope)
    await page.evaluate((sel) => {
      const el = document.querySelector(sel);
      el.setAttribute("tabindex", "-1");
      el.focus();
    }, scope);
  await page.keyboard.press("Tab");
  for (let i = 0; i < max; i++) {
    const res = await page.evaluate(inspectFocus, scope);
    if (res.done || seen.has(res.key)) break;
    seen.add(res.key);
    visited++;
    recordProblems(res.problems, label);
    if (res.hasPopup) {
      // 팝업 항목도 방향키로 순회한다
      await page.keyboard.press(res.isCombobox ? "ArrowDown" : "Enter");
      await page.waitForTimeout(150);
      const inner = new Set();
      for (let j = 0; j < 30; j++) {
        const sub = await page.evaluate(inspectFocus);
        if (sub.done || inner.has(sub.key) || seen.has(sub.key)) break;
        inner.add(sub.key);
        visited++;
        recordProblems(sub.problems, label);
        await page.keyboard.press("ArrowDown");
        await page.waitForTimeout(30);
      }
      await page.keyboard.press("Escape");
      await page.waitForTimeout(150);
    }
    await page.keyboard.press("Tab");
  }
}

const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
if (crawl) {
  await page.goto(urls[0]);
  const hrefs = await page.$$eval(crawl, (as) => as.map((a) => a.href));
  urls = [...new Set(hrefs)];
}
for (const url of urls) {
  await page.goto(url);
  await page.addStyleTag({ content: "*{transition:none!important;animation:none!important}" });
  if (inject) await page.addStyleTag({ content: inject });
  await walk(page, url);
}
await browser.close();

for (const [k, url] of found) {
  const [rule, el, detail] = k.split("|");
  console.log(`FAIL ${rule}  ${el}\n  ${detail}\n  ${url}\n  힌트: ${HINTS[rule]}\n`);
}
console.log(`${visited}개 포커스 지점 · ${checkedTablists}개 탭 바 검사, 문제 ${found.size}건`);
process.exit(found.size ? 1 : 0);
