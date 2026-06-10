from __future__ import annotations

import json
import os
import re
import sqlite3
import time
import uuid
import threading
import zipfile
import shutil
from pathlib import Path
from typing import Any, Dict, List, Optional
from urllib.parse import urlparse

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"
DATA_FILE = DATA_DIR / "seed_data.json"
CONFIG_FILE = DATA_DIR / "config.json"
DB_FILE = DATA_DIR / "llm_mas_kg.db"
STATIC_DIR = BASE_DIR / "static"
PAPERS_DIR = BASE_DIR / "papers"
UPLOADS_DIR = BASE_DIR / "uploads"
REPORTS_DIR = BASE_DIR / "reports"
VISUALS_DIR = UPLOADS_DIR / "visuals"
IMPORTS_DIR = UPLOADS_DIR / "imports"
REPORT_IMAGES_DIR = UPLOADS_DIR / "report_images"

for d in (UPLOADS_DIR, REPORTS_DIR, VISUALS_DIR, IMPORTS_DIR, REPORT_IMAGES_DIR, DATA_DIR):
    d.mkdir(exist_ok=True)

app = FastAPI(title="LLM-MAS KG Platform", version="0.3.15")
app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")
app.mount("/papers", StaticFiles(directory=str(PAPERS_DIR)), name="papers")
app.mount("/uploads", StaticFiles(directory=str(UPLOADS_DIR)), name="uploads")
app.mount("/reports", StaticFiles(directory=str(REPORTS_DIR)), name="reports")


def connect() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_FILE)
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    conn = connect()
    cur = conn.cursor()

    cur.execute("""
        CREATE TABLE IF NOT EXISTS papers (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            title_zh TEXT,
            year INTEGER,
            category TEXT,
            category_en TEXT,
            source TEXT,
            url TEXT,
            pdf TEXT,
            authors TEXT,
            summary TEXT,
            summary_en TEXT,
            problem TEXT,
            problem_en TEXT,
            method TEXT,
            method_en TEXT,
            contribution TEXT,
            contribution_en TEXT,
            limitation TEXT,
            limitation_en TEXT,
            tags TEXT,
            recommendation TEXT,
            recommendation_en TEXT,
            relevance_score INTEGER DEFAULT 0,
            relevance_reason TEXT,
            relevance_reason_en TEXT,
            status TEXT DEFAULT 'active',
            include_in_db INTEGER DEFAULT 1,
            created_at TEXT
        )
    """)

    cur.execute("""
        CREATE TABLE IF NOT EXISTS nodes (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            name_en TEXT,
            type TEXT,
            type_en TEXT,
            category TEXT,
            category_en TEXT,
            description TEXT,
            description_en TEXT,
            importance INTEGER DEFAULT 1,
            related_papers TEXT
        )
    """)

    cur.execute("""
        CREATE TABLE IF NOT EXISTS edges (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            source TEXT NOT NULL,
            target TEXT NOT NULL,
            relation TEXT NOT NULL,
            relation_en TEXT,
            evidence TEXT,
            evidence_en TEXT,
            paper_id TEXT
        )
    """)

    cur.execute("""
        CREATE TABLE IF NOT EXISTS drafts (
            id TEXT PRIMARY KEY,
            title TEXT,
            year INTEGER,
            category TEXT,
            url TEXT,
            file_path TEXT,
            analysis_json TEXT,
            status TEXT DEFAULT 'draft',
            created_at TEXT
        )
    """)

    cur.execute("""
        CREATE TABLE IF NOT EXISTS visuals (
            id TEXT PRIMARY KEY,
            paper_id TEXT,
            draft_id TEXT,
            kind TEXT,
            visual_type TEXT,
            page INTEGER,
            caption TEXT,
            tags TEXT,
            ai_summary TEXT,
            image_path TEXT,
            source_url TEXT,
            created_at TEXT
        )
    """)

    cur.execute("""
        CREATE TABLE IF NOT EXISTS reports_history (
            id TEXT PRIMARY KEY,
            title TEXT,
            language TEXT,
            paper_ids TEXT,
            markdown TEXT,
            papers_json TEXT,
            visuals_json TEXT,
            reasoning TEXT,
            created_at TEXT
        )
    """)

    # Lightweight migrations for older local databases.
    def ensure_column(table: str, column: str, ddl: str) -> None:
        cols = [r[1] for r in cur.execute(f"PRAGMA table_info({table})").fetchall()]
        if column not in cols:
            cur.execute(f"ALTER TABLE {table} ADD COLUMN {column} {ddl}")

    ensure_column("papers", "recommendation", "TEXT")
    ensure_column("papers", "recommendation_en", "TEXT")
    ensure_column("papers", "relevance_score", "INTEGER DEFAULT 0")
    ensure_column("papers", "relevance_reason", "TEXT")
    ensure_column("papers", "relevance_reason_en", "TEXT")
    ensure_column("visuals", "visual_type", "TEXT")
    ensure_column("visuals", "tags", "TEXT")
    ensure_column("visuals", "ai_summary", "TEXT")
    ensure_column("reports_history", "reasoning", "TEXT")

    conn.commit()

    count = cur.execute("SELECT COUNT(*) AS n FROM papers").fetchone()["n"]
    if count == 0 and DATA_FILE.exists():
        seed = json.loads(DATA_FILE.read_text(encoding="utf-8"))
        for p in seed.get("papers", []):
            cur.execute("""
                INSERT OR REPLACE INTO papers
                (id,title,title_zh,year,category,category_en,source,url,pdf,authors,
                 summary,summary_en,problem,problem_en,method,method_en,
                 contribution,contribution_en,limitation,limitation_en,tags,recommendation,recommendation_en,relevance_score,relevance_reason,relevance_reason_en,status,include_in_db,created_at)
                VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
            """, (
                p.get("id"), p.get("title"), p.get("title_zh") or p.get("title"), p.get("year"),
                p.get("category"), p.get("category_en") or p.get("category"), p.get("source"),
                p.get("url"), p.get("pdf"), p.get("authors"), p.get("summary"), p.get("summary_en"),
                p.get("problem"), p.get("problem_en"), p.get("method"), p.get("method_en"),
                p.get("contribution"), p.get("contribution_en"), p.get("limitation"), p.get("limitation_en"),
                json.dumps(p.get("tags", []), ensure_ascii=False), p.get("recommendation") or "精读", p.get("recommendation_en") or "Intensive reading", int(p.get("relevance_score") or 90), p.get("relevance_reason") or "与 LLM-MAS 研究方向高度相关。", p.get("relevance_reason_en") or "Highly relevant to the LLM-MAS research topic.", "active", 1,
                time.strftime("%Y-%m-%d %H:%M:%S"),
            ))
        for n in seed.get("nodes", []):
            cur.execute("""
                INSERT OR REPLACE INTO nodes
                (id,name,name_en,type,type_en,category,category_en,description,description_en,importance,related_papers)
                VALUES (?,?,?,?,?,?,?,?,?,?,?)
            """, (
                n.get("id"), n.get("name"), n.get("name_en") or n.get("name"),
                n.get("type"), n.get("type_en") or n.get("type"),
                n.get("category"), n.get("category_en") or n.get("category"),
                n.get("description"), n.get("description_en") or n.get("description"),
                n.get("importance", 1), json.dumps(n.get("related_papers", []), ensure_ascii=False),
            ))
        for e in seed.get("edges", []):
            cur.execute("""
                INSERT INTO edges (source,target,relation,relation_en,evidence,evidence_en,paper_id)
                VALUES (?,?,?,?,?,?,?)
            """, (
                e.get("source"), e.get("target"), e.get("relation"), e.get("relation_en") or e.get("relation"),
                e.get("evidence"), e.get("evidence_en") or e.get("evidence"), e.get("paper_id"),
            ))
        conn.commit()
    conn.close()


@app.on_event("startup")
def startup() -> None:
    init_db()


def row_to_dict(row: sqlite3.Row) -> Dict[str, Any]:
    d = dict(row)
    for k in ("tags", "related_papers"):
        if k in d and isinstance(d[k], str):
            try:
                d[k] = json.loads(d[k])
            except Exception:
                d[k] = []
    if "include_in_db" in d:
        d["include_in_db"] = bool(d["include_in_db"])
    return d



TOPIC_KEYWORDS = {
    "评估": ["evaluation", "benchmark", "judge", "metric", "评估", "基准", "指标"],
    "成本效率": ["cost", "token", "efficiency", "latency", "scaling", "成本", "效率", "延迟"],
    "通信机制": ["communication", "collaboration", "coordination", "protocol", "topology", "协作", "通信", "协调", "拓扑"],
    "记忆一致性": ["memory", "mem", "consistency", "retrieval", "rag", "context", "记忆", "一致性", "检索"],
    "鲁棒性与诊断": ["robust", "resilience", "diagnosis", "failure", "interference", "perturbation", "可靠", "鲁棒", "诊断", "失败"],
    "架构自动化": ["architecture", "automated", "designer", "heterogeneous", "agent system", "架构", "自动化", "异构"],
    "社会仿真": ["simulation", "social", "world model", "persona", "negotiation", "仿真", "社会", "角色"],
    "知识图谱与GraphRAG": ["knowledge graph", "graphrag", "citation graph", "survey", "graph", "知识图谱", "图谱", "综述"]
}

def topic_relevance_analysis(d: Dict[str, Any]) -> Dict[str, Any]:
    text = " ".join(str(d.get(k) or "") for k in ["title", "title_zh", "category", "category_en", "summary", "problem", "method", "contribution", "limitation", "url", "authors"]).lower()
    tags: List[str] = []
    score = 0
    for tag, kws in TOPIC_KEYWORDS.items():
        hits = sum(1 for kw in kws if kw.lower() in text)
        if hits:
            tags.append(tag)
            score += 12 + min(10, hits * 3)
    if any(x in text for x in ["multi-agent", "multi agent", "multiagent", "多智能体", "mas", "agent"]):
        score += 20
    if any(x in text for x in ["llm", "large language model", "大语言模型", "大模型"]):
        score += 15
    if any(x in text for x in ["math reasoning", "quantclaw", "autonomous driving"]):
        score -= 10
    score = max(0, min(100, score))
    if score >= 78:
        rec, rec_en = "精读", "Intensive reading"
        reason = "与 LLM-MAS 主题高度相关，可直接支撑研究发现、知识图谱节点或报告核心章节。"
        reason_en = "Highly relevant to LLM-MAS and suitable for core findings, graph nodes, or report sections."
    elif score >= 55:
        rec, rec_en = "泛读", "General reading"
        reason = "与研究主题有明显关联，适合作为某一分支或背景补充。"
        reason_en = "Clearly related to the topic and useful as a branch or background reference."
    elif score >= 32:
        rec, rec_en = "备用", "Backup"
        reason = "与主题存在间接关联，可作为应用案例或备用材料。"
        reason_en = "Indirectly related; useful as an application example or backup material."
    else:
        rec, rec_en = "不建议纳入", "Not recommended"
        reason = "与当前 LLM-MAS 调研主线关联较弱，暂不建议进入核心数据库。"
        reason_en = "Weakly related to the current LLM-MAS theme; not recommended for the core database."
    if not tags:
        tags = ["低相关"] if score < 32 else ["LLM-MAS"]
    return {"recommendation": rec, "recommendation_en": rec_en, "relevance_score": score, "relevance_reason": reason, "relevance_reason_en": reason_en, "tags": tags}

def enrich_paper_dict(d: Dict[str, Any]) -> Dict[str, Any]:
    rel = topic_relevance_analysis(d)
    for k in ["recommendation", "recommendation_en", "relevance_reason", "relevance_reason_en"]:
        if not d.get(k):
            d[k] = rel[k]
    if not d.get("relevance_score"):
        d["relevance_score"] = rel["relevance_score"]
    existing_tags = d.get("tags") or []
    d["tags"] = list(dict.fromkeys(existing_tags + rel.get("tags", [])))[:12]
    return d

