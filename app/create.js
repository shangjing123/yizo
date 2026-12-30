const $ = (id) => document.getElementById(id),
  box = $("draft"),
  limit = 20000;
const notify = (text) => ($("notice").textContent = text);
const current = "yizo-session-script";
function update() {
  const text = box.value,
    sz = text.length;
  $("info").textContent = sz.toLocaleString("zh-CN") + " / 20,000 字";
  const sec = Math.ceil(text.replace(/\s/g, "").length / 4.6);
  $("time").textContent = [Math.floor(sec / 60), sec % 60].map((v) => String(v).padStart(2, "0")).join(":");
  $("segments").textContent = text.split(/\n+/).filter((t) => t.trim()).length;
  $("send").disabled = !text.trim() || sz > limit;
  notify(sz > limit ? "超过两万字，请分稿发送" : "草稿仅保存在本标签页");
  try {
    if (sz <= limit) sessionStorage.setItem(current, text);
  } catch {
    notify("浏览器未保存草稿，请先导出。");
  }
}
function replace(text) {
  if (box.value.trim() && !confirm("用新内容替换这份草稿？")) return;
  box.value = text;
  update();
  box.focus();
}
const incoming = sessionStorage.getItem("yizo-transfer-create");
box.value = incoming ?? sessionStorage.getItem(current) ?? "";
box.oninput = update;
update();
sessionStorage.removeItem("yizo-transfer-create");
if (incoming) notify("从工作台收到稿件，可继续修改。");
$("sample").onclick = () =>
  replace(
    "大家晚上好，欢迎来星悦广场。今天给下班路过的朋友，介绍一份热乎的单人晚餐。\n\n刚端上来的鸡肉煲，搭配一碗米饭和一杯饮料。鸡肉裹着汤汁，拌饭吃特别香。喜欢清淡口味的朋友，记得先问问门店能不能调整辣度。\n\n这一份是二十五块八。下单之前请先确认适用门店和用餐时间。到店后打开订单，让店员扫码核销。\n\n刚进来的朋友，如果想了解周末能不能用，可以把你想去的门店发在评论区。我们核实以后再回答大家。",
  );
$("import").onclick = () => $("file").click();
$("file").onchange = async (e) => {
  const f = e.target.files[0];
  e.target.value = "";
  if (!f) return;
  if (f.size > 160000) return notify("文件过大，请分稿导入。");
  const text = await f.text();
  if (text.includes("�")) return notify("请另存为 UTF-8 文本后再试。");
  if (text.length > limit) return notify("请先把文件拆成两万字以内的稿件。");
  replace(text);
};
$("save").onclick = () => {
  const a = document.createElement("a");
  a.download = "映作-口播稿.txt";
  a.href = URL.createObjectURL(new Blob([box.value], { type: "text/plain;charset=utf-8" }));
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2500);
};
$("send").onclick = () => {
  if (!box.value.trim() || box.value.length > limit) return;
  sessionStorage.setItem("yizo-transfer-live", box.value);
  location.assign("/live");
};
$("media").onclick = () => {
  if (box.value.length > limit) return notify("请先分稿。");
  sessionStorage.setItem("yizo-native-draft", box.value);
  location.assign("/popost#draft");
};
$("rewrite").onclick = async () => {
  const text = box.value.trim();
  if (!text || text.length > 200) return notify("先提供 1–200 字要点。长稿可直接送到导播台。");
  if (!confirm("将要点交给 AI Hub Max 写一段新口播，可能产生费用。继续吗？")) return;
  $("rewrite").disabled = true;
  try {
    const r = await fetch("/api/script", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
    });
    const v = await r.json();
    if (!r.ok) throw Error(v.error || "没有收到稿件");
    if (box.value.trim() !== text) return notify("草稿已改变，保留编辑内容。");
    replace(v.text);
  } catch (e) {
    notify(e.message);
  } finally {
    $("rewrite").disabled = false;
  }
};
fetch("/api/shared")
  .then((r) => r.json())
  .then((s) => {
    $("connection").textContent = s.connected ? "共享模型已连接" : "连接 API Key ↗";
  })
  .catch(() => notify("请确认本机服务正在运行。"));
