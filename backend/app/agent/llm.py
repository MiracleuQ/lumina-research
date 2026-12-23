"""LLM Provider 抽象（FR-AR-011 / CR-0005 / CR-0009）。

- MockProvider：默认。基于任务种子的确定性「伪 LLM」，保证 NFR-006 可复现，零配置可演示。
- OpenAIProvider：任意 OpenAI 兼容 /chat/completions 端点（DeepSeek/Ollama/vLLM…）。
  仅用标准库 urllib，不新增依赖（NFR-003 / ARCHITECTURE §7.1 依赖承诺不变）。
  兼容思考型模型（reasoning_content）：内容为空视为被 max_tokens 截断，自动加大重试。
"""
from __future__ import annotations

import hashlib
import json
import os
import random
import urllib.error
import urllib.request


class LLMProvider:
    name = "base"
    model = ""

    @property
    def label(self) -> str:
        return f"{self.name}:{self.model}" if self.model else self.name

    def chat(self, system: str, user: str, *, seed: int = 0,
             max_tokens: int = 4096, temperature: float = 0.2) -> str:
        raise NotImplementedError


class MockProvider(LLMProvider):
    """确定性 Mock：调用方传入 seed，输出可复现。"""

    name = "mock"
    model = "deterministic-v1"

    def chat(self, system: str, user: str, *, seed: int = 0,
             max_tokens: int = 4096, temperature: float = 0.2) -> str:
        return f"[mock:{hashlib.md5((system + user).encode()).hexdigest()[:8]}]"


class OpenAIProvider(LLMProvider):
    """OpenAI 兼容端点。环境变量（密钥不入库，NFR-005）：

    - LUMINA_OPENAI_API_KEY   （缺省回退 ANTHROPIC_API_KEY）
    - LUMINA_OPENAI_BASE_URL  （缺省 https://api.deepseek.com/v1）
    - LUMINA_OPENAI_MODEL     （缺省回退 ANTHROPIC_MODEL）
    """

    name = "openai"

    def __init__(self) -> None:
        self.base_url = os.environ.get("LUMINA_OPENAI_BASE_URL") or "https://api.deepseek.com/v1"
        self.base_url = self.base_url.rstrip("/")
        self.api_key = os.environ.get("LUMINA_OPENAI_API_KEY") or os.environ.get("ANTHROPIC_API_KEY") or ""
        self.model = os.environ.get("LUMINA_OPENAI_MODEL") or os.environ.get("ANTHROPIC_MODEL") or "deepseek-chat"
        if not self.api_key:
            raise RuntimeError("no API key: set LUMINA_OPENAI_API_KEY (or ANTHROPIC_API_KEY)")

    def chat(self, system: str, user: str, *, seed: int = 0,
             max_tokens: int = 4096, temperature: float = 0.2) -> str:
        return self._chat_once(system, user, max_tokens=max_tokens, temperature=temperature,
                               _retry=1)

    def _chat_once(self, system: str, user: str, *, max_tokens: int,
                   temperature: float, _retry: int) -> str:
        payload = {
            "model": self.model,
            "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}],
            "max_tokens": max_tokens,
            "temperature": temperature,
        }
        req = urllib.request.Request(
            f"{self.base_url}/chat/completions",
            data=json.dumps(payload).encode("utf-8"),
            headers={"Content-Type": "application/json", "Authorization": f"Bearer {self.api_key}"},
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=180) as resp:
                body = json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as exc:
            detail = exc.read().decode("utf-8", "replace")[:300]
            raise RuntimeError(f"LLM HTTP {exc.code}: {detail}") from exc
        except Exception as exc:  # 网络错误
            raise RuntimeError(f"LLM request failed: {exc}") from exc

        msg = body["choices"][0].get("message") or {}
        content = (msg.get("content") or "").strip()
        if not content:
            # 思考型模型：thinking 占满 max_tokens 导致正文为空 → 加大重试一次
            if _retry > 0 and max_tokens < 16000:
                return self._chat_once(system, user, max_tokens=min(max_tokens * 3, 16000),
                                       temperature=temperature, _retry=_retry - 1)
            raise RuntimeError("LLM returned empty content (thinking consumed max_tokens)")
        return content


def get_provider() -> LLMProvider:
    if os.environ.get("LUMINA_LLM_PROVIDER", "mock") == "openai":
        try:
            return OpenAIProvider()
        except Exception as exc:  # 无 Key 时优雅降级为 Mock，并明确告知
            print(f"[lumina] openai provider unavailable ({exc}); falling back to mock")
            return MockProvider()
    return MockProvider()


def parse_json_array(text: str) -> list:
    """从 LLM 输出中稳健提取 JSON 数组（容忍代码围栏与前后缀文字）。"""
    s = text.strip()
    if s.startswith("```"):
        s = s.split("```")[1] if s.count("```") >= 2 else s
        if s.startswith("json"):
            s = s[4:]
    start, end = s.find("["), s.rfind("]")
    if start == -1 or end == -1 or end <= start:
        raise ValueError("no JSON array found in LLM output")
    return json.loads(s[start:end + 1])


def task_seed(question: str, depth: str) -> int:
    """任务级确定性随机种子（NFR-006 可复现，仅 Mock 模式承诺）。"""
    return int(hashlib.sha1(f"{question}|{depth}".encode()).hexdigest()[:8], 16)


def rng_for(question: str, depth: str) -> random.Random:
    return random.Random(task_seed(question, depth))


def make_rng(seed: int) -> random.Random:
    return random.Random(seed)


__all__ = ["LLMProvider", "MockProvider", "OpenAIProvider", "get_provider",
           "task_seed", "rng_for", "make_rng", "parse_json_array"]