def now_str() -> str:
    return time.strftime("%Y-%m-%d %H:%M:%S")


def load_config() -> Dict[str, str]:
    cfg: Dict[str, str] = {}
    if CONFIG_FILE.exists():
        try:
            cfg = json.loads(CONFIG_FILE.read_text(encoding="utf-8"))
        except Exception:
            cfg = {}
    # Environment variables have higher priority.
    cfg["llm_api_key"] = os.getenv("LLM_API_KEY") or os.getenv("OPENAI_API_KEY") or cfg.get("llm_api_key", "")
    cfg["llm_base_url"] = os.getenv("LLM_BASE_URL") or cfg.get("llm_base_url", "https://api.minimax.io/v1")
    cfg["llm_model"] = os.getenv("LLM_MODEL") or cfg.get("llm_model", "MiniMax-M2.7")
    cfg["semantic_scholar_api_key"] = os.getenv("SEMANTIC_SCHOLAR_API_KEY") or cfg.get("semantic_scholar_api_key", "")
    return cfg


def safe_config(cfg: Dict[str, str]) -> Dict[str, str]:
    out = dict(cfg)
    if out.get("llm_api_key"):
        out["llm_api_key"] = "********" + out["llm_api_key"][-4:]
    if out.get("semantic_scholar_api_key"):
        out["semantic_scholar_api_key"] = "********" + out["semantic_scholar_api_key"][-4:]
    out["llm_ready"] = bool(cfg.get("llm_api_key"))
    return out


@app.get("/")
def home() -> FileResponse:
    return FileResponse(STATIC_DIR / "index.html")

@app.get("/zh")
def zh() -> FileResponse:
    return FileResponse(STATIC_DIR / "index.html")

@app.get("/en")
def en() -> FileResponse:
    return FileResponse(STATIC_DIR / "index.html")


@app.get("/report/{report_id}")
def page_clean_report(report_id: str) -> FileResponse:
    # Clean, shareable report preview page. The id is read by static/report_preview.html.
    return FileResponse(STATIC_DIR / "report_preview.html")


@app.get("/api/settings")
def get_settings() -> Dict[str, Any]:
    return safe_config(load_config())


class SettingsIn(BaseModel):
    llm_api_key: str = ""
    llm_base_url: str = "https://api.minimax.io/v1"
    llm_model: str = "MiniMax-M2.7"
    semantic_scholar_api_key: str = ""


@app.post("/api/settings")
def save_settings(s: SettingsIn) -> Dict[str, Any]:
    old = load_config()
    data = {
        "llm_api_key": old.get("llm_api_key", "") if s.llm_api_key.startswith("********") else s.llm_api_key.strip(),
        "llm_base_url": s.llm_base_url.strip().rstrip("/"),
        "llm_model": s.llm_model.strip(),
        "semantic_scholar_api_key": old.get("semantic_scholar_api_key", "") if s.semantic_scholar_api_key.startswith("********") else s.semantic_scholar_api_key.strip(),
    }
    CONFIG_FILE.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    return {"status": "ok", "settings": safe_config(data)}


@app.get("/api/project")
def get_project() -> Dict[str, Any]:
    if DATA_FILE.exists():
        seed = json.loads(DATA_FILE.read_text(encoding="utf-8"))
        return seed.get("project", {})
    return {}


@app.get("/api/papers")
def list_papers(q: str = "", category: str = "", include_drafts: bool = False) -> List[Dict[str, Any]]:
    conn = connect()
    sql = "SELECT * FROM papers WHERE 1=1"
    params: List[Any] = []
    if not include_drafts:
        sql += " AND include_in_db=1"
    if q:
        sql += " AND (title LIKE ? OR title_zh LIKE ? OR summary LIKE ? OR summary_en LIKE ? OR tags LIKE ? OR authors LIKE ?)"
        term = f"%{q}%"
        params += [term, term, term, term, term, term]
    if category:
        sql += " AND (category = ? OR category_en = ?)"
        params += [category, category]
    sql += " ORDER BY year DESC, id ASC"
    rows = [enrich_paper_dict(row_to_dict(r)) for r in conn.execute(sql, params).fetchall()]
    conn.close()
    return rows


@app.get("/api/papers/{paper_id}")
def get_paper(paper_id: str) -> Dict[str, Any]:
    conn = connect()
    row = conn.execute("SELECT * FROM papers WHERE id=?", (paper_id,)).fetchone()
    conn.close()
    if not row:
        raise HTTPException(status_code=404, detail="Paper not found")
    return enrich_paper_dict(row_to_dict(row))


@app.get("/api/nodes")
def list_nodes() -> List[Dict[str, Any]]:
    conn = connect()
    rows = [row_to_dict(r) for r in conn.execute("SELECT * FROM nodes ORDER BY importance DESC, id ASC").fetchall()]
    conn.close()
    return rows


@app.get("/api/edges")
def list_edges() -> List[Dict[str, Any]]:
    conn = connect()
    rows = [dict(r) for r in conn.execute("SELECT * FROM edges ORDER BY id ASC").fetchall()]
    conn.close()
    return rows


@app.get("/api/graph")
def get_graph() -> Dict[str, Any]:
    conn = connect()
    nodes = [row_to_dict(r) for r in conn.execute("SELECT * FROM nodes").fetchall()]
    edges = [dict(r) for r in conn.execute("SELECT * FROM edges").fetchall()]
    papers = [enrich_paper_dict(row_to_dict(r)) for r in conn.execute("SELECT * FROM papers WHERE include_in_db=1").fetchall()]
    conn.close()
    return {"nodes": nodes, "edges": edges, "papers": papers}


@app.get("/api/stats")
def stats() -> Dict[str, Any]:
    conn = connect()
    c = conn.cursor()
    data = {
        "papers": c.execute("SELECT COUNT(*) n FROM papers WHERE include_in_db=1").fetchone()["n"],
        "drafts": c.execute("SELECT COUNT(*) n FROM drafts WHERE status='draft'").fetchone()["n"],
        "nodes": c.execute("SELECT COUNT(*) n FROM nodes").fetchone()["n"],
        "edges": c.execute("SELECT COUNT(*) n FROM edges").fetchone()["n"],
        "visuals": c.execute("SELECT COUNT(*) n FROM visuals").fetchone()["n"],
        "reports": c.execute("SELECT COUNT(*) n FROM reports_history").fetchone()["n"],
        "categories": [r["category"] for r in c.execute("SELECT DISTINCT category FROM papers WHERE include_in_db=1 ORDER BY category").fetchall()],
    }
    conn.close()
    return data


class PaperIn(BaseModel):
    id: str
    title: str
    title_zh: str = ""
    year: Optional[int] = None
    category: str = "未分类"
    category_en: str = "Uncategorized"
    source: str = ""
    url: str = ""
    pdf: str = ""
    authors: str = ""
    summary: str = ""
    summary_en: str = ""
    problem: str = ""
    problem_en: str = ""
    method: str = ""
    method_en: str = ""
    contribution: str = ""
    contribution_en: str = ""
    limitation: str = ""
    limitation_en: str = ""
    tags: List[str] = []
    recommendation: str = ""
    recommendation_en: str = ""
    relevance_score: int = 0
    relevance_reason: str = ""
    relevance_reason_en: str = ""
    include_in_db: bool = True


class NodeIn(BaseModel):
    id: str
    name: str
    name_en: str = ""
    type: str = "Concept"
    type_en: str = "Concept"
    category: str = "未分类"
    category_en: str = "Uncategorized"
    description: str = ""
    description_en: str = ""
    importance: int = 1
    related_papers: List[str] = []


class EdgeIn(BaseModel):
    source: str
    target: str
    relation: str
    relation_en: str = ""
    evidence: str = ""
    evidence_en: str = ""
    paper_id: Optional[str] = None


@app.post("/api/papers")
def add_paper(p: PaperIn) -> Dict[str, str]:
    insert_paper(p.model_dump())
    return {"status": "ok"}


def insert_paper(d: Dict[str, Any]) -> None:
    paper_id = d.get("id") or "P" + time.strftime("%Y%m%d%H%M%S")
    title = d.get("title") or "Untitled"
    title_zh = d.get("title_zh") or title
    category = d.get("category") or "未分类"
    category_en = d.get("category_en") or category or "Uncategorized"
    relevance = topic_relevance_analysis(d)
    conn = connect()
    conn.execute("""
        INSERT OR REPLACE INTO papers
        (id,title,title_zh,year,category,category_en,source,url,pdf,authors,
         summary,summary_en,problem,problem_en,method,method_en,
         contribution,contribution_en,limitation,limitation_en,tags,recommendation,recommendation_en,relevance_score,relevance_reason,relevance_reason_en,status,include_in_db,created_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
    """, (
        paper_id, title, title_zh, d.get("year"), category, category_en, d.get("source") or "", d.get("url") or "",
        d.get("pdf") or "", d.get("authors") or "", d.get("summary") or "", d.get("summary_en") or "",
        d.get("problem") or "", d.get("problem_en") or "", d.get("method") or "", d.get("method_en") or "",
        d.get("contribution") or "", d.get("contribution_en") or "", d.get("limitation") or "", d.get("limitation_en") or "",
        json.dumps(d.get("tags") or [], ensure_ascii=False), d.get("recommendation") or relevance.get("recommendation"), d.get("recommendation_en") or relevance.get("recommendation_en"), int(d.get("relevance_score") or relevance.get("relevance_score") or 0), d.get("relevance_reason") or relevance.get("relevance_reason"), d.get("relevance_reason_en") or relevance.get("relevance_reason_en"), "active", 1 if d.get("include_in_db", True) else 0, now_str()
    ))

    # v3.11: every newly added paper is synchronized into the knowledge graph.
    # Even if the user only imports paper metadata, the graph will show a paper node,
    # a category node, and a belongs_to edge. Standard MD / AI-extracted nodes and
    # edges are still inserted by commit_draft_to_db on top of this.
    paper_desc = d.get("summary") or d.get("summary_en") or d.get("relevance_reason") or ""
    conn.execute("""
        INSERT OR REPLACE INTO nodes
        (id,name,name_en,type,type_en,category,category_en,description,description_en,importance,related_papers)
        VALUES (?,?,?,?,?,?,?,?,?,?,?)
    """, (paper_id, title_zh, title, "论文", "Paper", category, category_en, paper_desc, d.get("summary_en") or paper_desc, 2, json.dumps([paper_id], ensure_ascii=False)))

    cat_id = "CAT_" + re.sub(r"\W+", "_", category_en or category, flags=re.U).strip("_")[:48]
    if cat_id == "CAT_":
        cat_id = "CAT_Uncategorized"
    conn.execute("""
        INSERT OR IGNORE INTO nodes
        (id,name,name_en,type,type_en,category,category_en,description,description_en,importance,related_papers)
        VALUES (?,?,?,?,?,?,?,?,?,?,?)
    """, (cat_id, category, category_en, "分类", "Category", "论文分类", "Paper Category", "论文所属研究分类", "Paper research category", 2, json.dumps([], ensure_ascii=False)))
    exists = conn.execute("SELECT COUNT(*) AS n FROM edges WHERE source=? AND target=? AND relation=? AND paper_id=?", (paper_id, cat_id, "属于", paper_id)).fetchone()["n"]
    if not exists:
        conn.execute("INSERT INTO edges (source,target,relation,relation_en,evidence,evidence_en,paper_id) VALUES (?,?,?,?,?,?,?)",
            (paper_id, cat_id, "属于", "belongs_to", "论文加入数据库时自动同步到知识图谱分类节点", "Auto-created when the paper is added to the database", paper_id))
    conn.commit(); conn.close()


