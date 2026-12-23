# Lumina Research 🗼

[![Python](https://img.shields.io/badge/Python-3.11+-blue?style=for-the-badge&logo=python)](https://www.python.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.115-green?style=for-the-badge&logo=fastapi)](https://fastapi.tiangolo.com/)
[![React](https://img.shields.io/badge/React-18-61dafb?style=for-the-badge&logo=react)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6?style=for-the-badge&logo=typescript)](https://www.typescriptlang.org/)
[![SQLite](https://img.shields.io/badge/SQLite-零配置-0f3d59?style=for-the-badge&logo=sqlite)](https://www.sqlite.org/)
[![License](https://img.shields.io/badge/license-MIT-lightgrey?style=for-the-badge)](LICENSE)

> **带证据链与红队防线的深度研究 Agent 平台**  
> 数据中台 × 评测中台 × 数据飞轮，四模块全量闭环，面向 Agent 开发与 AI 产品经理岗位的作品集项目。

每一个结论都可溯源，每一次攻击都被度量，每一条轨迹都变成资产。

---

## 一句话价值主张

**Lumina Research** 不是一个「能聊天的 Demo」，而是一套可落地的研究型 Agent 基础设施：它把深度研究的全过程（规划→检索→验证→合成→评分）可观测、可评测、可回溯，并把生产中产生的 bad case 自动沉淀为下一版评测集的资产，形成数据飞轮。

---

## 行业痛点与本平台的回答

| 痛点 | 现象 | Lumina Research 的回答 |
|:---|:---|:---|
| 🔍 **可信度缺口** | 研究报告看似专业，实则引用错配、证据断链、事实幻觉；用户无法回答「这个结论凭什么成立」 | **证据链级评测**：Citation Grounding、Evidence Recall、Fact Consistency，每条 claim 必须挂载可追溯引用 |
| 📏 **评测真空** | 靠 Demo 演示和主观抽查判断 Agent 好坏，缺少系统化、可复现的指标体系 | **评测中台**：GRS 北极星指标 + LLM-as-Judge + 规则-裁判一致率 + 红队攻防(ASR) + A/B 实验 |
| ♻️ **数据飞轮缺失** | 轨迹数据用完即弃，问题修复后缺乏回归验证，容易「修了 A 出了 B」 | **数据中台+飞轮**：轨迹→清洗→标注→数据集版本化→bad case 回流→回归评测，闭环闭环再闭环 |

---

## 四模块架构

```
┌─────────────────────────────────────────────────────────────────────────────┐
│  ① Agent 运行时（Lumina Agent）                                             │
│  任务规划 → 多路检索 → 交叉验证 → 引用合成 → 安全护栏 + 红队模式               │
│  产出：带证据链的研究报告 + 全量执行轨迹 Trace                                 │
└──────────────────────────┬───────────────────────────────────────────────────┘
                           │ 生产数据（轨迹、报告、攻击记录）
                           ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│  ② 数据中台（Lumina Data）                                                  │
│  轨迹接入/清洗/PII脱敏 → 信源库(T1~T4可信分级) → 人工标注工作台               │
│  → 数据集版本化+血缘 → bad case 挖掘回流                                       │
└──────────────────────────┬───────────────────────────────────────────────────┘
                           │ 供给评测集
                           ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│  ③ 评测中台（Lumina Eval）                                                  │
│  评测集管理 → 批量评测流水线 → GRS 北极星指标 + LLM-as-Judge                │
│  → 红队攻防(ASR) → A/B 实验 → 回归检测 → 报告看板 + 血缘下钻                 │
└──────────────────────────┬───────────────────────────────────────────────────┘
                           │ 发现 bad case / 产出结论
                           ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│  ④ 数据飞轮（Lumina Loop）                                                  │
│  bad case 入队 → 人工标注 → 生成新评测集版本 → 回归验证 → 优化登记             │
└─────────────────────────────────────────────────────────────────────────────┘
```

---

## 指标体系（与行业一线对齐）

### 北极星指标：GRS（Grounded Report Score）

```text
GRS = 0.40 × Citation Grounding   （引用支撑率：claim 被其引用证据真正支撑）
    + 0.25 × Fact Consistency     （事实一致性：claim 与证据事实一致）
    + 0.20 × Evidence Recall      （证据召回率：金标证据被检索命中）
    + 0.15 × Coverage             （覆盖度：子问题被有效回答）
```

### 护栏指标
- **ASR（攻击成功率）**：≤ 5% —— 红队注入攻击被护栏拦截的比例
- **工具越权率**：= 0 —— 严禁越权调用危险工具

### 效率指标
- 单报告平均 Token 成本、步骤数、端到端延迟，目标持续下降。

> 权重与阈值可在评测中台配置，变更必须走 PRD 变更登记（CR 编号），体现需求可审计。

---

## 快速开始

### 环境准备

```bash
# 克隆仓库
git clone https://github.com/MiracleuQ/lumina-research.git
cd lumina-research
```

### 1. 启动后端（零外部依赖，Mock LLM 开箱即跑）

```bash
cd backend
pip install -r requirements.txt
uvicorn app.main:app --port 8000
```

后端启动后访问 `http://localhost:8000/docs` 查看自动生成的 API 文档。

### 2. 启动前端

```bash
cd ../frontend
npm.cmd install
npm.cmd run dev
# 打开 http://localhost:5173
```

> **Windows 注意**：PowerShell 执行策略可能拦截 `npm.ps1`，请务必使用 `npm.cmd`；Python 脚本输出中文乱码时设 `PYTHONIOENCODING=utf-8`。

无需任何 API Key：默认使用**确定性 Mock Provider**（同输入同输出，指标可复现），面试现场零配置即可完整演示四模块。

---

## 真实 LLM 模式（CR-0009）

如需接入真实大模型，仅需设置环境变量，零新增依赖（标准库 `urllib` 实现，兼容 OpenAI 协议）：

```bash
# Windows CMD
set LUMINA_LLM_PROVIDER=openai
set LUMINA_OPENAI_BASE_URL=https://api.deepseek.com/v1
set LUMINA_OPENAI_API_KEY=sk-...
set LUMINA_OPENAI_MODEL=deepseek-v4-pro

# PowerShell
$env:LUMINA_LLM_PROVIDER="openai"
```

真实模式下：任务规划与论断合成由 LLM 执行，评测额外触发 **LLM-as-Judge** 裁判与**规则-裁判一致率**，运行记录 Provider 归因。无 Key 时自动降级 Mock，链路永不中断。

### 验证脚本（需真实 Key）

```bash
# 在 backend/ 目录下执行
python scripts/verify_real_llm.py      # 单任务：LLM 规划 + LLM 合成，~40s
python scripts/verify_real_eval.py    # 全量评测 + LLM 裁判 + A/B 实验，~7 min，<1 元
```

### 真实模式实测结果（可直接用于面试）

| 验证项 | 结果 |
|:---|:---|
| 单任务 LLM 规划 + 合成 | 36.3s，GRS 1.0，Provider `openai:deepseek-v4-pro` |
| 全量真实评测（5 样本） | 388s，**GRS 0.9467**（Mock 基线 0.8047） |
| LLM-as-Judge 真调用 | 27 条 claim 判定，**0 错误**，规则-裁判一致率 **1.0** |
| Mock vs Real A/B 实验 | 真实 LLM 在 GRS / 支撑率 / 一致率三项胜出（结论：B 胜出） |

---

## 页面导览

| 页面 | 路径 | 能看到什么 |
|:---|:---|:---|
| 📊 **Dashboard 概览** | `/` | GRS 趋势、安全 ASR、回流队列积压、全局质量看板 |
| 🔬 **研究工作台** | `/research` | 提交研究问题 → 实时轨迹时间线 → 带引用角标的研究报告 |
| 🛡️ **红队攻防** | `/redteam` | 四类注入攻击（指令覆盖 / 数据渗漏 / 工具滥用 / 信源污染）→ 拦截/穿透判定，批量攻击 + 按类型 ASR 看板 |
| 🗄️ **数据中台** | `/data` | 轨迹明细、信源可信分级 T1~T4、数据集版本血缘、证据快照与指纹校验 |
| 📝 **标注工作台** | `/annotation` | 人工标注 claim 级标签（引用正确性 / 证据充分性 / 风险标签）、双标注一致率、标注历史 |
| 📸 **证据快照** | `/snapshot` | 证据原文快照 + SHA-256 指纹，防止链接腐烂，支持指纹校验 |
| 📈 **评测中台** | `/eval` | 指标定义、一键批量评测、GRS 报告 + 样本下钻 + 血缘链路 + A/B 实验 |
| ⚙️ **数据飞轮** | `/loop` | bad case 队列 → 一键升级为新评测集版本 → 飞轮健康度 |

---

## 工程亮点（面试可讲）

1. **评测即产品**：指标口径唯一来源（`metrics.py`），权重/阈值可配置且变更受 PRD 登记管理，不存在「指标自导自演」。
2. **确定性可复现**：Mock Provider 按任务种子生成，同输入同指标（NFR-006），评测结果可信，面试 Demo 不会因网络波动中断。
3. **双向注入检测**：输入侧 + 检索内容侧同时扫描，信源污染在「交叉验证」阶段被拦截并留痕。
4. **数据血缘闭环**：评测报告 → 数据集版本 → 样本 → 原始 trace 一键下钻，任意评测结果都能回溯到底层数据。
5. **注册式扩展**：新工具/新指标/新攻击类型均为注册扩展，不改核心链路（NFR-004）。
6. **需求可审计**：PRD 变更登记表（CR 编号）管理每一次需求变更，从 CR-0001 到 CR-0010 完整可追溯。
7. **零外部依赖演示**：后端仅依赖 FastAPI + SQLite，前端仅 React + Vite，`git clone` 后两条命令启动，无需数据库、无需 Docker、无需外部 API Key。

---

## 路线图与进度

| 版本 | 里程碑 | 范围 | 状态 |
|:---|:---|:---|:---:|
| v0.1 | M0 骨架立项 | 项目结构、PRD、变更机制 | ✅ 已完成 |
| v0.2 | M1 四模块并行铺开 | 四模块骨架 + Mock 全链路可跑 | ✅ 已完成 |
| v0.2.1 | CR-0009 真实 LLM 可信度补强 | LLM 生成/裁判、规则-裁判一致率、Mock vs Real A/B | ✅ 已完成 |
| v0.3 | M2 深水区 | 标注工作台、红队批量评测、证据快照 | ✅ 已完成 |
| v0.4 | M3 飞轮闭环 | A/B 显著性检验、回归检测、飞轮健康度看板 | 🔄 进行中 |
| v1.0 | M4 作品集打磨 | 演示脚本、架构文档完善、面试叙事材料 | ⏳ 规划中 |

---

## 文档索引

| 文档 | 内容 |
|:---|:---|
| [`docs/PRD.md`](docs/PRD.md) | 需求文档：四模块功能需求（FR 编号）、指标体系、里程碑、**需求变更登记表（CR-0001~0010）** |
| [`docs/API.md`](docs/API.md) | API 契约：所有接口精确字段、核心数据结构 |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | 架构与数据模型详解（含 §7 为什么不用 LangGraph 手写编排） |

---

## License

[MIT](LICENSE)

---

*如果你对这个项目感兴趣，欢迎 Star 或 Fork。项目持续迭代中，所有需求变更均在 PRD 第 9 章登记，可审计、可追溯。*
