// Copyright (c) 2026 Zechen Bian. All rights reserved. 版权所有，保留所有权利。
// Not open source. See LICENSE at the repository root. 非开源，详见仓库根目录 LICENSE。
/* 启动 */
(function (A) {
  "use strict";
  var S = A.state, $ = A.$;
  // 自带的示例数据（旧行情，只为演示"真实数据"流程）
  try {
    JSON.parse(document.getElementById("ql-samples").textContent).forEach(function (o) {
      var t = [o.d0 * 864e5]; o.dd.forEach(function (d) { t.push(t[t.length - 1] + d * 864e5); });
      A.datasets.push({ id: o.id, name: o.name, K: o.K, v: Float64Array.from(o.v), t: t, src: "sample", mode: "price" });
    });
  } catch (e) { console.error("示例数据载入失败", e); }
  A.restore();
  if (!A.dataset(S.world.dsId)) S.world.dsId = A.datasets[0] && A.datasets[0].id;
  A.initChrome(); A.renderWorld(); A.renderStrat(); A.renderSettings(); A.renderWorldHead(); A.renderSummary();
  A.initCharts(); A.initClaude(); if (A.initGuide) A.initGuide(); if (A.initLobby) A.initLobby();
  A.on("run", function () { A.renderSummary(); });
  A.on("error", function () { A.renderSummary(); });
  A.on("world", function () { A.renderWorldHead(); });
  // 右栏自动展开：在 Claude 里，或者独立的网页里已经接入了 AI。还没接入时不占地方，等人去点
  if (window.innerWidth >= 1240 && (A.aiHost || (window.QLAI && QLAI.ready()))) A.openClaude(true);
  A.requestRun("commit");
  // 语言切换：两种语言是两张页面。独立的网页上两张页面共用本机保存的状态，所以切过去以后玩法、世界、规则和参数都还在；
  // 在 Claude 里发布的那一份上，按钮指向另一种语言的 Artifact（没有 data-dir），按 href 走，在新标签页打开
  var bl = $("btnLang");
  if (bl) bl.addEventListener("click", function (e) {
    try { A.persistNow(); } catch (x) {}
    try { localStorage.setItem("ql.lang", bl.getAttribute("data-lang")); } catch (x) {}
    if (location.protocol !== "file:" && bl.getAttribute("data-dir")) { e.preventDefault(); location.href = bl.getAttribute("data-dir"); }      // 网站上用目录的地址；从硬盘上打开时按 href 里写的文件名走
  });
  // 离开页面：立刻存一次。平时的保存晚 400 毫秒才落盘，最后那一下改动（刚点的"知道了"、刚钉的对比）不能丢
  window.addEventListener("pagehide", function () { try { A.persistNow(); } catch (e) {} });
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "hidden") { try { A.persistNow(); } catch (e) {} } });
})(App);