@app.post("/api/nodes")
def add_node(n: NodeIn) -> Dict[str, str]:
    insert_node(n.model_dump())
    return {"status": "ok"}


def insert_node(n: Dict[str, Any]) -> None:
    conn = connect()
    conn.execute("""
        INSERT OR REPLACE INTO nodes
        (id,name,name_en,type,type_en,category,category_en,description,description_en,importance,related_papers)
        VALUES (?,?,?,?,?,?,?,?,?,?,?)
    """, (
        n.get("id"), n.get("name"), n.get("name_en") or n.get("name"), n.get("type") or "Concept",
        n.get("type_en") or n.get("type") or "Concept", n.get("category") or "未分类",
        n.get("category_en") or n.get("category") or "Uncategorized", n.get("description") or "",
        n.get("description_en") or n.get("description") or "", int(n.get("importance") or 1),
        json.dumps(n.get("related_papers") or [], ensure_ascii=False)
    ))
    conn.commit(); conn.close()


@app.post("/api/edges")
def add_edge(e: EdgeIn) -> Dict[str, str]:
    insert_edge(e.model_dump())
    return {"status": "ok"}


def insert_edge(e: Dict[str, Any]) -> None:
    conn = connect()
    conn.execute(
        "INSERT INTO edges (source,target,relation,relation_en,evidence,evidence_en,paper_id) VALUES (?,?,?,?,?,?,?)",
        (e.get("source"), e.get("target"), e.get("relation"), e.get("relation_en") or e.get("relation"),
         e.get("evidence") or "", e.get("evidence_en") or e.get("evidence") or "", e.get("paper_id")),
    )
    conn.commit(); conn.close()


def extract_text_from_file(path: Path) -> str:
    suffix = path.suffix.lower()
    try:
        if suffix == ".pdf":
            from pypdf import PdfReader
            reader = PdfReader(str(path))
            pages = []
            for page in reader.pages[:20]:
                pages.append(page.extract_text() or "")
            return "\n".join(pages)
        if suffix in (".docx", ".doc"):
            from docx import Document
            doc = Document(str(path))
            return "\n".join(p.text for p in doc.paragraphs)
        return path.read_text(encoding="utf-8", errors="ignore")
    except Exception as exc:
        return f"[文件解析失败：{exc}]"


def semantic_scholar_id_from_url(url: str) -> str:
    parsed = urlparse(url)
    part = parsed.path.rstrip("/").split("/")[-1]
    return part


def arxiv_id_from_url(url: str) -> Optional[str]:
    m = re.search(r"arxiv\.org/(?:abs|pdf)/([0-9]{4}\.[0-9]{4,5})(?:v\d+)?", url)
    return m.group(1) if m else None


def download_url_to_file(url: str, dest: Path, headers: Optional[Dict[str, str]] = None) -> bool:
    import urllib.request
    req = urllib.request.Request(url, headers=headers or {"User-Agent": "Mozilla/5.0"})
    try:
        with urllib.request.urlopen(req, timeout=60) as resp:
            data = resp.read()
        if len(data) < 1024:
            return False
        dest.write_bytes(data)
        return True
    except Exception:
        return False


def fetch_semantic_scholar_metadata(url: str) -> Dict[str, Any]:
    import urllib.request
    cfg = load_config()
    pid = semantic_scholar_id_from_url(url)
    fields = "title,year,abstract,authors,url,openAccessPdf,externalIds,tldr,venue,citationCount,fieldsOfStudy"
    api_url = f"https://api.semanticscholar.org/graph/v1/paper/{pid}?fields={fields}"
    headers = {"User-Agent": "LLM-MAS-KG-Platform/0.3"}
    if cfg.get("semantic_scholar_api_key"):
        headers["x-api-key"] = cfg["semantic_scholar_api_key"]
    req = urllib.request.Request(api_url, headers=headers)
    with urllib.request.urlopen(req, timeout=45) as resp:
        return json.loads(resp.read().decode("utf-8"))


def try_download_pdf_from_url(url: str, paper_id: str) -> Optional[Path]:
    pdf_path = UPLOADS_DIR / f"{paper_id}.pdf"
    ax = arxiv_id_from_url(url)
    if ax:
        pdf_url = f"https://arxiv.org/pdf/{ax}.pdf"
        if download_url_to_file(pdf_url, pdf_path):
            return pdf_path
    if "semanticscholar.org" in url:
        try:
            meta = fetch_semantic_scholar_metadata(url)
            pdf_url = ((meta.get("openAccessPdf") or {}).get("url"))
            if pdf_url and download_url_to_file(pdf_url, pdf_path):
                return pdf_path
        except Exception:
            return None
    if url.lower().endswith(".pdf") and download_url_to_file(url, pdf_path):
        return pdf_path
    return None



def infer_visual_type_and_tags(kind: str, caption: str, page_text: str = "") -> Dict[str, Any]:
    """Classify an extracted visual from caption/page text; no vision API required."""
    text = f"{kind} {caption} {page_text}".lower()
    visual_type = "图表/页面快照"
    tags: List[str] = []
    if any(x in text for x in ["table", "表", "dataset", "benchmark", "comparison"]):
        visual_type = "表格"; tags += ["表格", "对比", "Benchmark"]
    if any(x in text for x in ["architecture", "framework", "pipeline", "workflow", "system", "架构", "框架", "流程"]):
        visual_type = "架构图/流程图"; tags += ["架构", "流程", "系统设计"]
    if any(x in text for x in ["accuracy", "score", "performance", "metric", "实验", "性能", "指标", "结果"]):
        visual_type = "实验结果图/指标图"; tags += ["实验结果", "指标"]
    if any(x in text for x in ["token", "cost", "latency", "成本", "延迟"]):
        tags += ["成本效率", "Token"]
    if any(x in text for x in ["memory", "retrieval", "rag", "记忆", "检索"]):
        tags += ["记忆机制", "检索"]
    if any(x in text for x in ["communication", "collaboration", "topology", "通信", "协作", "拓扑"]):
        tags += ["通信机制", "协作"]
    if any(x in text for x in ["fig", "figure", "图"]):
        tags.append("论文插图")
    if not tags:
        tags = ["待标注"]
    summary = f"该图片/页面快照初步识别为{visual_type}。"
    if caption:
        summary += f" 图注/页内线索：{caption[:220]}"
    return {"visual_type": visual_type, "tags": list(dict.fromkeys(tags))[:8], "ai_summary": summary}


def clean_caption(text: str) -> str:
    lines = [ln.strip() for ln in text.splitlines() if ln.strip()]
    for ln in lines:
        if re.search(r"\b(fig(?:ure)?\.?|table)\s*\d+|图\s*\d+|表\s*\d+", ln, flags=re.I):
            return ln[:500]
    return ""


def extract_visuals_from_pdf(pdf_path: Path, paper_id: Optional[str] = None, draft_id: Optional[str] = None, source_url: str = "", max_items: int = 30) -> List[Dict[str, Any]]:
    out: List[Dict[str, Any]] = []
    try:
        import fitz  # PyMuPDF
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"缺少 PyMuPDF，无法提取图表：{exc}")
    if not pdf_path.exists():
        raise HTTPException(status_code=404, detail="PDF 不存在")

    owner = paper_id or draft_id or pdf_path.stem
    dest_dir = VISUALS_DIR / owner
    dest_dir.mkdir(parents=True, exist_ok=True)
    doc = fitz.open(str(pdf_path))
    seen = 0
    for page_index in range(len(doc)):
        if seen >= max_items:
            break
        page = doc[page_index]
        text = page.get_text("text") or ""
        has_caption = bool(re.search(r"\b(fig(?:ure)?\.?|table)\s*\d+|图\s*\d+|表\s*\d+", text, flags=re.I))
        # 1) embedded images
        for img_no, img in enumerate(page.get_images(full=True)):
            if seen >= max_items:
                break
            xref = img[0]
            try:
                pix = fitz.Pixmap(doc, xref)
                if pix.width < 180 or pix.height < 120:
                    continue
                if pix.n - pix.alpha > 3:
                    pix = fitz.Pixmap(fitz.csRGB, pix)
                vid = "V" + uuid.uuid4().hex[:12]
                rel = f"uploads/visuals/{owner}/{vid}.png"
                img_path = BASE_DIR / rel
                pix.save(str(img_path))
                cap = clean_caption(text) or f"Page {page_index + 1} embedded image"
                record_visual(vid, paper_id, draft_id, "figure", page_index + 1, cap, rel, source_url, text)
                out.append({"id": vid, "paper_id": paper_id, "draft_id": draft_id, "kind": "figure", "page": page_index+1, "caption": cap, "image_path": rel, "source_url": source_url})
                seen += 1
            except Exception:
                continue
        # 2) full-page snapshots for pages with Figure/Table captions. Useful when embedded images are not extractable.
        if has_caption and seen < max_items:
            try:
                zoom = 1.6
                mat = fitz.Matrix(zoom, zoom)
                pix = page.get_pixmap(matrix=mat, alpha=False)
                vid = "V" + uuid.uuid4().hex[:12]
                rel = f"uploads/visuals/{owner}/{vid}_page{page_index + 1}.jpg"
                img_path = BASE_DIR / rel
                pix.save(str(img_path))
                cap = clean_caption(text) or f"Page {page_index + 1} visual/table snapshot"
                kind = "table_or_figure_page"
                record_visual(vid, paper_id, draft_id, kind, page_index + 1, cap, rel, source_url, text)
                out.append({"id": vid, "paper_id": paper_id, "draft_id": draft_id, "kind": kind, "page": page_index+1, "caption": cap, "image_path": rel, "source_url": source_url})
                seen += 1
            except Exception:
                continue
    doc.close()
    return out


def record_visual(vid: str, paper_id: Optional[str], draft_id: Optional[str], kind: str, page: int, caption: str, image_path: str, source_url: str, page_text: str = "") -> None:
    meta = infer_visual_type_and_tags(kind, caption, page_text)
    conn = connect()
    conn.execute("""
        INSERT OR REPLACE INTO visuals (id,paper_id,draft_id,kind,visual_type,page,caption,tags,ai_summary,image_path,source_url,created_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?)
    """, (vid, paper_id, draft_id, kind, meta.get("visual_type"), page, caption,
          json.dumps(meta.get("tags") or [], ensure_ascii=False), meta.get("ai_summary"),
          image_path, source_url, now_str()))
    conn.commit(); conn.close()


@app.get("/api/visuals")
def get_visuals(paper_id: str = "", draft_id: str = "") -> List[Dict[str, Any]]:
    conn = connect()
    if paper_id:
        rows = [dict(r) for r in conn.execute("SELECT * FROM visuals WHERE paper_id=? ORDER BY page ASC", (paper_id,)).fetchall()]
    elif draft_id:
        rows = [dict(r) for r in conn.execute("SELECT * FROM visuals WHERE draft_id=? ORDER BY page ASC", (draft_id,)).fetchall()]
    else:
        rows = [dict(r) for r in conn.execute("SELECT * FROM visuals ORDER BY created_at DESC LIMIT 300").fetchall()]
    conn.close()
    for v in rows:
        if isinstance(v.get("tags"), str):
            try:
                v["tags"] = json.loads(v.get("tags") or "[]")
            except Exception:
                v["tags"] = []
    return rows


class VisualUpdate(BaseModel):
    kind: str = ""
    visual_type: str = ""
    caption: str = ""
    tags: List[str] = []
    ai_summary: str = ""


