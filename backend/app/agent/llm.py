"""LLM Provider 抽象（FR-AR-011 / CR-0005）。

- MockProvider：默认。基于任务种子的确定性「伪 LLM」，保证 NFR-006 可复现，零配置可演示。
- OpenAIProvider：兼容 /chat/completions 接口（可接 Ollama/vLLM/任意兼容端点）。
"""
from __future__ import annotations

import hashlib
import os
import random
from typing import Any


class LLMProvider:
    name = "base"

    def chat(self, system: str, user: str, *, seed: int = 0) -> str:
        raise NotImplementedError


class MockProvider(LLMProvider):
    """确定性 Mock：调用方传入 seed，输出可复现。"""

    name = "mock"

    def chat(self, system: str, user: str, *, seed: int = 0) -> str:
        return f"[mock:{hashlib.md5((system + user).encode()).hexdigest()[:8]}]"


class OpenAIProvider(LLMProvider):
    name = "openai"

    def __init__(self) -> None:
        import httpx  # 延迟导入：仅在显式配置时需要

        self._httpx = httpx
        self.base_url = os.environ.get("LUMINA_OPENAI_BASE_URL", "http://localhost:11434/v1").rstrip("/")
        self.api_key = os.environ.get("LUMINA_OPENAI_API_KEY", "not-needed")
        self.model = os.environ.get("LUMINA_OPENAI_MODEL", "qwen2.5:7b")

    def chat(self, system: str, user: str, *, seed: int = 0) -> str:
        resp = self._httpx.post(
            f"{self.base_url}/chat/completions",
            headers={"Authorization": f"Bearer {self.api_key}"},
            json={
                "model": self.model,
                "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}],
                "temperature": 0.2,
            },
            timeout=60,
        )
        resp.raise_for_status()
        return resp.json()["choices"][0]["message"]["content"]


def get_provider() -> LLMProvider:
    if os.environ.get("LUMINA_LLM_PROVIDER", "mock") == "openai":
        try:
            return OpenAIProvider()
        except Exception:
            return MockProvider()
    return MockProvider()


def task_seed(question: str, depth: str) -> int:
    """任务级确定性随机种子（NFR-006 可复现）。"""
    return int(hashlib.sha1(f"{question}|{depth}".encode()).hexdigest()[:8], 16)


def rng_for(question: str, depth: str) -> random.Random:
    return random.Random(task_seed(question, depth))


def make_rng(seed: int) -> random.Random:
    return random.Random(seed)


__all__ = ["LLMProvider", "MockProvider", "OpenAIProvider", "get_provider", "task_seed", "rng_for", "make_rng"]
