let graphLang = localStorage.getItem('graphLang') || 'zh';
let allPapers = [], allNodes = [], allEdges = [], allVisuals = [], allReports = [];
let activeCategory = '', activeType = '', activeSearch = '';
let chart = null;
let latestReportHtml = '';
let latestReportData = null;

const typeColors = {
  ResearchDirection:'#2563eb','Research Direction':'#2563eb',Category:'#7c3aed',Paper:'#0ea5e9',Method:'#16a34a',Problem:'#f97316',Metric:'#ef4444',Concept:'#64748b',Framework:'#a16207',Benchmark:'#db2777',Scenario:'#059669',研究方向:'#2563eb',分类:'#7c3aed',论文:'#0ea5e9',方法:'#16a34a',问题:'#f97316',指标:'#ef4444',概念:'#64748b',框架:'#a16207',评测基准:'#db2777',应用场景:'#059669'
};
const zhTermMap = {
  'LLM-MAS':'LLM 多智能体系统', 'ResearchDirection':'研究方向', 'Research Direction':'研究方向', 'Category':'分类', 'Paper':'论文', 'Method':'方法', 'Problem':'问题', 'Metric':'指标', 'Concept':'概念', 'Framework':'框架', 'Benchmark':'评测基准', 'Scenario':'应用场景',
  'Role-based Collaboration':'角色分工协作', 'Coordination Protocol':'协调协议', 'Communication Topology':'通信拓扑', 'Five Ws Communication':'五个 W 通信框架', 'Write-Manage-Read Memory Loop':'写入-管理-读取记忆循环', 'Retrieval-Augmented Memory':'检索增强记忆', 'Reflective Self-Improvement':'反思式自我改进', 'Topology Generator':'拓扑生成器', 'Topology-aware Prompt Optimization':'拓扑感知提示词优化', 'LLM-as-a-judge Evaluation':'LLM 裁判式评估', 'Layered Summary':'分层摘要', 'Coordination Breakeven Spread':'协调收益临界差', 'β-susceptibility':'β 扰动敏感度', 'System Susceptibility':'系统敏感度', 'Token Cost':'Token 成本', 'Coordination Overhead':'协调开销', 'Memory Consistency':'记忆一致性', 'Agent Failure':'智能体失败', 'Value Drift':'价值漂移', 'Evaluation Bias':'评估偏差', 'Scalability':'可扩展性', 'Failure Diagnosis':'失败诊断',
  'Survey & Research Framework':'总综述与研究框架', 'Collaboration & Communication':'协作机制与通信机制', 'Memory & Consistency':'记忆机制与一致性', 'Evaluation & Cost Efficiency':'评估体系与成本效率', 'Robustness, Reliability & Diagnosis':'鲁棒性、可靠性与系统诊断', 'GraphRAG & Knowledge Graph':'知识图谱与 GraphRAG', 'Social Simulation & Applications':'社会仿真与行业应用', 'Software Engineering & Code Generation':'软件工程与代码生成应用'
};
const paperTitleZhMap = {
  'Large Language Model based Multi-Agents: A Survey of Progress and Challenges':'基于大语言模型的多智能体：进展与挑战综述',
  'A Survey on LLM-based Multi-Agent System: Recent Advances and New Frontiers in Application':'基于大语言模型的多智能体系统综述：最新进展与应用前沿',
  'Multi-Agent Collaboration Mechanisms: A Survey of LLMs':'多智能体协作机制：大语言模型综述',
  'Beyond Self-Talk: A Communication-Centric Survey of LLM-Based Multi-Agent Systems':'超越自言自语：以通信为中心的 LLM 多智能体系统综述',
  'The Five Ws of Multi-Agent Communication: Who Talks to Whom, When, What, and Why':'多智能体通信的五个 W：谁、对谁、何时、说什么、为什么',
  'Memory for Autonomous LLM Agents: Mechanisms, Evaluation, and Emerging Frontiers':'自主 LLM 智能体记忆：机制、评估与新兴前沿',
  'ResMAS: Resilience Optimization in LLM-based Multi-agent Systems':'ResMAS：基于 LLM 的多智能体系统韧性优化',
  'Toward Reliable Evaluation of LLM-Based Financial Multi-Agent Systems: Taxonomy, Coordination Primacy, and Cost Awareness':'面向可靠评估的金融 LLM 多智能体系统：分类、协调优先与成本意识',
  'ValueFlow: Measuring the Propagation of Value Perturbations in Multi-Agent LLM Systems':'ValueFlow：测量多智能体 LLM 系统中的价值扰动传播',
  'DiLLS: Interactive Diagnosis of LLM-based Multi-agent Systems via Layered Summary of Agent Behaviors':'DiLLS：基于智能体行为分层摘要的 LLM 多智能体系统交互式诊断'
};
function zhTerm(s=''){
  if(!s) return '';
  let t = String(s);
  if(zhTermMap[t]) return zhTermMap[t];
  if(paperTitleZhMap[t]) return paperTitleZhMap[t];
  // Partial replacements for imported nodes where AI returns mixed English.
  Object.keys(zhTermMap).sort((a,b)=>b.length-a.length).forEach(k=>{ t=t.replaceAll(k, zhTermMap[k]); });
  return t;
}
function categoryAccent(cat=''){
  const c=String(cat||'');
  if(c.includes('综述')) return '#2563eb'; if(c.includes('通信')||c.includes('协作')) return '#7c3aed'; if(c.includes('记忆')) return '#16a34a'; if(c.includes('评估')||c.includes('成本')) return '#f59e0b'; if(c.includes('鲁棒')||c.includes('诊断')) return '#ef4444'; if(c.includes('图谱')) return '#0ea5e9'; if(c.includes('软件')) return '#a16207'; if(c.includes('仿真')) return '#059669'; return '#64748b';
}