@app.put("/api/visuals/{visual_id}")
def update_visual(visual_id: str, v: VisualUpdate) -> Dict[str, str]:
    conn = connect()
    row = conn.execute("SELECT * FROM visuals WHERE id=?", (visual_id,)).fetchone()
    if not row:
        conn.close(); raise HTTPException(status_code=404, detail="Visual not found")
    conn.execute("""
        UPDATE visuals SET kind=?, visual_type=?, caption=?, tags=?, ai_summary=? WHERE id=?
    """, (v.kind or row["kind"], v.visual_type or row["visual_type"], v.caption or row["caption"],
          json.dumps(v.tags or [], ensure_ascii=False), v.ai_summary or row["ai_summary"], visual_id))
    conn.commit(); conn.close()
    return {"status": "ok"}


@app.delete("/api/visuals/{visual_id}")
def delete_visual(visual_id: str) -> Dict[str, str]:
    conn = connect()
    row = conn.execute("SELECT * FROM visuals WHERE id=?", (visual_id,)).fetchone()
    if not row:
        conn.close(); raise HTTPException(status_code=404, detail="Visual not found")
    path = row["image_path"]
    conn.execute("DELETE FROM visuals WHERE id=?", (visual_id,))
    conn.commit(); conn.close()
    try:
        if path:
            (BASE_DIR / path).unlink(missing_ok=True)
    except Exception:
        pass
    return {"status": "ok"}


class VisualBatchDelete(BaseModel):
    ids: List[str]


@app.post("/api/visuals/batch-delete")
def batch_delete_visuals(req: VisualBatchDelete) -> Dict[str, Any]:
    deleted = 0
    errors: List[Dict[str, str]] = []
    for vid in list(dict.fromkeys(req.ids or [])):
        try:
            delete_visual(vid)
            deleted += 1
        except Exception as exc:
            errors.append({"id": vid, "error": str(exc)[:300]})
    return {"status": "ok", "deleted": deleted, "errors": errors}


def analyze_visual_metadata_with_ai(visuals: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    if not visuals or not llm_ready():
        return visuals
    sample = [{k: v.get(k) for k in ("id", "paper_id", "draft_id", "kind", "visual_type", "page", "caption", "tags", "ai_summary")} for v in visuals[:50]]
    prompt = f"""请根据论文图表元数据，为每个图表补充 visual_type、tags、ai_summary。
只返回 JSON 数组，每项包含 id, visual_type, tags, ai_summary。
类型可选：纯文字页、表格、统计图表、流程图、架构图、实验结果图、模型结构图、页面快照、其他。
图表数据：
{json.dumps(sample, ensure_ascii=False)}
"""
    try:
        content = call_openai_compatible([{"role":"system","content":"你是论文图表元数据分析助手，只输出 JSON。"},{"role":"user","content":prompt}], temperature=0.1, json_mode=True, timeout=180)
        arr = json.loads(content)
        if not isinstance(arr, list):
            return visuals
        by_id = {x.get("id"): x for x in arr if isinstance(x, dict)}
        conn = connect()
        for v in visuals:
            upd = by_id.get(v.get("id"))
            if not upd:
                continue
            tags = upd.get("tags") or v.get("tags") or []
            if isinstance(tags, str):
                tags = [x.strip() for x in re.split(r"[,，;；]", tags) if x.strip()]
            conn.execute("UPDATE visuals SET visual_type=?, tags=?, ai_summary=? WHERE id=?",
                         (upd.get("visual_type") or v.get("visual_type"), json.dumps(tags, ensure_ascii=False),
                          upd.get("ai_summary") or v.get("ai_summary"), v.get("id")))
        conn.commit(); conn.close()
    except Exception:
        pass
    return visuals


@app.post("/api/papers/{paper_id}/extract-visuals")
def extract_paper_visuals(paper_id: str, ai_analyze: bool = False) -> Dict[str, Any]:
    conn = connect()
    row = conn.execute("SELECT * FROM papers WHERE id=?", (paper_id,)).fetchone()
    conn.close()
    if not row:
        raise HTTPException(status_code=404, detail="Paper not found")
    p = row_to_dict(row)
    pdf = p.get("pdf") or ""
    pdf_path = BASE_DIR / pdf if pdf else None
    if not pdf_path or not pdf_path.exists():
        # try URL download into uploads.
        if p.get("url"):
            pdf_path = try_download_pdf_from_url(p["url"], paper_id)
            if pdf_path:
                rel = str(pdf_path.relative_to(BASE_DIR)).replace("\\", "/")
                conn = connect(); conn.execute("UPDATE papers SET pdf=? WHERE id=?", (rel, paper_id)); conn.commit(); conn.close()
        if not pdf_path or not pdf_path.exists():
            raise HTTPException(status_code=400, detail="没有可用 PDF；请上传 PDF，或使用带 openAccessPdf 的 Semantic Scholar/arXiv 链接。")
    conn = connect(); conn.execute("DELETE FROM visuals WHERE paper_id=?", (paper_id,)); conn.commit(); conn.close()
    items = extract_visuals_from_pdf(pdf_path, paper_id=paper_id, source_url=p.get("url") or "")
    if ai_analyze:
        analyze_visual_metadata_with_ai(items)
        items = get_visuals(paper_id=paper_id)
    return {"status": "ok", "count": len(items), "visuals": items}


@app.post("/api/visuals/extract-all")
def extract_all_paper_visuals(ai_analyze: bool = False) -> Dict[str, Any]:
    conn = connect()
    papers = [row_to_dict(r) for r in conn.execute("SELECT * FROM papers ORDER BY id").fetchall()]
    conn.close()
    total = 0
    results: List[Dict[str, Any]] = []
    for p in papers:
        paper_id = p.get("id")
        try:
            pdf_path: Optional[Path] = None
            pdf = p.get("pdf") or ""
            if pdf:
                pdf_path = BASE_DIR / pdf
            if (not pdf_path or not pdf_path.exists()) and p.get("url"):
                pdf_path = try_download_pdf_from_url(p["url"], paper_id)
                if pdf_path:
                    rel = str(pdf_path.relative_to(BASE_DIR)).replace("\\", "/")
                    conn = connect(); conn.execute("UPDATE papers SET pdf=? WHERE id=?", (rel, paper_id)); conn.commit(); conn.close()
            if not pdf_path or not pdf_path.exists():
                results.append({"paper_id": paper_id, "status": "skipped", "reason": "no_pdf"})
                continue
            conn = connect(); conn.execute("DELETE FROM visuals WHERE paper_id=?", (paper_id,)); conn.commit(); conn.close()
            items = extract_visuals_from_pdf(pdf_path, paper_id=paper_id, source_url=p.get("url") or "", max_items=20)
            if ai_analyze:
                analyze_visual_metadata_with_ai(items)
            total += len(items)
            results.append({"paper_id": paper_id, "status": "ok", "count": len(items)})
        except Exception as exc:
            results.append({"paper_id": paper_id, "status": "error", "reason": str(exc)[:300]})
    return {"status": "ok", "total": total, "results": results}


def llm_ready() -> bool:
    return bool(load_config().get("llm_api_key"))



def split_thinking(content: str) -> Dict[str, str]:
    """Extract <think>...</think> content while keeping final answer clean."""
    txt = content or ""
    parts = re.findall(r"<think>(.*?)</think>", txt, flags=re.S | re.I)
    cleaned = re.sub(r"<think>.*?</think>", "", txt, flags=re.S | re.I).strip()
    return {"content": cleaned, "reasoning": "\n\n".join(x.strip() for x in parts if x.strip())}



def sanitize_report_markdown(md: str) -> str:
    """Remove unwanted website/platform-inspiration sections from generated reports."""
    txt = md or ""
    patterns = [
        r"(?ims)^\s{0,3}#{1,6}\s*(?:\d+[\.、]\s*)?对后续网站/知识图谱/报告生成系统的启发.*?(?=^\s{0,3}#{1,6}\s*(?:\d+[\.、]\s*)?|\Z)",
        r"(?ims)^\s*(?:\d+[\.、]\s*)?对后续网站/知识图谱/报告生成系统的启发\s*\n.*?(?=^\s*(?:#{1,6}\s*)?(?:\d+[\.、]\s*)?(?:结论|总结|下一步|参考文献)|\Z)",
        r"(?ims)^\s{0,3}#{1,6}\s*(?:\d+[\.、]\s*)?(?:对后续网站的启发|对知识图谱系统的启发|对报告生成系统的启发|对平台建设的启发|网站功能设计建议|系统开发建议).*?(?=^\s{0,3}#{1,6}\s*(?:\d+[\.、]\s*)?|\Z)",
        r"(?ims)^\s{0,3}#{1,6}\s*(?:\d+[\.、]\s*)?(?:Implications|Inspiration)\s+for\s+(?:the\s+)?(?:website|knowledge graph|report generation|platform|system).*?(?=^\s{0,3}#{1,6}\s*(?:\d+[\.、]\s*)?|\Z)",
    ]
    for pat in patterns:
        txt = re.sub(pat, "", txt).strip()
    txt = re.sub(r"(?im)^\s*(?:#{1,6}\s*)?(?:\d+[\.、]\s*)?(?:对后续网站/知识图谱/报告生成系统的启发|对后续网站的启发|对知识图谱系统的启发|对报告生成系统的启发|对平台建设的启发|网站功能设计建议|系统开发建议)\s*$", "", txt)
    return re.sub(r"\n{3,}", "\n\n", txt).strip()

def call_openai_compatible(messages: List[Dict[str, str]], temperature: float = 0.2, json_mode: bool = False, timeout: int = 120, keep_thinking: bool = False) -> Any:
    """Call an OpenAI-compatible chat completions endpoint.

    MiniMax supports the OpenAI-compatible format. Some compatible providers may
    not support response_format=json_object, so json_mode automatically retries
    without response_format when the first request fails.
    """
    import urllib.error
    import urllib.request
    cfg = load_config()
    api_key = cfg.get("llm_api_key")
    if not api_key:
        raise HTTPException(status_code=400, detail="未配置大模型 API。请先在页面的『API 接入设置』中填写 API Key、Base URL 和模型名。")
    base_url = (cfg.get("llm_base_url") or "https://api.minimax.io/v1").strip().rstrip("/")
    model = (cfg.get("llm_model") or "MiniMax-M2.7").strip()
    endpoint = base_url if base_url.endswith("/chat/completions") else base_url + "/chat/completions"

    def _post(use_json_mode: bool, override_model: Optional[str] = None) -> str:
        used_model = (override_model or model).strip()
        payload: Dict[str, Any] = {"model": used_model, "messages": messages, "temperature": temperature}
        if use_json_mode:
            payload["response_format"] = {"type": "json_object"}
        data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        req = urllib.request.Request(
            endpoint,
            data=data,
            headers={"Content-Type": "application/json", "Authorization": "Bearer " + api_key},
            method="POST"
        )
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read().decode("utf-8")
            obj = json.loads(raw)
            if "choices" not in obj or not obj["choices"]:
                raise RuntimeError("API 返回中没有 choices 字段：" + raw[:500])
            msg = obj["choices"][0].get("message") or {}
            content = msg.get("content")
            if isinstance(content, list):
                content = "".join((x.get("text") if isinstance(x, dict) else str(x)) for x in content)
            return content or ""

    try:
        content = _post(json_mode)
        return split_thinking(content) if keep_thinking else split_thinking(content)["content"]
    except urllib.error.HTTPError as exc:
        body = ""
        try:
            body = exc.read().decode("utf-8", errors="ignore")
        except Exception:
            pass
        if json_mode:
            try:
                content = _post(False)
                return split_thinking(content) if keep_thinking else split_thinking(content)["content"]
            except Exception as exc2:
                raise HTTPException(status_code=500, detail=f"调用大模型失败：HTTP {exc.code} {body[:500]}；重试失败：{exc2}")
        if exc.code == 529:
            raise HTTPException(status_code=500, detail=f"调用大模型失败：HTTP 529 当前 MiniMax 服务繁忙。你当前使用标准版模型 {model}，请稍后重试，或减少一次选择的论文数量。原始返回：{body[:600]}")
        raise HTTPException(status_code=500, detail=f"调用大模型失败：HTTP {exc.code} {body[:800]}")
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"调用大模型失败：{exc}")


