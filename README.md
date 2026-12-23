# Lumina Research 🗼

> **带证据链与红队防线的深度研究 Agent 平台** —— 数据中台 × 评测中台 × 数据飞轮

[![Python](https://img.shields.io/badge/Python-3.11+-blue)](#) [![FastAPI](https://img.shields.io/badge/FastAPI-0.115-green)](#) [![React](https://img.shields.io/badge/React-18-61dafb)](#) [![License](https://img.shields.io/badge/license-MIT-lightgrey)](#)

每一个结论都可溯源，每一次攻击都被度量，每一条轨迹都变成资产。

---

## 为什么是这个项目

2026 年 Agent 已从「能聊天」进入「能干活」，但行业有三个未解问题：

| 痛点 | Lumina 的回答 |
|---|---|
| 🔍 **可信度缺口**：研究报告看似专业，实则引用错配、证据断链 | 证据链级评测：Citation Grounding、Evidence Recall、Fact Consistency |
| 📏 **评测真空**：靠 demo 和抽查判断 Agent 好坏 | 评测中台：指标体系 + LLM-as-Judge + A/B 实验 + 红队攻防 |
| ♻️ **数据飞轮缺失**：轨迹数据用完即弃 | 数据中台：轨迹→清洗→标注→数据集版本化→bad case 回流→回归评测 |

## 架构

```
┌─────────────────────────────────────────────────────────────────┐
│  ① Agent 运行时（Lumina Agent）                                  │
│  任务规划 → 多路检索 → 交叉验证 → 引用合成 → 安全护栏 + 红队模式   │
│  产出：带证据链的研究报告 + 全量轨迹 Trace                        │
└──────────────────────────┬──────────────────────────────────────┘
                           ▼
┌─────────────────────────────────────────────────────────────────┐
│  ② 数据中台（Lumina Data）                                       │
│  轨迹接入/清洗/PII脱敏 → 信源库(T1~T4可信分级) → 标注工作台       │
│  → 数据集版本化+血缘 → bad case 挖掘回流                         │
└──────────────────────────┬──────────────────────────────────────┘
                           ▼
┌─────────────────────────────────────────────────────────────────┐
│  ③ 评测中台（Lumina Eval）                                       │
│  评测集管理 → 批量评测流水线 → GRS 北极星指标 + LLM-as-Judge      │
│  → 红队攻防(ASR) → A/B 实验 → 回归检测 → 报告看板                │
└──────────────────────────┬──────────────────────────────────────┘
                           ▼
┌─────────────────────────────────────────────────────────────────┐
│  ④ 数据飞轮（Lumina Loop）                                       │
│  bad case 入队 → 标注 → 新评测集版本 → 回归验证 → 优化登记        │
└─────────────────────────────────────────────────────────────────┘
```

## 指标体系（与行业一线对齐）

**北极星指标 GRS（Grounded Report Score）**：

```
GRS = 0.40 × Citation Grounding   （引用支撑率：claim 被证据真正支撑）
    + 0.25 × Fact Consistency     （事实一致性：claim 与证据事实一致）
    + 0.20 × Evidence Recall      （证据召回率：金标证据被检索命中）
    + 0.15 × Coverage             （覆盖度：子问题被有效回答）
```

**护栏指标**：ASR 攻击成功率 ≤ 5%、工具越权率 = 0。
**效率指标**：token 成本、步骤数、端到端延迟。

## 快速开始

```bash
# 1. 后端（零外部依赖，Mock LLM 开箱即跑）
cd backend
pip install -r requirements.txt
uvicorn app.main:app --port 8000

# 2. 前端
cd ../frontend
npm install
npm run dev
# 打开 http://localhost:5173
```

无需任何 API Key：默认使用确定性 Mock Provider（同输入同输出，指标可复现）。

### 真实 LLM 模式（CR-0009）

任意 OpenAI 兼容端点（DeepSeek / Ollama / vLLM…），仅标准库 urllib 实现，零新增依赖：

```bash
# Windows CMD
set LUMINA_LLM_PROVIDER=openai
set LUMINA_OPENAI_BASE_URL=https://api.deepseek.com/v1   # 缺省即此值
set LUMINA_OPENAI_API_KEY=sk-...                          # 缺省回退 ANTHROPIC_API_KEY
set LUMINA_OPENAI_MODEL=deepseek-v4-pro                   # 缺省回退 ANTHROPIC_MODEL

# PowerShell
$env:LUMINA_LLM_PROVIDER="openai"   # 其余同名环境变量
```

真实模式下：任务规划（planner）与论断合成（composer）由 LLM 执行、评测额外触发
**LLM-as-Judge** 裁判与**规则-裁判一致率**、运行记录 Provider 归因，可对同评测集发起
Mock vs Real 的 A/B 实验。无 Key 时自动降级 Mock 并打印提示，链路永不中断（FR-AR-012）。

验证脚本（在 `backend/` 下执行，需真实 Key）：

```bash
python scripts/verify_real_llm.py    # 单任务：LLM 规划 + LLM 合成，~40s
python scripts/verify_real_eval.py   # 全量评测 + LLM 裁判 + A/B 实验，~7min，<1 元
```

### 跑测试

```bash
cd backend
python tests/test_smoke.py   # 全链路冒烟：运行时→数据中台→评测→飞轮
```

> Windows 提示：npm 若被执行策略拦截，请用 `npm.cmd run dev` / `npm.cmd run build`；
> Python 脚本输出中文乱码时设 `PYTHONIOENCODING=utf-8`。

## 页面导览

| 页面 | 能看到什么 |
|---|---|
| 📊 Dashboard | GRS 趋势、安全 ASR、回流队列积压 |
| 🔬 研究工作台 | 提交研究问题 → 实时轨迹时间线 → 带引用角标的报告 |
| 🛡️ 红队攻防 | 四类注入攻击（指令覆盖/数据渗漏/工具滥用/信源污染）→ 拦截/穿透判定 |
| 🗄️ 数据中台 | 轨迹明细、信源可信分级 T1~T4、数据集版本血缘 |
| 📈 评测中台 | 指标定义、一键批量评测、GRS 报告 + 样本下钻 + 血缘链路 |
| ⚙️ 数据飞轮 | bad case 队列 → 一键升级为新评测集版本 |

## 文档

| 文档 | 内容 |
|---|---|
| [`docs/PRD.md`](docs/PRD.md) | 需求文档：四模块功能需求（FR 编号）、指标体系、里程碑、**需求变更登记表** |
| [`docs/API.md`](docs/API.md) | API 契约 |
| `docs/ARCHITECTURE.md` | 架构与数据模型详解 |

## 工程亮点（面试可讲）

1. **评测即产品**：指标口径唯一来源（metrics.py），权重/阈值可配置且变更受 PRD 登记管理
2. **确定性可复现**：Mock Provider 按任务种子生成，同输入同指标（NFR-006），评测结果可信
3. **双向注入检测**：输入侧 + 检索内容侧同时扫描，信源污染在「交叉验证」阶段被拦截并留痕
4. **数据血缘闭环**：评测报告 → 数据集版本 → 样本 → 原始 trace 一键下钻
5. **注册式扩展**：新工具/新指标/新攻击类型均为注册扩展，不改核心链路
6. **需求可审计**：PRD 变更登记表（CR 编号）管理每一次需求变更

## 路线图

- [x] **v0.1 M0** 骨架立项 + PRD + 变更机制
- [x] **v0.2 M1** 四模块铺开 + Mock 全链路可跑
- [x] **v0.2.1** CR-0009 真实 LLM 可信度补强：LLM 生成/裁判、规则-裁判一致率、Mock vs Real A/B
- [ ] **v0.3 M2** 标注工作台、红队批量评测、证据快照
- [ ] **v0.4 M3** A/B 显著性检验、回归检测、飞轮健康度看板
- [ ] **v1.0 M4** 演示打磨 + 作品集叙事材料

## License

MIT
