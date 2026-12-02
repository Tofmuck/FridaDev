from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Mapping


SUPPORTED_REASONING_EFFORTS: tuple[str, ...] = ('none', 'low', 'medium', 'high')
SOL_CHAT_MODEL = 'openai/gpt-6.2-sol'
SOL_CHAT_EFFORTS = ('high', 'xhigh')
SOL_CHAT_MAX_OUTPUT = 8192
DEFAULT_REASONING_EFFORT = 'high'
REASONING_POLICY_KIND = 'gpt51_openrouter_reasoning_effort_v1'

_SUPPORTED_MODEL_IDS: tuple[str, ...] = (
    'gpt-5.1',
    'gpt-5.1-2025-11-13',
    'openai/gpt-5.1',
    'openai/gpt-5.1-2025-11-13',
)


@dataclass(frozen=True)
class MainLlmReasoningResolution:
    requested_effort: str
    effective_effort: str
    supported: bool
    sent: bool
    policy_kind: str = REASONING_POLICY_KIND
    hidden: bool = True
    reason_code: str = 'reasoning_effort_sent'


def allowed_efforts(model: str | None) -> tuple[str, ...]:
    return SOL_CHAT_EFFORTS if model == SOL_CHAT_MODEL else SUPPORTED_REASONING_EFFORTS


def policy_kind(model: str) -> str:
    return 'gpt62_sol_openrouter_reasoning_effort_v1' if model == SOL_CHAT_MODEL else REASONING_POLICY_KIND


def generation_options(model: str, temperature: float, top_p: float, max_tokens: int) -> dict[str, Any]:
    if model == SOL_CHAT_MODEL:
        return {"max_tokens": min(max_tokens, SOL_CHAT_MAX_OUTPUT)}
    return {"temperature": temperature, "top_p": top_p, "max_tokens": max_tokens,
            "stop": ["<|endoftext|>", "<|return|>", "<|call|>"]}


def auxiliary_model(configured_model: str) -> str:
    # The Sol rollout covers chat only. Keep the existing Agenda and Workshop model.
    return 'openai/gpt-5.1' if configured_model == SOL_CHAT_MODEL else configured_model


def normalize_reasoning_effort(value: Any, *, model: str | None = None, default: str = DEFAULT_REASONING_EFFORT) -> str:
    effort = str(value or '').strip().lower()
    if effort in allowed_efforts(model):
        return effort
    return default


def is_gpt51_model(model: Any) -> bool:
    return str(model or '').strip().lower() in _SUPPORTED_MODEL_IDS


def model_supports_reasoning_effort(model: Any) -> bool:
    return model == SOL_CHAT_MODEL or is_gpt51_model(model)


def runtime_payload_reasoning_effort(payload: Mapping[str, Any] | None, *, model: str | None = None) -> str:
    data = payload if isinstance(payload, Mapping) else {}
    field_payload = data.get('reasoning_effort')
    if isinstance(field_payload, Mapping):
        return normalize_reasoning_effort(field_payload.get('value'), model=model)
    return DEFAULT_REASONING_EFFORT


def resolve_main_llm_reasoning(
    *,
    model: Any,
    runtime_payload: Mapping[str, Any] | None,
) -> MainLlmReasoningResolution:
    requested = runtime_payload_reasoning_effort(runtime_payload, model=model)
    supported = model_supports_reasoning_effort(model)
    if not supported:
        return MainLlmReasoningResolution(
            requested_effort=requested,
            effective_effort='not_sent',
            supported=False,
            sent=False,
            reason_code='model_not_reasoning_effort_compatible',
        )
    return MainLlmReasoningResolution(
        requested_effort=requested,
        effective_effort=requested,
        policy_kind=policy_kind(model),
        supported=True,
        sent=True,
    )


def reasoning_request_payload(resolution: MainLlmReasoningResolution) -> dict[str, Any] | None:
    if not resolution.sent or resolution.effective_effort not in (*SUPPORTED_REASONING_EFFORTS, 'xhigh'):
        return None
    return {
        'effort': resolution.effective_effort,
        'exclude': True,
    }


def reasoning_observability_fields(resolution: MainLlmReasoningResolution) -> dict[str, Any]:
    return {
        'main_llm_reasoning_effort_requested': resolution.requested_effort,
        'main_llm_reasoning_effort_effective': resolution.effective_effort,
        'main_llm_reasoning_policy_kind': resolution.policy_kind,
        'main_llm_reasoning_hidden': resolution.hidden,
        'main_llm_reasoning_reason_code': resolution.reason_code,
    }