def analyze_paper_with_ai(text: str, title_hint: str, url: str = "") -> Dict[str, Any]:
    sys = "你是论文精读助手，负责为 LLM Multi-Agent System 研究方向知识图谱抽取结构化信息。必须返回严格 JSON，不要输出解释。"
    user = f"""
请分析以下论文，生成适合录入研究知识图谱和论文调研网站的数据。重点关注：研究问题、技术/方法、实验、优缺点、可进入知识图谱的节点和关系。

返回 JSON 字段必须包含：
id,title,title_zh,year,category,category_en,source,url,authors,summary,summary_en,problem,problem_en,method,method_en,contribution,contribution_en,limitation,limitation_en,tags,recommendation,recommendation_en,relevance_score,relevance_reason,relevance_reason_en,nodes,edges。

nodes: list，每个节点包含 id,name,name_en,type,type_en,category,category_en,description,description_en,importance,related_papers。
edges: list，每个关系包含 source,target,relation,relation_en,evidence,evidence_en,paper_id。

分类优先从这些选：总综述与研究框架、协作机制与通信机制、记忆机制与一致性、评估体系与成本效率、鲁棒性/可靠性/系统诊断、知识图谱与GraphRAG、社会仿真与行业应用、软件工程与代码生成应用。

请根据用户研究主题“LLM-MAS 的评估、成本效率、通信机制、记忆一致性、架构自动化、鲁棒性/诊断、社会仿真、知识图谱化综述”判断论文相关度：
- relevance_score: 0-100。
- recommendation: 必须从“精读”“泛读”“备用”“不建议纳入”中选择。
- recommendation_en: Intensive reading / General reading / Backup / Not recommended。
- relevance_reason/relevance_reason_en: 说明为什么适合或不适合这个主题。
- tags: 自动生成 5-10 个中文主题标签，优先和上述研究主题相关。

标题提示：{title_hint}
URL：{url}
论文文本：
{text[:28000]}
"""
    content = call_openai_compatible([{"role":"system","content":sys},{"role":"user","content":user}], json_mode=True, timeout=180)
    try:
        data = json.loads(content)
    except Exception:
        m = re.search(r"\{.*\}", content, flags=re.S)
        if not m:
            raise HTTPException(status_code=500, detail="AI 未返回合法 JSON。")
        data = json.loads(m.group(0))
    data.setdefault("id", "P" + time.strftime("%Y%m%d%H%M%S"))
    data.setdefault("title", title_hint or "Untitled Paper")
    data.setdefault("title_zh", data.get("title"))
    data.setdefault("url", url)
    data.setdefault("tags", [])
    rel = topic_relevance_analysis(data)
    data.setdefault("recommendation", rel.get("recommendation"))
    data.setdefault("recommendation_en", rel.get("recommendation_en"))
    data.setdefault("relevance_score", rel.get("relevance_score"))
    data.setdefault("relevance_reason", rel.get("relevance_reason"))
    data.setdefault("relevance_reason_en", rel.get("relevance_reason_en"))
    data["tags"] = list(dict.fromkeys((data.get("tags") or []) + rel.get("tags", [])))[:12]
    data.setdefault("nodes", [])
    data.setdefault("edges", [])
    return data


def minimal_metadata_analysis(text: str, title: str, url: str = "") -> Dict[str, Any]:
    clean = re.sub(r"\s+", " ", text or "").strip()
    if not title:
        for line in (text or "").splitlines()[:50]:
            line = line.strip()
            if 8 <= len(line) <= 180 and not line.lower().startswith(("abstract", "arxiv", "http")):
                title = line; break
    title = title or "Untitled Paper"
    year_match = re.search(r"\b(20[0-3][0-9])\b", clean)
    year = int(year_match.group(1)) if year_match else None
    return {
        "id": "P" + time.strftime("%Y%m%d%H%M%S"), "title": title, "title_zh": title, "year": year,
        "category": "待AI分析", "category_en": "Need AI Analysis", "source": "Uploaded / URL", "url": url,
        "authors": "", "summary": "已提取论文文本/元数据，但未配置大模型 API，因此未生成正式论文分析。请在 API 接入设置中配置后重新分析。",
        "summary_en": "Text/metadata extracted, but no LLM API is configured. Please configure the API and analyze again.",
        "problem": "待AI分析", "problem_en": "Need AI analysis", "method": "待AI分析", "method_en": "Need AI analysis",
        "contribution": "待AI分析", "contribution_en": "Need AI analysis", "limitation": "待AI分析", "limitation_en": "Need AI analysis",
        **topic_relevance_analysis({"title": title, "summary": clean, "url": url}), "nodes": [], "edges": []
    }





def _section(text: str, heading: str) -> str:
    m = re.search(rf"^###\s+{re.escape(heading)}\s*$", text, flags=re.M)
    if not m:
        return ""
    start = m.end()
    nxt = re.search(r"^###\s+", text[start:], flags=re.M)
    end = start + nxt.start() if nxt else len(text)
    return text[start:end].strip()


def _md_field(section: str, label: str) -> str:
    m = re.search(rf"^-\s*{re.escape(label)}\s*[:：]\s*(.*)$", section, flags=re.M)
    return (m.group(1).strip() if m else "").strip()


def _bullets(section: str) -> List[str]:
    out: List[str] = []
    for line in section.splitlines():
        line = line.strip()
        if line.startswith("-"):
            val = line[1:].strip()
            if val and not val.endswith("：") and val not in {"无", "N/A"}:
                out.append(val)
    return out


def _split_tags(s: str) -> List[str]:
    return [x.strip() for x in re.split(r"[;；,，]", s or "") if x.strip()]


def _node_id_from(name: str) -> str:
    key = re.sub(r"\W+", "_", name or "", flags=re.U).strip("_")[:40]
    return "N_" + (key or uuid.uuid4().hex[:8])


def _parse_nodes(section: str) -> List[Dict[str, Any]]:
    nodes: List[Dict[str, Any]] = []
    for item in _bullets(section):
        if "|" not in item:
            continue
        parts = [x.strip() for x in item.split("|")]
        if len(parts) >= 2 and parts[0] and parts[0] not in {"节点名"}:
            nodes.append({
                "id": _node_id_from(parts[3] if len(parts) > 3 and parts[3] else parts[0]),
                "name": parts[0], "name_en": parts[3] if len(parts) > 3 else parts[0],
                "type": parts[1] if len(parts) > 1 else "Concept", "type_en": parts[1] if len(parts) > 1 else "Concept",
                "category": parts[1] if len(parts) > 1 else "概念", "category_en": parts[1] if len(parts) > 1 else "Concept",
                "description": parts[2] if len(parts) > 2 else "", "description_en": parts[3] if len(parts) > 3 else "",
                "importance": 2, "related_papers": []
            })
    return nodes


def _parse_edges(section: str) -> List[Dict[str, Any]]:
    edges: List[Dict[str, Any]] = []
    for item in _bullets(section):
        if "|" not in item:
            continue
        parts = [x.strip() for x in item.split("|")]
        if len(parts) >= 3 and parts[0] and parts[2]:
            edges.append({"source": parts[0], "relation": parts[1], "relation_en": parts[1], "target": parts[2], "evidence": parts[3] if len(parts)>3 else "", "evidence_en": parts[3] if len(parts)>3 else ""})
    return edges


def parse_standard_paper_md(md_text: str) -> List[Dict[str, Any]]:
    chunks = re.split(r"^##\s+PAPER:\s*", md_text, flags=re.M)
    papers: List[Dict[str, Any]] = []
    for chunk in chunks[1:]:
        first_line, _, body = chunk.partition("\n")
        pid = first_line.strip().split()[0].strip()
        info = _section(body, "基本信息")
        tags_sec = _section(body, "标签")
        title = _md_field(info, "标题英文") or _md_field(info, "标题中文") or pid
        title_zh = _md_field(info, "标题中文") or title
        year_s = _md_field(info, "年份")
        rel_s = _md_field(info, "与主题相关度") or "0"
        analysis: Dict[str, Any] = {
            "id": pid,
            "title": title,
            "title_zh": title_zh,
            "url": _md_field(info, "链接"),
            "pdf": _md_field(info, "PDF文件"),
            "pdf_direct": _md_field(info, "PDF直链"),
            "source": _md_field(info, "来源") or "Standard MD Import",
            "year": int(re.findall(r"\d{4}", year_s)[0]) if re.findall(r"\d{4}", year_s) else None,
            "authors": _md_field(info, "作者"),
            "category": _md_field(info, "所属分类") or "其他",
            "category_en": _md_field(info, "论文类型") or _md_field(info, "所属分类") or "Other",
            "summary": re.sub(r"\s+", " ", _section(body, "一句话总结")).strip(),
            "summary_en": "",
            "problem": "\n".join(_bullets(_section(body, "研究问题"))) or _section(body, "研究问题"),
            "method": "\n".join(_bullets(_section(body, "技术方法"))) or _section(body, "技术方法"),
            "contribution": "\n".join(_bullets(_section(body, "主要贡献"))) or _section(body, "主要贡献"),
            "limitation": "\n".join(_bullets(_section(body, "不足与局限"))) or _section(body, "不足与局限"),
            "tags": _split_tags(_md_field(tags_sec, "中文标签")) or _split_tags(_md_field(tags_sec, "English Tags")),
            "recommendation": _md_field(info, "推荐等级") or "泛读",
            "recommendation_en": _md_field(info, "推荐等级") or "Extensive reading",
            "relevance_score": int(re.findall(r"\d+", rel_s)[0]) if re.findall(r"\d+", rel_s) else 0,
            "relevance_reason": _section(body, "与我的 LLM-MAS 调研主题的关系") or _md_field(_section(body, "是否建议精读"), "理由"),
            "relevance_reason_en": "",
            "nodes": _parse_nodes(_section(body, "知识图谱节点")),
            "edges": _parse_edges(_section(body, "知识图谱关系")),
            "visual_suggestions": _bullets(_section(body, "图表提取建议")),
            "report_quotes": _bullets(_section(body, "报告引用句")),
            "research_findings": _bullets(_section(body, "可放入报告的研究发现")),
            "include_in_db": False
        }
        papers.append(analysis)
    return papers


def find_pdf_for_analysis(extract_dir: Path, analysis: Dict[str, Any]) -> Optional[Path]:
    pdfs = list(extract_dir.rglob("*.pdf"))
    if not pdfs:
        return None
    pid = (analysis.get("id") or "").lower()
    title = (analysis.get("title") or analysis.get("title_zh") or "").lower()
    toks = [t for t in re.split(r"\\W+", title) if len(t) >= 4][:6]
    for pdf in pdfs:
        if pid and pid in pdf.name.lower():
            return pdf
    best, score = None, 0
    for pdf in pdfs:
        sc = sum(1 for t in toks if t in pdf.name.lower())
        if sc > score:
            best, score = pdf, sc
    if score >= 2:
        return best
    return pdfs[0] if len(pdfs) == 1 else None

class BatchLinksIn(BaseModel):
    links_text: str
    add_to_db: bool = False
    extract_visuals: bool = True
    ai_visuals: bool = False


