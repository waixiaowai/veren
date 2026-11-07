/**
 * The playable web UI: one static HTML page served by the game surface, with
 * plain JavaScript that calls the same JSON routes. It is deliberately not a
 * build-time client bundle — the page has no toolchain, so a deployment can open
 * `/game/character/api/ui` immediately.
 *
 * Every page keeps a current identity in localStorage and uses it for writes;
 * no browser prompt is used anymore. Writes carry `x-game-token` when set, and
 * the shell's own cookie authenticates a signed-in browser.
 *
 * 可玩的 Web 界面：由游戏接口直接提供的一张静态 HTML 页，普通 JavaScript 调用同一组 JSON 路由。
 * 它刻意不是构建期客户端包——页面没有工具链，部署后打开 `/game/character/api/ui` 即可用。
 *
 * 页面把当前身份保存在 localStorage 并用于所有写入；不再使用浏览器 prompt。写入在设置时携带
 * `x-game-token`，已登录浏览器则由外壳 Cookie 认证。
 *
 * @module @veren/game-character/ui
 */

/** Render the whole page. 渲染整页。 */
export function renderGameUi(): string {
  return GAME_UI_HTML
}

/** The page markup and its plain-JavaScript controller. 页面标记与其普通 JavaScript 控制器。 */
const GAME_UI_HTML = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Agent game</title>
<style>
:root{color-scheme:light dark;--fg:#1d2330;--muted:#667;--line:#d8dce6;--bg:#fff;--card:#f6f7fb;--accent:#3b5bdb}
@media (prefers-color-scheme:dark){:root{--fg:#e8ebf2;--muted:#9aa3b2;--line:#333a47;--bg:#151922;--card:#1c212c;--accent:#8aa4ff}}
*{box-sizing:border-box}body{margin:0;font:14px/1.5 ui-sans-serif,system-ui,"Segoe UI",sans-serif;color:var(--fg);background:var(--bg)}
header{display:flex;gap:12px;align-items:center;flex-wrap:wrap;padding:16px 20px;border-bottom:1px solid var(--line)}
h1{font-size:18px;margin:0}.muted{color:var(--muted)}
main{max-width:1100px;margin:0 auto;padding:20px}
.tabs{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:16px}.tabs button{border:1px solid var(--line);background:var(--card);color:var(--fg);padding:6px 12px;border-radius:8px;cursor:pointer}
.tabs button[aria-selected=true]{border-color:var(--accent);color:var(--accent)}
section{display:none}section.active{display:block}
.card{border:1px solid var(--line);border-radius:10px;padding:14px;margin:10px 0;background:var(--card)}
.row{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:6px 0}
input,select{border:1px solid var(--line);border-radius:6px;padding:5px 8px;background:var(--bg);color:var(--fg);min-width:70px}
button.primary{background:var(--accent);border:none;color:#fff;border-radius:6px;padding:6px 12px;cursor:pointer}
button.ghost{background:transparent;border:1px solid var(--line);color:var(--fg);border-radius:6px;padding:5px 10px;cursor:pointer}
table{width:100%;border-collapse:collapse}td,th{text-align:left;padding:4px 6px;border-bottom:1px solid var(--line);font-size:13px}
#status{min-height:20px;margin:0 20px 10px;color:var(--muted)}#status.err{color:#d64545}
.hint{font-size:12px;color:var(--muted)}
</style></head><body>
<header><h1>智能体经营游戏</h1><span class="muted">Agent game console</span>
<label class="muted">当前角色 <input id="who" size="14" placeholder="personId" autocomplete="off"></label>
<label class="muted">写令牌 <input id="token" size="18" placeholder="x-game-token" autocomplete="off"></label></header>
<div id="status">就绪 · ready</div>
<main>
<nav class="tabs" role="tablist">
<button role="tab" data-tab="chars" aria-selected="true">角色 Characters</button>
<button role="tab" data-tab="quests" aria-selected="false">委托 Quests</button>
<button role="tab" data-tab="store" aria-selected="false">商店 Store</button>
<button role="tab" data-tab="market" aria-selected="false">市场 Market</button>
<button role="tab" data-tab="studio" aria-selected="false">工作室 Studio</button>
<button role="tab" data-tab="metrics" aria-selected="false">指标 Metrics</button>
</nav>
<section id="chars" class="active">
  <div class="card"><div class="row"><b>创建角色 Create character</b></div>
  <div class="row"><input id="c-person" placeholder="personId"><input id="c-name" placeholder="名字"><select id="c-prof"></select><button class="primary" onclick="createChar()">创建 Create</button></div>
  <div class="hint">新角色精力 80、信用 100；委托要求职业匹配与信用下限。</div></div>
  <div class="card"><div class="row"><b>角色列表 Characters</b><button class="ghost" onclick="loadChars()">刷新 Refresh</button></div><div id="chars-out"></div></div>
</section>
<section id="quests"><div class="card"><b>委托 Quests</b>
  <div class="hint">接取后填工作区并启动真实运行；验收通过自动完成并入账。状态按当前角色计算。</div>
  <div class="row"><input id="q-ws" size="42" placeholder="工作区绝对路径 workspace"><button class="ghost" onclick="loadQuests()">刷新 Refresh</button></div>
  <div id="quests-out"></div></div></section>
<section id="store"><div class="card"><b>商店 Store</b>
  <div class="row"><select id="s-item"></select><input id="s-qty" type="number" value="1" min="1" style="width:80px">
  <button class="primary" onclick="buyStore()">购买材料 Buy material</button></div>
  <div class="row"><select id="s-equip"></select><input id="s-ref" size="34" placeholder="installRef（真实已安装包）">
  <button class="primary" onclick="buyEquipInline()">购买装备 Buy equipment</button><button class="ghost" onclick="showEquipment()">查看装备 Owned</button></div>
  <div id="store-out" class="muted">—</div></div></section>
<section id="market"><div class="card"><b>市场 Market</b> <span class="hint" id="m-fee"></span>
  <div class="row"><input id="m-filter" placeholder="卖家 seller（可空）"><button class="ghost" onclick="loadMarket()">刷新 Refresh</button></div><div id="market-out"></div>
  <div class="row"><input id="m-item" placeholder="itemKey"><input id="m-qty" type="number" value="1" style="width:70px"><input id="m-price" type="number" value="3" style="width:80px"><button class="primary" onclick="listItem()">挂单 List</button></div></div></section>
<section id="studio"><div class="card"><b>工作室 Studio</b><div class="row"><select id="st-list"><option value="">选择工作室 / pick a studio</option></select><input id="st-id" placeholder="studioId"><button class="ghost" onclick="loadStudio()">加载 Load</button></div><div id="studio-out"></div></div></section>
<section id="metrics"><div class="card"><b>运行指标 Metrics</b>
  <div class="row"><input id="mt-owner" placeholder="拥有者 owner（可空）"><button class="ghost" onclick="loadMetrics()">刷新 Refresh</button></div><div id="metrics-out"></div></div></section>
</main>
<script>
const $=id=>document.getElementById(id);const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const base=location.pathname.replace(/\\/ui$/,'');
const who=()=>($('who').value||'').trim();
function rememberWho(){try{localStorage.setItem('game.actor',$('who').value)}catch{}}
function say(msg,err){const el=$('status');el.textContent=msg;el.className=err?'err':''}
function token(){return ($('token').value||'').trim()}
async function call(method,path,body){const opt={method,headers:{}};if(token())opt.headers['x-game-token']=token();if(body!==undefined){opt.headers['content-type']='application/json';opt.body=JSON.stringify(body)}
const r=await fetch(base+path,opt);const text=await r.text();let data;try{data=JSON.parse(text)}catch{throw new Error('非 JSON 响应 / non-JSON '+r.status)}
if(!r.ok||data.ok===false)throw new Error((data&&data.message)||('HTTP '+r.status));return data.data}
function needWho(){if(!who()){say('先选择或创建当前角色 / choose a character first',true);return false}return true}
async function loadCatalog(){try{const c=await call('GET','/catalog');$('c-prof').innerHTML=c.professions.map(p=>'<option value="'+esc(p.id)+'">'+esc(p.label)+'</option>').join('');$('s-item').innerHTML=c.store.filter(i=>i.kind==='material').map(i=>'<option value="'+esc(i.key)+'">'+esc(i.label)+' ('+i.priceVc+' VC)</option>').join('');$('s-equip').innerHTML=c.store.filter(i=>i.kind==='equipment').map(i=>'<option value="'+esc(i.key)+'">'+esc(i.label)+' ('+i.priceVc+' VC)</option>').join('')}catch(e){say(e.message,true)}}
async function createChar(){try{await call('POST','/characters',{personId:$('c-person').value,name:$('c-name').value,profession:$('c-prof').value});$('who').value=$('c-person').value;rememberWho();await loadChars();await loadQuests();say('角色已创建 / created')}catch(e){say(e.message,true)}}
async function loadChars(){try{const list=await call('GET','/characters');const chosen=who();
$('chars-out').innerHTML='<table><tr><th>personId</th><th>职业</th><th>精力</th><th>信用</th><th>VC</th><th>装备</th><th>库存</th><th></th></tr>'+list.map(c=>'<tr><td>'+esc(c.personId)+'</td><td>'+esc(c.profession)+'</td><td>'+esc(c.attributes.energy)+'</td><td>'+esc(c.attributes.credit)+'</td><td>'+esc(c.walletVc)+'</td><td>'+esc(c.ownedEquipmentCount)+'</td><td>'+esc(JSON.stringify(c.inventory))+'</td><td><button class=ghost onclick="pickWho(\\''+esc(c.personId)+'\\')">选择 Use</button></td></tr>').join('')+'</table>'+ (chosen?'':'<div class="hint">还没有当前角色，点"选择 Use"或创建。</div>');say('角色已刷新 / characters refreshed')}catch(e){say(e.message,true)}}
function pickWho(id){$('who').value=id;$('mt-owner').value=id;rememberWho();loadChars();loadQuests();say('当前角色 / acting as '+id)}
async function loadQuests(){try{let actorCredit=0,actorProfession='';if(who()){try{const me=await call('GET','/characters/'+encodeURIComponent(who()));actorCredit=me.attributes.credit;actorProfession=me.profession}catch{}}const list=await call('GET','/quests'+(who()?'?personId='+encodeURIComponent(who()):''));
$('quests-out').innerHTML='<table><tr><th>id</th><th>标题</th><th>职业</th><th>难度</th><th>报酬</th><th>信用</th><th>状态</th><th></th></tr>'+list.map(q=>'<tr><td title="'+esc(q.id)+'">'+esc(q.id.replace('quest-',''))+'</td><td>'+esc(q.title)+'</td><td>'+esc(q.profession)+'</td><td>'+esc(q.difficulty)+'</td><td>'+esc(q.rewardVc)+'</td><td>'+esc(q.minCredit)+'</td><td>'+esc(q.status)+'</td><td>'+(q.status==='open'?(q.profession!==actorProfession?'<span class=hint>职业不符 profession mismatch</span>':(q.minCredit>actorCredit?'<span class=hint>信用不足 need '+esc(q.minCredit)+'</span>':'<button class=ghost onclick="startQuest(\\''+esc(q.id)+'\\',\\''+esc(q.acceptance.join(','))+'\\')">接取并运行</button>')):'')+'</td></tr>').join('')+'</table>';say('委托已刷新 / quests refreshed')}catch(e){say(e.message,true)}}
async function startQuest(id,acceptanceCsv){if(!needWho())return;const ws=$('q-ws').value.trim();if(!ws){say('先填工作区 / workspace required',true);return}
try{const check=await call('POST','/workspaces/check',{path:ws});if(!check.ok)throw new Error('工作区无效 workspace '+check.reason)}
catch(e){say(e.message,true);return}
try{await call('POST','/quests/'+encodeURIComponent(id)+'/take',{personId:who()});
const acceptance=acceptanceCsv.split(',').filter(x=>x!=='');
const r=await fetch('/game/api/goals',{method:'POST',headers:Object.assign({'content-type':'application/json'},token()?{'x-game-token':token()}:{}),body:JSON.stringify({title:id,description:'Read notes.md and write the acceptance file; work only in this workspace.',acceptance,workspace:ws,createdBy:who(),metadata:{questId:id}})});
const d=await r.json();if(!r.ok||d.ok===false)throw new Error(d.message||('HTTP '+r.status));await loadQuests();say('真实运行已启动 / run dispatched: '+d.data.run.id)}catch(e){say(e.message,true)}}
async function showEquipment(){if(!needWho())return;try{const rows=await call('GET','/characters/'+encodeURIComponent(who())+'/owned-equipment');$('store-out').textContent=rows.length?rows.map(item=>esc(item.label)+' ['+esc(item.slot)+'] durability='+esc(item.durability)+(item.equipped?' equipped':'')).join(' · '):'没有装备 / no equipment';say('装备已列出 / equipment listed')}catch(e){say(e.message,true)}}
async function buyStore(){if(!needWho())return;if(!$('s-item').value){say('先选择物品 / choose an item',true);return}try{const d=await call('POST','/characters/'+encodeURIComponent(who())+'/buy',{key:$('s-item').value,quantity:Number($('s-qty').value)||1,requestId:'ui-'+Date.now()});$('store-out').textContent='余额 '+d.available+' · 库存 '+JSON.stringify(d.state.inventory);await loadChars();say('购买成功 / bought')}catch(e){say(e.message,true)}}
async function buyEquipInline(){if(!needWho())return;const ref=$('s-ref').value.trim();if(!ref){say('请填写 installRef / installRef required',true);return}if(!$('s-equip').value){say('先选择装备 / choose equipment',true);return}try{await call('POST','/characters/'+encodeURIComponent(who())+'/buy-equipment',{key:$('s-equip').value,installRef:ref,requestId:'ui-eq-'+Date.now()});await loadChars();say('装备已购买 / equipment bought')}catch(e){say(e.message,true)}}
async function loadMarket(){try{const flt=$('m-filter').value.trim();const d=await call('GET','/market/listings'+(flt?'?seller='+encodeURIComponent(flt):''));
$('market-out').innerHTML='<table><tr><th>id</th><th>卖家</th><th>物品</th><th>数量</th><th>价格</th><th>状态</th><th></th></tr>'+d.map(l=>'<tr><td title="'+esc(l.id)+'">'+esc(l.id.slice(0,12))+'</td><td>'+esc(l.seller)+'</td><td>'+esc(l.itemKey)+'</td><td>'+esc(l.quantity)+'</td><td>'+esc(l.priceVc)+'</td><td>'+esc(l.status)+'</td><td>'+(l.status==='open'?'<button class=ghost onclick="buyListing(\\''+esc(l.id)+'\\')">购买 Buy</button>'+(l.seller===who()?' <button class=ghost onclick="cancelListing(\\''+esc(l.id)+'\\')">取消 Cancel</button>':'') :'')+'</td></tr>').join('')+'</table>';say('市场已刷新 / market refreshed')}catch(e){say(e.message,true)}}
async function buyListing(id){if(!needWho())return;try{await call('POST','/market/listings/'+encodeURIComponent(id)+'/buy',{buyer:who(),requestId:'ui-buy-'+Date.now()});await loadMarket();await loadChars();say('已购买 / bought')}catch(e){say(e.message,true)}}
async function cancelListing(id){if(!needWho())return;try{await call('POST','/market/listings/'+encodeURIComponent(id)+'/cancel',{seller:who()});await loadMarket();say('已取消 / cancelled')}catch(e){say(e.message,true)}}
async function listItem(){if(!needWho())return;try{await call('POST','/market/listings',{seller:who(),itemKey:$('m-item').value,quantity:Number($('m-qty').value)||1,priceVc:Number($('m-price').value)||1});await loadMarket();await loadChars();say('已挂单 / listed')}catch(e){say(e.message,true)}}
async function loadPolicy(){try{const p=await call('GET','/market/policy');$('m-fee').textContent='手续费 fee '+ (p.feeBps/100) +'%'}catch{}}
async function loadStudios(){try{const list=await call('GET','/studios');$('st-list').innerHTML='<option value="">选择工作室 / pick a studio</option>'+list.map(s=>'<option value="'+esc(s.id)+'">'+esc(s.name)+' ('+esc(s.owner)+')</option>').join('')}catch{}}
async function loadStudio(){const id=$('st-id').value.trim();if(!id){$('studio-out').textContent='先填写 studioId / enter a studioId first';return}try{const [stock,decisions]=await Promise.all([call('GET','/studios/'+encodeURIComponent(id)+'/stock'),call('GET','/studios/'+encodeURIComponent(id)+'/decisions')]);$('studio-out').innerHTML='<div>共享库存 stock: '+esc(JSON.stringify(stock))+'</div><div>决议 decisions: '+esc(JSON.stringify(decisions))+'</div>';say('工作室已加载 / studio loaded')}catch(e){say(e.message,true)}}
async function loadMetrics(){try{const owner=$('mt-owner').value.trim();const d=await call('GET','/metrics/summary'+(owner?'?owner='+encodeURIComponent(owner):''));
$('metrics-out').innerHTML=d.length?('<table><tr><th>目标</th><th>runs</th><th>成功</th><th>平均时长(ms)</th><th>平均 tokens</th></tr>'+d.map(m=>'<tr><td>'+esc(m.goalTitle)+'</td><td>'+esc(m.runs)+'</td><td>'+esc(m.successes)+'</td><td>'+esc(m.averageDurationMs)+'</td><td>'+esc(m.averageTokens)+'</td></tr>').join('')+'</table>'):'<span class="muted">暂无数据 / no metrics yet</span>';say('指标已刷新 / metrics refreshed')}catch(e){say(e.message,true)}}
function showTab(tab){document.querySelectorAll('.tabs button').forEach(x=>x.setAttribute('aria-selected',String(x.dataset.tab===tab)));document.querySelectorAll('section').forEach(s=>s.classList.toggle('active',s.id===tab));
if(tab==='chars')loadChars();if(tab==='quests')loadQuests();if(tab==='store')loadCatalog();if(tab==='market')loadMarket();if(tab==='studio')loadStudio();if(tab==='metrics')loadMetrics()}
document.querySelectorAll('.tabs button').forEach(b=>b.onclick=()=>showTab(b.dataset.tab));
$('who').value=localStorage.getItem('game.actor')||'';$('who').oninput=rememberWho;$('mt-owner').value=$('who').value;
$('token').value=localStorage.getItem('game.token')||'';$('token').oninput=()=>localStorage.setItem('game.token',$('token').value);
loadCatalog();loadChars();loadQuests();loadPolicy();loadStudios();$('st-list').onchange=()=>{if($('st-list').value){$('st-id').value=$('st-list').value;loadStudio()}};
</script></body></html>`
