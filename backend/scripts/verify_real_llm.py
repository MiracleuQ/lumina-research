"""CR-0009 真实 LLM 验证脚本：临时任务（LLM 规划 + LLM 合成）。"""
import os
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
os.environ.setdefault("LUMINA_LLM_PROVIDER", "openai")

from app.core import db  # noqa: E402

db.init_db()
from app.agent import runtime  # noqa: E402
from app.agent.llm import get_provider  # noqa: E402

p = get_provider()
print("provider =", p.label)

t0 = time.time()
tid = runtime.create_task("固态电池量产的进展与瓶颈", "standard")
r = runtime.run_task(tid, use_llm_plan=True)
elapsed = time.time() - t0
m = r["metrics"]
print(f"elapsed = {elapsed:.1f}s  grs = {m['grs']}  composer = {m['composer']}  planner = {m['planner']}")
print("claims =", m["claims_total"], " grounding =", m["grounding"], " fact =", m["fact_consistency"])

task = runtime.get_task(tid)
print("--- report head ---")
print(task["report_md"][:800])
print("--- plan step ---")
for s in runtime.get_trace(tid):
    if s["type"] in ("plan", "write"):
        print(s["type"], "|", s["title"], "|", s["meta"])
