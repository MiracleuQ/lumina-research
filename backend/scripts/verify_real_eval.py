"""CR-0009 核心验证：真实 LLM 评测（含 LLM-as-Judge）+ Mock vs Real A/B 实验。"""
import json
import os
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
os.environ.setdefault("LUMINA_LLM_PROVIDER", "openai")

from app.core import db  # noqa: E402

db.init_db()
from app.agent.llm import get_provider  # noqa: E402
from app.eval_platform import service as eval_service  # noqa: E402

llm = get_provider()
print("provider =", llm.label)

t0 = time.time()
run = eval_service.run_eval("dv_bench_v1", label="real-llm")
elapsed = time.time() - t0
m = run["metrics"]
print(f"\n=== real eval done in {elapsed:.0f}s  run={run['run_id']} ===")
print("provider     =", m.get("provider"))
print("grs          =", m["grs"], " (baseline mock = 0.8047)")
print("grounding    =", m["grounding"])
print("fact         =", m["fact_consistency"])
print("recall       =", m["evidence_recall"])
print("coverage     =", m["coverage"])
print("bad_cases    =", m["bad_cases"], "/", m["samples_total"])
j = m.get("judge")
if j:
    print("\n--- LLM-as-Judge (FR-EP-007/008) ---")
    print("judge provider      =", j["provider"], "| config =", j["config"])
    print("claims judged       =", j["claims_judged"], "| errors =", j["errors"])
    print("judge grounding     =", j["judge_grounding"])
    print("judge fact          =", j["judge_fact_consistency"])
    print("agreement (rule vs judge) =", j["agreement"])
else:
    print("!! judge block missing")

# Mock vs Real A/B（FR-EP-011）
baseline = next(r for r in eval_service.list_runs() if r["label"] == "baseline")
exp = eval_service.experiment(baseline["id"], run["run_id"])
print("\n=== A/B experiment: baseline(mock) vs real-llm ===")
for c in exp["comparisons"]:
    print(f"  {c['metric']:<18} mock={c['run_a']:<8} real={c['run_b']:<8} delta={c['delta']:+.4f} -> {c['winner']}")
print("conclusion:", exp["conclusion"])

# 逐样本明细（真实报告质量分布）
rep = eval_service.run_report(run["run_id"])
print("\n--- per sample ---")
for s in rep["samples"]:
    print(f"  {s['sample_id']} grs={s['grs']:.3f} grounding={s['metrics'].get('grounding')} "
          f"claims={s['metrics'].get('claims_total')} bad={s['bad_case']}")