# v3.8.2: in-memory batch jobs for real-time progress polling.
BATCH_JOBS: Dict[str, Dict[str, Any]] = {}
BATCH_LOCK = threading.Lock()

def update_batch_job(job_id: str, **kwargs: Any) -> None:
    with BATCH_LOCK:
        job = BATCH_JOBS.setdefault(job_id, {})
        job.update(kwargs)

def get_batch_job(job_id: str) -> Dict[str, Any]:
    with BATCH_LOCK:
        job = BATCH_JOBS.get(job_id)
        if not job:
            raise HTTPException(status_code=404, detail="批量任务不存在或已过期。")
        return json.loads(json.dumps(job, ensure_ascii=False))

def run_batch_job(job_id: str, links: List[str], req: BatchLinksIn) -> None:
    results: List[Dict[str, Any]] = []
    update_batch_job(job_id, status="running", current=0, total=len(links), message="开始批量分析链接...")
    for idx, url in enumerate(links, start=1):
        update_batch_job(job_id, current=idx-1, current_url=url, message=f"正在处理 {idx}/{len(links)}：{url}")
        try:
            item = analyze_url_to_draft(url, req.add_to_db, req.extract_visuals, req.ai_visuals)
        except Exception as exc:
            item = {"url": url, "status": "error", "error": str(exc)[:500]}
        results.append(item)
        update_batch_job(job_id, current=idx, results=results, message=f"已完成 {idx}/{len(links)}")
    update_batch_job(job_id, status="done", current=len(links), results=results, message="批量分析完成")


def analyze_url_to_draft(url: str, add_to_db: bool = False, extract_visuals_flag: bool = True, ai_visuals: bool = False) -> Dict[str, Any]:
    draft_id = "D" + uuid.uuid4().hex[:10]
    title = ""
    file_text = ""
    saved_path: Optional[Path] = None
    if "semanticscholar.org" in url:
        try:
            meta = fetch_semantic_scholar_metadata(url)
            title = meta.get("title") or ""
            file_text = (title + "\n" + (meta.get("abstract") or ((meta.get("tldr") or {}).get("text") or ""))).strip()
        except Exception:
            file_text = f"URL: {url}"
    saved_path = try_download_pdf_from_url(url, draft_id)
    if saved_path:
        file_text = extract_text_from_file(saved_path)
    elif not file_text:
        file_text = f"URL: {url}"
    analysis = analyze_paper_with_ai(file_text, title, url) if llm_ready() else minimal_metadata_analysis(file_text, title, url)
    analysis["url"] = analysis.get("url") or url
    if saved_path:
        analysis["pdf"] = str(saved_path.relative_to(BASE_DIR)).replace("\\", "/")
    visuals: List[Dict[str, Any]] = []
    if saved_path and saved_path.suffix.lower() == ".pdf" and extract_visuals_flag:
        try:
            visuals = extract_visuals_from_pdf(saved_path, draft_id=draft_id, source_url=url, max_items=25)
            if ai_visuals:
                analyze_visual_metadata_with_ai(visuals)
                visuals = get_visuals(draft_id=draft_id)
        except Exception:
            visuals = []
    conn = connect()
    conn.execute("""
        INSERT OR REPLACE INTO drafts (id,title,year,category,url,file_path,analysis_json,status,created_at)
        VALUES (?,?,?,?,?,?,?,?,?)
    """, (draft_id, analysis.get("title") or title or url, analysis.get("year"), analysis.get("category"), url,
          str(saved_path.relative_to(BASE_DIR)).replace("\\", "/") if saved_path else "",
          json.dumps(analysis, ensure_ascii=False), "draft", now_str()))
    conn.commit(); conn.close()
    committed = False
    if add_to_db:
        commit_draft_to_db(draft_id)
        committed = True
    return {"url": url, "status": "ok", "draft_id": draft_id, "committed": committed, "analysis": analysis, "visuals_count": len(visuals), "llm_ready": llm_ready()}


@app.post("/api/batch-links/start")
def batch_links_start(req: BatchLinksIn) -> Dict[str, Any]:
    links = re.findall(r"https?://[^\s,，;；]+", req.links_text or "")
    links = list(dict.fromkeys([x.strip() for x in links if x.strip()]))
    if not links:
        raise HTTPException(status_code=400, detail="请粘贴至少一个论文链接。")
    links = links[:80]
    job_id = "B" + uuid.uuid4().hex[:10]
    with BATCH_LOCK:
        BATCH_JOBS[job_id] = {
            "job_id": job_id, "status": "queued", "current": 0, "total": len(links),
            "results": [], "message": "任务已创建，等待开始...", "created_at": now_str()
        }
    t = threading.Thread(target=run_batch_job, args=(job_id, links, req), daemon=True)
    t.start()
    return {"status": "ok", "job_id": job_id, "total": len(links)}


@app.get("/api/batch-links/status/{job_id}")
def batch_links_status(job_id: str) -> Dict[str, Any]:
    return get_batch_job(job_id)


@app.post("/api/batch-links/analyze")
def batch_links_analyze(req: BatchLinksIn) -> Dict[str, Any]:
    links = re.findall(r"https?://[^\s,，;；]+", req.links_text or "")
    links = list(dict.fromkeys([x.strip() for x in links if x.strip()]))
    if not links:
        raise HTTPException(status_code=400, detail="请粘贴至少一个论文链接。")
    results: List[Dict[str, Any]] = []
    for url in links[:60]:
        try:
            results.append(analyze_url_to_draft(url, req.add_to_db, req.extract_visuals, req.ai_visuals))
        except Exception as exc:
            results.append({"url": url, "status": "error", "error": str(exc)[:500]})
    return {"status": "ok", "count": len(results), "results": results}




def normalize_paper_url(url: str) -> str:
    url = (url or "").strip()
    if not url:
        return ""
    url = url.split("#")[0].strip().rstrip("/")
    m = re.search(r"arxiv\.org/(?:abs|pdf)/([0-9.]+)(?:v\d+)?(?:\.pdf)?", url, flags=re.I)
    if m:
        return "arxiv:" + m.group(1)
    m = re.search(r"semanticscholar\.org/paper/[^/]+/([0-9a-f]{20,})", url, flags=re.I)
    if m:
        return "s2:" + m.group(1).lower()
    return url.lower()


def normalize_paper_title(title: str) -> str:
    title = (title or "").lower()
    title = re.sub(r"\s+", " ", title)
    title = re.sub(r"[^a-z0-9\u4e00-\u9fff ]+", "", title)
    return title.strip()


def duplicate_matches_for_analysis(analysis: Dict[str, Any], include_drafts: bool = True) -> List[Dict[str, Any]]:
    url_key = normalize_paper_url(analysis.get("url") or "")
    title_key = normalize_paper_title(analysis.get("title") or analysis.get("title_zh") or "")
    pid = analysis.get("id") or ""
    matches: List[Dict[str, Any]] = []
    conn = connect()
    for r in conn.execute("SELECT id,title,title_zh,url,year,category FROM papers").fetchall():
        d = dict(r)
        reasons = []
        if pid and d.get("id") == pid:
            reasons.append("编号相同")
        if url_key and normalize_paper_url(d.get("url") or "") == url_key:
            reasons.append("链接相同")
        existing_title_key = normalize_paper_title(d.get("title") or d.get("title_zh") or "")
        if title_key and existing_title_key and title_key == existing_title_key:
            reasons.append("标题相同")
        if reasons:
            matches.append({"kind": "paper", "id": d.get("id"), "title": d.get("title_zh") or d.get("title"), "url": d.get("url"), "reason": "、".join(reasons)})
    if include_drafts:
        for r in conn.execute("SELECT id,title,url,analysis_json,status FROM drafts").fetchall():
            d = dict(r)
            try:
                a = json.loads(d.get("analysis_json") or "{}")
            except Exception:
                a = {}
            reasons = []
            if pid and (a.get("id") == pid or d.get("id") == pid):
                reasons.append("编号相同")
            if url_key and normalize_paper_url(a.get("url") or d.get("url") or "") == url_key:
                reasons.append("链接相同")
            existing_title_key = normalize_paper_title(a.get("title") or a.get("title_zh") or d.get("title") or "")
            if title_key and existing_title_key and title_key == existing_title_key:
                reasons.append("标题相同")
            if reasons and (d.get("status") or "draft") == "draft":
                matches.append({"kind": "draft", "id": d.get("id"), "title": a.get("title_zh") or a.get("title") or d.get("title"), "url": a.get("url") or d.get("url"), "reason": "、".join(reasons)})
    conn.close()
    return matches


def cleanup_file_if_safe(rel_path: str) -> None:
    if not rel_path:
        return
    try:
        p = BASE_DIR / rel_path
        resolved = p.resolve()
        allowed_roots = [UPLOADS_DIR.resolve(), PAPERS_DIR.resolve(), REPORTS_DIR.resolve()]
        if p.exists() and any(root in resolved.parents or resolved == root for root in allowed_roots):
            p.unlink(missing_ok=True)
    except Exception:
        pass


@app.delete("/api/papers/{paper_id}")
def delete_paper_cascade(paper_id: str) -> Dict[str, Any]:
    conn = connect()
    row = conn.execute("SELECT * FROM papers WHERE id=?", (paper_id,)).fetchone()
    if not row:
        conn.close()
        raise HTTPException(status_code=404, detail="Paper not found")
    paper = dict(row)

    visual_rows = conn.execute("SELECT * FROM visuals WHERE paper_id=?", (paper_id,)).fetchall()
    visual_paths = [dict(v).get("image_path") for v in visual_rows]
    conn.execute("DELETE FROM visuals WHERE paper_id=?", (paper_id,))
    edge_deleted = conn.execute("DELETE FROM edges WHERE paper_id=?", (paper_id,)).rowcount

    # Remove this paper id from related_papers. Delete exclusive nodes that were clearly created from this paper id.
    node_rows = conn.execute("SELECT * FROM nodes").fetchall()
    nodes_deleted = 0
    nodes_updated = 0
    for nr in node_rows:
        nd = dict(nr)
        rp_raw = nd.get("related_papers") or "[]"
        try:
            rp = json.loads(rp_raw) if isinstance(rp_raw, str) else (rp_raw or [])
        except Exception:
            rp = []
        if paper_id in rp:
            rp2 = [x for x in rp if x != paper_id]
            if not rp2 and (str(nd.get("id") or "").startswith(f"N_{paper_id}") or str(nd.get("id") or "") == paper_id):
                conn.execute("DELETE FROM nodes WHERE id=?", (nd.get("id"),))
                nodes_deleted += 1
            else:
                conn.execute("UPDATE nodes SET related_papers=? WHERE id=?", (json.dumps(rp2, ensure_ascii=False), nd.get("id")))
                nodes_updated += 1

    conn.execute("DELETE FROM papers WHERE id=?", (paper_id,))
    conn.commit()
    conn.close()

    for p in visual_paths:
        cleanup_file_if_safe(p)
    # Delete PDF only if no other paper uses same path.
    pdf_path = paper.get("pdf") or ""
    if pdf_path:
        conn2 = connect()
        used = conn2.execute("SELECT COUNT(*) AS n FROM papers WHERE pdf=?", (pdf_path,)).fetchone()["n"]
        conn2.close()
        if not used:
            cleanup_file_if_safe(pdf_path)

    return {"status": "ok", "paper_id": paper_id, "visuals_deleted": len(visual_paths), "edges_deleted": edge_deleted, "nodes_updated": nodes_updated, "nodes_deleted": nodes_deleted}


