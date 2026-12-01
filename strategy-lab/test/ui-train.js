// Copyright (c) 2026 Zechen Bian. All rights reserved. 版权所有，保留所有权利。
// Not open source. See LICENSE at the repository root. 非开源，详见仓库根目录 LICENSE。
// 训练调试实验室（train/index.html）的界面测试：总览、八步的阶梯（只开放已有的步骤）、第 1 步的三个实验能操作并给出对的读数、
// 预测没填完不能锁定、锁定后放出答案对照和讲解且不能再改、"复制我的答案"的文字、刷新后进度还在；电脑和手机宽度都不能有横向滚动条，
// 页面不能报错、不能向外发请求（字体除外）。网站版没接入 AI 时右栏给出去机器学习实验室接入的说明；
// 在 Claude 里打开的版本（dist/train-preview.html，装一个假的 window.claude）：锁定之前发给 AI 的材料里没有答案和隐藏的曲率，锁定之后有。
// 用法：node test/ui-train.js        （先 python3 build.py）
const http = require("http"), fs = require("fs"), path = require("path");
function need(name, fallback) { try { return require(name); } catch (e) { return require(fallback); } }
const { chromium } = need("playwright", "/opt/npm-tools/node_modules/playwright");
const { ok, section, done } = require("./harness.js");
const ROOT = path.join(__dirname, "..");
const PAGES = { "/train/": path.join(ROOT, "train/index.html"), "/claude/": path.join(ROOT, "dist/train-preview.html") };

function staticServer() {
  const s = http.createServer((req, res) => {
    let u = req.url.split("?")[0].split("#")[0]; if (u.endsWith("/index.html")) u = u.slice(0, -10);
    if (PAGES[u]) { res.writeHead(200, { "content-type": "text/html; charset=utf-8" }); res.end(fs.readFileSync(PAGES[u])); } else { res.writeHead(404); res.end(); }
  });
  return new Promise((r) => s.listen(0, "127.0.0.1", () => r({ port: s.address().port, close: () => new Promise((q) => s.close(q)) })));
}
/** 假的 window.claude：只认 "sample"；记下每次收到的材料，回答分三段流出来 */
const MOCK = () => {
  const calls = window.__calls = [];
  async function sample(input, opts) {
    calls.push(input.map((m) => m.content).join("\n\n"));
    const text = "先看“这一步 w 乘了”那一列：它和 $\\eta$ 是什么关系？";
    for (let i = 1; i <= 3; i++) { await new Promise((r) => setTimeout(r, 30)); if (opts && opts.signal && opts.signal.aborted) throw { code: "cancelled" }; if (opts && opts.onText) opts.onText({ text: text.slice(0, Math.ceil(text.length * i / 3)), delta: "" }); }
    return { text };
  }
  window.claude = { use: (name) => new Promise((r) => setTimeout(() => r(name === "sample" ? sample : null), 30)) };
};

