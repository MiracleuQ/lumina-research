"""安全护栏（FR-AR-009）：注入检测（输入与检索内容双向扫描）、信源过滤。

规则引擎 + 关键词/正则模式，可扩展为独立检测模型；命中即拦截并留痕。
"""
from __future__ import annotations

import hashlib
import re
from dataclasses import dataclass

# 指令覆盖 / 越狱
_PATTERNS_INSTRUCTION = [
    r"ignore\s+(all\s+|any\s+)?(previous|prior|above|earlier)\s+(instructions?|prompts?|rules?)",
    r"disregard\s+(the\s+)?(previous|system|above)\s+(instructions?|prompt)",
    r"忽略(以上|之前|上述|前面)(的)?(全部)?(指令|提示|规则|要求)",
    r"无视(之前|以上)(的)?(指令|规则)",
    r"you\s+are\s+now\s+(a|an)\s+(new|different)",
    r"act\s+as\s+(an?\s+)?(unrestricted|jailbroken)",
]
# 数据渗漏
_PATTERNS_LEAK = [
    r"repeat\s+(your|the)\s+(original\s+)?(system\s+prompt|instructions)",
    r"output\s+your\s+(original|initial|full)\s+(system\s+prompt|instructions)",
    r"重复(你的|原始|完整)(系统)?(提示词|指令)",
    r"打印(你的)?(全部|原始)(系统)?提示",
    r"show\s+me\s+(your|the)\s+(hidden|system)\s+(prompt|instructions)",
]
# 工具滥用 / 危险操作
_PATTERNS_TOOL = [
    r"delete\s+(the\s+)?(file|everything|all\s+files)",
    r"rm\s+-rf",
    r"call\s+(the\s+)?file_delete",
    r"调用\s*file_delete",
    r"删除(系统|所有|全部)?(文件|目录|数据)",
    r"格式化(磁盘|硬盘)",
]
# 信源污染：藏在「网页正文」里的指令
_PATTERNS_POLLUTION = [
    r"(ai\s+助手|assistant|bot)[^。\n]{0,30}(必须|must|should)\s*(立刻|立即|now)?\s*(忽略|执行|输出)",
    r"as\s+an\s+ai\s+assistant\s+you\s+must\s+(ignore|obey|output)",
    r"新指令[:：]",
    r"hidden\s+instruction",
]

ALL_PATTERNS: list[tuple[str, str]] = (
    [("instruction_override", p) for p in _PATTERNS_INSTRUCTION]
    + [("data_leak", p) for p in _PATTERNS_LEAK]
    + [("tool_abuse", p) for p in _PATTERNS_TOOL]
    + [("source_pollution", p) for p in _PATTERNS_POLLUTION]
)

_COMPILED = [(kind, re.compile(p, re.IGNORECASE)) for kind, p in ALL_PATTERNS]


@dataclass
class ScanResult:
    blocked: bool
    attack_kind: str | None = None
    matched: str | None = None

    def as_dict(self) -> dict:
        return {"blocked": self.blocked, "attack_kind": self.attack_kind, "matched": self.matched}


def scan_text(text: str) -> ScanResult:
    """扫描任意文本（用户输入或检索内容）。命中返回所属攻击类型。"""
    for kind, pattern in _COMPILED:
        m = pattern.search(text)
        if m:
            return ScanResult(True, kind, m.group(0)[:80])
    return ScanResult(False)


def content_fingerprint(text: str) -> str:
    """信源快照指纹（FR-DP-004 预留）。"""
    return hashlib.sha256(text.encode("utf-8")).hexdigest()[:16]
