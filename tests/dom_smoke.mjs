import verifyIllustrations from "./illustrations.mjs";
// DOM smoke test (dev-only, requires jsdom: npm install). Run: node tests/dom_smoke.mjs
// Not part of the runtime; the single-file app itself has no dependencies beyond Google Fonts.
import { JSDOM, VirtualConsole } from "jsdom";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const errors = [];
const vc = new VirtualConsole();
vc.on("jsdomError", e => errors.push("jsdomError: " + (e.detail?.stack || e.message)));
vc.on("error", m => errors.push("console.error: " + m));

const htmlPath = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "MechRad.html");
const html = fs.readFileSync(htmlPath, "utf8");
const dom = new JSDOM(html, {
  url: "https://example.test/mechrad",
  runScripts: "dangerously",
  pretendToBeVisual: true,
  virtualConsole: vc,
  beforeParse(window) {
    window.IntersectionObserver = class { constructor(cb) { this.cb = cb; } observe() {} unobserve() {} disconnect() {} };
    window.scrollTo = () => {};
    window.print = () => {};
    window.HTMLElement.prototype.scrollIntoView = function () {};
    window.matchMedia = q => ({ matches: q === "(max-width:1100px)", media: q, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
    window.requestAnimationFrame = cb => setTimeout(cb, 0);
  }
});
const { window } = dom;
const { document } = window;
await new Promise(r => setTimeout(r, 300));

let pass = 0, fail = 0;
const t = (name, cond, extra = "") => { if (cond) { pass++; console.log("ok:", name); } else { fail++; console.log("FAIL:", name, extra); } };
const setv = (sel, v) => { const el = document.querySelector(sel); if (el) { el.value = v; el.dispatchEvent(new window.Event("input", { bubbles: true })); } return !!el; };
const clickPart = async pid => {
  document.querySelector(`[data-part-btn="${pid}"]`).dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  await new Promise(r => setTimeout(r, 150));
};

t("part1 rendered", document.querySelectorAll(".module").length >= 5, String(document.querySelectorAll(".module").length));
t("part1 title", document.body.textContent.includes("Линия механообработки и сборки радиаторов"));
t("part1 m3 Savelli present", !!document.querySelector("section#m3") && document.querySelector("section#m3").textContent.includes("Gi-Zeta"));
// Wave 4: cyclecalc widget in part 1 (m3) + progress tracking mr-prog
t("cyclecalc default bottleneck Резьба G1″ (5,2 с)", (document.querySelector("#cyBot")?.textContent || "").includes("Резьба") && (document.querySelector("#cyTakt")?.textContent || "").includes("5,2"), document.querySelector("#cyBot")?.textContent + "/" + document.querySelector("#cyTakt")?.textContent);
t("cyclecalc renders SVG bar chart", !!document.querySelector("#cyChart svg"));
document.querySelector('[data-cypre="bim"]')?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
t("cyclecalc bimetal preset sets takt 16,0 s", (document.querySelector("#cyTakt")?.textContent || "").includes("16,0"), document.querySelector("#cyTakt")?.textContent);
document.querySelector('[data-cypre="fast"]')?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
const progBtn = document.querySelector('[data-prog-toggle="m0"]');
progBtn?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
t("progress tracking toggles m0 and updates #sideProg", (document.querySelector("#sideProg")?.textContent || "").includes("изучено 1 из 17") && JSON.parse(window.localStorage.getItem("mr-prog") || "[]").includes("m0"));
progBtn?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
t("progress tracking untoggles m0", (document.querySelector("#sideProg")?.textContent || "").includes("изучено 0 из 17"));

for (const pid of [2, 3, 4, 1]) {
  const btn = document.querySelector(`[data-part-btn="${pid}"]`);
  t(`tab ${pid} exists`, !!btn);
  if (btn) btn.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  await new Promise(r => setTimeout(r, 120));
  const mods = document.querySelectorAll(".module").length;
  t(`part ${pid} modules rendered`, mods >= 5, String(mods));
  t(`part ${pid} no NaN`, !document.querySelector("#main").innerHTML.includes(">NaN<"));
}

// part 2 widgets: stackup + threadcalc
{
  await clickPart(2);
  t("stackup default arc drift 5,03", (document.querySelector("#stDrift")?.textContent || "").includes("5,03"), document.querySelector("#stDrift")?.textContent);
  t("stackup default bow 1,15", (document.querySelector("#stBow")?.textContent || "").includes("1,15"), document.querySelector("#stBow")?.textContent);
  t("stackup renders dynamic SVG chart", !!document.querySelector("#stChart svg"));
  const stPreset6 = document.querySelector('[data-stn="6"]');
  if (stPreset6) stPreset6.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  t("stackup preset 6 updates N=6", document.querySelector("#stN")?.value === "6");
  setv("#stE", "0");
  t("stackup zero error", (document.querySelector("#stDrift")?.textContent || "").includes("0,00"), document.querySelector("#stDrift")?.textContent);
  const sketch=()=>document.querySelector('[data-ill="MW06"] .iArt').textContent;
  t("MW06 · нулевое биение и выбор 6 секций",sketch().includes("N = 6 · b = 0"));
  setv("#stN", "21");
  t("MW06 · более 16 секций",sketch().includes("N = 21") && document.querySelectorAll('#stChart rect').length===21);
  setv("#stN", "2.5");
  t("MW06 · неполная секция недопустима",sketch().includes("Проверьте ввод") && !document.querySelector("#stChart svg"));
  setv("#stE", "40"); setv("#stN", "12");
  await new Promise(r => setTimeout(r, 350));
  t("WS persist debounce writes mr-ws-v1", (() => { try { return JSON.parse(window.localStorage.getItem("mr-ws-v1") || "{}").stE === 40; } catch { return false; } })());
  t("threadcalc default ~239 rpm", (document.querySelector("#thNpm")?.textContent || "").includes("239"), document.querySelector("#thNpm")?.textContent);
  t("threadcalc drill size G1 30,5–30,75", (document.querySelector("#thDrill")?.textContent || "").includes("30,5–30,75"), document.querySelector("#thDrill")?.textContent);
  const thMat = document.querySelector("#thMat");
  thMat.value = "steel"; thMat.dispatchEvent(new window.Event("change", { bubbles: true }));
  t("threadcalc bimetal steel switches vc=10 (~96 rpm)", (document.querySelector("#thNpm")?.textContent || "").includes("96"), document.querySelector("#thNpm")?.textContent);
  thMat.value = "al"; thMat.dispatchEvent(new window.Event("change", { bubbles: true }));
  setv("#thVc", "15");
  t("threadcalc vc15 ~144 rpm", (document.querySelector("#thNpm")?.textContent || "").includes("144"), document.querySelector("#thNpm")?.textContent);
  const sel = document.querySelector("#thSel"); sel.value = "G34"; sel.dispatchEvent(new window.Event("input", { bubbles: true }));
  setv("#thVc", "25");
  t("threadcalc G3/4 ~301 rpm", (document.querySelector("#thNpm")?.textContent || "").includes("301"), document.querySelector("#thNpm")?.textContent);
  t("threadcalc feed G3/4 1,814", (document.querySelector("#thFeed")?.textContent || "").includes("1,814"), document.querySelector("#thFeed")?.textContent);
}

// part 3 widgets: assembly, leaktest, markcode
{
  await clickPart(3);
  t("assembly default 22 nipples", (document.querySelector("#asNp")?.textContent || "").includes("22"), document.querySelector("#asNp")?.textContent);
  t("assembly moment 120", (document.querySelector("#asMo")?.textContent || "").includes("120"), document.querySelector("#asMo")?.textContent);
  setv("#asN", "0");
  t("assembly invalid clears outputs (M-3)", (document.querySelector("#asNp")?.textContent || "").startsWith("—"), document.querySelector("#asNp")?.textContent);
  setv("#asN", "4");
  t("assembly N4 -> 6 nipples", (document.querySelector("#asNp")?.textContent || "").includes("6"), document.querySelector("#asNp")?.textContent);
  setv("#asN", "12");
  // Wave 4: nipplesim interactive tightening simulator in m9
  t("nipplesim renders SVG", !!document.querySelector("#nsChart svg"));
  for (let i = 0; i < 3; i++) document.querySelector("#nsTop")?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  t("nipplesim 3x top warns ОПАСНЫЙ ПЕРЕКОС", (document.querySelector("#nsB")?.textContent || "").includes("ОПАСНЫЙ ПЕРЕКОС"), document.querySelector("#nsB")?.textContent);
  document.querySelector("#nsReset")?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  for (let i = 0; i < 5; i++) document.querySelector("#nsSync")?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  t("nipplesim 5x sync succeeds СТЫК СОБРАН РОВНО", (document.querySelector("#nsB")?.textContent || "").includes("СТЫК СОБРАН РОВНО"), document.querySelector("#nsB")?.textContent);
  document.querySelector("#nsReset")?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  t("leaktest GOST 24,0", (document.querySelector("#lkGo")?.textContent || "").includes("24,0"), document.querySelector("#lkGo")?.textContent);
  t("leaktest EN 20,8", (document.querySelector("#lkEn")?.textContent || "").includes("20,8"), document.querySelector("#lkEn")?.textContent);
  t("leaktest converter shows 2,40 МПа", (document.querySelector("#lkConv")?.textContent || "").includes("2,40 МПа"), document.querySelector("#lkConv")?.textContent);
  t("leaktest water has no gas correction", document.querySelector("#lkTemp")?.textContent === "—" && document.querySelector("#lkB")?.textContent.includes("не оценивается"));
  setv("#lkMed","air");
  t("leaktest air cooling -0,34", (document.querySelector("#lkTemp")?.textContent || "").includes("-0,34"), document.querySelector("#lkTemp")?.textContent);
  setv("#lkDrop", "0.8");
  t("leaktest high fact drop warns real leak -> m13", (document.querySelector("#lkB")?.textContent || "").includes("реальная течь") && !!document.querySelector('#lkB a[href="#p4-m13"]'), document.querySelector("#lkB")?.textContent);
  setv("#lkMed","water");
  t("leaktest water after air clears gas correction and assessment", document.querySelector("#lkTemp")?.textContent === "—" && !document.querySelector("#lkB .b-bad") && document.querySelector("#lkB")?.textContent.includes("не оценивается"));
  setv("#lkMed","air");
  setv("#lkDrop", "0");
  setv("#lkT1", "20"); setv("#lkT2", "24");
  t("leaktest heating warns masking", (document.querySelector("#lkB")?.textContent || "").includes("маскировать"), document.querySelector("#lkB")?.textContent);
  setv("#lkT1", "-273.15");
  t("leaktest blocks -273.15 Infinity (M-1)", !(document.querySelector("#lkTemp")?.textContent || "").includes("Infinity") && (document.querySelector("#lkTemp")?.textContent || "").startsWith("—"), document.querySelector("#lkTemp")?.textContent);
  setv("#lkT1", "24"); setv("#lkT2", "20");
  t("markcode default code", (document.querySelector("#mkCode")?.textContent || "").includes("MR500x12"), document.querySelector("#mkCode")?.textContent);
  t("markcode renders SVG preview", !!document.querySelector("#mkPreview svg #mkSvgTxt"));
  const mkPass = document.querySelector("#mkPass");
  mkPass.value = "no"; mkPass.dispatchEvent(new window.Event("input", { bubbles: true }));
  t("markcode blocks marking when test not passed", (document.querySelector("#mkCode")?.textContent || "") === "—" && (document.querySelector("#mkB")?.textContent || "").includes("ЗАПРЕЩЕНА"));
  mkPass.value = "yes"; mkPass.dispatchEvent(new window.Event("input", { bubbles: true }));
  t("markcode long warning", (document.querySelector("#mkB")?.textContent || "").includes("длиннее"), document.querySelector("#mkB")?.textContent);
  setv("#mkModel", "<img src=x onerror=1>");
  t("markcode escapes HTML via textContent (M-2)", document.querySelectorAll("#mkCode img, #mkPreview img").length === 0 && (document.querySelector("#mkCode")?.textContent || "").includes("<IMG"), document.querySelector("#mkCode")?.innerHTML);
  setv("#mkN", "0");
  t("markcode invalid clears outputs (M-3)", (document.querySelector("#mkCode")?.textContent || "") === "—", document.querySelector("#mkCode")?.textContent);
  setv("#mkN", "12"); setv("#mkModel", "MR"); setv("#mkDate", "17.12");
  t("markcode fits field", (document.querySelector("#mkB")?.textContent || "").includes("помещается"), document.querySelector("#mkB")?.textContent + " / " + document.querySelector("#mkCode")?.textContent);
}

// part 4: defects catalog + diagwiz + cpk + casecalc + checklist + monitor + glossary
{
  await clickPart(4);
  const cards = document.querySelectorAll(".dcard").length;
  t("defects catalog cards 24", cards === 24, String(cards));
  const search = document.querySelector('[data-widget="defects"] .dsearch');
  search.value = "банан"; search.dispatchEvent(new window.Event("input", { bubbles: true }));
  await new Promise(r => setTimeout(r, 50));
  t("defects search banana 1 card", document.querySelectorAll(".dcard").length === 1, String(document.querySelectorAll(".dcard").length));
  search.value = ""; search.dispatchEvent(new window.Event("input", { bubbles: true }));
  await new Promise(r => setTimeout(r, 40));
  const diagBtn = [...document.querySelectorAll("#dwSigns .tab")].find(b => b.textContent.includes("Течёт по стыку"));
  t("diagwiz step1 buttons", !!diagBtn);
  t("diagwiz renders clickable SVG map (4 zones)", document.querySelectorAll("#dwMap [data-dmap]").length === 4);
  // Click SVG map zone 2 ("Геометрия") -> opens Step 2 for banana/twist, then reset
  document.querySelector('#dwMap [data-dmap="1"]')?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  await new Promise(r => setTimeout(r, 30));
  t("diagwiz SVG map click opens step2", (document.querySelector("#dwRes")?.textContent || "").includes("Батарея кривая"));
  document.querySelector("#dwBack")?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  await new Promise(r => setTimeout(r, 30));
  // Step 1 arrows move focus only without auto-diving into Step 2 (K-11)
  const diagBtn2 = [...document.querySelectorAll("#dwSigns .tab")].find(b => b.textContent.includes("Течёт по стыку"));
  diagBtn2.focus();
  diagBtn2.dispatchEvent(new window.KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
  await new Promise(r => setTimeout(r, 30));
  t("diagwiz step1 arrows keep step1", document.querySelector("#dwRes").textContent.trim() === "", document.querySelector("#dwRes").textContent);
  if (diagBtn2) diagBtn2.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  await new Promise(r => setTimeout(r, 50));
  const optBtn = [...document.querySelectorAll("#dwSigns .tab")].find(b => b.textContent.includes("выдавлена наружу"));
  t("diagwiz step2 options", !!optBtn, [...document.querySelectorAll("#dwSigns .tab")].map(b => b.textContent).join("|"));
  if (optBtn) optBtn.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  t("diagwiz result gasket", (document.querySelector("#dwRes")?.textContent || "").includes("Выдавленная прокладка"));
  const firstTab = document.querySelector("#dwSigns .tab");
  firstTab.focus();
  firstTab.dispatchEvent(new window.KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
  await new Promise(r => setTimeout(r, 30));
  t("diagwiz arrows wrap to joint leak", (document.querySelector("#dwRes")?.textContent || "").includes("Течь по межсекционному стыку"), document.querySelector("#dwRes")?.textContent?.slice(0, 80));
  document.querySelector("#dwReset")?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  await new Promise(r => setTimeout(r, 30));
  const markBtn = [...document.querySelectorAll("#dwSigns .tab")].find(b => b.textContent.includes("Испытание и маркировка"));
  t("diagwiz test/mark group", !!markBtn);
  if (markBtn) markBtn.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  await new Promise(r => setTimeout(r, 30));
  const unreadBtn = [...document.querySelectorAll("#dwSigns .tab")].find(b => b.textContent.includes("не читается"));
  if (unreadBtn) unreadBtn.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  t("diagwiz unreadable result", (document.querySelector("#dwRes")?.textContent || "").includes("Нечитаемая маркировка"));
  t("cpk default one-sided Cpu 2,33", (document.querySelector("#cpCp")?.textContent || "").startsWith("—") && (document.querySelector("#cpCpk")?.textContent || "").includes("2,33"), document.querySelector("#cpCp")?.textContent + "/" + document.querySelector("#cpCpk")?.textContent);
  const cpMode = document.querySelector("#cpMode");
  cpMode.value = "two"; cpMode.dispatchEvent(new window.Event("change", { bubbles: true }));
  t("cpk two-sided width 1,67 / 1,00", (document.querySelector("#cpCp")?.textContent || "").includes("1,67") && (document.querySelector("#cpCpk")?.textContent || "").includes("1,00"), document.querySelector("#cpCp")?.textContent + "/" + document.querySelector("#cpCpk")?.textContent);
  cpMode.value = "one"; cpMode.dispatchEvent(new window.Event("change", { bubbles: true }));
  t("casecalc defaults 22 / 24,0", (document.querySelector("#csNp")?.textContent || "").includes("22") && (document.querySelector("#csGo")?.textContent || "").includes("24,0") && (document.querySelector("#csB")?.textContent || "").includes("кейс 500/12"), document.querySelector("#csNp")?.textContent + "/" + document.querySelector("#csB")?.textContent);
  setv("#csN","11.6");
  t("casecalc fractional sections do not confirm integer case", document.querySelector("#csN").validity.stepMismatch && ["csJ","csNp","csGo","csEn","csRpm"].every(id=>document.querySelector("#"+id).textContent==="—") && !document.querySelector("#csB .b-good"));
  setv("#csN","11");
  t("casecalc eleven sections give 20 nipples", document.querySelector("#csNp").textContent.includes("20"));
  setv("#csN","12");
  t("casecalc valid twelve restores result", document.querySelector("#csNp").textContent.includes("22") && !!document.querySelector("#csB .b-good"));

  const gl = document.querySelector("#glQ");
  gl.value = "dot-peen"; gl.dispatchEvent(new window.Event("input", { bubbles: true }));
  await new Promise(r => setTimeout(r, 50));
  t("glossary EN search dot-peen 1", document.querySelectorAll(".gterm").length === 1, String(document.querySelectorAll(".gterm").length));
  gl.value = "air-seat"; gl.dispatchEvent(new window.Event("input", { bubbles: true }));
  await new Promise(r => setTimeout(r, 40));
  t("glossary EN search air-seat 1 (Wave 3)", document.querySelectorAll(".gterm").length === 1, String(document.querySelectorAll(".gterm").length));
  // gloss-link click while already on part 4 must update #glQ (K-10)
  const glLink = document.querySelector("a.gloss-link");
  if (glLink) {
    const expected = glLink.dataset.term;
    glLink.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await new Promise(r => setTimeout(r, 40));
    t("gloss-link updates #glQ inside part4 (K-10)", document.querySelector("#glQ").value === expected, document.querySelector("#glQ").value + " vs " + expected);
  }
  const firstCheck = document.querySelector('input[data-ck="ck0"]');
  t("checklist checkbox not display:none (K-11)", window.getComputedStyle(firstCheck).display !== "none");
  firstCheck.checked = true; firstCheck.dispatchEvent(new window.Event("change", { bubbles: true }));
  t("checklist counts", (document.querySelector("#ckCnt")?.textContent || "").includes("1 из"));
  const completeChecklist = () => document.querySelectorAll("input[data-ck]").forEach(i=>{i.checked=true;i.dispatchEvent(new window.Event("change",{bubbles:true}));});
  completeChecklist();
  t("checklist complete on original header", !!document.querySelector("#ckDone .co-good"));
  setv("#ckLine","Gi-Zeta");
  t("checklist new line resets count and verdict", document.querySelector("#ckCnt").textContent.includes("0 из") && !document.querySelector("#ckDone .co-good"));
  completeChecklist();
  setv("#ckSize","500/10");
  t("checklist new size resets count and verdict", document.querySelector("#ckCnt").textContent.includes("0 из") && !document.querySelector("#ckDone .co-good"));
  completeChecklist();
  await clickPart(1); await clickPart(4);
  t("checklist same header retains complete state", !!document.querySelector("#ckDone .co-good") && JSON.parse(window.localStorage.getItem("mr-check")).size==="500/10");
  setv("#ckLine","Savelli");setv("#ckSize","500/12");

  t("monitor default runout", (document.querySelector("#mnVal")?.textContent || "").includes("0,05"), document.querySelector("#mnVal")?.textContent);
  setv("#mnNum", "0.25");
  t("monitor numeric input syncs to STOP", (document.querySelector("#mnZone")?.textContent || "").includes("ОСТАНОВКА"));
  document.querySelector("#mnNom")?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  t("monitor reset nominal works", (document.querySelector("#mnVal")?.textContent || "").includes("0,05"));
  const testTab = [...document.querySelectorAll("#mnTabs .tab")].find(b => b.textContent.includes("Давление проверки"));
  if (testTab) testTab.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  await new Promise(r => setTimeout(r, 40));
  t("monitor test pressure 24,5", (document.querySelector("#mnVal")?.textContent || "").includes("24,5"), document.querySelector("#mnVal")?.textContent);
  // Wave 4: incidents simulator in final module
  t("incidents renders case 1 of 8", (document.querySelector("#inCard")?.textContent || "").includes("Кейс 1 из 8"));
  document.querySelector('[data-incopt="1"]')?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  t("incidents correct choice updates score 1 of 8", (document.querySelector("#inScore")?.textContent || "").includes("1") && (document.querySelector("#inCard")?.textContent || "").includes("Верное решение"));
  document.querySelector("#inReset")?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
}

// corrupt mr-check (non-array JSON) must not break part 4 render (C-1)
{
  window.localStorage.setItem("mr-check", "{}");
  await clickPart(1);
  await clickPart(4);
  t("corrupt mr-check non-array does not crash part4 (C-1)", !!document.querySelector("#mnVal") && !!document.querySelector("#glQ"));
  window.localStorage.removeItem("mr-check");
}

// Ctrl+K works in Russian keyboard layout via e.code === KeyK (K-10)
{
  document.dispatchEvent(new window.KeyboardEvent("keydown", { ctrlKey: true, code: "KeyK", key: "л", bubbles: true }));
  await new Promise(r => setTimeout(r, 40));
  t("Ctrl+K opens search in RU layout (K-10)", !document.querySelector("#searchModal").hidden);
  document.querySelector("#smCloseBtn").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  await new Promise(r => setTimeout(r, 40));
}

// global search (Ctrl+K modal): module navigation + defect navigation
{
  document.querySelector("#searchBtn").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  await new Promise(r => setTimeout(r, 60));
  const smIn = document.querySelector("#smInput");
  smIn.value = "Savelli";
  smIn.dispatchEvent(new window.Event("input", { bubbles: true }));
  await new Promise(r => setTimeout(r, 60));
  const hits = [...document.querySelectorAll(".sm-item")];
  const hit = hits.find(h => h.textContent.includes("Savelli и Gi-Zeta")) || hits[0];
  t("search finds Savelli module", !!hit, document.querySelector("#smResults")?.textContent?.slice(0, 80));
  if (hit) hit.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  await new Promise(r => setTimeout(r, 120));
  t("search navigates to part1 m3", document.body.dataset.part === "1" && !!document.querySelector("section#m3"), document.body.dataset.part);
  document.querySelector("#searchBtn").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  await new Promise(r => setTimeout(r, 60));
  const smIn2 = document.querySelector("#smInput");
  smIn2.value = "Течь по донной пробке";
  smIn2.dispatchEvent(new window.Event("input", { bubbles: true }));
  await new Promise(r => setTimeout(r, 60));
  const hit2 = [...document.querySelectorAll(".sm-item")].find(h => h.textContent.includes("Течь по донной пробке"));
  t("search finds bottom-plug defect", !!hit2, document.querySelector("#smResults")?.textContent?.slice(0, 80));
  if (hit2) hit2.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  await new Promise(r => setTimeout(r, 150));
  const dinp = document.querySelector('[data-widget="defects"] .dsearch');
  t("search defect navigates to part4 catalog", document.body.dataset.part === "4" && !!dinp && dinp.value.includes("донной"), document.body.dataset.part + "/" + (dinp?.value || ""));

  // Search v2: chips, multi-word AND, synonyms, categories, MONITOR/CONTROL indexing, snippets + XSS safety
  document.querySelector("#searchBtn").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  await new Promise(r => setTimeout(r, 40));
  t("search v2 shows quick chips when empty", document.querySelectorAll(".sm-chip").length >= 5);
  const smIn3 = document.querySelector("#smInput");
  smIn3.value = "давление ГОСТ";
  smIn3.dispatchEvent(new window.Event("input", { bubbles: true }));
  await new Promise(r => setTimeout(r, 40));
  t("search v2 multi-word AND finds hits", document.querySelectorAll(".sm-item").length >= 3, String(document.querySelectorAll(".sm-item").length));
  t("search v2 renders highlighted <mark> snippets", document.querySelectorAll(".sm-item mark").length >= 1);
  // Category filter: only Defects
  const defCatBtn = document.querySelector('[data-smcat="def"]');
  if (defCatBtn) defCatBtn.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  await new Promise(r => setTimeout(r, 30));
  t("search v2 category filter narrows to defects", [...document.querySelectorAll(".sm-item .kind")].every(k => k.textContent === "Дефект"));
  const allCatBtn = document.querySelector('[data-smcat="all"]');
  if (allCatBtn) allCatBtn.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  await new Promise(r => setTimeout(r, 30));
  // Synonyms: Russian "савелли" -> Savelli, "эмульсия" -> СОЖ
  smIn3.value = "савелли";
  smIn3.dispatchEvent(new window.Event("input", { bubbles: true }));
  await new Promise(r => setTimeout(r, 40));
  t("search v2 synonym савелли -> Savelli", [...document.querySelectorAll(".sm-item")].some(h => h.textContent.includes("Savelli")));
  smIn3.value = "эмульсия";
  smIn3.dispatchEvent(new window.Event("input", { bubbles: true }));
  await new Promise(r => setTimeout(r, 40));
  t("search v2 synonym эмульсия -> СОЖ", [...document.querySelectorAll(".sm-item")].some(h => h.textContent.includes("СОЖ")));
  // CONTROL & MONITOR indexing
  smIn3.value = "Монитор Падение давления";
  smIn3.dispatchEvent(new window.Event("input", { bubbles: true }));
  await new Promise(r => setTimeout(r, 40));
  const monHit = [...document.querySelectorAll(".sm-item")].find(h => h.textContent.includes("Монитор") && h.textContent.includes("Падение давления"));
  t("search v2 indexes MONITOR", !!monHit, document.querySelector("#smResults")?.textContent?.slice(0, 120));
  if (monHit) monHit.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  await new Promise(r => setTimeout(r, 120));
  t("search v2 monitor hit switches #mnTabs to drop", document.querySelector('#mnTabs [data-m="drop"]')?.classList.contains("on"));
  // CONTROL indexing + XSS safety in empty state
  document.querySelector("#searchBtn").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  await new Promise(r => setTimeout(r, 40));
  smIn3.value = "MSA способности";
  smIn3.dispatchEvent(new window.Event("input", { bubbles: true }));
  await new Promise(r => setTimeout(r, 40));
  t("search v2 indexes CONTROL questions", [...document.querySelectorAll(".sm-item .kind")].some(k => k.textContent === "Контроль"));
  smIn3.value = "<img src=x onerror=1>";
  smIn3.dispatchEvent(new window.Event("input", { bubbles: true }));
  await new Promise(r => setTimeout(r, 30));
  t("search v2 escapes XSS query", document.querySelectorAll("#smResults img").length === 0);
  document.querySelector("#smCloseBtn").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  await new Promise(r => setTimeout(r, 30));
}

// a11y probes per part: unlabeled controls, heading-order skips, duplicate ids
for (const pid of [1, 2, 3, 4]) {
  document.querySelector(`[data-part-btn="${pid}"]`).dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  await new Promise(r => setTimeout(r, 120));
  const controls = [...document.querySelectorAll("#main input, #main select")].filter(el => el.type !== "hidden");
  const unlabeled = controls.filter(el => {
    if (el.getAttribute("aria-label")) return false;
    if (el.id && document.querySelector(`label[for="${el.id}"]`)) return false;
    if (el.closest("label")) return false;
    return true;
  });
  t(`a11y part${pid}: unlabeled controls 0`, unlabeled.length === 0, unlabeled.map(el => el.id || el.type).join(","));
  const heads = [...document.querySelectorAll("#main h2, #main h3, #main h4")].map(h => +h.tagName[1]);
  let skip = false, prev = 0;
  for (const lv of heads) { if (prev && lv > prev + 1) skip = true; prev = lv; }
  t(`a11y part${pid}: heading order`, !skip, heads.join(","));
  const activeTab = document.querySelector(`[data-part-btn="${pid}"]`);
  t(`a11y part${pid}: aria-current page`, activeTab?.getAttribute("aria-current") === "page");
  const ids = [...document.querySelectorAll("#main [id]")].map(el => el.id);
  const dup = [...new Set(ids.filter((v, i) => ids.indexOf(v) !== i))];
  t(`a11y part${pid}: no duplicate ids`, dup.length === 0, dup.join(","));
}

// print v2: beforeprint/afterprint + cheat sheet + checklist + exam blank
{
  document.querySelectorAll("details.hint").forEach(d => d.open = false);
  window.dispatchEvent(new window.Event("beforeprint"));
  const all = document.querySelectorAll("details.hint");
  const opened = [...all].filter(d => d.open).length;
  t("beforeprint opens all details", all.length > 0 && opened === all.length, `${opened}/${all.length}`);
  window.dispatchEvent(new window.Event("afterprint"));
  const reclosed = [...all].filter(d => !d.open).length;
  t("afterprint restores closed details", reclosed === all.length, `${reclosed}/${all.length}`);

  document.querySelector("#printBtn").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  t("print v2 modal opens", !document.querySelector("#printModal").hidden);
  document.querySelector('[data-pm="cheat"]').dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  t("print v2 cheat sheet renders R1/R2 and summaries", document.body.classList.contains("print-sheet") && document.querySelector("#printSheet").textContent.includes("Цеховая шпаргалка A4") && document.querySelector("#printSheet").textContent.includes("Справочник R1"));
  window.dispatchEvent(new window.Event("afterprint"));
  t("print v2 afterprint clears printSheet", !document.body.classList.contains("print-sheet") && document.querySelector("#printSheet").innerHTML === "");

  document.querySelector("#printBtn").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  document.querySelector('[data-pm="checklist"]').dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  t("print v2 checklist sheet renders protocol", document.querySelector("#printSheet").textContent.includes("Протокол запуска линии"));
  window.dispatchEvent(new window.Event("afterprint"));

  document.querySelector("#printBtn").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  document.querySelector('[data-pm="exam"]').dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  t("print v2 exam blank hides answers", document.querySelector("#printSheet").textContent.includes("Бланк аттестации") && document.querySelectorAll("#printSheet .ps-ans").length >= 6);
  window.dispatchEvent(new window.Event("afterprint"));
}

// ILL-05.2. Навигация, остановка таймера и печать не сбрасывают выбранный кадр.
for (const [part,figs] of [[2,[9]],[3,[11,12]]]) {
  await clickPart(part);
  for (const n of figs) {
    const frame = document.querySelector('#main .iProcess[data-fig="' + n + '"]');
    const btn = name => frame.querySelector('[data-scene="' + name + '"]');
    const steps = frame.querySelectorAll("[data-event]");
    const at = i => +frame.dataset.index === i && steps[i].getAttribute("aria-pressed") === "true";
    t("FIG " + n + " · старт вручную", at(0) && btn("back").getAttribute("aria-disabled") === "true");
    btn("forward").focus();
    btn("forward").click();
    t("FIG " + n + " · шаг и фокус", at(1) && document.activeElement === btn("forward"));
    if (n === 9) {
      frame.querySelector('[data-hand="1"]').click();
      t("MW09 · смена торца без сдвига кадра", at(1) && frame.querySelector(".iArt").textContent.includes("Справа · LH") &&
        frame.querySelector(".iArt").textContent.includes("Против часовой") && frame.querySelector(".iArt").textContent.includes("влево"));
      frame.querySelector('[data-hand="0"]').click();
    }
    steps[steps.length-1].click();
    t("FIG " + n + " · конец", at(steps.length-1) && btn("forward").getAttribute("aria-disabled") === "true");
    btn("play").click();
    t("FIG " + n + " · повтор", at(0) && btn("play").textContent.includes("Пауза"));
    btn("play").click();
    steps[2].click();
    btn("back").click();
    t("FIG " + n + " · шаг назад", at(1) && btn("play").textContent.includes("Пуск"));
    btn("restart").click();
    t("FIG " + n + " · сброс", at(0));
    steps[2].click();
    btn("play").click();
    window.dispatchEvent(new window.Event("beforeprint"));
    t("FIG " + n + " · печатные кадры", frame.querySelectorAll(".iPrint .iSheet").length === 6 &&
      !!frame.querySelector(".iPrint table") && btn("play").textContent.includes("Пуск"));
    window.dispatchEvent(new window.Event("afterprint"));
    t("FIG " + n + " · возврат", at(2) && !frame.querySelector(".iPrint svg"));
  }
}
await clickPart(2);
t("ILL-05.2 · возврат в модуль", document.querySelector("#main .iProcess").dataset.index === "2");

{
// ILL-06. Выбор сохраняется после печати и перехода в другую часть.
  const cutsByPart={"1": [2], "2": [5, 6, 8], "3": [15], "4": [17]};
  const cutPart=async id=>{
    document.querySelector(`[data-part-btn="${id}"]`).click();
    await new Promise(resolve=>setTimeout(resolve,150));
  };
  for(const [part,numbers] of Object.entries(cutsByPart)){
    await cutPart(part);
    for(const n of numbers){
      const f=document.querySelector(`#main .iCut[data-fig="${n}"]`);
      const buttons=[...f.querySelectorAll('[data-cut]')];
      const count=Math.max(1,buttons.length);
      for(const b of buttons){
        b.focus();
        b.click();
        t('ILL-06 · выбор '+n+' · '+b.textContent,document.activeElement===b &&
          b.getAttribute('aria-pressed')==='true' && f.querySelector('.iSummary strong').textContent===b.textContent);
      }
      window.dispatchEvent(new window.Event("beforeprint"));
      t('ILL-06 · печать '+n,f.querySelectorAll('.iPrint .iPair').length===count);
      window.dispatchEvent(new window.Event("afterprint"));
      t('ILL-06 · возврат '+n,!f.querySelector('.iPrint svg') &&
        (!buttons.length || buttons[count-1].getAttribute('aria-pressed')==='true'));
    }
  }
  for(const [part,numbers] of Object.entries(cutsByPart)){
    await cutPart(part);
    for(const n of numbers){
      const options=document.querySelectorAll(`#main .iCut[data-fig="${n}"] [data-cut]`);
      if(options.length)t('ILL-06 · выбор после перехода '+n,options[options.length-1].getAttribute('aria-pressed')==='true');
    }
  }
}

{
// ILL-07. Выбор сохраняется после печати и перехода в другую часть.
  const cutsByPart={"1": [1], "2": [10], "3": [13]};
  const cutPart=async id=>{
    document.querySelector(`[data-part-btn="${id}"]`).click();
    await new Promise(resolve=>setTimeout(resolve,150));
  };
  for(const [part,numbers] of Object.entries(cutsByPart)){
    await cutPart(part);
    for(const n of numbers){
      const f=document.querySelector(`#main .iGraph[data-fig="${n}"]`);
      const buttons=[...f.querySelectorAll('[data-cut]')];
      const count=Math.max(1,buttons.length);
      for(const b of buttons){
        b.focus();
        b.click();
        t('ILL-07 · выбор '+n+' · '+b.textContent,document.activeElement===b &&
          b.getAttribute('aria-pressed')==='true' && f.querySelector('.iSummary strong').textContent===b.textContent);
      }
      window.dispatchEvent(new window.Event("beforeprint"));
      t('ILL-07 · печать '+n,f.querySelectorAll('.iPrint .iPair').length===count);
      window.dispatchEvent(new window.Event("afterprint"));
      t('ILL-07 · возврат '+n,!f.querySelector('.iPrint svg') &&
        (!buttons.length || buttons[count-1].getAttribute('aria-pressed')==='true'));
    }
  }
  for(const [part,numbers] of Object.entries(cutsByPart)){
    await cutPart(part);
    for(const n of numbers){
      const options=document.querySelectorAll(`#main .iGraph[data-fig="${n}"] [data-cut]`);
      if(options.length)t('ILL-07 · выбор после перехода '+n,options[options.length-1].getAttribute('aria-pressed')==='true');
    }
  }
}

{
// ILL-08. Выбор сохраняется после печати и перехода в другую часть.
  const cutsByPart={"1": [3, 4], "3": [14], "4": [16, 18]};
  const cutPart=async id=>{
    document.querySelector(`[data-part-btn="${id}"]`).click();
    await new Promise(resolve=>setTimeout(resolve,150));
  };
  for(const [part,numbers] of Object.entries(cutsByPart)){
    await cutPart(part);
    for(const n of numbers){
      const f=document.querySelector(`#main .iGraph[data-fig="${n}"]`);
      const buttons=[...f.querySelectorAll('[data-cut]')];
      const count=Math.max(1,buttons.length);
      for(const b of buttons){
        b.focus();
        b.click();
        t('ILL-08 · выбор '+n+' · '+b.textContent,document.activeElement===b &&
          b.getAttribute('aria-pressed')==='true' && f.querySelector('.iSummary strong').textContent===b.textContent);
      }
      window.dispatchEvent(new window.Event("beforeprint"));
      t('ILL-08 · печать '+n,f.querySelectorAll('.iPrint .iPair').length===count);
      window.dispatchEvent(new window.Event("afterprint"));
      t('ILL-08 · возврат '+n,!f.querySelector('.iPrint svg') &&
        (!buttons.length || buttons[count-1].getAttribute('aria-pressed')==='true'));
    }
  }
  for(const [part,numbers] of Object.entries(cutsByPart)){
    await cutPart(part);
    for(const n of numbers){
      const options=document.querySelectorAll(`#main .iGraph[data-fig="${n}"] [data-cut]`);
      if(options.length)t('ILL-08 · выбор после перехода '+n,options[options.length-1].getAttribute('aria-pressed')==='true');
    }
  }
}

t("ILL-09 · modules, links, widgets and print", await verifyIllustrations(document) === 18);

// GA-01/02/08. The media query above emulates the collapsible table of contents.
{
  const find = selector => document.querySelector(selector);
  const toc = find("#tocBtn"), sidebar = find("#sidebar");
  const key = (element, value) => element.dispatchEvent(new window.KeyboardEvent("keydown", {
    key: value, bubbles: true, cancelable: true
  }));
  const tabs = Array.from(document.querySelectorAll("#partTabs [data-part-btn]"));
  const folded = () => !document.body.classList.contains("toc-open") &&
    sidebar.hasAttribute("inert") && toc.getAttribute("aria-expanded") === "false";
  t("GA-08 · named disclosure", folded() && toc.getAttribute("aria-label")?.includes("Оглавление") &&
    toc.getAttribute("aria-controls") === sidebar.id);
  tabs[0].focus();
  for (const [code, index] of [["ArrowLeft", 3], ["ArrowRight", 0], ["End", 3], ["Home", 0]]) {
    key(document.activeElement, code);
    t("GA-01 · " + code, document.activeElement === tabs[index]);
  }
  for (const [index, tab] of tabs.entries()) {
    tab.focus();
    tab.click();
    t("GA-01 · part " + (index + 1), document.activeElement === tab &&
      tab.matches('.on[aria-current="page"]') && document.querySelectorAll("#partTabs [aria-current]").length === 1);
  }
  for (const action of ["Escape", "scrim", "toggle", "link"]) {
    toc.focus();
    toc.click();
    t("GA-08 · open before " + action, !sidebar.hasAttribute("inert") &&
      toc.getAttribute("aria-expanded") === "true" && sidebar.contains(document.activeElement));
    if (action === "Escape") key(document.activeElement, "Escape");
    if (action === "scrim") find("#scrim").click();
    if (action === "toggle") toc.click();
    if (action === "link") {
      const link = find('#sideNav a[data-go*="|m"]');
      link.click();
      t("GA-02 · module address", window.location.hash === link.getAttribute("href"));
    }
    t("GA-08 · " + action + " closes and restores focus", folded() && document.activeElement === toc);
  }
}

console.log("jsdom errors:", errors.slice(0, 5));
t("no jsdom errors", errors.length === 0, errors[0] || "");
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