@app.post("/api/import-standard-md-zip")
def import_standard_md_zip(
    add_to_db: str = Form("false"),
    download_missing_pdf: str = Form("true"),
    extract_visuals: str = Form("true"),
    ai_visuals: str = Form("false"),
    file: UploadFile = File(...)
) -> Dict[str, Any]:
    if not file.filename or not file.filename.lower().endswith(".zip"):
        raise HTTPException(status_code=400, detail="请上传标准 MD 导入 zip 文件。")
    job_dir = IMPORTS_DIR / ("I" + uuid.uuid4().hex[:10])
    job_dir.mkdir(parents=True, exist_ok=True)
    zip_path = job_dir / file.filename
    zip_path.write_bytes(file.file.read())
    try:
        with zipfile.ZipFile(zip_path, "r") as z:
            z.extractall(job_dir / "extracted")
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"ZIP 解压失败：{exc}")
    extract_dir = job_dir / "extracted"
    md_files = [p for p in extract_dir.rglob("*.md") if p.is_file()]
    if not md_files:
        raise HTTPException(status_code=400, detail="ZIP 中没有找到 .md 文件。")
    parsed: List[Dict[str, Any]] = []
    md_files.sort(key=lambda p: ("LLM-MAS-PAPER-MD-v1" not in p.read_text(encoding="utf-8", errors="ignore"), len(str(p))))
    for md in md_files:
        txt = md.read_text(encoding="utf-8", errors="ignore")
        if "## PAPER:" in txt:
            parsed.extend(parse_standard_paper_md(txt))
    if not parsed:
        raise HTTPException(status_code=400, detail="没有识别到标准 PAPER 段落，请检查 MD 格式。")
    add_now = add_to_db.lower() == "true"
    dl_missing = download_missing_pdf.lower() == "true"
    do_visuals = extract_visuals.lower() == "true"
    do_ai_visuals = ai_visuals.lower() == "true"
    results: List[Dict[str, Any]] = []
    for idx, analysis in enumerate(parsed, start=1):
        draft_id = "D" + uuid.uuid4().hex[:10]
        item: Dict[str, Any] = {"index": idx, "title": analysis.get("title_zh") or analysis.get("title"), "url": analysis.get("url"), "status": "ok", "draft_id": draft_id}
        dupes = duplicate_matches_for_analysis(analysis, include_drafts=True)
        if dupes:
            item["status"] = "duplicate"
            item["duplicate"] = True
            item["duplicate_matches"] = dupes
            item["pdf_status"] = "duplicate_skipped"
            item["pdf_message"] = "检测到相同论文，已跳过导入，避免重复入库。"
            results.append(item)
            continue
        try:
            saved_path: Optional[Path] = None
            pdf_src = find_pdf_for_analysis(extract_dir, analysis)
            if pdf_src:
                saved_path = UPLOADS_DIR / f"{draft_id}.pdf"
                shutil.copy2(pdf_src, saved_path)
                item["pdf_status"] = "zip_pdf_imported"
                item["pdf_message"] = f"已从 ZIP 导入 PDF：{pdf_src.name}"
            elif dl_missing and analysis.get("url"):
                try:
                    saved_path = try_download_pdf_from_url(analysis.get("url"), draft_id)
                    if saved_path:
                        item["pdf_status"] = "downloaded"
                        item["pdf_message"] = "已根据链接自动下载 PDF。"
                    else:
                        item["pdf_status"] = "not_found"
                        item["pdf_message"] = "链接未提供可下载 PDF，已仅导入结构化信息。"
                except Exception as exc:
                    item["pdf_status"] = "download_failed"
                    item["pdf_message"] = str(exc)[:300]
            else:
                item["pdf_status"] = "skipped"
                item["pdf_message"] = "ZIP 中未匹配 PDF，且未启用缺失 PDF 自动下载。"
            file_rel = ""
            if saved_path:
                file_rel = str(saved_path.relative_to(BASE_DIR)).replace("\\", "/")
                analysis["pdf"] = file_rel
                if do_visuals:
                    try:
                        visuals = extract_visuals_from_pdf(saved_path, draft_id=draft_id, source_url=analysis.get("url") or "", max_items=25)
                        if do_ai_visuals:
                            analyze_visual_metadata_with_ai(visuals)
                            visuals = get_visuals(draft_id=draft_id)
                        item["visuals_count"] = len(visuals)
                    except Exception as exc:
                        item["visuals_count"] = 0
                        item["visuals_error"] = str(exc)[:300]
            conn = connect()
            conn.execute("""
                INSERT OR REPLACE INTO drafts (id,title,year,category,url,file_path,analysis_json,status,created_at)
                VALUES (?,?,?,?,?,?,?,?,?)
            """, (draft_id, analysis.get("title_zh") or analysis.get("title") or draft_id, analysis.get("year"), analysis.get("category"), analysis.get("url"), file_rel, json.dumps(analysis, ensure_ascii=False), "draft", now_str()))
            conn.commit(); conn.close()
            if add_now:
                commit_draft_to_db(draft_id)
                item["committed"] = True
            else:
                item["committed"] = False
        except Exception as exc:
            item["status"] = "error"
            item["error"] = str(exc)[:500]
        results.append(item)
    return {"status": "ok", "count": len(results), "results": results}


@app.post("/api/upload-analyze")
def upload_analyze(
    title: str = Form(""),
    url: str = Form(""),
    lang: str = Form("zh"),
    add_to_db: str = Form("false"),
    extract_visuals: str = Form("true"),
    file: Optional[UploadFile] = File(None)
) -> Dict[str, Any]:
    draft_id = "D" + uuid.uuid4().hex[:10]
    saved_path: Optional[Path] = None
    file_text = ""
    if file and file.filename:
        suffix = Path(file.filename).suffix or ".bin"
        saved_path = UPLOADS_DIR / f"{draft_id}{suffix}"
        saved_path.write_bytes(file.file.read())
        file_text = extract_text_from_file(saved_path)
    elif url:
        # Fetch metadata first for Semantic Scholar.
        meta_title = ""
        meta_abstract = ""
        if "semanticscholar.org" in url:
            try:
                meta = fetch_semantic_scholar_metadata(url)
                meta_title = meta.get("title") or ""
                meta_abstract = meta.get("abstract") or ((meta.get("tldr") or {}).get("text") or "")
                title = title or meta_title
            except Exception:
                pass
        saved_path = try_download_pdf_from_url(url, draft_id)
        if saved_path:
            file_text = extract_text_from_file(saved_path)
        else:
            file_text = (meta_title + "\n" + meta_abstract).strip() or f"URL: {url}"

    if llm_ready():
        analysis = analyze_paper_with_ai(file_text, title, url)
    else:
        analysis = minimal_metadata_analysis(file_text, title, url)
    analysis["url"] = analysis.get("url") or url
    if saved_path:
        analysis["pdf"] = str(saved_path.relative_to(BASE_DIR)).replace("\\", "/")

    visuals: List[Dict[str, Any]] = []
    if saved_path and saved_path.suffix.lower() == ".pdf" and extract_visuals.lower() == "true":
        try:
            visuals = extract_visuals_from_pdf(saved_path, draft_id=draft_id, source_url=url, max_items=30)
        except Exception:
            visuals = []

    conn = connect()
    conn.execute("""
        INSERT OR REPLACE INTO drafts (id,title,year,category,url,file_path,analysis_json,status,created_at)
        VALUES (?,?,?,?,?,?,?,?,?)
    """, (
        draft_id, analysis.get("title") or title, analysis.get("year"), analysis.get("category"), url,
        str(saved_path.relative_to(BASE_DIR)).replace("\\", "/") if saved_path else "",
        json.dumps(analysis, ensure_ascii=False), "draft", now_str()
    ))
    conn.commit(); conn.close()

    if add_to_db.lower() == "true":
        commit_draft_to_db(draft_id)
    return {"status": "ok", "draft_id": draft_id, "analysis": analysis, "visuals": visuals, "llm_ready": llm_ready()}


@app.get("/api/drafts")
def list_drafts() -> List[Dict[str, Any]]:
    conn = connect()
    rows = []
    for r in conn.execute("SELECT * FROM drafts WHERE status='draft' ORDER BY created_at DESC").fetchall():
        d = dict(r)
        try:
            d["analysis"] = json.loads(d.get("analysis_json") or "{}")
        except Exception:
            d["analysis"] = {}
        d.pop("analysis_json", None)
        rows.append(d)
    conn.close()
    return rows


@app.post("/api/drafts/{draft_id}/commit")
def commit_draft(draft_id: str) -> Dict[str, str]:
    commit_draft_to_db(draft_id)
    return {"status": "ok"}


@app.delete("/api/drafts/{draft_id}")
def delete_draft(draft_id: str) -> Dict[str, str]:
    conn = connect()
    row = conn.execute("SELECT * FROM drafts WHERE id=?", (draft_id,)).fetchone()
    if not row:
        conn.close(); raise HTTPException(status_code=404, detail="Draft not found")
    conn.execute("DELETE FROM drafts WHERE id=?", (draft_id,))
    conn.execute("DELETE FROM visuals WHERE draft_id=?", (draft_id,))
    conn.commit(); conn.close()
    try:
        fp = row["file_path"]
        if fp:
            p = BASE_DIR / fp
            if p.exists() and UPLOADS_DIR in p.resolve().parents:
                p.unlink()
    except Exception:
        pass
    return {"status": "ok"}



def commit_draft_to_db(draft_id: str) -> None:
    conn = connect()
    row = conn.execute("SELECT * FROM drafts WHERE id=?", (draft_id,)).fetchone()
    if not row:
        conn.close()
        raise HTTPException(status_code=404, detail="Draft not found")
    d = dict(row)
    analysis = json.loads(d.get("analysis_json") or "{}")
    paper_id = analysis.get("id") or ("P" + time.strftime("%Y%m%d%H%M%S"))
    analysis["id"] = paper_id
    if d.get("file_path") and not analysis.get("pdf"):
        analysis["pdf"] = d["file_path"]
    analysis["include_in_db"] = True
    conn.close()

    dupes = duplicate_matches_for_analysis(analysis, include_drafts=False)
    if dupes:
        raise HTTPException(status_code=409, detail={"message": "检测到数据库中已有相同论文，已阻止重复加入。", "duplicates": dupes})

    insert_paper(analysis)
    for n in analysis.get("nodes", []) or []:
        if n.get("id"):
            rp = n.get("related_papers") or []
            if paper_id not in rp:
                rp.append(paper_id)
            n["related_papers"] = rp
            insert_node(n)
    for e in analysis.get("edges", []) or []:
        e.setdefault("paper_id", paper_id)
        if e.get("source") and e.get("target") and e.get("relation"):
            insert_edge(e)
    conn = connect()
    conn.execute("UPDATE visuals SET paper_id=?, draft_id=NULL WHERE draft_id=?", (paper_id, draft_id))
    conn.execute("DELETE FROM drafts WHERE id=?", (draft_id,))
    conn.commit()
    conn.close()


class ReportRequest(BaseModel):
    paper_ids: List[str]
    language: str = "zh"
    report_style: str = "research_findings"


class ReportUpdate(BaseModel):
    title: Optional[str] = None
    markdown: Optional[str] = None
    paper_ids: Optional[List[str]] = None
    visual_ids: Optional[List[str]] = None
    reasoning: Optional[str] = None


def _unique_keep_order(items: List[str]) -> List[str]:
    seen = set()
    out: List[str] = []
    for item in items or []:
        v = str(item or "").strip()
        if v and v not in seen:
            seen.add(v)
            out.append(v)
    return out


