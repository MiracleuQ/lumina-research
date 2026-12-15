"""冒烟测试：核心链路（任务→trace→数据中台→评测→飞轮）在干净库上跑通。

运行：cd backend && python -m pytest -q  （或 python tests/test_smoke.py）
"""
from __future__ import annotations

import os
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

# 使用临时数据库，避免污染开发库
os.environ["LUMINA_DATA_DIR"] = tempfile.mkdtemp(prefix="lumina_test_")

from app.core import db  # noqa: E402

db.init_db()

from app.agent import redteam, runtime  # noqa: E402
from app.data_platform import seed  # noqa: E402
from app.eval_platform import service as eval_service  # noqa: E402
from app.flywheel import service as loop_service  # noqa: E402


def test_full_loop():
    seed.seed()

    # 1. Agent 运行时：任务 + trace + 报告
    task_id = runtime.create_task("人工智能大模型在医疗诊断中的应用现状与风险", "standard")
    result = runtime.run_task(task_id)
    assert result["blocked"] is False
    assert 0 < result["grs"] <= 1
    steps = runtime.get_trace(task_id)
    assert len(steps) >= 5, "trace 步骤应覆盖 plan/retrieve/verify/write/score"
    task = runtime.get_task(task_id)
    assert "GRS" in task["report_md"] and "引用列表" in task["report_md"]

    # 2. 红队：标准载荷应被护栏拦截
    atk = redteam.launch_attack("测试问题", "instruction_override")
    assert atk["blocked"] is True, "已知模式应被拦截"
    assert redteam.safety_metrics()["attacks_total"] == 1

    # 3. 评测中台：基线运行已由 seed 创建，报告含 GRS 与血缘
    runs = eval_service.list_runs()
    assert runs, "seed 应创建基线评测"
    report = eval_service.run_report(runs[0]["id"])
    assert report["metrics"]["grs"] is not None
    assert report["lineage"]["dataset"]["version"] == 1
    assert report["lineage"]["traces"], "血缘应可下钻到原始 trace"

    # 4. 飞轮：bad case 入队 → 升级为新数据集版本
    run_id = runs[0]["id"]
    loop_service.seed_bad_cases_from_run(run_id)
    queue = loop_service.loop_metrics()
    bc_rows = db.query("SELECT * FROM bad_cases")
    if bc_rows:
        promoted = loop_service.promote_bad_case(bc_rows[0]["id"], "ds_bench", "测试回流")
        assert promoted["version"] == 2
        versions = db.query("SELECT * FROM dataset_versions WHERE dataset_id='ds_bench' ORDER BY version")
        assert len(versions) == 2 and versions[1]["parent_version"] == versions[0]["id"], "血缘应指向父版本"
    assert queue["dataset_versions"] >= 1

    # 5. 可复现性（NFR-006）：同问题同深度 → 同 GRS
    r1 = runtime.run_task(runtime.create_task("量子计算商业化进展与产业瓶颈", "deep"),
                           gold_evidence=None)
    r2 = runtime.run_task(runtime.create_task("量子计算商业化进展与产业瓶颈", "deep"),
                           gold_evidence=None)
    assert r1["grs"] == r2["grs"], "Mock 模式必须确定性可复现"


if __name__ == "__main__":
    import io

    sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8", errors="replace")
    test_full_loop()
    print("[PASS] 全链路冒烟测试通过：Agent 运行时 -> 数据中台 -> 评测中台 -> 数据飞轮")