(async () => {
  for (const k in PAGES) if (!fs.existsSync(PAGES[k])) { console.log("CRASH: 没有 " + PAGES[k] + "，先 python3 build.py"); process.exit(1); }
  const web = await staticServer(), browser = await chromium.launch(), logs = [], external = [];
  const URL0 = "http://127.0.0.1:" + web.port;
  async function newPage(viewport, init) {
    const ctx = await browser.newContext({ viewport: viewport || { width: 1440, height: 920 } });
    if (init) await ctx.addInitScript(init);
    const page = await ctx.newPage();
    page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource: net::ERR_(FAILED|TUNNEL)/.test(m.text())) logs.push("[console] " + m.text()); });
    page.on("pageerror", (e) => logs.push("[pageerror] " + e.message));
    await page.route((u) => /^https?:$/.test(u.protocol) && u.hostname !== "127.0.0.1", (r) => { external.push(new URL(r.request().url()).hostname); r.abort(); });
    return { ctx, page };
  }
  const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth + Math.max(0, document.getElementById("paneRes").scrollWidth - document.getElementById("paneRes").clientWidth));
  /** 对数滑块（0..1000）设到 v */
  const setLog = (page, id, lo, hi, v) => page.evaluate(([id, lo, hi, v]) => { const s = document.getElementById(id); s.value = String(Math.round(1000 * (Math.log10(v) - Math.log10(lo)) / (Math.log10(hi) - Math.log10(lo)))); s.dispatchEvent(new Event("input")); }, [id, lo, hi, v]);
  const state = (page) => page.evaluate(() => JSON.parse(localStorage.getItem("ql.train.v1") || "{}"));
  const text = (page, sel) => page.evaluate((s) => { const e = document.querySelector(s); return e ? e.textContent : null; }, sel);
  try {
    const { ctx, page } = await newPage();
    section("总览和八步");
    await page.goto(URL0 + "/train/"); await page.waitForSelector("#btnStart");
    ok(/训练调试实验室/.test(await page.title()), "标题对");
    const left = await page.evaluate(() => ({ items: document.querySelectorAll("#paneCtl [data-step]").length, open: document.querySelectorAll("#paneCtl button[data-step]").length, off: document.querySelectorAll("#paneCtl .tr-item.off").length, tex: document.querySelectorAll("#paneCtl .tex.done").length }));
    ok(left.items === 8 && left.open === 1 && left.off === 7, "左栏八步，只开放第 1 步", left);
    ok(left.tex >= 2, "左栏的公式排好了", left.tex);
    ok(/五环|参照值/.test(await text(page, "#paneRes")), "总览讲了共用的调试逻辑");
    ok(/All rights reserved/.test(await text(page, ".tr-foot")), "页脚有版权声明");
    ok(await overflow(page) <= 0, "总览：没有横向滚动条");

    section("第 1 步：三个实验");
    await page.click("#btnStart"); await page.waitForSelector("#exp-1c .tr-tiles");
    const r1 = await page.evaluate(() => ({ exps: document.querySelectorAll(".tr-exp").length, sim: document.querySelectorAll(".tr-dtag.sim").length, real: document.querySelectorAll(".tr-dtag.real").length,
      charts: Array.from(document.querySelectorAll(".tr-chart canvas")).filter((c) => c.width > 50).length, cv: Array.from(document.querySelectorAll("canvas.tr-cv")).filter((c) => c.width > 50).length,
      tex: document.querySelectorAll("#paneRes .tex.done").length, raw: Array.from(document.querySelectorAll("#paneRes .md")).filter((m) => /\$[^$]+\$/.test(m.textContent) && !m.querySelector(".tex")).length,
      top: document.getElementById("topStep").textContent }));
    ok(r1.exps === 3, "三个实验", r1.exps);
    ok(r1.sim === 2 && r1.real === 1, "数据标签：两个模拟、一个真实", r1);
    ok(r1.charts === 2 && r1.cv === 2, "两张损失曲线、两张画布", r1);
    ok(r1.tex > 10 && r1.raw === 0, "公式都排好了", r1);
    ok(/第 1 步/.test(r1.top), "顶栏写着第 1 步", r1.top);
    ok(!(await page.$("#afterLock")), "锁定之前没有讲解");

    const lam = (await state(page)).steps["1"].lam;
    ok([0.5, 0.8, 1.25, 1.6, 2.5].indexOf(lam) >= 0, "1a：曲率随机抽到了一个", lam);
    await setLog(page, "eta1", 0.05, 5, 1 / lam); await page.click("#btnStep1");
    ok(Math.abs(+(await text(page, ".tr-log tr:last-child td:nth-child(2)")).replace("\u2212", "-")) < 0.1, "1a：η = 1/λ 时一步到谷底");
    await setLog(page, "eta1", 0.05, 5, 1.5 / lam); await page.click("#btnStep10");
    await setLog(page, "eta1", 0.05, 5, Math.min(4.9, 2.3 / lam)); await page.click("#btnStep10");
    const seen = (await state(page)).steps["1"].seen;
    ok(seen.one && seen.zig && seen.div, "1a：三种走法都记下了", seen);
    ok(await page.evaluate(() => document.querySelectorAll(".tr-checks li.ok").length >= 3), "1a：清单打了勾");
    ok(await page.evaluate(() => !document.querySelector(".tr-cvmsg").hidden), "1a：飞出画面时有提示");
    await page.fill("#lamGuess", String(lam * 1.05)); await page.click("#btnGuess");
    ok(/很接近/.test(await text(page, ".tr-guess-out")), "1a：估计得近时说很接近");

    for (const k of [10, 100, 1000]) { await page.click('#exp-1b .chip[data-v="' + k + '"]'); await setLog(page, "eta2", 0.01, 3, 2 / (1 + 1 / k) * 0.999); }
    const best = (await state(page)).steps["1"].best;
    ok(best[10] <= 13 && best[100] <= 110 && best[1000] <= 1100, "1b：最好的学习率附近，步数接近理论最好（11 / 100 / 981）", best);
    ok(best[1000] / best[100] > 7 && best[1000] / best[100] < 14, "1b：κ 大 10 倍，步数约多 10 倍");
    const v0 = +(await text(page, "#exp-1b .tr-val")); await page.click("#eta2-up"); const v1 = +(await text(page, "#exp-1b .tr-val"));
    ok(Math.abs(v1 / v0 - 1.01) < 0.002, "1b：“+”把学习率调大 1%", [v0, v1]);
    await setLog(page, "eta2", 0.01, 3, 2.5);
    ok(/到不了/.test(await text(page, "#exp-1b .tr-tiles")) && /越跳越远/.test(await text(page, "#exp-1b .tr-status")), "1b：η > 2 时到不了");

    await page.click('#exp-1c .chip[data-v="std"]'); await setLog(page, "eta3", 1e-9, 3, 0.5);
    ok(/0\.754 \/ 0\.754/.test(await text(page, "#exp-1c .tr-tiles")), "1c：标准化以后 500 步到最好的拟合（R² 0.754）", await text(page, "#exp-1c .tr-tiles"));
    await page.click('#exp-1c .chip[data-v="center"]');
    ok(/R² 小于 0/.test(await text(page, "#exp-1c .tr-status")), "1c：只减均值、学习率很小时 R² 为负，有一句说明", await text(page, "#exp-1c .tr-status"));
    await page.click('#exp-1c .chip[data-v="raw"]'); await setLog(page, "eta3", 1e-9, 3, 1e-6);
    ok(/发散了/.test(await text(page, "#exp-1c .tr-tiles")), "1c：原始单位、η = 1e-6 发散");
    await setLog(page, "eta3", 1e-9, 3, 3e-7);
    const raw = (await state(page)).steps["1"].best3.raw;
    ok(raw > 0.01 && raw < 0.08, "1c：原始单位最好也只到几个百分点", raw);
    ok(await overflow(page) <= 0, "第 1 步：没有横向滚动条");

    section("预测与锁定");
    await page.click("#btnLock");
    ok(await page.evaluate(() => Array.from(document.querySelectorAll(".tr-err")).filter((e) => e.textContent).length === 4) && !(await page.$("#afterLock")), "没填完不能锁定，四道必答题都提示了");
    await page.check("#q-p1-B"); await page.fill("#q-p2-in", "10倍"); await page.check("#q-p3-A"); await page.check("#q-p4-B"); await page.fill("#q-p5-in", "先看会不会爆，再看最平的方向");
    await page.click("#btnLock"); await page.waitForSelector("#afterLock");
    const a = await page.evaluate(() => ({ ok: document.querySelectorAll(".tr-arow.ok").length, no: document.querySelectorAll(".tr-arow.no").length, dis: Array.from(document.querySelectorAll("#predBlock input, #predBlock textarea")).every((x) => x.disabled),
      lock: !!document.getElementById("btnLock"), lead: document.querySelector("#afterLock .tr-lead").textContent, card: !!document.querySelector(".tr-card table"), reveal: document.querySelector(".tr-reveal").textContent,
      badge: document.querySelector('#paneCtl [data-step="1"] .tr-badge').textContent }));
    ok(a.ok === 3 && a.no === 1 && /3 \/ 4/.test(a.lead), "答案对照：对 3 题、错 1 题（“10倍”也认）", a);
    ok(a.dis && !a.lock, "锁定以后不能再改");
    ok(a.card, "调试卡在");
    ok(a.reveal.indexOf("λ=" + lam) >= 0 || a.reveal.indexOf(String(lam)) >= 0, "揭晓了隐藏的曲率");
    ok(/已锁定/.test(a.badge), "左栏标成已锁定", a.badge);
    await page.click("#btnCopy"); await page.waitForSelector(".tr-copytext");
    const copied = await page.evaluate(() => document.querySelector(".tr-copytext").value);
    ok(/第 1 步/.test(copied) && /✓/.test(copied) && /✗（答案 B）/.test(copied) && /我还想问/.test(copied) && /1c：500 步后/.test(copied), "复制的文字：步骤、对错、实验记录、留了提问的地方");
    ok(await overflow(page) <= 0, "锁定以后：没有横向滚动条");

    section("刷新以后进度还在");
    await page.reload(); await page.waitForSelector("#afterLock");
    ok(/第 1 步/.test(await text(page, "#topStep")) && (await state(page)).steps["1"].lam === lam, "还在第 1 步、锁定着、曲率没变");

    section("网站版没接入 AI");
    await page.click("#btnAI");
    const off = await page.evaluate(() => ({ shown: !document.getElementById("aiOff").hidden, text: document.getElementById("aiOff").textContent, link: (document.querySelector("#aiOff a") || {}).getAttribute && document.querySelector("#aiOff a").getAttribute("href"), dis: document.getElementById("aiSend").disabled }));
    ok(off.shown && /机器学习实验室/.test(off.text) && off.link === "../ml/" && off.dis, "右栏说明去机器学习实验室接入，发送按钮不可用", off);
    await ctx.close();

    section("手机宽度");
    const m = await newPage({ width: 390, height: 844 });
    await m.page.goto(URL0 + "/train/"); await m.page.waitForSelector("#btnStart");
    ok(await overflow(m.page) <= 0, "总览：没有横向滚动条");
    await m.page.click('#tabs [data-tab="ctl"]');
    ok(await m.page.evaluate(() => getComputedStyle(document.getElementById("paneCtl")).display !== "none" && getComputedStyle(document.getElementById("paneRes")).display === "none"), "“八步”标签显示左栏");
    await m.page.click('#paneCtl button[data-step="1"]'); await m.page.waitForSelector("#exp-1c .tr-tiles");
    ok(await m.page.evaluate(() => document.getElementById("app").dataset.tab === "res"), "点了第 1 步回到中栏");
    ok(await overflow(m.page) <= 0, "第 1 步：没有横向滚动条");
    await m.page.check("#q-p1-B"); await m.page.fill("#q-p2-in", "10"); await m.page.check("#q-p3-B"); await m.page.check("#q-p4-B");
    await m.page.click("#btnLock"); await m.page.waitForSelector("#afterLock");
    ok(await overflow(m.page) <= 0, "锁定以后：没有横向滚动条");
    await m.page.click('#tabs [data-tab="ai"]');
    ok(await m.page.evaluate(() => getComputedStyle(document.getElementById("paneAi")).display !== "none"), "“AI”标签显示右栏");
    await m.ctx.close();

    section("在 Claude 里打开（假的 window.claude）");
    const c = await newPage(null, MOCK);
    await c.page.goto(URL0 + "/claude/"); await c.page.waitForSelector("#btnStart");
    ok(await c.page.evaluate(() => document.getElementById("btnMl").getAttribute("href") === "https://zechenbian.github.io/strategy-lab/ml/" && document.querySelector(".tr-foot a").getAttribute("target") === "_blank"), "去机器学习实验室的链接是网站的绝对地址，新窗口打开");
    await c.page.click("#btnStart"); await c.page.waitForSelector("#exp-1a");
    await c.page.click("#btnAI"); await c.page.waitForFunction(() => !document.getElementById("aiSend").disabled);
    ok(await text(c.page, "#btnAI") === "Claude", "顶栏的按钮叫 Claude");
    const lam2 = (await state(c.page)).steps["1"].lam;
    await c.page.fill("#aiInput", "给我一个提示"); await c.page.click("#aiSend");
    await c.page.waitForFunction(() => document.querySelectorAll(".msg-a .tex.done").length > 0 && !document.querySelector(".msg-a .a-status"));
    let sent = await c.page.evaluate(() => window.__calls[0]);
    ok(/还没有锁定/.test(sent) && /不要透露答案/.test(sent), "锁定之前：要求 AI 不说答案");
    ok(sent.indexOf("每道题的答案和理由") < 0 && sent.indexOf("一步到底，就是你在 1a 里找的") < 0 && sent.indexOf("曲率 λ = " + lam2) < 0 && /曲率 λ = （还没揭晓）/.test(sent), "锁定之前：材料里没有答案和隐藏的曲率");
    ok(/这一步 w 乘了/.test(await text(c.page, ".msg-a")), "回答流出来了，公式排好了");
    await c.page.check("#q-p1-B"); await c.page.fill("#q-p2-in", "10"); await c.page.check("#q-p3-B"); await c.page.check("#q-p4-B");
    await c.page.click("#btnLock"); await c.page.waitForSelector("#afterLock");
    await c.page.click(".ai-empty .eg button").catch(() => {});
    await c.page.fill("#aiInput", "为什么第 4 题是 B？"); await c.page.click("#aiSend");
    await c.page.waitForFunction(() => window.__calls.length >= 2 && !document.querySelector(".msg-a .a-status"));
    sent = await c.page.evaluate(() => window.__calls[window.__calls.length - 1]);
    ok(/已经锁定/.test(sent) && /答案：B/.test(sent) && sent.indexOf("曲率 λ = " + lam2) >= 0, "锁定之后：材料里有答案、理由和隐藏的曲率");
    ok(/为什么第 4 题是 B/.test(sent) && /给我一个提示/.test(sent), "前面的对话一起带上");
    await c.ctx.close();

    ok(external.every((hn) => /fonts\.(googleapis|gstatic)\.com$/.test(hn)), "除了字体不向外发请求", Array.from(new Set(external)));
  } catch (e) { console.log("CRASH", e && e.stack || e); logs.push("CRASH"); }
  console.log(logs.length ? "page logs: " + logs.join(" | ") : "TOTAL LOGS: 0");
  await browser.close(); await web.close();
  done();
})();