def _load_report_assets(conn: sqlite3.Connection, paper_ids: List[str], visual_ids: Optional[List[str]] = None) -> tuple[List[Dict[str, Any]], List[Dict[str, Any]]]:
    paper_ids = _unique_keep_order(paper_ids)
    visual_ids = _unique_keep_order(visual_ids or [])
    papers: List[Dict[str, Any]] = []
    if paper_ids:
        qs = ",".join(["?"] * len(paper_ids))
        rows = [enrich_paper_dict(row_to_dict(r)) for r in conn.execute(f"SELECT * FROM papers WHERE id IN ({qs})", paper_ids).fetchall()]
        by_id = {p.get("id"): p for p in rows}
        papers = [by_id[pid] for pid in paper_ids if pid in by_id]

    clauses: List[str] = []
    params: List[Any] = []
    if paper_ids:
        clauses.append("paper_id IN (" + ",".join(["?"] * len(paper_ids)) + ")")
        params.extend(paper_ids)
    if visual_ids:
        clauses.append("id IN (" + ",".join(["?"] * len(visual_ids)) + ")")
        params.extend(visual_ids)
    visuals: List[Dict[str, Any]] = []
    if clauses:
        rows = [dict(r) for r in conn.execute("SELECT * FROM visuals WHERE " + " OR ".join(clauses) + " ORDER BY paper_id,page,created_at", params).fetchall()]
        seen = set()
        for v in rows:
            vid = v.get("id")
            if vid and vid not in seen:
                seen.add(vid)
                visuals.append(v)
    return papers, visuals


@app.post("/api/reports/ai")
def generate_ai_report(req: ReportRequest) -> Dict[str, Any]:
    if not req.paper_ids:
        raise HTTPException(status_code=400, detail="请至少选择一篇论文。")
    if not llm_ready():
        raise HTTPException(status_code=400, detail="当前版本已关闭规则报告生成。请先配置大模型 API，再生成 AI 综述。")
    conn = connect()
    qs = ",".join(["?"] * len(req.paper_ids))
    papers = [enrich_paper_dict(row_to_dict(r)) for r in conn.execute(f"SELECT * FROM papers WHERE id IN ({qs})", req.paper_ids).fetchall()]
    # preserve requested order
    order = {pid: i for i, pid in enumerate(req.paper_ids)}
    papers.sort(key=lambda p: order.get(p["id"], 999))
    visuals = [dict(r) for r in conn.execute(f"SELECT * FROM visuals WHERE paper_id IN ({qs}) ORDER BY paper_id,page", req.paper_ids).fetchall()]
    conn.close()
    if not papers:
        raise HTTPException(status_code=404, detail="没有找到已选论文。")
    lang_name = "中文" if req.language == "zh" else "English"
    paper_text = json.dumps(papers, ensure_ascii=False, indent=2)[:50000]
    visual_text = json.dumps(visuals[:40], ensure_ascii=False, indent=2)
    topic = "LLM-MAS / 大语言模型多智能体系统研究"
    papers_context = f"""所选论文数据：
{paper_text}

已提取图表数据：
{visual_text}
"""
    system = "你是一名严谨的学术研究综述写作助手。请严格按照用户给定结构输出可直接展示的 Markdown 正文。"
    user = f"""
你是一名严谨的学术研究综述写作助手。请基于下面提供的论文资料，生成一篇结构清晰、语言正式、适合课程展示或论文调研使用的{lang_name}研究综述。

【写作主题】
{topic}

【可参考的论文资料】
{papers_context}

【核心要求】
1. 必须主要依据上面给出的论文资料进行写作，不要编造不存在的论文、作者、方法、实验结论或数据。
2. 正文中引用论文时，必须使用 [P01]、[P02]、[P13] 这样的编号格式。
3. 每个重要观点后面尽量标注对应论文编号，例如：[P03]、[P08][P14]。
4. 不要只按论文编号逐篇罗列，要进行横向归纳、比较和分析。
5. 语言要像正式学术综述，避免口语化，避免像产品说明书或网站功能说明。
6. 禁止出现以下类型的章节或内容：
   - “对后续网站的启发”
   - “对知识图谱系统的启发”
   - “对报告生成系统的启发”
   - “对平台建设的启发”
   - “网站功能设计建议”
   - “系统开发建议”
   - “对后续网站/知识图谱/报告生成系统的启发”
7. 如果资料不足以支撑某个判断，请使用“已有资料显示”“从现有论文可以看出”“仍需要更多研究验证”等谨慎表达。
8. 不要输出 Markdown 表格，正文用分节标题和段落即可。
9. 不要输出与论文无关的空泛建议，不要强行联系本网站、本平台、本系统。
10. 最后一节标题必须固定为“结论与下一步方向”，不要改成其他标题；本节不要命名为“总结”“小结”或“总体总结”。
11. 需要参考每篇论文的 recommendation、relevance_score、relevance_reason，对“精读/泛读/备用”给出判断依据。
12. 如果 visuals 中有图表，请在合适位置写“可配图：Vxxxxxx，说明……”。必须使用 visuals 数据里真实存在的图表 ID，不要凭空编造，前端会把对应图片自动插入报告。

【建议结构】
请按照下面结构生成：

# AI 研究发现综述

## 1. 研究背景与问题定义
说明该研究方向为什么重要，当前主要研究对象是什么，重点问题是什么。

## 2. 主要研究方向与技术路线
归纳论文中出现的主要方法、模型、框架或技术路线。不要逐篇复述，要分类说明。

## 3. 代表性研究工作分析
选择若干具有代表性的论文进行分析，说明它们分别解决了什么问题、采用了什么方法、贡献在哪里。每个观点要尽量带论文编号引用。

## 4. 方法比较与优点不足
从方法能力、适用场景、数据依赖、可扩展性、稳定性、可解释性等角度进行比较。既要写优势，也要写局限，不要只复述论文摘要。

## 5. 当前挑战与发展趋势
分析该方向仍然面临的关键问题，例如泛化能力、复杂任务协作、知识更新、评估标准、可靠性、安全性、成本等。然后说明未来可能的发展方向。

## 6. 结论与下一步方向
用正式学术语言收束全文，概括该方向的整体研究价值、当前成熟度和后续值得继续关注的问题。注意：本节不要命名为“总结”或“小结”。

【输出要求】
直接输出完整综述正文，不要解释你如何写作，不要输出提示词说明，不要输出“以下是综述”等开场白，不要输出 JSON，不要输出 <think> 或思考过程。
"""
    llm_out = call_openai_compatible([{"role":"system","content":system},{"role":"user","content":user}], temperature=0.25, json_mode=False, timeout=240, keep_thinking=True)
    md = llm_out.get("content", "") if isinstance(llm_out, dict) else str(llm_out)
    md = sanitize_report_markdown(md)
    reasoning = llm_out.get("reasoning", "") if isinstance(llm_out, dict) else ""
    rid = "R" + uuid.uuid4().hex[:10]
    title = ("AI 研究发现综述" if req.language == "zh" else "AI Research Findings Review") + " · " + time.strftime("%Y-%m-%d %H:%M")
    (REPORTS_DIR / f"{rid}.md").write_text(md, encoding="utf-8")
    conn = connect()
    conn.execute("""
        INSERT INTO reports_history (id,title,language,paper_ids,markdown,papers_json,visuals_json,reasoning,created_at)
        VALUES (?,?,?,?,?,?,?,?,?)
    """, (rid, title, req.language, json.dumps(req.paper_ids, ensure_ascii=False), md, json.dumps(papers, ensure_ascii=False), json.dumps(visuals, ensure_ascii=False), reasoning, now_str()))
    conn.commit(); conn.close()
    return {"status": "ok", "report_id": rid, "title": title, "markdown": md, "reasoning": reasoning, "papers": papers, "visuals": visuals}


@app.post("/api/reports/upload-image")
def upload_report_image(file: UploadFile = File(...)) -> Dict[str, str]:
    name = Path(file.filename or "report_image.png").name
    ext = Path(name).suffix.lower() or ".png"
    allowed = {".png", ".jpg", ".jpeg", ".gif", ".webp", ".bmp"}
    if ext not in allowed:
        raise HTTPException(status_code=400, detail="只支持 png/jpg/jpeg/gif/webp/bmp 图片。")
    safe_name = "report_" + uuid.uuid4().hex[:16] + ext
    dest = REPORT_IMAGES_DIR / safe_name
    with dest.open("wb") as f:
        shutil.copyfileobj(file.file, f)
    rel = f"uploads/report_images/{safe_name}"
    return {"status": "ok", "url": f"/{rel}", "path": rel, "filename": safe_name}


@app.get("/api/reports/history")
def list_report_history() -> List[Dict[str, Any]]:
    conn = connect()
    rows = []
    for r in conn.execute("SELECT id,title,language,paper_ids,created_at FROM reports_history ORDER BY created_at DESC").fetchall():
        d = dict(r)
        try:
            d["paper_ids"] = json.loads(d.get("paper_ids") or "[]")
        except Exception:
            d["paper_ids"] = []
        rows.append(d)
    conn.close()
    return rows


@app.get("/api/reports/{report_id}")
def get_report(report_id: str) -> Dict[str, Any]:
    conn = connect()
    row = conn.execute("SELECT * FROM reports_history WHERE id=?", (report_id,)).fetchone()
    conn.close()
    if not row:
        raise HTTPException(status_code=404, detail="Report not found")
    d = dict(row)
    for k in ("paper_ids", "papers_json", "visuals_json"):
        try:
            d[k] = json.loads(d.get(k) or "[]")
        except Exception:
            d[k] = []
    d["papers"] = d.pop("papers_json", [])
    d["visuals"] = d.pop("visuals_json", [])
    return d


@app.put("/api/reports/{report_id}")
def update_report(report_id: str, req: ReportUpdate) -> Dict[str, Any]:
    conn = connect()
    row = conn.execute("SELECT * FROM reports_history WHERE id=?", (report_id,)).fetchone()
    if not row:
        conn.close()
        raise HTTPException(status_code=404, detail="Report not found")

    try:
        old_paper_ids = json.loads(row["paper_ids"] or "[]")
    except Exception:
        old_paper_ids = []

    title = (req.title if req.title is not None else row["title"]) or row["title"] or "AI 研究发现综述"
    markdown = req.markdown if req.markdown is not None else row["markdown"]
    markdown = sanitize_report_markdown(markdown or "")
    paper_ids = _unique_keep_order(req.paper_ids if req.paper_ids is not None else old_paper_ids)
    visual_ids = _unique_keep_order(req.visual_ids or [])
    reasoning = req.reasoning if req.reasoning is not None else (row["reasoning"] or "")

    papers, visuals = _load_report_assets(conn, paper_ids, visual_ids)
    conn.execute("""
        UPDATE reports_history
        SET title=?, paper_ids=?, markdown=?, papers_json=?, visuals_json=?, reasoning=?
        WHERE id=?
    """, (
        title,
        json.dumps([p.get("id") for p in papers], ensure_ascii=False),
        markdown,
        json.dumps(papers, ensure_ascii=False),
        json.dumps(visuals, ensure_ascii=False),
        reasoning,
        report_id,
    ))
    conn.commit()
    conn.close()
    try:
        (REPORTS_DIR / f"{report_id}.md").write_text(markdown, encoding="utf-8")
    except Exception:
        pass
    return {
        "status": "ok",
        "id": report_id,
        "report_id": report_id,
        "title": title,
        "markdown": markdown,
        "reasoning": reasoning,
        "paper_ids": [p.get("id") for p in papers],
        "papers": papers,
        "visuals": visuals,
    }


@app.delete("/api/reports/{report_id}")
def delete_report(report_id: str) -> Dict[str, str]:
    conn = connect()
    conn.execute("DELETE FROM reports_history WHERE id=?", (report_id,))
    conn.commit(); conn.close()
    try:
        (REPORTS_DIR / f"{report_id}.md").unlink(missing_ok=True)
    except Exception:
        pass
    return {"status": "ok"}