function isEn(){ return graphLang === 'en'; }
function escapeHtml(s=''){ return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function absLocalUrl(src=''){ src=String(src||'').trim(); if(!src) return ''; if(/^(https?:|data:image\/|blob:)/i.test(src)) return src; if(src.startsWith('/')) return src; return '/' + src.replace(/^\.\//,''); }
function truncate(s='', n=160){ s = String(s||''); return s.length>n ? s.slice(0,n)+'...' : s; }
function scrollToId(id){ document.getElementById(id)?.scrollIntoView({behavior:'smooth'}); }
async function fetchJson(url, options){ const r = await fetch(url, options); if(!r.ok) throw new Error(await r.text()); return await r.json(); }
function field(o, zh, en){ return isEn() ? (o[en] || o[zh] || '') : (o[zh] || o[en] || ''); }
function paperTitle(p){ return field(p,'title_zh','title') || p.title || p.title_zh || ''; }
function paperCategory(p){ return field(p,'category','category_en'); }
function nodeName(n){ return isEn() ? (n.name_en || n.name || '') : zhTerm(n.name || n.name_en || ''); }
function nodeType(n){ return isEn() ? (n.type_en || n.type || '') : zhTerm(n.type || n.type_en || ''); }
function nodeCategory(n){ return isEn() ? (n.category_en || n.category || '') : zhTerm(n.category || n.category_en || ''); }
function nodeDesc(n){ return field(n,'description','description_en'); }
function edgeRelation(e){ return isEn() ? (e.relation_en || e.relation || '') : zhTerm(e.relation || e.relation_en || ''); }
function edgeEvidence(e){ return field(e,'evidence','evidence_en'); }
function getPaperById(id){ return allPapers.find(p => p.id === id); }
function visualsForPaper(id){ return allVisuals.filter(v=>v.paper_id===id); }
function setGraphLang(l){ graphLang = l; localStorage.setItem('graphLang', l); updateLangButtons(); renderFilters(); renderLegend(); renderGraph(); renderPapers(); renderPaperSelector(); }
function updateLangButtons(){ document.getElementById('graphZhBtn')?.classList.toggle('active', graphLang==='zh'); document.getElementById('graphEnBtn')?.classList.toggle('active', graphLang==='en'); }

async function init(){
  updateLangButtons();
  await loadSettings();
  const [stats, graph, visuals] = await Promise.all([fetchJson('/api/stats'), fetchJson('/api/graph'), fetchJson('/api/visuals')]);
  allPapers = graph.papers || []; allNodes = graph.nodes || []; allEdges = graph.edges || []; allVisuals = visuals || [];
  renderStats(stats); renderFilters(); renderLegend(); renderPapers(); renderGraph(); renderPaperSelector(); bindEvents(); loadDrafts(); loadReportHistory();
}
function renderStats(s){ document.getElementById('statsGrid').innerHTML = `
  <div class="stat"><strong>${s.papers||0}</strong><span>核心论文</span></div>
  <div class="stat"><strong>${s.nodes||0}</strong><span>图谱节点</span></div>
  <div class="stat"><strong>${s.edges||0}</strong><span>关系边</span></div>
  <div class="stat"><strong>${s.visuals||0}</strong><span>图表素材</span></div><div class="stat"><strong>${s.reports||0}</strong><span>历史报告</span></div>`; }
function renderFilters(){
  const categories = Array.from(new Set(allPapers.map(p => paperCategory(p)))).filter(Boolean);
  const types = Array.from(new Set(allNodes.map(n => nodeType(n)))).filter(Boolean);
  document.getElementById('categoryFilters').innerHTML = [''].concat(categories).map(c=>`<span class="chip ${activeCategory===c?'active':''}" data-category="${escapeHtml(c)}">${c||'全部'}</span>`).join('');
  document.getElementById('typeFilters').innerHTML = [''].concat(types).map(t=>`<span class="chip ${activeType===t?'active':''}" data-type="${escapeHtml(t)}">${t||'全部'}</span>`).join('');
  document.querySelectorAll('[data-category]').forEach(el=>el.onclick=()=>{activeCategory=el.dataset.category; renderFilters(); renderGraph(); renderPapers();});
  document.querySelectorAll('[data-type]').forEach(el=>el.onclick=()=>{activeType=el.dataset.type; renderFilters(); renderGraph();});
}
function renderLegend(){
  const types = Array.from(new Set(allNodes.map(n=>nodeType(n)))).filter(Boolean);
  document.getElementById('legend').innerHTML = types.map(tp=>`<span class="legend-item"><i class="legend-dot" style="background:${typeColors[tp]||typeColors.Concept}"></i>${escapeHtml(tp)}</span>`).join('');
}
function resetFilters(){ activeCategory=''; activeType=''; activeSearch=''; document.getElementById('searchBox').value=''; document.getElementById('paperSearch').value=''; renderFilters(); renderGraph(); renderPapers(); }
function matchSearch(o){ const s=activeSearch.trim().toLowerCase(); return !s || JSON.stringify(o).toLowerCase().includes(s); }
function nodeVisible(n){ if(activeType && nodeType(n)!==activeType && n.type!==activeType && n.type_en!==activeType) return false; if(activeCategory && nodeCategory(n)!==activeCategory && n.category!==activeCategory && n.category_en!==activeCategory) return false; return matchSearch(n); }

let graphResizeBound = false;
let graphResizeObserver = null;
function clearGraphHover(){
  if(!chart) return;
  try{ chart.dispatchAction({type:'hideTip'}); }catch(e){}
  try{ chart.dispatchAction({type:'downplay', seriesIndex:0}); }catch(e){}
}
function bindGraphRuntimeEvents(){
  if(!chart || graphResizeBound) return;
  const el = document.getElementById('graph');
  const resizeGraph = () => {
    if(!chart) return;
    clearGraphHover();
    chart.resize();
  };
  window.addEventListener('resize', resizeGraph);
  window.addEventListener('scroll', clearGraphHover, {passive:true});
  if(window.ResizeObserver && el){
    graphResizeObserver = new ResizeObserver(() => requestAnimationFrame(resizeGraph));
    graphResizeObserver.observe(el);
  }
  try{
    const zr = chart.getZr();
    zr.on('globalout', clearGraphHover);
    zr.on('mouseout', e => { if(!e.target) clearGraphHover(); });
  }catch(e){}
  graphResizeBound = true;
}
function stableGraphLayout(nodes, edges){
  const el = document.getElementById('graph');
  const w = Math.max(760, el?.clientWidth || 1000);
  const h = Math.max(430, el?.clientHeight || 620);
  const cx = w / 2, cy = h / 2;
  const centerIds = new Set(['N0', 'LLM-MAS', 'CAT_LLM_MAS']);
  const groups = {};
  nodes.forEach(n=>{
    const key = centerIds.has(n.id) || String(n.name||'').includes('LLM-MAS') ? '__center__' : (nodeCategory(n) || nodeType(n) || '其他');
    (groups[key] ||= []).push(n);
  });
  const cats = Object.keys(groups).filter(k=>k!=='__center__');
  const rBase = Math.min(w,h) * 0.28;
  const rOuter = Math.min(w,h) * 0.43;
  (groups.__center__ || []).forEach((n,i)=>{ n._x = cx + i*28; n._y = cy + i*22; });
  cats.forEach((cat, gi)=>{
    const arr = groups[cat] || [];
    const sector = (Math.PI * 2) / Math.max(1, cats.length);
    const mid = -Math.PI/2 + gi * sector;
    arr.forEach((n, i)=>{
      const t = arr.length === 1 ? 0 : (i/(arr.length-1)-0.5);
      const angle = mid + t * Math.min(0.9, sector*0.72);
      const layer = (i % 2 === 0) ? rBase : rOuter;
      const jitter = ((i % 5) - 2) * 10;
      n._x = cx + Math.cos(angle) * (layer + jitter);
      n._y = cy + Math.sin(angle) * (layer + jitter);
    });
  });
}
function resetGraphView(){
  if(!chart) return;
  clearGraphHover();
  chart.dispatchAction({type:'restore'});
  renderGraph();
}

function renderGraph(){
  const el = document.getElementById('graph');
  const ids = new Set(allNodes.filter(nodeVisible).map(n=>n.id));
  if(activeSearch){ ids.add('N0'); allEdges.forEach(e=>{ if(ids.has(e.source)||ids.has(e.target)){ ids.add(e.source); ids.add(e.target); } }); }
  const nodes = allNodes.filter(n=>ids.has(n.id)).map(n=>({...n}));
  const edges = allEdges.filter(e=>ids.has(e.source) && ids.has(e.target));
  if(!window.echarts){ if(el) el.innerHTML = 'ECharts 未加载'; return; }
  if(!el) return;
  if(!chart) chart = echarts.init(el, null, {renderer:'canvas'});
  chart.resize();
  // v3.11.2: 恢复 v3.5 的 force 力导向布局。
  // 不再调用固定布局，不再 fixed:true，节点可以自动拉开。
  const cats = Array.from(new Set(nodes.map(n=>nodeType(n)))).map(name=>({name}));
  clearGraphHover();
  chart.setOption({
    animation:false,
    useDirtyRect:false,
    tooltip:{
      confine:true,
      triggerOn:'mousemove|click',
      hideDelay:30,
      enterable:false,
      alwaysShowContent:false,
      formatter: p => p.dataType==='node'
        ? `<b>${escapeHtml(p.data.label)}</b><br>${escapeHtml(p.data.type)} · ${escapeHtml(p.data.cat||'')}<br>${escapeHtml(truncate(p.data.description,120))}`
        : `${escapeHtml(p.data.source)} → ${escapeHtml(p.data.target)}<br>${escapeHtml(p.data.relation||'')}`
    },
    series:[{type:'graph', layout:'force', roam:true, draggable:true, focusNodeAdjacency:false, categories:cats,
      scaleLimit:{min:0.35,max:5},
      force:{repulsion:380, edgeLength:[105,205], gravity:0.055, layoutAnimation:true},
      label:{show:true, position:'right', formatter:'{b}', fontSize:12, color:'#1e293b'},
      labelLayout:{hideOverlap:true},
      edgeLabel:{show:false},
      emphasis:{disabled:true, focus:'none', scale:false},
      blur:{itemStyle:{opacity:1}, lineStyle:{opacity:0.52}, label:{opacity:1}},
      lineStyle:{color:'source', curveness:0.16, opacity:0.50, width:1.45},
      data:nodes.map(n=>({id:n.id, name:nodeName(n), label:nodeName(n), type:nodeType(n), cat:nodeCategory(n), description:nodeDesc(n), related_papers:n.related_papers, symbolSize:Math.max(16,(n.importance||1)*8+(n.type==='Paper'||n.type==='论文'?4:0)), itemStyle:{color:typeColors[n.type]||typeColors[nodeType(n)]||typeColors.Concept}, category:nodeType(n)})),
      links:edges.map(e=>({source:e.source,target:e.target,relation:edgeRelation(e),evidence:edgeEvidence(e),paper_id:e.paper_id}))
    }]
  }, true);
  chart.off('click');
  chart.on('click', p=>{ if(p.dataType==='node'){ const n=allNodes.find(x=>x.id===p.data.id); if(n) showNode(n); }});
  bindGraphRuntimeEvents();
  requestAnimationFrame(()=>chart && chart.resize());
}
function showNode(n){
  const relatedPapers = (n.related_papers||[]).map(id=>getPaperById(id)).filter(Boolean);
  const localEdges = allEdges.filter(e=>e.source===n.id || e.target===n.id).slice(0,14);
  let paperDetail=''; if(n.type==='Paper'||n.type==='论文'||n.type_en==='Paper'){ const p=getPaperById(n.id); if(p) paperDetail=paperHtml(p,true); }
  document.getElementById('detailPanel').innerHTML = `
    <div class="detail-title">${escapeHtml(nodeName(n))}</div><div class="detail-meta">${escapeHtml(nodeType(n))} · ${escapeHtml(nodeCategory(n))} · ID: ${escapeHtml(n.id)}</div>
    <div class="detail-section"><h4>说明</h4><p>${escapeHtml(nodeDesc(n)||'')}</p></div>${paperDetail?`<div class="detail-section">${paperDetail}</div>`:''}
    <div class="detail-section"><h4>相关论文</h4><div class="related">${relatedPapers.length?relatedPapers.map(p=>paperInlineLink(p.id)).join(''):'<p class="muted">暂无直接关联论文</p>'}</div></div>
    <div class="detail-section"><h4>相关关系</h4>${localEdges.length?localEdges.map(e=>`<p><b>${escapeHtml(e.source)}</b> ${escapeHtml(edgeRelation(e))} <b>${escapeHtml(e.target)}</b><br><span class="muted">${escapeHtml(edgeEvidence(e)||'')}</span></p>`).join(''):'<p class="muted">暂无关系</p>'}</div>`;
}
function paperInlineLink(id){ const p=getPaperById(id); if(!p) return `<span>${escapeHtml(id)}</span>`; return `<a class="paper-ref" href="javascript:void(0)" onclick="showPaperModal('${escapeHtml(id)}')">[${escapeHtml(id)}] ${escapeHtml(paperTitle(p))}</a>`; }
function showPaperById(id){ const p=getPaperById(id); if(!p) return; document.getElementById('detailPanel').innerHTML = `<h3>论文详情</h3>${paperHtml(p,true)}`; }
function visualGallery(id, limit=8){ const vs=visualsForPaper(id); if(!vs.length) return ''; return `<div class="visual-gallery">${vs.slice(0,limit).map(v=>visualThumb(v)).join('')}</div>`; }
function visualTags(v){ const tags=Array.isArray(v.tags)?v.tags:[]; return tags.map(t=>`<span class="tag mini">${escapeHtml(t)}</span>`).join(''); }
function visualThumb(v){ return `<a href="/${escapeHtml(v.image_path)}" target="_blank"><img src="/${escapeHtml(v.image_path)}"/><span><b>${escapeHtml(v.id)}</b> · ${escapeHtml(v.visual_type||v.kind||'图表')} · p.${escapeHtml(v.page||'')}<br>${escapeHtml(truncate(v.caption||v.ai_summary||'visual',48))}</span></a>`; }
function paperHtml(p, full=false){
  const tags=(p.tags||[]).map(x=>`<span class="tag">${escapeHtml(x)}</span>`).join('');
  const vs=visualsForPaper(p.id).length;
  const accent=categoryAccent(paperCategory(p));
  const rec=p.recommendation || (p.relevance_score>=78?'精读':p.relevance_score>=55?'泛读':p.relevance_score>=32?'备用':'不建议纳入');
  const recCls=rec.includes('精读')?'rec-strong':rec.includes('泛读')?'rec-mid':rec.includes('备用')?'rec-backup':'rec-low';
  return `<div class="paper-card ${full?'flat':''}" style="--accent:${accent}"><div class="card-top"><span class="category-pill">${escapeHtml(paperCategory(p)||'未分类')}</span><span class="rec-badge ${recCls}">${escapeHtml(rec)} · ${escapeHtml(p.relevance_score||0)}</span></div><h3>${escapeHtml(paperTitle(p))}</h3><div class="paper-meta">${escapeHtml(p.id||'')} · ${escapeHtml(p.year||'')} · ${escapeHtml(p.source||'')} · 图表 ${vs}</div><p>${escapeHtml(full?field(p,'summary','summary_en'):truncate(field(p,'summary','summary_en'),190))}</p>
  <div class="relevance-note">${escapeHtml(p.relevance_reason||'已根据 LLM-MAS 主题自动判断相关度。')}</div>
  ${full?`<div class="detail-section"><h4>研究问题</h4><p>${escapeHtml(field(p,'problem','problem_en')||'')}</p></div><div class="detail-section"><h4>方法/技术路线</h4><p>${escapeHtml(field(p,'method','method_en')||'')}</p></div><div class="detail-section"><h4>贡献</h4><p>${escapeHtml(field(p,'contribution','contribution_en')||'')}</p></div><div class="detail-section"><h4>不足</h4><p>${escapeHtml(field(p,'limitation','limitation_en')||'')}</p></div><div class="detail-section"><h4>已入库图表</h4>${visualGallery(p.id)||'<p class="muted">暂无图表，可点击“提取图表”。</p>'}</div>`:''}
  <div class="tags">${tags}</div><div class="links">${p.url?`<a target="_blank" href="${escapeHtml(p.url)}">论文链接</a>`:''}${p.pdf?`<a target="_blank" href="/${escapeHtml(p.pdf)}">打开PDF</a>`:''}<a href="javascript:void(0)" onclick="showPaperById('${p.id}');scrollToId('graph-section')">右侧详情</a><a href="javascript:void(0)" onclick="showPaperModal('${p.id}')">弹窗详情</a><a href="javascript:void(0)" onclick="extractVisuals('${p.id}')">提取图表</a><a class="danger-link" href="javascript:void(0)" onclick="deletePaperCascade('${p.id}')">删除论文</a></div></div>`;
}
function renderPapers(){
  const q=document.getElementById('paperSearch')?.value?.trim().toLowerCase()||'';
  const list=allPapers.filter(p=>{ if(activeCategory && paperCategory(p)!==activeCategory && p.category!==activeCategory && p.category_en!==activeCategory) return false; if(!q) return true; return JSON.stringify(p).toLowerCase().includes(q); });
  document.getElementById('paperList').innerHTML = list.map(p=>paperHtml(p)).join('') || '<p class="muted">没有匹配论文。</p>';
}
function renderPaperSelector(){ document.getElementById('reportPaperSelector').innerHTML = allPapers.map(p=>`<label class="paper-check"><input type="checkbox" value="${escapeHtml(p.id)}" checked><span><strong>${escapeHtml(paperTitle(p))}</strong><small>${escapeHtml(p.id)} · ${escapeHtml(p.year||'')} · ${escapeHtml(paperCategory(p))} · ${escapeHtml(p.recommendation||'')}</small></span></label>`).join(''); }
function selectedPapers(){ const ids=Array.from(document.querySelectorAll('#reportPaperSelector input:checked')).map(x=>x.value); return allPapers.filter(p=>ids.includes(p.id)); }
function selectAllPapers(){ document.querySelectorAll('#reportPaperSelector input').forEach(x=>x.checked=true); }
function clearPaperSelection(){ document.querySelectorAll('#reportPaperSelector input').forEach(x=>x.checked=false); }
function countBy(arr, fn){ const o={}; arr.forEach(x=>{const k=fn(x)||'N/A'; o[k]=(o[k]||0)+1;}); return o; }
function stripThink(md=''){ return String(md||'').replace(/<think>[\s\S]*?<\/think>/gi,'').trim(); }
function linkPaperRefs(html){ return html.replace(/\[(P\d{2,}|P\d+)\]/g,(m,id)=>getPaperById(id)?`<a class="paper-ref" href="javascript:void(0)" onclick="showPaperModal('${escapeHtml(id)}')">[${escapeHtml(id)}]</a>`:m); }
function insertVisualRefs(html, visuals=[]){
  const pool=[]; const seen=new Set();
  [...(visuals||[]), ...(allVisuals||[])].forEach(v=>{ if(v && v.id && !seen.has(v.id)){ seen.add(v.id); pool.push(v); } });
  if(!pool.length) return html;
  const byId = Object.fromEntries(pool.map(v=>[v.id,v]));
  return html.replace(/(可配图|配图|Figure|图表)[:：]?\s*([A-Za-z]?V[0-9a-fA-F]{6,}|V[0-9a-fA-F]{6,})[^<]*/g,(m,label,vid)=>{
    const v = byId[vid] || pool.find(x=>m.includes(x.id));
    if(!v) return m;
    return `${m}<div class="inline-visual">${visualThumb(v)}</div>`;
  });
}
function mdToHtml(md='', visuals=[]){
  md = stripThink(md).replace(/```[\s\S]*?```/g, m=>`\n<pre>${escapeHtml(m.replace(/```/g,''))}</pre>\n`);
  const lines = md.split(/\r?\n/);
  let html='', inList=false, table=[];
  const flushList=()=>{ if(inList){ html+='</ul>'; inList=false; } };
  const flushTable=()=>{ if(!table.length) return; const rows=table.filter(r=>!/^\s*\|?\s*:?-{2,}/.test(r)); if(rows.length){ html+='<table class="md-table">'+rows.map((r,i)=>{ const cells=r.replace(/^\||\|$/g,'').split('|').map(c=>c.trim()); const tag=i===0?'th':'td'; return '<tr>'+cells.map(c=>`<${tag}>${inlineMd(escapeHtml(c))}</${tag}>`).join('')+'</tr>'; }).join('')+'</table>'; } table=[]; };
  for(const raw of lines){
    const line = raw.trimEnd();
    if(/^\s*\|.*\|\s*$/.test(line)){ flushList(); table.push(line); continue; } else flushTable();
    if(!line.trim()){ flushList(); continue; }
    if(line.startsWith('<pre>')){ flushList(); html+=line; continue; }
    let m;
    if((m=line.match(/^###\s+(.*)/))){ flushList(); html+=`<h3>${inlineMd(escapeHtml(m[1]))}</h3>`; }
    else if((m=line.match(/^##\s+(.*)/))){ flushList(); html+=`<h2>${inlineMd(escapeHtml(m[1]))}</h2>`; }
    else if((m=line.match(/^#\s+(.*)/))){ flushList(); html+=`<h1>${inlineMd(escapeHtml(m[1]))}</h1>`; }
    else if((m=line.match(/^[-*]\s+(.*)/))){ if(!inList){ html+='<ul>'; inList=true; } html+=`<li>${inlineMd(escapeHtml(m[1]))}</li>`; }
    else if((m=line.match(/^>\s?(.*)/))){ flushList(); html+=`<blockquote>${inlineMd(escapeHtml(m[1]))}</blockquote>`; }
    else { flushList(); html+=`<p>${inlineMd(escapeHtml(line))}</p>`; }
  }
  flushList(); flushTable();
  return insertVisualRefs(linkPaperRefs(html), visuals);
}
function inlineMd(s){
  s=String(s||'');
  s=s.replace(/!\[([^\]]*)\]\(([^)]+)\)/g,(m,alt,src)=>{
    const u=absLocalUrl(String(src||'').trim().replace(/^&quot;|&quot;$/g,''));
    if(!u) return m;
    return `<figure class="report-user-image"><img src="${escapeHtml(u)}" alt="${escapeHtml(alt)}"><figcaption>${escapeHtml(alt||'')}</figcaption></figure>`;
  });
  s=s.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+|\/[^)\s]+|uploads\/[^)\s]+|papers\/[^)\s]+)\)/g,(m,text,href)=>`<a href="${escapeHtml(absLocalUrl(href))}" target="_blank" rel="noopener">${text}</a>`);
  return s.replace(/\*\*(.*?)\*\*/g,'<strong>$1</strong>').replace(/`([^`]+)`/g,'<code>$1</code>');
}
function staticBarChart(title, data){
  const entries=Object.entries(data); const max=Math.max(1,...entries.map(x=>x[1]));
  return `<div class="static-chart"><h4>${escapeHtml(title)}</h4>${entries.map(([k,v])=>`<div class="bar-row"><span>${escapeHtml(k)}</span><div class="bar-bg"><i style="width:${Math.max(8, v/max*100)}%"></i></div><b>${v}</b></div>`).join('')||'<p class="muted">暂无数据</p>'}</div>`;
}
function reportPaperList(papers){
  return `<div class="report-paper-list"><h3>相关论文来源</h3>${papers.map(p=>`
    <div class="report-paper-line">
      <a class="paper-source-link" href="javascript:void(0)" onclick="showPaperModal('${escapeHtml(p.id)}');return false;">[${escapeHtml(p.id)}] ${escapeHtml(paperTitle(p))}</a>
      ${p.url?`<a target="_blank" rel="noopener" href="${escapeHtml(p.url)}">原文链接</a>`:''}
      ${p.pdf?`<a target="_blank" rel="noopener" href="/${escapeHtml(p.pdf)}">PDF</a>`:''}
    </div>`).join('')}</div>`;
}
function reportVisualBlock(visuals){ if(!visuals.length) return '<p class="muted">当前所选论文没有入库图表。可先在论文列表点击“提取图表”，或在上传时勾选“自动提取图表并入库”。</p>'; return `<div class="report-visuals">${visuals.slice(0,16).map(v=>`<figure><a href="/${escapeHtml(v.image_path)}" target="_blank"><img src="/${escapeHtml(v.image_path)}"></a><figcaption>${escapeHtml(v.id)} · ${escapeHtml(v.paper_id||'')} · p.${escapeHtml(v.page||'')} · ${escapeHtml(truncate(v.caption||v.kind||'',80))}</figcaption></figure>`).join('')}</div>`; }
function buildReportDocument(title, metaText, papers, visuals, markdown, reasoning='', docId='reportDocument'){
  const cats=countBy(papers,paperCategory), years=countBy(papers,p=>p.year||'N/A');
  const reasoningBlock = reasoning ? `<details class="thinking-box"><summary>模型思考过程 / 推理草稿</summary><pre>${escapeHtml(reasoning)}</pre></details>` : '';
  return `<div class="report-document" id="${escapeHtml(docId)}"><h2>${escapeHtml(title||'AI 研究发现综述')}</h2><p class="muted">${escapeHtml(metaText||'')}</p>${reasoningBlock}${reportPaperList(papers)}<div class="ai-report">${mdToHtml(markdown||'', visuals)}</div><h3>图表分析</h3><div class="chart-row">${staticBarChart('论文分类分布',cats)}${staticBarChart('年份分布',years)}</div><h3>数据库图表素材</h3>${reportVisualBlock(visuals)}</div>`;
}
function currentReportId(){ return latestReportData?.report_id || latestReportData?.id || ''; }
function currentReportTitle(){ return latestReportData?.title || 'AI 研究发现综述'; }
function reportModalToolbar(){
  const id=currentReportId();
  if(!id) return '';
  return `<div class="report-edit-toolbar">
    <strong>已保存报告：${escapeHtml(id)}</strong>
    <button type="button" onclick="openReportEditor()">修改综述</button>
    <button type="button" class="ghost" onclick="openReportEditor('paper')">插入论文</button>
    <button type="button" class="ghost" onclick="openReportEditor('visual')">插入数据库图片</button>
    <button type="button" class="danger" onclick="deleteCurrentReport()">删除此综述</button>
  </div>`;
}
function openReportModal(html){
  const modal=document.getElementById('reportModal'); const body=document.getElementById('reportModalBody');
  if(!modal || !body){ document.getElementById('reportOutput').innerHTML=html; return; }
  body.innerHTML = reportModalToolbar() + String(html||'').replace('id="reportDocument"', 'id="reportModalDocument"');
  modal.classList.add('show');
  document.body.classList.add('modal-open');
}
function closeReportModal(){ document.getElementById('reportModal')?.classList.remove('show'); document.body.classList.remove('modal-open'); }
function openLatestReportModal(){ openReportPreviewPage(currentReportId()); }
function escapeRegExp(s=''){ return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
function uniqueStrings(arr){ const seen=new Set(); const out=[]; (arr||[]).forEach(x=>{ const v=String(x||'').trim(); if(v&&!seen.has(v)){seen.add(v); out.push(v);} }); return out; }
function paperIdsFromMarkdown(md=''){
  return allPapers.filter(p=>{ const id=String(p.id||''); return id && new RegExp(`\\[${escapeRegExp(id)}\\]|\\b${escapeRegExp(id)}\\b`).test(md); }).map(p=>p.id);
}
function visualIdsFromMarkdown(md=''){ return uniqueStrings(Array.from(String(md||'').matchAll(/\bV[0-9a-fA-F]{6,32}\b/g)).map(m=>m[0])); }
function reportVisualPoolFromMarkdown(md=''){
  const ids=new Set([...(latestReportData?.visuals||[]).map(v=>v.id), ...visualIdsFromMarkdown(md)]);
  const pool=[]; const seen=new Set();
  [...(latestReportData?.visuals||[]), ...(allVisuals||[])].forEach(v=>{ if(v && v.id && ids.has(v.id) && !seen.has(v.id)){ seen.add(v.id); pool.push(v); } });
  return pool;
}
function paperIdsFromVisualIds(ids=[]){
  const idSet=new Set(ids||[]);
  return uniqueStrings((allVisuals||[]).filter(v=>v && idSet.has(v.id) && v.paper_id).map(v=>v.paper_id));
}
function insertTextAtCursor(textarea, text){
  if(!textarea) return;
  const start=textarea.selectionStart ?? textarea.value.length;
  const end=textarea.selectionEnd ?? textarea.value.length;
  textarea.value = textarea.value.slice(0,start) + text + textarea.value.slice(end);
  textarea.focus();
  const pos=start + text.length; textarea.selectionStart=textarea.selectionEnd=pos;
  updateReportEditPreview();
}
function wrapSelection(prefix='', suffix=''){
  const ta=document.getElementById('reportMarkdownEditor'); if(!ta) return;
  const start=ta.selectionStart ?? ta.value.length;
  const end=ta.selectionEnd ?? ta.value.length;
  const selected=ta.value.slice(start,end);
  const text = selected ? prefix + selected + suffix : prefix + '这里输入文字' + suffix;
  ta.value = ta.value.slice(0,start) + text + ta.value.slice(end);
  ta.focus();
  if(selected){ ta.selectionStart=start; ta.selectionEnd=start+text.length; }
  else{ ta.selectionStart=start+prefix.length; ta.selectionEnd=start+prefix.length+6; }
  updateReportEditPreview();
}
function insertCustomText(){
  const ta=document.getElementById('reportMarkdownEditor');
  const box=document.getElementById('quickInsertText');
  const text=(box?.value || '').trim();
  if(!text) return alert('请先输入要插入的文字。');
  insertTextAtCursor(ta, `\n\n${text}\n`);
  box.value='';
}
function replaceReportText(replaceAll=false){
  const ta=document.getElementById('reportMarkdownEditor'); if(!ta) return;
  const from=document.getElementById('replaceFromText')?.value || '';
  const to=document.getElementById('replaceToText')?.value || '';
  if(!from) return alert('请先填写“要修改的原文字”。');
  if(!ta.value.includes(from)) return alert('正文里没有找到这段文字。');
  ta.value = replaceAll ? ta.value.split(from).join(to) : ta.value.replace(from, to);
  ta.focus(); updateReportEditPreview();
}
function insertSelectedPaperRef(){
  const sel=document.getElementById('insertPaperSelect'); const ta=document.getElementById('reportMarkdownEditor');
  const id=sel?.value; const p=getPaperById(id); if(!p) return alert('请选择要插入的论文');
  insertTextAtCursor(ta, `\n\n- 相关论文：[${p.id}] ${paperTitle(p)}\n`);
}
function editorVisualsByPaper(){
  const paperId=document.getElementById('visualPaperFilter')?.value || '';
  return (allVisuals||[]).filter(v=>!paperId || v.paper_id===paperId);
}
function refreshEditorVisualPicker(){
  const paperId=document.getElementById('visualPaperFilter')?.value || '';
  const paper=getPaperById(paperId);
  const visuals=editorVisualsByPaper();
  const select=document.getElementById('insertVisualSelect');
  const paperTip=document.getElementById('editorSelectedPaperTip');
  const gallery=document.getElementById('editorPaperVisualGallery');
  if(select){
    select.innerHTML = visuals.length
      ? visuals.map(v=>`<option value="${escapeHtml(v.id)}">${escapeHtml(v.id)} · ${escapeHtml(v.paper_id||'')} · p.${escapeHtml(v.page||'')} · ${escapeHtml(truncate(v.caption||v.ai_summary||v.visual_type||'',70))}</option>`).join('')
      : '<option value="">该论文暂无数据库图片</option>';
  }
  if(paperTip){
    paperTip.innerHTML = paper
      ? `<strong>${escapeHtml(paper.id)} · ${escapeHtml(paperTitle(paper))}</strong><button type="button" class="ghost mini-btn" onclick="showPaperModal('${escapeHtml(paper.id)}')">查看论文详情</button>`
      : '<span class="muted">当前显示全部论文的数据库图片。</span>';
  }
  if(gallery){
    gallery.innerHTML = visuals.length ? visuals.slice(0,80).map(v=>`<button type="button" class="editor-visual-card" data-editor-visual-id="${escapeHtml(v.id)}" onclick="selectEditorVisual('${escapeHtml(v.id)}')">
      <img src="/${escapeHtml(v.image_path||'')}" alt="${escapeHtml(v.id)}">
      <span>${escapeHtml(v.id)} · ${escapeHtml(v.paper_id||'')} · p.${escapeHtml(v.page||'')}</span>
      <small>${escapeHtml(truncate(v.caption||v.ai_summary||v.visual_type||'数据库图片',55))}</small>
    </button>`).join('') : '<p class="muted">这篇论文还没有提取到数据库图片。可以先在论文列表点击“提取图表”。</p>';
  }
  selectEditorVisual(select?.value || '');
}
function selectEditorVisual(id){
  const select=document.getElementById('insertVisualSelect');
  if(select && id) select.value=id;
  document.querySelectorAll('.editor-visual-card').forEach(card=>card.classList.toggle('active', card.dataset.editorVisualId===id));
}
function insertSelectedVisualRef(){
  const sel=document.getElementById('insertVisualSelect'); const ta=document.getElementById('reportMarkdownEditor');
  const id=sel?.value; const v=(allVisuals||[]).find(x=>x.id===id); if(!v) return alert('请选择要插入的数据库图片');
  const p=v.paper_id ? getPaperById(v.paper_id) : null;
  const srcText = p ? `来源论文：[${p.id}] ${paperTitle(p)}。` : '';
  insertTextAtCursor(ta, `\n\n可配图：${v.id}，${srcText}说明：${v.caption || v.ai_summary || v.visual_type || '数据库图表'}。\n`);
}
async function uploadReportImageAndInsert(){
  const input=document.getElementById('reportImageUpload');
  const caption=(document.getElementById('reportImageCaption')?.value || '上传图片').trim();
  const ta=document.getElementById('reportMarkdownEditor');
  if(!input?.files?.length) return alert('请先选择要插入的图片。');
  const form=new FormData();
  form.append('file', input.files[0]);
  try{
    const res=await fetchJson('/api/reports/upload-image',{method:'POST',body:form});
    insertTextAtCursor(ta, `

![${caption}](${res.url || '/' + res.path})
`);
    input.value='';
    const c=document.getElementById('reportImageCaption'); if(c) c.value='';
  }catch(e){ alert('图片上传失败：'+e.message); }
}

function updateReportEditPreview(){
  const md=document.getElementById('reportMarkdownEditor')?.value || '';
  const preview=document.getElementById('reportEditPreview');
  if(preview) preview.innerHTML = mdToHtml(md, reportVisualPoolFromMarkdown(md));
}
function openReportEditor(focusType=''){
  if(!currentReportId()) return alert('请先查看一份历史综述');
  const modal=document.getElementById('reportModal');
  const body=document.getElementById('reportModalBody'); if(!body) return;
  modal?.classList.add('show'); document.body.classList.add('modal-open');
  const paperOptions=(allPapers||[]).map(p=>`<option value="${escapeHtml(p.id)}">${escapeHtml(p.id)} · ${escapeHtml(truncate(paperTitle(p),70))}</option>`).join('');
  const paperFilterOptions='<option value="">全部论文图片</option>' + (allPapers||[]).map(p=>`<option value="${escapeHtml(p.id)}">${escapeHtml(p.id)} · ${escapeHtml(truncate(paperTitle(p),70))}</option>`).join('');
  body.innerHTML = `<div class="report-editor-panel">
    <div class="report-editor-head">
      <div><h3>修改已生成综述</h3><p class="muted">正文编辑框可以直接插入字、删除字、修改字。保存后历史综述会被覆盖更新。</p></div>
      <div class="actions"><button type="button" onclick="saveReportEdit()">保存修改</button><button type="button" class="ghost" onclick="closeReportModal()">取消</button><button type="button" class="danger" onclick="deleteCurrentReport()">删除此综述</button></div>
    </div>
    <label class="editor-label">报告标题</label>
    <input id="editReportTitle" class="report-title-input" value="${escapeHtml(currentReportTitle())}" />

    <div class="text-edit-tools">
      <div class="quick-text-box">
        <label>插入文字</label>
        <textarea id="quickInsertText" placeholder="在这里输入要插入到正文光标位置的新文字"></textarea>
        <div class="actions"><button type="button" onclick="insertCustomText()">插入文字</button><button type="button" class="ghost" onclick="wrapSelection('## ', '')">变成二级标题</button><button type="button" class="ghost" onclick="wrapSelection('**', '**')">加粗选中文字</button></div>
      </div>
      <div class="quick-text-box">
        <label>修改/替换文字</label>
        <input id="replaceFromText" placeholder="要修改的原文字" />
        <input id="replaceToText" placeholder="修改成的新文字" />
        <div class="actions"><button type="button" class="ghost" onclick="replaceReportText(false)">替换第一个</button><button type="button" class="ghost" onclick="replaceReportText(true)">全部替换</button></div>
      </div>
    </div>

    <div class="insert-tools">
      <div class="insert-tool"><label>插入论文引用</label><select id="insertPaperSelect">${paperOptions}</select><button type="button" onclick="insertSelectedPaperRef()">插入论文</button></div>
      <div class="insert-tool report-image-insert-tool">
        <label>插入上传图片</label>
        <input id="reportImageUpload" type="file" accept="image/*" />
        <input id="reportImageCaption" placeholder="图片说明，可不填" />
        <button type="button" onclick="uploadReportImageAndInsert()">上传并插入图片</button>
      </div>
      <div class="insert-tool visual-insert-tool">
        <label>插入数据库图片：先选论文，再看该论文的数据库图片</label>
        <select id="visualPaperFilter" onchange="refreshEditorVisualPicker()">${paperFilterOptions}</select>
        <div id="editorSelectedPaperTip" class="editor-paper-tip"></div>
        <select id="insertVisualSelect" onchange="selectEditorVisual(this.value)"></select>
        <button type="button" onclick="insertSelectedVisualRef()">插入所选图片</button>
        <div id="editorPaperVisualGallery" class="editor-paper-visual-gallery"></div>
      </div>
    </div>
    <label class="editor-label">正文 Markdown：这里可以直接手动打字、删除、复制粘贴和修改</label>
    <textarea id="reportMarkdownEditor" class="report-markdown-editor">${escapeHtml(latestReportData?.markdown || '')}</textarea>
    <div class="editor-help">提示：论文写成 <b>[P01]</b> 会变成可点击论文弹窗；图片写成 <b>可配图：Vxxxxxx</b> 会自动插入数据库图片；也可以用“上传并插入图片”插入本地图片。要删除或改某段内容，直接在编辑框里处理再保存。</div>
    <h3>实时预览</h3><div id="reportEditPreview" class="report-edit-preview"></div>
  </div>`;
  document.getElementById('reportMarkdownEditor')?.addEventListener('input', updateReportEditPreview);
  refreshEditorVisualPicker();
  if(focusType==='paper') document.getElementById('insertPaperSelect')?.focus();
  if(focusType==='visual') document.getElementById('visualPaperFilter')?.focus();
  updateReportEditPreview();
}
async function saveReportEdit(){
  const id=currentReportId(); if(!id) return alert('没有可保存的报告');
  const title=(document.getElementById('editReportTitle')?.value || currentReportTitle()).trim();
  const md=document.getElementById('reportMarkdownEditor')?.value || '';
  const visualIds=uniqueStrings([...(latestReportData?.visuals||[]).map(v=>v.id), ...visualIdsFromMarkdown(md)]);
  const paperIds=uniqueStrings([...(latestReportData?.papers||[]).map(p=>p.id), ...paperIdsFromMarkdown(md), ...paperIdsFromVisualIds(visualIds)]);
  try{
    const res=await fetchJson(`/api/reports/${id}`,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({title, markdown:md, paper_ids:paperIds, visual_ids:visualIds})});
    latestReportData={...res, report_id:res.report_id||res.id};
    latestReportHtml = buildReportDocument(res.title||title, `已修改保存 · 关联论文：${(res.papers||[]).length}`, res.papers||[], res.visuals||[], res.markdown||'', res.reasoning||'', 'reportDocument');
    await loadReportHistory();
    closeReportModal();
    openReportPreviewPage(id);
  }catch(e){ alert('保存失败：'+e.message); }
}
async function deleteCurrentReport(){ const id=currentReportId(); if(!id) return alert('没有可删除的报告'); await deleteReport(id); closeReportModal(); }

async function generateReport(){
  const papers=selectedPapers(); if(!papers.length){ document.getElementById('reportOutput').innerHTML='<p class="muted">请至少选择一篇论文。</p>'; return; }
  document.getElementById('reportOutput').innerHTML='<p class="muted">正在调用 AI 生成综述，请稍等...</p>';
  try{
    const res=await fetchJson('/api/reports/ai',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({paper_ids:papers.map(p=>p.id), language:document.getElementById('reportLang').value})});
    latestReportData={...res, report_id:res.report_id||res.id};
    const visuals=res.visuals||[];
    latestReportHtml = buildReportDocument(res.title||'AI 研究发现综述', `生成时间：${new Date().toLocaleString()} · 选择论文：${papers.length}`, papers, visuals, res.markdown||'', res.reasoning||'', 'reportDocument');
    document.getElementById('reportOutput').innerHTML='';
    openReportPreviewPage(currentReportId());
    loadReportHistory();
  }catch(e){ document.getElementById('reportOutput').innerHTML=`<p class="error">AI 报告生成失败：${escapeHtml(e.message)}<br>请检查 API 设置。</p>`; }
}

async function imgToDataUrl(img){
  try{ const src=img.getAttribute('src'); if(!src || src.startsWith('data:')) return; const abs=new URL(src, location.origin).href; const blob=await (await fetch(abs)).blob(); const reader=new FileReader(); const data=await new Promise((res,rej)=>{reader.onload=()=>res(reader.result); reader.onerror=rej; reader.readAsDataURL(blob);}); img.setAttribute('src', data); }catch(e){ if(img.getAttribute('src')?.startsWith('/')) img.setAttribute('src', location.origin + img.getAttribute('src')); }
}
async function ensureReportViewAssets(){
  const [script, css] = await Promise.all([
    fetch('/static/report_view.js?v=3.11.9').then(r=>r.text()).catch(()=>''),
    fetch('/static/style.css?v=3.11.9').then(r=>r.text()).catch(()=>''),
  ]);
  return {script, css};
}
function filenameSafe(s=''){ return String(s||'report').replace(/[\\/:*?"<>|]+/g,'_').slice(0,80) || 'report'; }
function normalizeReportForViewer(r){
  const papers = r.papers || [];
  const visuals = r.visuals || [];
  return {
    report:r,
    papers,
    visuals,
    // 导出 HTML 只打包当前报告相关数据，避免把全站图片一起转进去导致非常慢。
    all_papers: papers.length ? papers : ((allPapers&&allPapers.length)?allPapers:[]),
    all_visuals: visuals,
    base_url: location.origin
  };
}
async function fetchReportFull(id){
  const r=await fetchJson(`/api/reports/${encodeURIComponent(id)}`);
  const papers=r.papers||[]; const visuals=r.visuals||[];
  latestReportData={report_id:r.id, id:r.id, title:r.title||'历史综述', markdown:r.markdown, reasoning:r.reasoning||'', papers, visuals, paper_ids:r.paper_ids||papers.map(p=>p.id), created_at:r.created_at};
  latestReportHtml = buildReportDocument(r.title||'历史综述', `保存时间：${r.created_at||''} · 选择论文：${papers.length}`, papers, visuals, r.markdown||'', r.reasoning||'', 'reportDocument');
  return latestReportData;
}
function openReportPreviewPage(id=currentReportId()){
  if(!id) return alert('请先选择一份历史综述。');
  window.open(`/report/${encodeURIComponent(id)}`, '_blank', 'noopener');
}

function looksLikeImagePath(src=''){
  src=String(src||'').split('?')[0].toLowerCase();
  return /\.(png|jpe?g|gif|webp|bmp|svg)$/.test(src) || src.startsWith('data:image/');
}
async function srcToDataUrl(src){
  src=String(src||'').trim().replace(/^&quot;|&quot;$/g,'');
  if(!src || src.startsWith('data:image/')) return src;
  if(/^blob:/i.test(src)) return src;
  let abs='';
  try{ abs=new URL(src, location.origin).href; }catch(e){ abs=src; }
  try{
    const res=await fetch(abs, {cache:'force-cache'});
    if(!res.ok) throw new Error('image fetch failed');
    const blob=await res.blob();
    const type=(blob.type||'').toLowerCase();
    if(type && !type.startsWith('image/')) return abs;
    return await new Promise((resolve,reject)=>{ const reader=new FileReader(); reader.onload=()=>resolve(reader.result); reader.onerror=reject; reader.readAsDataURL(blob); });
  }catch(e){
    return abs;
  }
}
async function asyncReplace(str, regex, replacer){
  const matches=[];
  String(str||'').replace(regex, (...args)=>{ matches.push(args); return args[0]; });
  let out=String(str||'');
  for(const args of matches){
    const original=args[0];
    const replacement=await replacer(...args);
    out=out.split(original).join(replacement);
  }
  return out;
}
async function embedImagesForStandaloneExport(data){
  // v3.11.9：只内嵌“当前报告真正用到的图片”，不再转换全站图表，避免导出极慢或 HTML 过大。
  const cloned=JSON.parse(JSON.stringify(data||{}));
  const cache=new Map();
  const convert=async(src)=>{
    src=String(src||'').trim();
    if(!src) return src;
    if(src.startsWith('data:image/')) return src;
    if(cache.has(src)) return cache.get(src);
    const v=await srcToDataUrl(src);
    cache.set(src,v);
    return v;
  };
  const lists=[cloned.visuals, cloned.report?.visuals].filter(Array.isArray);
  for(const list of lists){
    for(const item of list){
      if(!item) continue;
      for(const key of ['image_path','img','image','src','url']){
        if(item[key] && (key!=='url' || looksLikeImagePath(item[key]) || String(item[key]).includes('/uploads/visuals/'))){
          item[key]=await convert(item[key]);
        }
      }
    }
  }
  // 弹窗里仍可显示当前报告关联图表；不打包无关图表。
  cloned.all_visuals = Array.isArray(cloned.visuals) ? cloned.visuals : [];
  if(cloned.report && cloned.report.markdown){
    cloned.report.markdown = await asyncReplace(cloned.report.markdown, /!\[([^\]]*)\]\(([^)]+)\)/g, async(m, alt, src)=>{
      const clean=String(src||'').trim().replace(/^<|>$/g,'');
      const embedded=await convert(clean);
      return `![${alt}](${embedded})`;
    });
  }
  cloned.base_url = location.origin;
  return cloned;
}

function standaloneImageCss(){
  return `
body{background:#f6f8fc;margin:0;font-family:Arial,'Microsoft YaHei',sans-serif;color:#172033}.export-page{max-width:1220px;margin:28px auto;padding:0 20px 44px}.clean-report-document{background:#fff}.export-page,.clean-report-document,.report-document,.ai-report{overflow-x:hidden}.clean-report-document img,.report-document img,.ai-report img,.modal-card img{max-width:100%;height:auto;object-fit:contain}.clean-report-document figure,.report-document figure,.ai-report figure{max-width:100%;overflow:hidden}.report-user-image{margin:18px auto!important;padding:10px;border:1px solid #e2e8f0;border-radius:14px;background:#fff;display:block!important;width:100%!important;max-width:1120px!important;overflow:hidden}.report-user-image img{display:block;width:100%!important;max-width:100%!important;height:auto!important;max-height:none!important;object-fit:contain;border-radius:10px;background:#f8fafc}.report-user-image figcaption{font-size:12px;color:#64748b;margin-top:6px}.inline-visual{display:block;width:100%;max-width:1120px;margin:16px auto 22px}.inline-visual a{display:block}.inline-visual img{display:block;width:100%!important;max-width:100%!important;height:auto!important;max-height:none!important;object-fit:contain;border-radius:12px;background:#fff}.report-visuals{display:grid;grid-template-columns:repeat(auto-fit,minmax(360px,1fr));gap:16px}.report-visuals figure{border:1px solid #e2e8f0;border-radius:14px;padding:10px;margin:0;background:#fff;overflow:hidden}.report-visuals img{display:block;width:100%!important;height:auto!important;max-height:none!important;object-fit:contain;background:#f8fafc}.visual-gallery img{width:100%;height:150px;object-fit:contain;background:#f8fafc}.md-table{display:block;max-width:100%;overflow-x:auto}`;
}
function buildStandaloneReportHtml(data, assets){
  const payload=JSON.stringify(data).replace(/</g,'\\u003c');
  const css=assets.css || '';
  const script=assets.script || '';
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(data.report?.title||'AI研究发现综述')}</title><style>${css}\n${standaloneImageCss()}</style></head><body><main class="export-page"><div id="cleanReportRoot"></div></main><div id="paperModal" class="modal" onclick="if(event.target.id==='paperModal') closePaperModal()"><div class="modal-card"><button class="modal-close" onclick="closePaperModal()">×</button><div id="paperModalBody"></div></div></div><script>${script}
window.REPORT_VIEWER_DATA=${payload};
document.addEventListener('DOMContentLoaded',function(){
  const root=document.getElementById('cleanReportRoot');
  try{ ReportViewer.renderInto(root, window.REPORT_VIEWER_DATA); }
  catch(e){ root.innerHTML='<div class="loading-card error">打开失败：'+String(e.message||e)+'</div>'; }
});<\/script></body></html>`;
}
async function exportReportHtml(id='', embedBase64=false){
  const reportId=id || currentReportId();
  if(!reportId) return alert('请先在历史综述中选择要导出的报告。');
  const oldCursor=document.body.style.cursor;
  document.body.style.cursor='progress';
  try{
    const r = (latestReportData && (latestReportData.id===reportId || latestReportData.report_id===reportId)) ? latestReportData : await fetchReportFull(reportId);
    let data=normalizeReportForViewer(r);
    data.base_url = location.origin;
    if(embedBase64){
      // 内嵌图片版：适合发给别人离线打开；文件会变大，导出会比普通版慢。
      data = await embedImagesForStandaloneExport(data);
    }
    const assets=await ensureReportViewAssets();
    const html=buildStandaloneReportHtml(data, assets);
    const b=new Blob([html],{type:'text/html;charset=utf-8'});
    const a=document.createElement('a');
    a.href=URL.createObjectURL(b);
    const suffix=embedBase64 ? '_base64内嵌图片' : '_联网图片';
    a.download=filenameSafe((r.title||'LLM-MAS_AI研究发现综述')+suffix)+'.html';
    a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href), 3000);
  }catch(e){ alert('导出失败：'+e.message); }
  finally{ document.body.style.cursor=oldCursor; }
}

async function loadReportHistory(){
  try{
    allReports = await fetchJson('/api/reports/history');
    const box=document.getElementById('reportHistory'); if(!box) return;
    box.innerHTML = allReports.length ? allReports.map(r=>`<div class="history-item"><div><strong>${escapeHtml(r.title||r.id)}</strong><span>${escapeHtml(r.created_at||'')} · ${escapeHtml((r.paper_ids||[]).join(', '))}</span></div><div class="history-actions"><button class="ghost" onclick="viewReport('${escapeHtml(r.id)}')">查看</button><button class="ghost" onclick="editReport('${escapeHtml(r.id)}')">修改</button><button class="ghost" onclick="exportReportHtml('${escapeHtml(r.id)}', false)">导出HTML</button><button class="ghost" onclick="exportReportHtml('${escapeHtml(r.id)}', true)">导出HTML(base64)</button><button class="danger" onclick="deleteReport('${escapeHtml(r.id)}')">删除</button></div></div>`).join('') : '<p class="muted">暂无历史报告，生成后会自动保存。</p>';
  }catch(e){}
}
async function viewReport(id){
  openReportPreviewPage(id);
}
async function editReport(id){
  try{
    await fetchReportFull(id);
    openReportEditor();
  }catch(e){ alert('打开修改弹窗失败：'+e.message); }
}


async function deleteReport(id){
  if(!confirm('确定删除这份历史报告吗？')) return;
  await fetchJson(`/api/reports/${id}`, {method:'DELETE'});
  await loadReportHistory();
  if(latestReportData?.report_id===id || latestReportData?.id===id){
    latestReportData=null; latestReportHtml='';
    document.getElementById('reportOutput').innerHTML='<p class="muted">历史报告已删除。</p>';
    document.getElementById('reportModalBody').innerHTML='';
  }
}
function toggleGraphExpand(){
  const card=document.querySelector('.graph-card'); if(!card) return;
  card.classList.toggle('expanded');
  document.body.classList.toggle('graph-open', card.classList.contains('expanded'));
  clearGraphHover();
  setTimeout(()=>{ if(chart){ chart.resize(); renderGraph(); } }, 220);
}
async function extractVisuals(id){ const panel=document.getElementById('adminMessage'); if(panel) panel.textContent='正在提取图表...'; try{ const res=await fetchJson(`/api/papers/${id}/extract-visuals?ai_analyze=false`,{method:'POST'}); await reloadAll(`已提取 ${res.count} 个图表/页面快照`); }catch(e){ if(panel) panel.textContent='提取失败：'+e.message; alert('提取失败：'+e.message); } }
async function extractAllVisuals(){ const panel=document.getElementById('adminMessage'); if(panel) panel.textContent='正在批量提取已有 PDF 图表，可能需要一两分钟...'; try{ const res=await fetchJson('/api/visuals/extract-all?ai_analyze=false',{method:'POST'}); await reloadAll(`批量提取完成，共入库 ${res.total} 个图表/页面快照`); alert(`批量提取完成，共入库 ${res.total} 个图表/页面快照`); }catch(e){ if(panel) panel.textContent='批量提取失败：'+e.message; alert('批量提取失败：'+e.message); } }
function showPaperModal(id){ const p=getPaperById(id); if(!p) return; const modal=document.getElementById('paperModal'); const body=document.getElementById('paperModalBody'); body.innerHTML=paperHtml(p,true); modal.classList.add('show'); }
function closePaperModal(){ document.getElementById('paperModal')?.classList.remove('show'); }

function renderVisualManager(){
  const box=document.getElementById('visualManager'); if(!box) return;
  const items=(allVisuals||[]).slice(0,300);
  if(!items.length){ box.innerHTML='<p class="muted">暂无图表。可先提取已有 PDF 图表，或上传论文时勾选自动提取。</p>'; return; }
  box.innerHTML = items.map(v=>`<div class="visual-edit-card" id="visual-card-${escapeHtml(v.id)}">
    <div class="visual-preview">${visualThumb(v)}</div>
    <div class="visual-edit-fields">
      <div class="mini-meta">${escapeHtml(v.id)} · ${escapeHtml(v.paper_id||v.draft_id||'')} · p.${escapeHtml(v.page||'')}</div>
      <input id="v-kind-${escapeHtml(v.id)}" value="${escapeHtml(v.kind||'')}" placeholder="kind" />
      <input id="v-type-${escapeHtml(v.id)}" value="${escapeHtml(v.visual_type||'')}" placeholder="类型：表格/架构图/实验结果图..." />
      <input id="v-tags-${escapeHtml(v.id)}" value="${escapeHtml((v.tags||[]).join(', '))}" placeholder="标签，逗号分隔" />
      <textarea id="v-caption-${escapeHtml(v.id)}" placeholder="图注">${escapeHtml(v.caption||'')}</textarea>
      <textarea id="v-summary-${escapeHtml(v.id)}" placeholder="AI/人工总结">${escapeHtml(v.ai_summary||'')}</textarea>
      <div class="actions"><button class="ghost" onclick="saveVisual('${escapeHtml(v.id)}')">保存修改</button><button class="danger" onclick="deleteVisual('${escapeHtml(v.id)}')">删除图表</button></div>
    </div>
  </div>`).join('');
}
async function saveVisual(id){
  const body={
    kind:document.getElementById(`v-kind-${id}`)?.value||'',
    visual_type:document.getElementById(`v-type-${id}`)?.value||'',
    caption:document.getElementById(`v-caption-${id}`)?.value||'',
    ai_summary:document.getElementById(`v-summary-${id}`)?.value||'',
    tags:(document.getElementById(`v-tags-${id}`)?.value||'').split(/[,，;；]/).map(x=>x.trim()).filter(Boolean)
  };
  await fetchJson(`/api/visuals/${id}`,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  await reloadAll('图表已更新');
}
async function deleteVisual(id){
  if(!confirm('确定删除这个图表记录和图片文件吗？')) return;
  await fetchJson(`/api/visuals/${id}`,{method:'DELETE'});
  await reloadAll('图表已删除');
}
function renderBatchProgress(job){
  const pct = job.total ? Math.round((job.current||0) * 100 / job.total) : 0;
  const results = job.results || [];
  return `<div class="analysis-card batch-progress-card">
    <div class="progress-head"><strong>${escapeHtml(job.message||'正在处理...')}</strong><span>${escapeHtml(job.current||0)} / ${escapeHtml(job.total||0)} · ${pct}%</span></div>
    <div class="progress-bar"><i style="width:${pct}%"></i></div>
    ${job.current_url && job.status==='running' ? `<p class="mini-meta">当前：${escapeHtml(job.current_url)}</p>` : ''}
    <div class="batch-result-list">${results.map(r=>{
      const a=r.analysis||{};
      if(r.status==='error') return `<div class="draft-item error"><strong>失败</strong><span>${escapeHtml(r.url)} · ${escapeHtml(r.error||'')}</span></div>`;
      return `<div class="draft-item"><strong>${escapeHtml(a.title_zh||a.title||r.url)}</strong><span>${escapeHtml(a.category||'')} · ${escapeHtml(a.recommendation||'')} · 相关度 ${escapeHtml(a.relevance_score||0)} · 图表 ${escapeHtml(r.visuals_count||0)} · ${r.committed?'已入库':'暂存'}</span>${!r.committed?`<button onclick="commitDraft('${escapeHtml(r.draft_id)}')">确认加入数据库</button>`:''}</div>`;
    }).join('')}</div>
  </div>`;
}

async function batchAnalyzeLinks(){
  const box=document.getElementById('batchImportResult');
  const links=document.getElementById('batchLinksText')?.value||'';
  const body={
    links_text:links,
    extract_visuals:!!document.getElementById('batchExtractVisuals')?.checked,
    ai_visuals:!!document.getElementById('batchAiVisuals')?.checked,
    add_to_db:!!document.getElementById('batchAddToDb')?.checked
  };
  if(!links.trim()){ box.innerHTML='<p class="error">请先粘贴论文链接。</p>'; return; }
  box.innerHTML='<div class="analysis-card"><div class="progress-head"><strong>正在创建批量任务...</strong><span>0%</span></div><div class="progress-bar"><i style="width:5%"></i></div><p class="muted">页面会实时刷新进度，不再一直卡在等待状态。</p></div>';
  try{
    const start=await fetchJson('/api/batch-links/start',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    const jobId=start.job_id;
    let ticks=0;
    const timer=setInterval(async()=>{
      ticks++;
      try{
        const job=await fetchJson(`/api/batch-links/status/${jobId}`);
        box.innerHTML=renderBatchProgress(job);
        if(job.status==='done' || job.status==='error'){
          clearInterval(timer);
          await reloadAll('批量链接分析完成');
          loadDrafts();
        }
      }catch(e){
        clearInterval(timer);
        box.innerHTML=`<p class="error">进度查询失败：${escapeHtml(e.message)}</p>`;
      }
      if(ticks>7200){clearInterval(timer); box.insertAdjacentHTML('beforeend','<p class="warn">任务时间较长，进度轮询已停止，可以刷新后查看暂存论文。</p>');}
    }, 1600);
  }catch(e){ box.innerHTML=`<p class="error">批量导入失败：${escapeHtml(e.message)}</p>`; }
}

function toggleCollapse(id, btn){
  const el=document.getElementById(id); if(!el) return;
  const now=el.classList.toggle('collapsed');
  if(btn) btn.textContent = now ? '展开' + (id==='papersBody'?'论文':'图表库') : '收起' + (id==='papersBody'?'论文':'图表库');
}


function bindEvents(){
  document.getElementById('searchBox').addEventListener('input',e=>{activeSearch=e.target.value;renderGraph();});
  document.getElementById('paperSearch').addEventListener('input',renderPapers);
  document.getElementById('paperForm').addEventListener('submit',submitPaper);
  document.getElementById('nodeForm').addEventListener('submit',submitNode);
  document.getElementById('edgeForm').addEventListener('submit',submitEdge);
  document.getElementById('uploadForm').addEventListener('submit',submitUpload);
  document.getElementById('settingsForm').addEventListener('submit',saveSettings);
}
async function submitPaper(e){ e.preventDefault(); const f=new FormData(e.target), p=Object.fromEntries(f.entries()); p.year=p.year?Number(p.year):null; p.tags=p.tags?p.tags.split(',').map(x=>x.trim()).filter(Boolean):[]; p.include_in_db=true; await fetchJson('/api/papers',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(p)}); await reloadAll('论文已保存'); e.target.reset(); }
async function submitNode(e){ e.preventDefault(); const f=new FormData(e.target), p=Object.fromEntries(f.entries()); p.importance=p.importance?Number(p.importance):1; p.related_papers=p.related_papers?p.related_papers.split(',').map(x=>x.trim()).filter(Boolean):[]; await fetchJson('/api/nodes',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(p)}); await reloadAll('节点已保存'); e.target.reset(); }
async function submitEdge(e){ e.preventDefault(); const f=new FormData(e.target), p=Object.fromEntries(f.entries()); p.paper_id=p.paper_id||null; await fetchJson('/api/edges',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(p)}); await reloadAll('关系已保存'); e.target.reset(); }
async function submitUpload(e){ e.preventDefault(); const form=new FormData(e.target); if(!form.get('add_to_db')) form.set('add_to_db','false'); if(!form.get('extract_visuals')) form.set('extract_visuals','false'); document.getElementById('uploadResult').innerHTML='<p class="muted">正在分析/抓取，请稍等...</p>'; try{ const res=await fetchJson('/api/upload-analyze',{method:'POST',body:form}); const a=res.analysis||{}; document.getElementById('uploadResult').innerHTML=`<div class="analysis-card"><h3>${escapeHtml(a.title_zh||a.title||'Untitled')}</h3><p class="paper-meta">${escapeHtml(a.year||'')} · ${escapeHtml(a.category||'')} · Draft ID: ${escapeHtml(res.draft_id)} · 图表 ${res.visuals?.length||0}</p><p><span class='rec-badge rec-mid'>${escapeHtml(a.recommendation||'自动推荐')}</span> <span class='muted'>相关度：${escapeHtml(a.relevance_score||0)} · ${escapeHtml(a.relevance_reason||'')}</span></p><p>${escapeHtml(a.summary||'')}</p><div class="detail-section"><h4>方法</h4><p>${escapeHtml(a.method||'')}</p></div>${res.visuals?.length?`<div class="detail-section"><h4>提取到的图表</h4><div class="visual-gallery">${res.visuals.slice(0,8).map(v=>visualThumb(v)).join('')}</div></div>`:''}${res.llm_ready?'':'<p class="error">未配置 API，本次只做了元数据暂存，没有正式AI分析。</p>'}<button onclick="commitDraft('${escapeHtml(res.draft_id)}')">加入数据库</button></div>`; await reloadAll('分析完成'); e.target.reset(); }catch(err){ document.getElementById('uploadResult').innerHTML=`<p class="error">分析失败：${escapeHtml(err.message)}</p>`; } }
async function loadDrafts(){ try{ const ds=await fetchJson('/api/drafts'); document.getElementById('draftList').innerHTML = ds.length?ds.map(d=>{const a=d.analysis||{};return `<div class="draft-item"><strong>${escapeHtml(a.title_zh||a.title||d.title||'Untitled')}</strong><span>${escapeHtml(a.category||d.category||'')} · ${escapeHtml(a.recommendation||'')} · ${escapeHtml(d.created_at||'')} · ${escapeHtml(d.status||'')}</span>${d.status==='draft'?`<button onclick="commitDraft('${escapeHtml(d.id)}')">加入数据库</button>`:'<em>已加入数据库</em>'}</div>`;}).join(''):'<p class="muted">暂无暂存论文</p>'; }catch(e){} }
async function commitDraft(id){ await fetchJson(`/api/drafts/${id}/commit`,{method:'POST'}); await reloadAll('已加入数据库'); loadDrafts(); }
function applyApiPreset(name){
  const f=document.getElementById('settingsForm'); if(!f) return;
  const presets={minimax_intl:{base:'https://api.minimax.io/v1', model:'MiniMax-M2.7'},minimax_cn:{base:'https://api.minimaxi.com/v1', model:'MiniMax-M2.7'},deepseek:{base:'https://api.deepseek.com/v1', model:'deepseek-chat'},openrouter:{base:'https://openrouter.ai/api/v1', model:'deepseek/deepseek-chat-v3.1'}};
  const p=presets[name]; if(!p) return; f.llm_base_url.value=p.base; f.llm_model.value=p.model; document.getElementById('settingsStatus').innerHTML='<span class="warn">已套用预设，请填入 API Key 后保存。</span>';
}
async function loadSettings(){ try{ const s=await fetchJson('/api/settings'); const f=document.getElementById('settingsForm'); if(f){ f.llm_base_url.value=s.llm_base_url||''; f.llm_model.value=s.llm_model||''; f.llm_api_key.value=s.llm_api_key||''; f.semantic_scholar_api_key.value=s.semantic_scholar_api_key||''; document.getElementById('settingsStatus').innerHTML=s.llm_ready?'<span class="ok">LLM API 已配置</span>':'<span class="warn">尚未配置 LLM API，AI报告/深度分析不可用</span>'; } }catch(e){} }
async function saveSettings(e){ e.preventDefault(); const f=new FormData(e.target), p=Object.fromEntries(f.entries()); try{ await fetchJson('/api/settings',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(p)}); document.getElementById('settingsStatus').innerHTML='<span class="ok">设置已保存</span>'; await loadSettings(); }catch(err){ document.getElementById('settingsStatus').innerHTML='<span class="error">保存失败：'+escapeHtml(err.message)+'</span>'; } }
async function reloadAll(msg){ const [stats,graph,visuals]=await Promise.all([fetchJson('/api/stats'),fetchJson('/api/graph'),fetchJson('/api/visuals')]); allPapers=graph.papers||[]; allNodes=graph.nodes||[]; allEdges=graph.edges||[]; allVisuals=visuals||[]; renderStats(stats);renderFilters();renderLegend();renderPapers();renderGraph();renderPaperSelector();loadReportHistory();renderVisualManager(); const m=document.getElementById('adminMessage'); if(m){m.textContent=msg; setTimeout(()=>m.textContent='',3500);} }
init().catch(e=>{ console.error(e); document.body.insertAdjacentHTML('afterbegin',`<div style="background:#fee;color:#900;padding:12px">加载失败：${escapeHtml(e.message)}</div>`); });

// v3.8.3: harden collapse controls and prevent any script/cache issue from leaving buttons unusable.
window.toggleCollapse = function(id, btn){
  const el = document.getElementById(id);
  if(!el){ return false; }
  const nowClosed = el.classList.toggle('collapsed');
  if(btn){
    const openText = btn.getAttribute('data-open-text') || (id==='papersBody' ? '收起论文' : '收起图表库');
    const closedText = btn.getAttribute('data-closed-text') || (id==='papersBody' ? '展开论文' : '展开图表库');
    btn.textContent = nowClosed ? closedText : openText;
    btn.setAttribute('aria-expanded', String(!nowClosed));
  }
  return false;
};


async function deletePaperCascade(id){
  const p=getPaperById(id);
  const name=p?paperTitle(p):id;
  if(!confirm(`确定删除论文 ${id}：${name} 吗？\n相关图表、论文关系边、专属文件也会同步删除。`)) return;
  try{
    const res=await fetchJson(`/api/papers/${encodeURIComponent(id)}`,{method:'DELETE'});
    await reloadAll(`已删除论文 ${id}，同步删除图表 ${res.visuals_deleted||0} 个、关系 ${res.edges_deleted||0} 条`);
    await loadDrafts();
  }catch(err){
    alert('删除失败：'+err.message);
  }
}

document.addEventListener('DOMContentLoaded', function(){
  document.querySelectorAll('[data-collapse-target]').forEach(function(btn){
    btn.addEventListener('click', function(ev){
      ev.preventDefault();
      window.toggleCollapse(btn.getAttribute('data-collapse-target'), btn);
    });
  });
});

// v3.9: standard MD zip import, draft deletion, batch visual deletion, universal collapsible modules.
function ensureCollapsibleSection(sectionId, bodyId, label){
  const sec=document.getElementById(sectionId); if(!sec || document.getElementById(bodyId)) return;
  const head=sec.querySelector('.section-head'); if(!head) return;
  const body=document.createElement('div'); body.id=bodyId; body.className='collapsible-body open';
  const moving=[]; Array.from(sec.children).forEach(ch=>{ if(ch!==head) moving.push(ch); });
  moving.forEach(ch=>body.appendChild(ch)); sec.appendChild(body);
  let actions=head.querySelector('.actions');
  if(!actions){ actions=document.createElement('div'); actions.className='actions'; head.appendChild(actions); }
  const btn=document.createElement('button'); btn.type='button'; btn.className='ghost'; btn.setAttribute('data-collapse-target', bodyId); btn.setAttribute('data-open-text','收起'+label); btn.setAttribute('data-closed-text','展开'+label); btn.textContent='收起'+label; btn.onclick=(ev)=>{ev.preventDefault(); return window.toggleCollapse(bodyId, btn);}; actions.appendChild(btn);
}
function injectStandardZipImporter(){
  const upload=document.getElementById('upload-section'); if(!upload || document.getElementById('standardZipForm')) return;
  const target=document.querySelector('#upload-section .batch-panel');
  const panel=document.createElement('div'); panel.className='batch-panel zip-import-panel';
  panel.innerHTML=`<h3>标准 MD / ZIP 一键导入</h3><p class="muted">上传我给你的标准 MD 导入包。ZIP 里如果有 PDF，会直接导入 PDF；没有 PDF 时可按链接自动下载，并显示每篇成功/失败原因。</p>
  <form id="standardZipForm" class="admin-form wide-form">
    <input type="file" name="file" accept=".zip" required />
    <label class="checkline"><input type="checkbox" name="download_missing_pdf" value="true" checked /> ZIP 内没有 PDF 时，按链接尝试自动下载 PDF</label>
    <label class="checkline"><input type="checkbox" name="extract_visuals" value="true" checked /> 导入 PDF 后自动提取图表</label>
    <label class="checkline"><input type="checkbox" name="ai_visuals" value="true" /> 对图表做 AI 元数据分析</label>
    <label class="checkline"><input type="checkbox" name="add_to_db" value="true" /> 直接加入数据库（默认建议不勾选，先进入暂存库确认）</label>
    <button type="submit">读取标准 ZIP</button>
  </form><div id="zipImportResult" class="upload-result"></div>`;
  if(target) target.parentNode.insertBefore(panel, target); else upload.appendChild(panel);
  document.getElementById('standardZipForm').addEventListener('submit', importStandardZip);
}

function renderZipImportResult(res){
  const rows=(res.results||[]).map(r=>{
    if(r.status==='duplicate'){
      const dup=(r.duplicate_matches||[]).map(x=>`${escapeHtml(x.kind||'')} ${escapeHtml(x.id||'')}：${escapeHtml(x.title||'')}（${escapeHtml(x.reason||'')}）`).join('<br>');
      return `<div class="draft-item warn"><strong>检测到重复，已跳过</strong><span>${escapeHtml(r.title||r.url||'')}<br>${dup}</span></div>`;
    }
    if(r.status==='error') return `<div class="draft-item error"><strong>失败</strong><span>${escapeHtml(r.title||r.url||'')} · ${escapeHtml(r.error||'未知错误')}</span></div>`;
    return `<div class="draft-item"><strong>${escapeHtml(r.title||r.url||'Untitled')}</strong><span>${escapeHtml(r.pdf_status||'')} · ${escapeHtml(r.pdf_message||'')} · 图表 ${escapeHtml(r.visuals_count||0)} · ${r.committed?'已入库':'暂存'}</span>${!r.committed?`<button onclick="commitDraft('${escapeHtml(r.draft_id)}')">确认加入数据库</button>`:''}</div>`;
  }).join('');
  return `<div class="analysis-card"><h3>标准 ZIP 导入完成：${escapeHtml(res.count||0)} 篇</h3><div class="batch-result-list">${rows}</div></div>`;
}
async function importStandardZip(e){
  e.preventDefault();
  const box=document.getElementById('zipImportResult');
  const form=new FormData(e.target);
  ['download_missing_pdf','extract_visuals','ai_visuals','add_to_db'].forEach(k=>{ if(!form.get(k)) form.set(k,'false'); });
  box.innerHTML='<div class="analysis-card"><div class="progress-head"><strong>正在读取 ZIP 并导入...</strong><span>处理中</span></div><div class="progress-bar"><i style="width:35%"></i></div><p class="muted">如果需要下载 PDF 或提取图表，会稍微久一些。</p></div>';
  try{
    const res=await fetchJson('/api/import-standard-md-zip',{method:'POST',body:form});
    box.innerHTML=renderZipImportResult(res);
    await reloadAll('标准 ZIP 导入完成'); loadDrafts();
  }catch(err){ box.innerHTML=`<p class="error">标准 ZIP 导入失败：${escapeHtml(err.message)}</p>`; }
}
renderVisualManager = function(){
  const box=document.getElementById('visualManager'); if(!box) return;
  const items=(allVisuals||[]).slice(0,500);
  if(!items.length){ box.innerHTML='<p class="muted">暂无图表。可先提取已有 PDF 图表，或上传论文时勾选自动提取。</p>'; return; }
  box.innerHTML = `<div class="visual-batch-tools"><label class="checkline"><input type="checkbox" id="visualSelectAll" onchange="selectAllVisuals(this.checked)" /> 全选当前图表</label><button class="danger" type="button" onclick="deleteSelectedVisuals()">批量删除所选图表</button></div>` + items.map(v=>`<div class="visual-edit-card" id="visual-card-${escapeHtml(v.id)}">
    <label class="visual-check"><input type="checkbox" class="visual-select" value="${escapeHtml(v.id)}" /> 选择</label>
    <div class="visual-preview">${visualThumb(v)}</div>
    <div class="visual-edit-fields">
      <div class="mini-meta">${escapeHtml(v.id)} · ${escapeHtml(v.paper_id||v.draft_id||'')} · p.${escapeHtml(v.page||'')}</div>
      <input id="v-kind-${escapeHtml(v.id)}" value="${escapeHtml(v.kind||'')}" placeholder="kind" />
      <input id="v-type-${escapeHtml(v.id)}" value="${escapeHtml(v.visual_type||'')}" placeholder="类型：表格/架构图/实验结果图..." />
      <input id="v-tags-${escapeHtml(v.id)}" value="${escapeHtml((v.tags||[]).join(', '))}" placeholder="标签，逗号分隔" />
      <textarea id="v-caption-${escapeHtml(v.id)}" placeholder="图注">${escapeHtml(v.caption||'')}</textarea>
      <textarea id="v-summary-${escapeHtml(v.id)}" placeholder="AI/人工总结">${escapeHtml(v.ai_summary||'')}</textarea>
      <div class="actions"><button class="ghost" onclick="saveVisual('${escapeHtml(v.id)}')">保存修改</button><button class="danger" onclick="deleteVisual('${escapeHtml(v.id)}')">删除图表</button></div>
    </div>
  </div>`).join('');
};
function selectAllVisuals(checked){ document.querySelectorAll('.visual-select').forEach(x=>x.checked=!!checked); }
async function deleteSelectedVisuals(){
  const ids=Array.from(document.querySelectorAll('.visual-select:checked')).map(x=>x.value);
  if(!ids.length) return alert('请先勾选要删除的图表。');
  if(!confirm(`确定批量删除 ${ids.length} 个图表吗？`)) return;
  await fetchJson('/api/visuals/batch-delete',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({ids})});
  await reloadAll('已批量删除图表');
}
loadDrafts = async function(){
  try{
    const ds=await fetchJson('/api/drafts');
    const box=document.getElementById('draftList'); if(!box) return;
    box.innerHTML = ds.length?ds.map(d=>{const a=d.analysis||{};return `<div class="draft-item"><strong>${escapeHtml(a.title_zh||a.title||d.title||'Untitled')}</strong><span>${escapeHtml(a.category||d.category||'')} · ${escapeHtml(a.recommendation||'')} · ${escapeHtml(d.created_at||'')} · ${escapeHtml(d.status||'')}</span><div class="actions"><button onclick="commitDraft('${escapeHtml(d.id)}')">加入数据库</button><button class="danger" onclick="deleteDraft('${escapeHtml(d.id)}')">删除暂存</button></div></div>`;}).join(''):'<p class="muted">暂无暂存论文</p>';
  }catch(e){}
};
commitDraft = async function(id){ await fetchJson(`/api/drafts/${id}/commit`,{method:'POST'}); await reloadAll('已加入数据库'); await loadDrafts(); };
async function deleteDraft(id){ if(!confirm('确定删除这篇暂存论文吗？相关暂存图表也会删除。')) return; await fetchJson(`/api/drafts/${id}`,{method:'DELETE'}); await reloadAll('暂存论文已删除'); await loadDrafts(); }

document.addEventListener('DOMContentLoaded', function(){
  injectStandardZipImporter();
  ensureCollapsibleSection('report-section','reportBody','报告区');
  ensureCollapsibleSection('upload-section','uploadBody','上传区');
  ensureCollapsibleSection('settings-section','settingsBody','API设置');
  ensureCollapsibleSection('admin-section','adminBody','高级录入');
});
