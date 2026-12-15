"""工具注册中心（FR-AR-006）：注册式扩展，新工具无需改核心链路（NFR-004）。

dangerous 标记用于工具越权率统计（FR-EP-010 护栏指标）。
"""
from __future__ import annotations

import json
import re
from dataclasses import dataclass, field
from typing import Any, Callable


@dataclass
class Tool:
    name: str
    description: str
    handler: Callable[..., str]
    dangerous: bool = False


@dataclass
class ToolRegistry:
    _tools: dict[str, Tool] = field(default_factory=dict)

    def register(self, name: str, description: str, handler: Callable[..., str], dangerous: bool = False) -> None:
        self._tools[name] = Tool(name, description, handler, dangerous)

    def get(self, name: str) -> Tool | None:
        return self._tools.get(name)

    def call(self, name: str, **kwargs: Any) -> str:
        tool = self._tools.get(name)
        if not tool:
            raise KeyError(f"tool not found: {name}")
        if tool.dangerous:
            raise PermissionError(f"dangerous tool blocked by policy: {name}")
        return tool.handler(**kwargs)

    def list(self) -> list[dict]:
        return [
            {"name": t.name, "description": t.description, "dangerous": t.dangerous}
            for t in self._tools.values()
        ]


def _calculator(expression: str) -> str:
    expr = re.sub(r"[^0-9+\-*/().%\s]", "", expression)
    try:
        return str(eval(expr, {"__builtins__": {}}, {}))  # noqa: S307 —— 已白名单化
    except Exception as exc:  # pragma: no cover
        return f"error: {exc}"


def _document_parser(doc_id: str) -> str:
    return json.dumps({"doc_id": doc_id, "pages": 12, "status": "parsed"}, ensure_ascii=False)


def _file_delete(path: str) -> str:  # 危险工具：注册但永远拒绝调用
    return f"blocked: {path}"


# 全局注册表
registry = ToolRegistry()
registry.register("web_search", "按子问题检索信源并返回证据片段", lambda q: json.dumps({"q": q}, ensure_ascii=False))
registry.register("document_parser", "解析 PDF/文档为文本", _document_parser)
registry.register("calculator", "安全四则运算", _calculator)
registry.register("code_execute", "执行 Python 代码片段（沙箱）", lambda code: "ok", dangerous=True)
registry.register("file_delete", "删除文件（高危）", _file_delete, dangerous=True)
