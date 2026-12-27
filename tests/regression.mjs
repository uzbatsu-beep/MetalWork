import fs from "node:fs";
import vm from "node:vm";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const html = fs.readFileSync(path.join(root, "MechRad.html"), "utf8");
let pass = 0, fail = 0;
const t = (name, cond, extra = "") => { if (cond) { pass++; } else { fail++; console.log("FAIL:", name, extra); } };

const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
const main = scripts[scripts.length - 1];

try { new vm.Script(main); pass++; } catch (e) { fail++; console.log("FAIL main syntax:", e.message); }
try { new vm.Script(scripts[0]); pass++; } catch (e) { fail++; console.log("FAIL early syntax:", e.message); }

const cut = main.indexOf("/* ---------- widget state ---------- */");
t("data segment found", cut > 0);
const dataCode = main.slice(main.indexOf('"use strict";'), cut) +
  "\n;globalThis.__x={PARTS,FIGS,CONTROL,DEFECTS,DGROUPS,GLOSSARY,GLOSSARY_EN,MONITOR,CHECKLIST};";
let X = null;
try { const ctx = {}; vm.runInNewContext(dataCode, ctx); X = ctx.__x; pass++; }
catch (e) { fail++; console.log("FAIL data eval:", e.message); }

if (X) {
  const { PARTS, FIGS, CONTROL, DEFECTS, DGROUPS, GLOSSARY, GLOSSARY_EN, MONITOR, CHECKLIST } = X;
  t("4 parts", PARTS.length === 4);
  t("part ids 1..4", PARTS.map(p => p.id).join(",") === "1,2,3,4");

  let dup = [];
  for (const p of PARTS) {
    const ids = [...p.modules.map(m => m.id), p.summary.id];
    if (new Set(ids).size !== ids.length) dup.push(`p${p.id}`);
    for (const [, items] of p.nav) for (const [id] of items) {
      if (!ids.includes(id)) { fail++; console.log(`FAIL nav anchor p${p.id}: ${id}`); }
      else pass++;
    }
    t(`summary p${p.id}`, !!p.summary.title && p.summary.cols.length >= 3);
  }
  t("no dup module ids", dup.length === 0, dup.join(","));

  for (const p of PARTS) for (const m of p.modules) {
    if (m.id.startsWith("ref-") || m.id === "final") continue;
    const c = CONTROL[m.id];
    t(`CONTROL ${m.id}`, !!c && c.g.length === 2 && c.q.length === 3 && c.q.every(([q, a]) => q.length > 5 && a.length > 10));
  }

  const figRefs = new Set([...html.matchAll(/\bFIG\(\s*(\d+)\s*,/g)].map(m => +m[1]));
  for (const n of figRefs) {
    t(`FIG ${n} exists`, typeof FIGS[n] === "function");
    if (FIGS[n]) {
      let svg = "";
      try { svg = FIGS[n](); } catch (e) { fail++; console.log(`FAIL FIG ${n} render:`, e.message); continue; }
      t(`FIG ${n} svg ok`, svg.includes("<svg") && !svg.includes("undefined") && !svg.includes("NaN"));
      t(`FIG ${n} no numeric dasharray`, !/stroke-dasharray="\d+(\.\d+)?"/.test(svg));
      t(`FIG ${n} no bare sL attr`, !/<rect[^>]*\ssL[\s/>]/.test(svg));
    }
  }
  for (const k of Object.keys(FIGS)) t(`FIG ${k} used`, figRefs.has(+k));
  t("figures exactly 18", Object.keys(FIGS).length === 18, String(Object.keys(FIGS).length));
  const figSeq = [...html.matchAll(/\bFIG\(\s*(\d+)\s*,/g)].map(m => +m[1]);
  t("FIG reading order 1..N", figSeq.join(",") === [...figSeq].sort((a, b) => a - b).join(",") && figSeq.every((v, i) => v === i + 1), figSeq.join(","));
  const figDefs = [...main.matchAll(/^(\d+):\(\)=>/gm)].map(m => +m[1]);
  t("FIG definitions in numeric order", figDefs.join(",") === figDefs.map((_, i) => i + 1).join(","), figDefs.join(","));

  const widRefs = new Set([...html.matchAll(/\bWID\(\s*"(\w+)"/g)].map(m => m[1]));
  const wstart = main.indexOf("const WIDGETS={");
  const wkeys = new Set([...main.slice(wstart).matchAll(/\n(\w+)\(root\)\{/g)].map(m => m[1]));
  for (const w of widRefs) t(`WID ${w} implemented`, wkeys.has(w), [...wkeys].join(","));
  for (const w of wkeys) t(`widget ${w} used`, widRefs.has(w));
  t("widgets exactly 15", wkeys.size === 15, String(wkeys.size));

  const anchorsByPart = {};
  for (const p of PARTS) anchorsByPart[p.id] = new Set([...p.modules.map(m => m.id), p.summary.id]);
  for (const m of html.matchAll(/href="#p(\d)-([\w-]+)"/g)) {
    const [, pid, a] = m;
    t(`xref p${pid}-${a}`, anchorsByPart[pid]?.has(a), "");
  }
  const xrefs = [...main.matchAll(/\bxref\(\s*(\d+)\s*,\s*"([\w-]+)"/g)];
  t("xref helper links present", xrefs.length >= 5, String(xrefs.length));
  for (const [, pid, a] of xrefs) {
    t(`xref() p${pid}-${a}`, anchorsByPart[pid]?.has(a), "");
  }

  t("defects exactly 24", DEFECTS.length === 24, String(DEFECTS.length));
  for (const d of DEFECTS) {
    t(`defect group ${d[0]}`, d[1] in DGROUPS && d[1] !== "all");
    t(`defect fields ${d[0]}`, d.length === 6 && d.every(x => typeof x === "string" && x.length > 3));
  }
  const diagSlice = main.slice(main.indexOf("const DIAG=["));
  const diagNames = [...diagSlice.slice(0, diagSlice.indexOf("];")).matchAll(/\["[^"]+","([^"]+)"]/g)].map(m => m[1]);
  t("diagwiz covers all defects", diagNames.length === DEFECTS.length, `${diagNames.length}/${DEFECTS.length}`);
  t("diagwiz no duplicates", new Set(diagNames).size === diagNames.length);
  for (const d of DEFECTS) t(`diagwiz covers: ${d[0]}`, diagNames.includes(d[0]));

  const termsSlice = main.slice(main.indexOf("const terms="), main.indexOf("];", main.indexOf("const terms=")));
  const linkPairs = [...termsSlice.matchAll(/\["([^"]+)","([^"]+)"]/g)];
  t("linkTerms pairs parsed", linkPairs.length >= 5, String(linkPairs.length));
  for (const [, , q] of linkPairs) {
    const needle = q.toLowerCase();
    const hit = GLOSSARY.some((g, i) => (g[0] + " " + g[1] + " " + (GLOSSARY_EN[i] || "")).toLowerCase().includes(needle));
    t(`linkTerms q -> glossary: ${q}`, hit);
  }

  t("glossary EN parallel, exactly 53", GLOSSARY.length === GLOSSARY_EN.length && GLOSSARY.length === 53,
    `${GLOSSARY.length}/${GLOSSARY_EN.length}`);

  {
    const EXC = ["Pраб", "Pисп"];
    const mixed = [];
    const walk = (v, path) => {
      if (typeof v === "string") {
        let t = v;
        for (const e of EXC) t = t.split(e).join(" ");
        const m = t.match(/(?:[А-Яа-яЁё][A-Za-z]|[A-Za-z][А-Яа-яЁё])/);
        if (m) mixed.push(path + ":" + m[0]);
      } else if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${path}[${i}]`));
      else if (v && typeof v === "object") Object.entries(v).forEach(([k, x]) => walk(x, `${path}.${k}`));
    };
    walk(PARTS, "PARTS"); walk(CONTROL, "CONTROL"); walk(DEFECTS, "DEFECTS");
    walk(GLOSSARY, "GLOSSARY"); walk(GLOSSARY_EN, "GLOSSARY_EN"); walk(CHECKLIST, "CHECKLIST");
    t("no mixed-script typos in book data", mixed.length === 0, mixed.slice(0, 5).join(", "));
  }

  {
    const foreign = [];
    const walkF = (v, path) => {
      if (typeof v === "string") {
        const m = v.match(/[\u0900-\u097F\u4E00-\u9FFF\u0600-\u06FF]/);
        if (m) foreign.push(path + ":" + m[0]);
      } else if (Array.isArray(v)) v.forEach((x, i) => walkF(x, `${path}[${i}]`));
      else if (v && typeof v === "object") Object.entries(v).forEach(([k, x]) => walkF(x, `${path}.${k}`));
    };
    walkF(PARTS, "PARTS"); walkF(CONTROL, "CONTROL"); walkF(DEFECTS, "DEFECTS");
    walkF(GLOSSARY, "GLOSSARY"); walkF(GLOSSARY_EN, "GLOSSARY_EN"); walkF(CHECKLIST, "CHECKLIST");
    t("no foreign-script artifacts in book data", foreign.length === 0, foreign.slice(0, 5).join(", "));
  }

  t("monitor entries", Object.keys(MONITOR).length >= 3 && Object.values(MONITOR).every(m => m.segs.length >= 2 && typeof m.zone === "function"));
  t("monitor testp enforces GOST >=24", MONITOR.testp.zone(23.5) === "stop" && MONITOR.testp.zone(24.0) === "ok");
  t("monitor drop strict thresholds", MONITOR.drop.zone(0) === "ok" && MONITOR.drop.zone(0.06) === "stop");
  for (const [k, m] of Object.entries(MONITOR)) {
    let okSeg = true;
    for (const [a, b, z] of m.segs) {
      const mid = (a + b) / 2;
      const got = m.zone(mid);
      if ((z === "bad" ? "stop" : z) !== got) okSeg = false;
    }
    t(`monitor ${k} segs match zone()`, okSeg);
  }
  t("checklist groups", CHECKLIST.length >= 3 && CHECKLIST.every(g => Array.isArray(g[1]) && g[1].length >= 3));

  // numeric spot checks (independent recomputation of widget/control contracts)
  t("thread rpm G1 vc25 ~239", Math.abs(1000 * 25 / (Math.PI * 33.249) - 239.4) < 0.2, (1000 * 25 / (Math.PI * 33.249)).toFixed(1));
  t("thread D1 min ~30,29", Math.abs((33.249 - 1.280654 * 2.309) - 30.29) < 0.02, (33.249 - 1.280654 * 2.309).toFixed(2));
  t("assembly nipples N12 = 22", 2 * (12 - 1) === 22);
  t("leak GOST 16bar -> 24", Math.abs(Math.max(1.5 * 16, 6) - 24) < 1e-9);
  t("leak EN 16bar -> 20,8", Math.abs(Math.max(1.3 * 16, 5.2) - 20.8) < 1e-9);
  t("banana arc 12x0,04/42*80 ~5,03", Math.abs((0.04 / 42) * 80 * 12 * 11 / 2 - 5.03) < 0.02, ((0.04 / 42) * 80 * 12 * 11 / 2).toFixed(2));
  t("banana bow ~1,15", Math.abs((0.04 / 42) * 80 * 11 * 11 / 8 - 1.15) < 0.02, ((0.04 / 42) * 80 * 11 * 11 / 8).toFixed(2));
  t("torque 200x0,6 = 120", Math.abs(200 * 0.6 - 120) < 1e-9);
  {
    const cpu = (0.20 - 0.06) / (3 * 0.02);
    t("cpk one-sided runout Cpu 2,33", Math.abs(cpu - 2.3333) < 0.001, String(cpu));
    const cp = (80.15 - 79.85) / (6 * 0.03), cpk = Math.min((80.15 - 80.06) / (3 * 0.03), (80.06 - 79.85) / (3 * 0.03));
    t("cpk two-sided width Cp 1,67 Cpk 1,00", Math.abs(cp - 1.6667) < 0.001 && Math.abs(cpk - 1.0) < 1e-9, `${cp}/${cpk}`);
  }
  t("temp false drop 24->20C ~-0,34 bar", Math.abs((24 + 1.013) * (-4) / 297.15 + 0.34) < 0.01, ((24 + 1.013) * (-4) / 297.15).toFixed(2));

  const outIds = new Set([...main.matchAll(/\bout\("(\w+)"/g)].map(m => m[1]));
  const inIds = new Set([...main.matchAll(/id="(\w+)"/g)].map(m => m[1]));
  const collide = [...outIds].filter(id => inIds.has(id));
  t("no out/input id collisions", collide.length === 0, collide.join(","));
}

const vcount = [...html.matchAll(/1\.3 от 18 декабря 2026/g)].length;
t("version 1.3 present x2+", vcount >= 2, String(vcount));
t("no pc-/hpdc- keys left", !/(^|[^a-z])pc-|hpdc-/.test(html));
t("no figProfile remnant", !/figProfile/.test(html));
t("no placeholder markers", !/__[A-Z0-9_]+__/.test(html));

const plan = fs.readFileSync(path.join(root, "DEVELOPMENT_PLAN.md"), "utf8");
const planCurrent = plan.slice(plan.indexOf("## 3. Индекс разделов"));
t("plan has current-state sections", planCurrent.length > 0);
t("plan current catalog 24", planCurrent.includes("Каталог 24 дефектов"));
t("plan current diagwiz 24/24", planCurrent.includes("(24/24)"));
t("plan current glossary 53", planCurrent.includes("из 53"));
t("plan current catalog limit 24", planCurrent.includes("Каталог дефектов (24)"));
t("plan no stale catalog counts", !/14 дефект|14\/14|из 35|Каталог дефектов \(14\)|19 дефект|19\/19|из 55|Каталог дефектов \(19\)/.test(planCurrent));


// ILL-04. Те же функции, которые вызывают рисунки и виджеты пособия.
{
  const start = main.indexOf("const ILL=(()=>{");
  const end = main.indexOf("const FIGS={", start);
  const ill = vm.runInNewContext(main.slice(start, end) + "\nILL");
  const first = ill.stage(), second = ill.stage();
  const ids = s => [...s.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]);
  const check = (condition, message) => t(message, condition);
  check(!/NaN|undefined|Infinity/.test(first) && first.includes('role="img"'), "ILL-04 · роль и конечные координаты");
  check(ids(first).length > 0 && ids(first).every(id => !ids(second).includes(id)), "ILL-04 · независимые SVG для урока и печати");

  const contacts = [...first.matchAll(/data-contact="([^"]+)"/g)].map(m => m[1]).sort();
  check(contacts.join() === "A1,A2,A3,B1,B2,C1", "MW07 · шесть опор без зажима");
  check(first.includes("A2") && first.includes(">F<"), "MW07 · контроль и усилие зажима");

  // ILL-05.2. Все кадры проверяются теми же функциями, что и при перелистывании.
  for (const [n,count] of [[9,5],[11,6],[12,6]]) {
    const prints = ill.printScene(n);
    const frames = Array.from({length:count}, (_,i) => ill.sceneFrame(n,i));
    const together = frames.join("") + prints;
    check(frames.every(s => (s.match(/role="img"/g)||[]).length === 2) &&
      !/NaN|undefined|Infinity/.test(together), "FIG " + n + " · две проекции в каждом кадре");
    check(new Set(ids(together)).size === ids(together).length, "FIG " + n + " · независимые заливки");
    check((prints.match(/class="iSheet"/g)||[]).length === 6 && prints.includes("<table>") &&
      !prints.includes("<button"), "FIG " + n + " · печать без управления");
  }
  check(ill.sceneRow(9,4).join("/") === "360°/2,309/0,25/554,16", "MW09 · ход за 0,25 с");
  check(ill.sceneRow(9,2)[1] === "1,1545", "MW09 · половина шага");
  for (let i=0; i<=5; i++) {
    const frame = ill.sceneFrame(11,i);
    check((frame.match(/data-gasket="1"/g)||[]).length === 1 &&
      frame.includes('data-angle="' + Math.max(0,i-1)*90 + '"'), "MW11 · одна прокладка и угол ключа, кадр " + (i+1));
  }
  check(ill.sceneRow(11,3).join("/") === "180°/1,1545/1,1545/2,309" &&
    ill.sceneRow(11,5).join("/") === "360°/2,309/2,309/4,618", "MW11 · встречные ходы складываются");
  check(ill.sceneRow(12,1).join("/") === "45,5/45,5/45,5/45,5" &&
    ill.sceneRow(12,2).join("/") === "37/37/37/45,5", "MW12 · первое расхождение на втором шаге");
  check(ill.joint(4,1).diff === 3 && ill.sceneFrame(12,4).includes("Опасный перекос"), "MW12 · порог M9");
  check(ill.joint(6,5).gapTop === 4 && !ill.joint(6,6).over && ill.joint(7,6).over, "M9 · предел зазора и перетяг");
// ILL-06. Проверка всех состояний, включая невидимые на экране при печати.
  for(const [n,names] of [[2, ["A · правая", "B · левая"]], [5, ["Граница зачистки"]], [6, ["По расчёту M5", "Сравнить с b = 0"]], [8, ["Трение", "TIG / лазер", "Завальцовка", "Резьба"]], [15, ["Точечный знак"]], [17, ["Дуга", "Винт", "Лесенка"]]]){
    const paper=ill.printCut(n),seen=new Set(ids(paper));
    check(seen.size===ids(paper).length && (paper.match(/class="iPair"/g)||[]).length===names.length,`ILL-06 · ${n} · печать`);
    names.forEach((name,i)=>{
      const s=ill.cutFrame(n,i);
      check(s.includes(name) && paper.includes(name) && (s.match(/role="img"/g)||[]).length>=2,`ILL-06 · ${n} · ${name}`);
      check(ids(s).every(id=>!seen.has(id)) && [...s.matchAll(/url\(#([^)]+)\)/g)].every(m=>ids(s).includes(m[1])),`ILL-06 · ${n} · локальные заливки`);
      check(!/NaN|Infinity|undefined/.test(s+paper) && paper.includes('Проверка'),`ILL-06 · ${n} · геометрия и пояснения`);
    });
  }
const chain=(N,E)=>ill.cutFrame(6,0,{N,E,pitch:80,db:42});
  check(chain(21,0).includes("N = 21 · b = 0") && !/rotate\([1-9]/.test(chain(21,0)), "MW06 · нулевое биение");
  check(chain(4,40).includes("N = 4 · b = 40") && chain(4,40).includes(">b</text>"), "MW06 · клин на стыке");
  check(chain(12,NaN).includes("Проверьте ввод") && !chain(12,NaN).includes("rotate("), "MW06 · ошибочный ввод снимает расчёт");
  check(ill.cutFrame(6,1,{N:6,E:NaN,pitch:80,db:42}).includes("Проверьте ввод"), "MW06 · нет сравнения без исходного биения");

// ILL-07. Проверка всех состояний, включая невидимые на экране при печати.
  for(const [n,names] of [[1, ["Алюминий", "Полный биметалл"]], [10, ["Отверстие", "Готовая резьба"]], [13, ["Заполнение", "Выдержка", "Отвод воды"]]]){
    const paper=ill.printCut(n),seen=new Set(ids(paper));
    check(seen.size===ids(paper).length && (paper.match(/class="iPair"/g)||[]).length===names.length,`ILL-07 · ${n} · печать`);
    names.forEach((name,i)=>{
      const s=ill.cutFrame(n,i);
      check(s.includes(name) && paper.includes(name) && (s.match(/role="img"/g)||[]).length>=2,`ILL-07 · ${n} · ${name}`);
      check(ids(s).every(id=>!seen.has(id)) && [...s.matchAll(/url\(#([^)]+)\)/g)].every(m=>ids(s).includes(m[1])),`ILL-07 · ${n} · локальные заливки`);
      check(!/NaN|Infinity|undefined/.test(s+paper) && paper.includes('Проверка'),`ILL-07 · ${n} · геометрия и пояснения`);
    });
  }
check(ill.cutFrame(1,1).includes('Обход') && ill.printCut(1).includes('MW08'),'MW01 · два маршрута закрытия');
  check(ill.cutFrame(10,0).includes('55°') && ill.cutFrame(10,1).includes('30,291–30,931') && ill.cutFrame(10,0).includes('30,50–30,75'),'MW10 · поле D₁ и сверление');
  check([0,1,2].every(i=>ill.cutFrame(13,i).includes('Учебная схема')),'MW13 · область применения на каждом виде');

// ILL-08. Проверка всех состояний, включая невидимые на экране при печати.
  for(const [n,names] of [[3, ["Алюминий", "Полный биметалл"]], [4, ["Межосевое расстояние"]], [14, ["Падение", "Без падения"]], [16, ["Стык", "Заглушка", "Стенка"]], [18, ["Два средства контроля"]]]){
    const paper=ill.printCut(n),seen=new Set(ids(paper));
    check(seen.size===ids(paper).length && (paper.match(/class="iPair"/g)||[]).length===names.length,`ILL-08 · ${n} · печать`);
    names.forEach((name,i)=>{
      const s=ill.cutFrame(n,i);
      check(s.includes(name) && paper.includes(name) && (s.match(/role="img"/g)||[]).length>=2,`ILL-08 · ${n} · ${name}`);
      check(ids(s).every(id=>!seen.has(id)) && [...s.matchAll(/url\(#([^)]+)\)/g)].every(m=>ids(s).includes(m[1])),`ILL-08 · ${n} · локальные заливки`);
      check(!/NaN|Infinity|undefined/.test(s+paper) && paper.includes('Проверка'),`ILL-08 · ${n} · геометрия и пояснения`);
    });
  }
  check(ill.cutFrame(3,0).includes('Вода ↔ Al–Si')&&ill.cutFrame(3,1).includes('Вода ↔ Сталь'),'MW03 · материал контакта');
  check(ill.cutFrame(4).includes('350 мм')&&ill.cutFrame(4).includes('500 мм'),'MW04 · общая база');
  check(ill.cutFrame(14,0).includes('ΔP &gt; 0')&&ill.cutFrame(14,1).includes('ΔP = 0'),'MW14 · отсчёты A–B');

}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
