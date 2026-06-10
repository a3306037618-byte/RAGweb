(function(){
  const state = {report:null, papers:[], allPapers:[], visuals:[], allVisuals:[], baseUrl:''};
  function escapeHtml(s=''){ return String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
  function escapeAttr(s=''){ return escapeHtml(s).replace(/`/g,'&#96;'); }
  function truncate(s='', n=180){ s=String(s||''); return s.length>n ? s.slice(0,n)+'...' : s; }
  function absUrl(src=''){
    src=String(src||'').trim();
    if(!src) return '';
    if(/^(https?:|data:image\/|blob:|mailto:)/i.test(src)) return src;
    const base = state.baseUrl || (location.protocol.startsWith('http') ? location.origin : '');
    if(src.startsWith('/')) return base + src;
    return base + '/' + src.replace(/^\.\//,'');
  }
  function paperTitle(p){ return p?.title_zh || p?.title || p?.id || ''; }
  function paperCategory(p){ return p?.category || p?.category_en || '未分类'; }
  function getPaperById(id){ return (state.allPapers||[]).find(p=>String(p.id)===String(id)) || (state.papers||[]).find(p=>String(p.id)===String(id)); }
  function visualsForPaper(id){ return (state.allVisuals||[]).filter(v=>String(v.paper_id||'')===String(id)); }
  function countBy(arr, fn){ const o={}; (arr||[]).forEach(x=>{ const k=fn(x)||'N/A'; o[k]=(o[k]||0)+1; }); return o; }
  function inlineMd(s){
    s=String(s||'');
    s=s.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, function(m, alt, src){
      src=String(src||'').trim().replace(/^&quot;|&quot;$/g,'');
      const u=absUrl(src);
      if(!u) return m;
      return `<figure class="report-user-image"><img src="${escapeAttr(u)}" alt="${escapeAttr(alt)}"><figcaption>${escapeHtml(alt||'')}</figcaption></figure>`;
    });
    s=s.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+|\/[^)\s]+|uploads\/[^)\s]+|papers\/[^)\s]+)\)/g, function(m, text, href){
      return `<a href="${escapeAttr(absUrl(href))}" target="_blank" rel="noopener">${text}</a>`;
    });
    s=s.replace(/\*\*(.*?)\*\*/g,'<strong>$1</strong>');
    s=s.replace(/`([^`]+)`/g,'<code>$1</code>');
    return s;
  }
  function linkPaperRefs(html){
    return String(html||'').replace(/\[(P\d{1,})\]/g, function(m,id){
      return getPaperById(id) ? `<a class="paper-ref" href="javascript:void(0)" onclick="showPaperModal('${escapeAttr(id)}')">[${escapeHtml(id)}]</a>` : m;
    });
  }
  function visualThumb(v){
    const img = absUrl(v.image_path || v.url || '');
    return `<a href="${escapeAttr(img)}" target="_blank" rel="noopener"><img src="${escapeAttr(img)}"/><span><b>${escapeHtml(v.id||'')}</b> · ${escapeHtml(v.visual_type||v.kind||'图表')} · p.${escapeHtml(v.page||'')}<br>${escapeHtml(truncate(v.caption||v.ai_summary||'visual',70))}</span></a>`;
  }
  function insertVisualRefs(html, visuals=[]){
    const pool=[]; const seen=new Set();
    [...(visuals||[]), ...(state.allVisuals||[])].forEach(v=>{ if(v && v.id && !seen.has(v.id)){ seen.add(v.id); pool.push(v); } });
    if(!pool.length) return html;
    const byId=Object.fromEntries(pool.map(v=>[v.id,v]));
    return String(html||'').replace(/(可配图|配图|Figure|图表)[:：]?\s*([A-Za-z]?V[0-9a-fA-F]{6,}|V[0-9a-fA-F]{6,})[^<]*/g, function(m,label,vid){
      const v=byId[vid] || pool.find(x=>m.includes(x.id));
      if(!v) return m;
      return `${m}<div class="inline-visual">${visualThumb(v)}</div>`;
    });
  }
  function stripThink(md=''){ return String(md||'').replace(/<think>[\s\S]*?<\/think>/gi,'').trim(); }
  function mdToHtml(md='', visuals=[]){
    md = stripThink(md).replace(/```[\s\S]*?```/g, m=>`\n<pre>${escapeHtml(m.replace(/```/g,''))}</pre>\n`);
    const lines = md.split(/\r?\n/); let html='', inList=false, table=[];
    const flushList=()=>{ if(inList){ html+='</ul>'; inList=false; } };
    const flushTable=()=>{ if(!table.length) return; const rows=table.filter(r=>!/\s*\|?\s*:?-{2,}/.test(r)); if(rows.length){ html+='<table class="md-table">'+rows.map((r,i)=>{ const cells=r.replace(/^\||\|$/g,'').split('|').map(c=>c.trim()); const tag=i===0?'th':'td'; return '<tr>'+cells.map(c=>`<${tag}>${inlineMd(escapeHtml(c))}</${tag}>`).join('')+'</tr>'; }).join('')+'</table>'; } table=[]; };
    for(const raw of lines){
      const line=raw.trimEnd();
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
  function staticBarChart(title, data){
    const entries=Object.entries(data||{}); const max=Math.max(1,...entries.map(x=>x[1]));
    return `<div class="static-chart"><h4>${escapeHtml(title)}</h4>${entries.map(([k,v])=>`<div class="bar-row"><span>${escapeHtml(k)}</span><div class="bar-bg"><i style="width:${Math.max(8,v/max*100)}%"></i></div><b>${v}</b></div>`).join('') || '<p class="muted">暂无数据</p>'}</div>`;
  }
  function reportPaperList(papers){
    if(!papers?.length) return '';
    return `<div class="report-paper-list"><h3>相关论文来源</h3>${papers.map(p=>`<div class="report-paper-line"><a class="paper-source-link" href="javascript:void(0)" onclick="showPaperModal('${escapeAttr(p.id)}')">[${escapeHtml(p.id)}] ${escapeHtml(paperTitle(p))}</a>${p.url?`<a target="_blank" rel="noopener" href="${escapeAttr(absUrl(p.url))}">原文链接</a>`:''}${p.pdf?`<a target="_blank" rel="noopener" href="${escapeAttr(absUrl(p.pdf))}">PDF</a>`:''}</div>`).join('')}</div>`;
  }
  function reportVisualBlock(visuals){
    if(!visuals?.length) return '<p class="muted">当前报告没有关联图表。</p>';
    return `<div class="report-visuals">${visuals.slice(0,24).map(v=>`<figure><a href="${escapeAttr(absUrl(v.image_path))}" target="_blank" rel="noopener"><img src="${escapeAttr(absUrl(v.image_path))}"></a><figcaption>${escapeHtml(v.id||'')} · ${escapeHtml(v.paper_id||'')} · p.${escapeHtml(v.page||'')} · ${escapeHtml(truncate(v.caption||v.kind||'',90))}</figcaption></figure>`).join('')}</div>`;
  }
  function buildReportDocument(report){
    const papers=report.papers || state.papers || [];
    const visuals=report.visuals || state.visuals || [];
    const cats=countBy(papers,paperCategory), years=countBy(papers,p=>p.year||'N/A');
    return `<div class="report-document clean-report-document"><h2>${escapeHtml(report.title||'AI 研究发现综述')}</h2><p class="muted">保存时间：${escapeHtml(report.created_at||'')} · 关联论文：${papers.length}</p>${reportPaperList(papers)}<div class="ai-report">${mdToHtml(report.markdown||'', visuals)}</div><h3>图表分析</h3><div class="chart-row">${staticBarChart('论文分类分布',cats)}${staticBarChart('年份分布',years)}</div><h3>数据库图表素材</h3>${reportVisualBlock(visuals)}</div>`;
  }
  function paperHtml(p){
    const tags=Array.isArray(p.tags)?p.tags.map(x=>`<span class="tag">${escapeHtml(x)}</span>`).join(''):'';
    const vs=visualsForPaper(p.id);
    const pdf = p.pdf ? `<a target="_blank" rel="noopener" href="${escapeAttr(absUrl(p.pdf))}">打开 PDF</a>` : '';
    const url = p.url ? `<a target="_blank" rel="noopener" href="${escapeAttr(absUrl(p.url))}">论文链接</a>` : '';
    return `<div class="paper-card flat"><div class="card-top"><span class="category-pill">${escapeHtml(paperCategory(p))}</span><span class="rec-badge rec-mid">${escapeHtml(p.recommendation||'')}</span></div><h3>${escapeHtml(paperTitle(p))}</h3><div class="paper-meta">${escapeHtml(p.id||'')} · ${escapeHtml(p.year||'')} · ${escapeHtml(p.source||'')}</div><p>${escapeHtml(p.summary||p.summary_en||'')}</p><div class="detail-section"><h4>研究问题</h4><p>${escapeHtml(p.problem||p.problem_en||'')}</p></div><div class="detail-section"><h4>方法/技术路线</h4><p>${escapeHtml(p.method||p.method_en||'')}</p></div><div class="detail-section"><h4>贡献</h4><p>${escapeHtml(p.contribution||p.contribution_en||'')}</p></div><div class="detail-section"><h4>不足</h4><p>${escapeHtml(p.limitation||p.limitation_en||'')}</p></div><div class="detail-section"><h4>已入库图表</h4>${vs.length?`<div class="visual-gallery">${vs.slice(0,12).map(visualThumb).join('')}</div>`:'<p class="muted">暂无图表。</p>'}</div><div class="tags">${tags}</div><div class="links">${url}${pdf}</div></div>`;
  }
  function showPaperModal(id){
    const p=getPaperById(id); if(!p) return alert('未找到论文：'+id);
    let modal=document.getElementById('paperModal');
    if(!modal){ document.body.insertAdjacentHTML('beforeend','<div id="paperModal" class="modal" onclick="if(event.target.id===\'paperModal\') closePaperModal()"><div class="modal-card"><button class="modal-close" onclick="closePaperModal()">×</button><div id="paperModalBody"></div></div></div>'); modal=document.getElementById('paperModal'); }
    document.getElementById('paperModalBody').innerHTML=paperHtml(p);
    modal.classList.add('show');
  }
  function closePaperModal(){ document.getElementById('paperModal')?.classList.remove('show'); }
  function setData(data){
    const report=data.report || data;
    state.report=report;
    state.papers=data.papers || report.papers || [];
    state.allPapers=data.all_papers || data.allPapers || state.papers;
    state.visuals=data.visuals || report.visuals || [];
    state.allVisuals=data.all_visuals || data.allVisuals || state.visuals;
    state.baseUrl=data.base_url || data.baseUrl || (location.protocol.startsWith('http') ? location.origin : '');
  }
  function renderInto(el, data){
    setData(data);
    const target=typeof el==='string'?document.querySelector(el):el;
    if(!target) return;
    target.innerHTML=buildReportDocument(state.report);
    document.title=(state.report.title || 'AI 研究发现综述') + ' - 预览';
  }
  async function loadSharedReport(reportId){
    const target=document.getElementById('cleanReportRoot') || document.body;
    try{
      target.innerHTML='<div class="loading-card">正在加载报告...</div>';
      const [report, graph, visuals] = await Promise.all([
        fetch(`/api/reports/${encodeURIComponent(reportId)}`).then(r=>{ if(!r.ok) throw new Error('报告不存在或已删除'); return r.json(); }),
        fetch('/api/graph').then(r=>r.ok?r.json():{papers:[]}).catch(()=>({papers:[]})),
        fetch('/api/visuals').then(r=>r.ok?r.json():[]).catch(()=>([]))
      ]);
      renderInto(target, {report, papers:report.papers||[], visuals:report.visuals||[], all_papers:graph.papers||report.papers||[], all_visuals:visuals||report.visuals||[], base_url:location.origin});
    }catch(e){ target.innerHTML=`<div class="loading-card error">加载失败：${escapeHtml(e.message)}</div>`; }
  }
  window.ReportViewer={renderInto, loadSharedReport, buildReportDocument, mdToHtml, escapeHtml};
  window.showPaperModal=showPaperModal;
  window.closePaperModal=closePaperModal;
})();
