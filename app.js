/* 平板管理 前台程式 */
(function(){
  const CFG = window.TABLET_CONFIG || {};
  const qs = new URLSearchParams(location.search);
  const API = qs.get("api") || CFG.API_URL || "";
  const DEMO = !API;
  const S = { free:"可借用", borrowed:"借用中", long:"長期借用", repair:"報修中", unknown:"未知", scrap:"報廢" };
  const ORDER = ["free","borrowed","repair","unknown","scrap"];
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

  const mem = {};
  const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch(e){ if (v === undefined) return mem[k] ?? null; if (v === null) delete mem[k]; else mem[k] = v; } };

  const pad = n => String(n).padStart(2, "0");
  function today(add = 0){ const t = new Date(Date.now() + 8*3600e3 + add*864e5); return `${t.getUTCFullYear()}-${pad(t.getUTCMonth()+1)}-${pad(t.getUTCDate())}`; }
  function termEnd(){ const t = today(), y = +t.slice(0,4), m = +t.slice(5,7);
    if (m >= 8) return `${y+1}-01-20`; if (m === 1) return `${y}-01-20`; return `${y}-06-30`; }
  const md = d => d ? `${+d.slice(5,7)}/${+d.slice(8,10)}` : "";
  const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
  const isLate = x => (x.status === "long" || x.status === "borrowed") && x.due && x.due < today();
  const keyOf = x => `${x.cart}|${x.slot}`;
  const nameOf = x => x.id || x.label || "未編號";
  const cartShort = c => String(c).split(/[・·]/)[0];
  const isKey = c => /^鑰匙/.test(String(c));
  /* 鑰匙用自己的說法：在架上／借出中／找不到；鑰匙不會報修或報廢 */
  const KS = { free:"在架上", borrowed:"借出中", unknown:"找不到", repair:"報修中", scrap:"報廢" };
  const L = (st, key) => (key ? KS : S)[st];
  const inView = x => cart === "all" ? !isKey(x.cart) : x.cart === cart;
  const cartPlace = c => String(c).split(/[・·]/).slice(1).join("・");

  let items = [], cartOrder = [];
  let filter = store("tl-filter") || "all", cart = store("tl-cart") || "all", keyword = "";
  let pass = store("tl-pass") || "";

  /* 平板車照試算表裡第一次出現的順序；車內照欄位數字排，報廢/故障區放最後 */
  function setItems(list){
    items = list || [];
    cartOrder = [];
    items.forEach(x => { if (!cartOrder.includes(x.cart)) cartOrder.push(x.cart); });
    const slotNum = s => /^\d+$/.test(s) ? +s : 1000 + (parseInt(String(s).replace(/\D/g, ""), 10) || 0);
    items.sort((a, b) => cartOrder.indexOf(a.cart) - cartOrder.indexOf(b.cart) || slotNum(a.slot) - slotNum(b.slot) || a.slot.localeCompare(b.slot));
    if (cart !== "all" && !cartOrder.includes(cart)) cart = "all";
    store("tl-cache", JSON.stringify(items));
  }

  /* ---------- 示範資料 ---------- */
  function demoData(){
    let d; try { d = JSON.parse(store("tl-demo") || "null"); } catch(e){}
    if (!d){
      d = [];
      const add = (c, pre, n, os, mdm) => { for (let i = 1; i <= n; i++) d.push({ cart:c, slot:pad(i), label:`S${i+1}`, id:`${pre}${pad(i+1)}`, os, mdm, status:"free", borrower:"", since:"", due:"", note:"", updated:"" }); };
      add("A車・一樓多功能教室", "CS", 12, "iPad6", "無");
      add("D車・三樓藝文教室", "pcjh-", 12, "iPad9", "SUDO");
      ["3樓C車","3樓D車","3樓NB車","1樓A車","1樓E車"].forEach((k, i) => d.push({ cart:"鑰匙・各平板車鑰匙", slot:pad(i+1), label:"", id:k, os:"", mdm:"", status:"free", borrower:"", since:"", due:"", note:"", updated:"" }));
      const set = (i, o) => Object.assign(d[i], o);
      set(2, { status:"borrowed", borrower:"王小明老師", since:today() });
      set(5, { status:"repair", note:"螢幕破裂，12/5 送修" });
      set(8, { status:"borrowed", borrower:"特教班", since:today(-30), due:today(-2) });
      set(14, { status:"unknown", note:"上次盤點沒看到" });
      set(18, { status:"borrowed", borrower:"801 林同學", since:today(), due:today(3), note:"附充電線" });
      d.push({ cart:"A車・一樓多功能教室", slot:"報廢1", label:"S25", id:"CS25", os:"iPad6", mdm:"無", status:"scrap", borrower:"", since:"", due:"", note:"電池膨脹", updated:"" });
      store("tl-demo", JSON.stringify(d));
    }
    return d;
  }
  function demoLog(){ try { return JSON.parse(store("tl-demolog") || "[]"); } catch(e){ return []; } }

  async function call(action, extra = {}){
    if (DEMO){
      let d = demoData(), log = demoLog();
      const now = new Date(Date.now()+8*3600e3).toISOString().slice(0,16).replace("T"," ");
      if (action === "save"){
        const x = extra.tablet, k = extra.key, i = k ? d.findIndex(o => keyOf(o) === k) : -1;
        if (k && i < 0) throw new Error("找不到這台");
        const dup = d.findIndex(o => keyOf(o) === keyOf(x));
        if (dup >= 0 && dup !== i) throw new Error(`${cartShort(x.cart)} 的欄位 ${x.slot} 已經有平板了`);
        const keep = x.status === "borrowed" || x.status === "long";
        const nx = { ...x, borrower: keep ? x.borrower : "", since: keep ? x.since : "", due: keep ? x.due : "", updated:now };
        const act = i < 0 ? "新增平板" : d[i].status !== x.status ? `${S[d[i].status]} → ${S[x.status]}` : "修改資料";
        if (i < 0) d.push(nx); else d[i] = nx;
        log.push({ time:now, key:keyOf(nx), id:nameOf(nx), action:act, status:S[nx.status], borrower:nx.borrower, due:nx.due, note:nx.note });
      } else if (action === "remove"){
        const gone = d.find(o => keyOf(o) === extra.key);
        d = d.filter(o => keyOf(o) !== extra.key);
        if (gone) log.push({ time:now, key:extra.key, id:nameOf(gone), action:"刪除平板", status:S[gone.status], borrower:gone.borrower, due:gone.due, note:gone.note, item:gone });
      } else if (action === "deleted" || action === "restore"){
        const have = new Set(d.map(keyOf)), seen = new Set(), out = [];
        for (let i = log.length - 1; i >= 0 && out.length < 40; i--){ const l = log[i]; if (seen.has(l.key)) continue; seen.add(l.key);
          if (l.action === "刪除平板" && !have.has(l.key) && l.item) out.push({ ...l.item, key:l.key, time:l.time, status:l.status }); }
        if (action === "deleted") return { deleted:out };
        const g = out.find(o => o.key === extra.key); if (!g) throw new Error("找不到這台的刪除紀錄（可能已經復原了）");
        const st = Object.keys(S).find(k => S[k] === g.status) || "free";
        let slot = g.slot;
        if (d.some(o => o.cart === g.cart && o.slot === slot)) slot = pad(d.filter(o => o.cart === g.cart && /^\d+$/.test(o.slot)).reduce((m, o) => Math.max(m, +o.slot), 0) + 1);
        const nx = { cart:g.cart, slot, label:g.label, id:g.id, os:g.os, mdm:g.mdm, status:st, borrower:g.borrower, since:g.since, due:g.due, note:g.note, updated:now };
        d.push(nx); log.push({ time:now, key:keyOf(nx), id:nameOf(nx), action:"復原平板", status:S[st], borrower:nx.borrower, due:nx.due, note:nx.note });
      } else if (action === "log"){
        return { log: log.filter(l => l.key === extra.key).slice(-40).reverse() };
      }
      if (action === "people"){ store("tl-people", JSON.stringify(extra.people)); }
      store("tl-demo", JSON.stringify(d)); store("tl-demolog", JSON.stringify(log.slice(-500)));
      let pp = null; try { pp = JSON.parse(store("tl-people") || "null"); } catch(e){}
      return { tablets:d, people: pp || ["王小明老師", "資訊組", "70102 王小明"] };
    }
    const r = await fetch(API, { method:"POST", body: JSON.stringify({ action, password:pass, ...extra }) });
    const j = await r.json();
    if (!j.ok){ const e = new Error(j.error || "連線失敗"); e.auth = j.auth === false; throw e; }
    return j;
  }

  async function refresh(quiet){
    try { const j = await call("list"); setItems(j.tablets); setPeople(j.people); render(); }
    catch(e){ if (e.auth){ logout("密碼不對或已更改，請重新登入"); return; } if (!quiet) toast("讀取失敗：" + e.message); }
  }

  /* ---------- 畫面 ---------- */
  function render(){
    $("#carts").innerHTML = [["all", "全部平板", items.filter(x => x.status !== "scrap" && !isKey(x.cart)).length], ...cartOrder.map(c => [c, isKey(c) ? "🔑 " + cartShort(c) : cartShort(c), items.filter(x => x.cart === c && x.status !== "scrap").length])]
      .map(([k, t, n]) => `<button class="cart ${cart===k?"on":""}" data-cart="${esc(k)}">${esc(t)}<small>${n}</small></button>`).join("");
    const pool = items.filter(inView);
    const count = { all:pool.filter(x => x.status !== "scrap").length, overdue:pool.filter(isLate).length };
    ORDER.forEach(s => count[s] = pool.filter(x => x.status === s).length);
    const keyView = isKey(cart);
    const chips = [["all","全部"], ...ORDER.filter(s => keyView ? ["free","borrowed","unknown"].includes(s) : s !== "scrap" || count.scrap).map(s => [s, L(s, keyView)])];
    if (count.overdue) chips.push(["overdue","⚠ 已逾期"]);
    if ((filter === "overdue" && !count.overdue) || (filter === "scrap" && !count.scrap)) filter = "all";
    $("#bar").innerHTML = chips.map(([k, t]) =>
      `<button class="chip ${filter===k?"on":""}" data-f="${k}"><i class="dot"></i><span>${t}</span><b>${count[k]}</b></button>`).join("")
      + `<input class="search" id="q" type="search" placeholder="🔍 找編號、標籤或借用人" value="${esc(keyword)}">`;
    $("#q").oninput = e => { keyword = e.target.value.trim(); drawList(); };
    $("#cartList").innerHTML = cartOrder.map(c => `<option value="${esc(c)}">`).join("");
    const uniq = f => [...new Set(items.map(f).filter(Boolean))].map(v => `<option value="${esc(v)}">`).join("");
    $("#osList").innerHTML = uniq(x => x.os); $("#mdmList").innerHTML = uniq(x => x.mdm);
    drawList(); drawSide();
  }

  function drawList(){
    if (!items.length){
      $("#list").innerHTML = `<div class="empty-all">還沒有任何平板。<br><br><button class="btn primary" onclick="document.getElementById('btnAdd').click()">＋ 新增平板</button></div>`;
      return;
    }
    const k = keyword.toLowerCase();
    const show = items.filter(x =>
      inView(x) &&
      (filter === "all" ? x.status !== "scrap" : filter === "overdue" ? isLate(x) : x.status === filter) &&
      (!k || [x.id, x.label, x.borrower, x.note, x.os, x.slot].some(v => String(v).toLowerCase().includes(k))));
    if (!show.length){ $("#list").innerHTML = `<div class="grid"><div class="empty-all">沒有符合的平板</div></div>`; return; }
    $("#list").innerHTML = cartOrder.filter(c => show.some(x => x.cart === c)).map(c => {
      const mine = show.filter(x => x.cart === c), total = items.filter(x => x.cart === c && x.status !== "scrap").length;
      const free = items.filter(x => x.cart === c && x.status === "free").length;
      return `<div class="sec"><h3>${esc(cartShort(c))}</h3><span>${isKey(c) ? "" : esc(cartPlace(c)) + "・"}${isKey(c) ? `在架上 ${free} / ${total} 把` : `可借用 ${free} / ${total} 台`}</span></div>
        <div class="grid">${mine.map(card).join("")}</div>`;
    }).join("");
  }

  function card(x){
    let person = "", meta = "";
    if (x.status === "borrowed" || x.status === "long"){
      person = `👤 ${esc(x.borrower || "（未填借用人）")}`;
      if (isLate(x)) meta = `<div class="meta late">⚠ 逾期 ${daysBetween(x.due, today())} 天（應 ${md(x.due)} 還）</div>`;
      else if (x.due) meta = `<div class="meta">${x.due === today() ? "今天歸還" : `預計 ${md(x.due)} 歸還`}</div>`;
      else meta = isKey(x.cart) ? (x.since ? `<div class="meta">${md(x.since)} 借出</div>` : "") : `<div class="meta">${x.since ? `${md(x.since)} 借出・` : ""}歸還日未定</div>`;
    }
    const dev = [x.label && x.id && `標籤 <b>${esc(x.label)}</b>`, [x.os, x.mdm && x.mdm !== "無" ? x.mdm : ""].filter(Boolean).map(esc).join("・")].filter(Boolean).join("・");
    const note = x.note ? `<div class="note">📝 ${esc(x.note)}</div>` : `<div class="note empty">＋ 備註</div>`;
    return `<button class="pc ${x.status}" data-key="${esc(keyOf(x))}">
      <div class="top"><span class="num">${isKey(x.cart) ? "🔑 " : ""}${esc(nameOf(x))}</span><span class="tag">${L(x.status, isKey(x.cart))}</span></div>
      <div class="dev">${dev}</div>
      ${person ? `<div class="person">${person}</div>` : ""}${meta}${note}</button>`;
  }

  /* ---------- 編輯單台（key 空白＝新增） ---------- */
  let curKey = "", curStatus = "free", curIsKey = false;
  function openEdit(key){
    const x = key ? items.find(o => keyOf(o) === key) : null;
    if (key && !x) return;
    curKey = key || "";
    const v = x || { cart: cart !== "all" ? cart : (cartOrder.find(c => !isKey(c)) || ""), slot:"", label:"", id:"", os:"", mdm:"", status:"free", borrower:"", since:"", due:"", note:"" };
    $("#eId").textContent = x ? nameOf(x) : "新增平板";
    $("#eIcon").textContent = x && isKey(x.cart) ? "🔑" : "📱";
    const isK = !!(x && isKey(x.cart)); curIsKey = isK;
    $("#eWhere").textContent = x ? (isK ? "平板車鑰匙" : x.cart) : "先填下面的設備資料";
    document.querySelectorAll("#eSt button").forEach(b => { b.textContent = L(b.dataset.s, isK); b.hidden = isK && !["free","borrowed","unknown"].includes(b.dataset.s); });
    $("#eSt").style.gridTemplateColumns = isK ? "repeat(3,1fr)" : "";
    $("#eWhoLbl").textContent = isK ? "借用人" : "借用人（老師或學生）";
    $("#eDueBox").hidden = isK; $("#eQuick").style.display = isK ? "none" : "";
    $("#eHistT").textContent = isK ? "📜 這把鑰匙的借用紀錄" : "📜 這台的借用紀錄";
    $("#eBorrower").value = v.borrower; $("#eSince").value = v.since; $("#eDue").value = v.due; $("#eNote").value = v.note;
    $("#dCart").value = v.cart; $("#dLabel").value = v.label; $("#dId").value = v.id; $("#dOs").value = v.os; $("#dMdm").value = v.mdm;
    $("#eDev").open = !x; $("#eDel").hidden = !x; resetDel();
    $("#eDev").hidden = !!(x && isKey(x.cart));
    $("#eErr").textContent = "";
    setStatus(v.status);
    const h = $("#eHist"); h.hidden = !x; h.open = false; h.querySelector("ul").innerHTML = "";
    show("#mEdit");
  }
  function setStatus(s){
    curStatus = s;
    document.querySelectorAll("#eSt button").forEach(b => b.classList.toggle("on", b.dataset.s === s));
    const people = s === "borrowed" || s === "long";
    $("#ePeople").hidden = !people;
    $("#eReturn").hidden = !people || !curKey;
    if (people && !$("#eSince").value) $("#eSince").value = today();
    $("#eNote").placeholder = curIsKey ? (s === "unknown" ? "例：最後是誰借的、可能放在哪裡…" : "例：第五節借去 3 樓藝文教室、還鑰匙時順便檢查充電…") : s === "repair" ? "請寫故障情形、送修日期或單號…" : s === "unknown" ? "例：最後看到在哪裡、誰可能知道…" : s === "scrap" ? "例：報廢原因、報廢日期…" : "例：螢幕有裂痕、充電孔鬆動、送修單號 A123…";
  }
  async function saveEdit(status){
    status = status || curStatus;
    const cartV = $("#dCart").value.trim(), old = items.find(o => keyOf(o) === curKey);
    /* 欄位不顯示，但仍當作每台的識別：新增或換車時自動排到那台車的最後一號 */
    let slot = old && old.cart === cartV ? old.slot : "";
    if (!slot){ const n = items.filter(o => o.cart === cartV && /^\d+$/.test(o.slot)).reduce((m, o) => Math.max(m, +o.slot), 0); slot = pad(n + 1); }
    const x = { cart:cartV, slot, label:$("#dLabel").value.trim(), id:$("#dId").value.trim(), os:$("#dOs").value.trim(), mdm:$("#dMdm").value.trim(),
                status, borrower:$("#eBorrower").value.trim(), since:$("#eSince").value, due:$("#eDue").value, note:$("#eNote").value.trim() };
    if (!x.cart){ $("#eDev").open = true; return err("#eErr", "請在設備資料填平板車"); }
    if (status === "borrowed"){
      if (!x.borrower) return err("#eErr", "請填借用人");
      if (x.due && x.since && x.due < x.since) return err("#eErr", "歸還日期比借出日期還早");
    }
    const btn = $("#eSave"); btn.disabled = true; btn.textContent = "儲存中…";
    try {
      const j = await call("save", { key:curKey, tablet:x });
      setItems(j.tablets); render();
      hide("#mEdit"); toast(`${nameOf(x)} 已存成「${L(status, isKey(x.cart))}」`);
    } catch(e){ if (e.auth) return logout("密碼不對或已更改，請重新登入"); err("#eErr", e.message); }
    finally { btn.disabled = false; btn.textContent = "儲存"; }
  }
  function resetDel(){ const b = $("#eDel"); delete b.dataset.sure; b.textContent = "🗑 刪除這台"; b.style.cssText = ""; }
  async function delCur(){
    const b = $("#eDel");
    if (!b.dataset.sure){ b.dataset.sure = 1; b.textContent = "再按一次確定刪除"; b.style.cssText = "background:#dc2626;color:#fff;border-color:#dc2626"; return; }
    try { const j = await call("remove", { key:curKey }); setItems(j.tablets); render(); hide("#mEdit"); toast("已刪除，右上「🗑 最近刪除」可以復原"); }
    catch(e){ err("#eErr", e.message); }
  }
  async function loadHist(){
    const ul = $("#eHist ul"); ul.innerHTML = "<li>讀取中…</li>";
    try {
      const j = await call("log", { key:curKey });
      ul.innerHTML = (j.log || []).map(l => `<li><b>${esc(l.action)}</b>${l.borrower ? "：" + esc(l.borrower) : ""}${l.due ? `（預計 ${md(l.due)}）` : ""}<br><small>${esc(l.time)}${l.note ? "・" + esc(l.note) : ""}</small></li>`).join("") || "<li>還沒有紀錄</li>";
    } catch(e){ ul.innerHTML = `<li>${esc(e.message)}</li>`; }
  }

  /* ---------- 最近刪除＋復原 ---------- */
  async function openDeleted(){
    show("#mDeleted"); $("#dErr").textContent = "";
    const box = $("#dList"); box.innerHTML = `<span class="hint">讀取中…</span>`;
    try {
      const list = (await call("deleted")).deleted || [];
      box.innerHTML = list.length ? list.map(l => `<div class="drow"><div><b>${esc(l.id || l.label || "未編號")}</b> <small>${esc(cartShort(l.cart))}・${esc(l.status || "")}${l.borrower ? "・" + esc(l.borrower) : ""}${l.note ? "・📝" + esc(l.note) : ""}</small><br><small>${esc(l.time)} 刪除</small></div><button class="btn" data-restore="${esc(l.key)}">↩ 復原</button></div>`).join("")
        : `<span class="hint">最近沒有刪除的平板</span>`;
    } catch(e){ box.innerHTML = `<span class="hint">${/不認得/.test(e.message) ? "後台還是舊版，請到 Apps Script 更新並重新部署（新版本）後才能復原。" : esc(e.message)}</span>`; }
  }
  async function restoreOne(b){
    b.disabled = true; b.textContent = "復原中…";
    try { const j = await call("restore", { key:b.dataset.restore }); setItems(j.tablets); render(); openDeleted(); toast("已復原"); }
    catch(e){ err("#dErr", e.message); b.disabled = false; b.textContent = "↩ 復原"; }
  }

  /* ---------- 常用借用人（右側清單，點一下複製） ---------- */
  let people = null, editPeople = false;
  function setPeople(p){ people = Array.isArray(p) ? p : null; if (people) store("tl-pcache", JSON.stringify(people)); }
  try { people = JSON.parse(store("tl-pcache") || "null"); } catch(e){}
  function drawSide(){
    const box = $("#side");
    if (!people){ box.innerHTML = `<h4>👥 常用借用人</h4><p class="hint">後台還是舊版，請更新 Apps Script 並重新部署（新版本）後才能使用。</p>`; return; }
    box.innerHTML = `<div class="sidehd"><h4>👥 常用借用人</h4><button class="lnk" id="pEdit">${editPeople ? "完成" : "✏️ 編輯"}</button></div>
      <p class="hint">${editPeople ? "點名字複製，按 × 移除，下面輸入名字新增" : "點名字就複製"}</p>
      <div class="plist">${people.map((n, i) => `<button class="pp" data-copy="${esc(n)}">${esc(n)}${editPeople ? `<span class="px" data-pdel="${i}">×</span>` : ""}</button>`).join("") || `<span class="hint">還沒有常用借用人</span>`}</div>
      ${editPeople ? `<div class="padd"><input class="in" id="pNew" placeholder="例：70102 王小明"><button class="btn primary" id="pAdd">＋</button></div>` : ""}`;
    $("#pEdit").onclick = () => { editPeople = !editPeople; drawSide(); };
    if (editPeople){
      const add = () => { const v = $("#pNew").value.trim(); if (!v) return; if (!people.includes(v)) savePeople([...people, v]); else $("#pNew").value = ""; };
      $("#pAdd").onclick = add; $("#pNew").onkeydown = e => { if (e.key === "Enter") add(); }; $("#pNew").focus();
    }
    drawPeopleChips();
  }
  function drawPeopleChips(){
    $("#ePeopleChips").innerHTML = people && people.length ? `<span class="hint">常用：</span>` + people.map(n => `<button data-fill="${esc(n)}">${esc(n)}</button>`).join("") : "";
  }
  async function savePeople(list){
    const old = people; people = list; drawSide();
    try { const j = await call("people", { people:list }); setPeople(j.people); drawSide(); }
    catch(e){ people = old; drawSide(); toast("儲存失敗：" + e.message); }
  }
  async function copyText(t){
    let ok = false;
    try { if (navigator.clipboard && window.isSecureContext){ await navigator.clipboard.writeText(t); ok = true; } } catch(e){}
    if (!ok){
      const a = document.createElement("textarea"); a.value = t; a.setAttribute("readonly", ""); a.style.cssText = "position:fixed;top:0;left:0;opacity:0";
      document.body.appendChild(a); a.select(); a.setSelectionRange(0, t.length);
      try { ok = document.execCommand("copy"); } catch(_){}
      a.remove();
    }
    toast(ok ? `已複製：${t}` : `複製失敗，請手動選取：${t}`);
  }

  /* ---------- 登入 ---------- */
  async function login(){
    pass = $("#lgPass").value;
    if (!pass) return err("#lgErr", "請輸入密碼");
    const b = $("#lgGo"); b.disabled = true; b.textContent = "登入中…";
    try { const j = await call("list"); store("tl-pass", pass); setItems(j.tablets); setPeople(j.people); enter(); }
    catch(e){ err("#lgErr", e.message); }
    finally { b.disabled = false; b.textContent = "登入"; }
  }
  function logout(msg){
    store("tl-pass", null); pass = "";
    $("#app").hidden = true; $("#btnAdd").hidden = $("#btnDeleted").hidden = $("#btnLogout").hidden = true;
    $("#loginBox").hidden = false; $("#lgPass").value = ""; $("#lgErr").textContent = msg || "";
  }
  function enter(){
    $("#loginBox").hidden = true; $("#app").hidden = false;
    $("#btnAdd").hidden = $("#btnDeleted").hidden = false; $("#btnLogout").hidden = DEMO;
    render();
  }

  /* ---------- 小工具 ---------- */
  function show(s){ $(s).classList.add("show"); }
  function hide(s){ $(s).classList.remove("show"); }
  function err(s, m){ $(s).textContent = m; }
  let tt; function toast(m){ const t = $("#toast"); t.textContent = m; t.classList.add("show"); clearTimeout(tt); tt = setTimeout(() => t.classList.remove("show"), 2200); }

  /* 瀏覽次數：只在背景計數，不顯示 */
  async function countViews(){
    if (!/^https?:/.test(location.protocol) || /claude|anthropic/.test(location.hostname)) return;
    const NS = "ericson1617-tablet-loan", KEY = "visits";
    const counters = [
      () => fetch(`https://abacus.jasoncameron.dev/hit/${NS}/${KEY}`).then(r=>r.json()).then(d=>d.value),
      () => fetch(`https://api.counterapi.dev/v1/${NS}/${KEY}/up`).then(r=>r.json()).then(d=>d.count),
    ];
    for (const hit of counters){ try { const n = await hit(); if (Number.isFinite(n)) return; } catch(e){} }
  }

  /* ---------- 事件 ---------- */
  document.addEventListener("click", e => {
    const t = e.target;
    const cb = t.closest(".cart"); if (cb){ cart = cb.dataset.cart; store("tl-cart", cart); render(); return; }
    const chip = t.closest(".chip"); if (chip){ filter = chip.dataset.f; store("tl-filter", filter); render(); return; }
    const pc = t.closest(".pc"); if (pc){ openEdit(pc.dataset.key); return; }
    if (t.closest("[data-close]") || t.classList.contains("mask")){ t.closest(".mask").classList.remove("show"); return; }
    const sb = t.closest("#eSt button"); if (sb){ setStatus(sb.dataset.s); return; }
    const rs = t.closest("[data-restore]"); if (rs){ restoreOne(rs); return; }
    const pd = t.closest("[data-pdel]"); if (pd){ savePeople(people.filter((_, i) => i !== +pd.dataset.pdel)); return; }
    const cp = t.closest("[data-copy]"); if (cp){ copyText(cp.dataset.copy); return; }
    const fl = t.closest("[data-fill]"); if (fl){ $("#eBorrower").value = fl.dataset.fill; return; }
    const q = t.closest("#eQuick button");
    if (q){ $("#eDue").value = q.dataset.none !== undefined ? "" : q.dataset.term !== undefined ? termEnd() : today(+q.dataset.d); return; }
  });
  $("#eSave").onclick = () => saveEdit();
  $("#eDel").onclick = delCur;
  $("#eReturn").onclick = () => {
    $("#cId").textContent = $("#eId").textContent;
    const b = $("#eBorrower").value.trim();
    $("#cWho").textContent = b ? `借用人：${b}` : "";
    $("#cWhat").textContent = curIsKey ? "會清掉借用人和日期，改成「在架上」。" : "會清掉借用人和日期，改成「可借用」。";
    show("#mConfirm");
  };
  $("#cOk").onclick = () => { hide("#mConfirm"); $("#eBorrower").value = ""; $("#eSince").value = ""; $("#eDue").value = ""; saveEdit("free"); };
  $("#eHist").addEventListener("toggle", e => { if (e.target.open) loadHist(); });
  $("#btnAdd").onclick = () => openEdit("");
  $("#btnDeleted").onclick = openDeleted;
  $("#btnLogout").onclick = () => logout();
  $("#lgGo").onclick = login;
  $("#lgPass").onkeydown = e => { if (e.key === "Enter") login(); };
  document.addEventListener("keydown", e => { if (e.key === "Escape"){ const m = [...document.querySelectorAll(".mask.show")].pop(); if (m) m.classList.remove("show"); } });

  /* ---------- 開始 ---------- */
  if (CFG.TITLE){ $("#title").textContent = CFG.TITLE; document.title = CFG.TITLE; }
  if (DEMO){
    $("#notice").innerHTML = `<div class="notice">🧪 示範模式：資料只存在這台電腦的瀏覽器，換電腦就看不到。接上 Google 試算表後，大家看到的就會是同一份。</div>`;
    setItems(demoData()); call("list").then(j => { setPeople(j.people); drawSide(); }); enter();
  } else if (pass){
    try { setItems(JSON.parse(store("tl-cache") || "[]")); } catch(e){}
    enter(); refresh();
  } else {
    logout();
  }
  setInterval(() => { if (!DEMO && pass && !document.hidden && !document.querySelector(".mask.show")) refresh(true); }, 30000);
  document.addEventListener("visibilitychange", () => { if (!DEMO && pass && !document.hidden) refresh(true); });
  countViews();
})();
