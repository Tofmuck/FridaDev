'use strict';

const MAIN_REASONING_LEVELS = Object.freeze([
  Object.freeze({ value: 'none', label: 'aucun' }),
  Object.freeze({ value: 'low', label: 'faible' }),
  Object.freeze({ value: 'medium', label: 'moyen' }),
  Object.freeze({ value: 'high', label: 'élevé' }),
]);

const SOL_REASONING_LEVELS = Object.freeze([
  MAIN_REASONING_LEVELS[3],
  Object.freeze({ value: 'xhigh', label: 'très élevé' }),
]);

function reasoningLevels(model) {
  return model === 'openai/gpt-6.2-sol' ? SOL_REASONING_LEVELS : MAIN_REASONING_LEVELS;
}

function renderReasoningOptions(select, model) {
  const levels = reasoningLevels(model);
  if (select.options.length === levels.length &&
      levels.every((level, index) => select.options[index].value === level.value)) return;
  const options = levels.map((level) => {
    const option = select.ownerDocument.createElement('option');
    option.value = level.value;
    option.textContent = level.label;
    return option;
  });
  select.replaceChildren(...options);
}

const DEFAULT_MAIN_REASONING_LEVEL = 'high';
const MAIN_REASONING_ENDPOINT = '/api/admin/settings/main-model';

function normalizeReasoningLevel(value, model) {
  const normalized = String(value || '').trim().toLowerCase();
  return reasoningLevels(model).some((level) => level.value === normalized)
    ? normalized
    : DEFAULT_MAIN_REASONING_LEVEL;
}

function reasoningLabel(value, model) {
  const normalized = normalizeReasoningLevel(value, model);
  const level = reasoningLevels(model).find((candidate) => candidate.value === normalized);
  return level ? level.label : DEFAULT_MAIN_REASONING_LEVEL;
}

function readReasoningLevelFromSettings(payload) {
  return normalizeReasoningLevel(payload?.payload?.reasoning_effort?.value, payload?.payload?.model?.value);
}

function buildReasoningPatchPayload(value, model) {
  return {
    reasoning_effort: {
      value: normalizeReasoningLevel(value, model),
    },
  };
}

function createMainReasoningControl({
  selectEl,
  statusEl,
  fetchFn,
  consoleObj,
} = {}) {
  const httpFetch = fetchFn || (typeof fetch !== 'undefined' ? fetch : null);
  const logger = consoleObj || (typeof console !== 'undefined' ? console : { warn() {} });
  const state = {
    loaded: false,
    model: '',
    saving: false,
    value: DEFAULT_MAIN_REASONING_LEVEL,
  };

  const setStatus = (message) => {
    if (statusEl) statusEl.textContent = message || '';
  };

  const setDisabled = (disabled) => {
    if (selectEl) selectEl.disabled = Boolean(disabled);
  };

  const render = () => {
    if (!selectEl) return;
    renderReasoningOptions(selectEl, state.model);
    selectEl.value = state.value;
    selectEl.title = `Raisonnement global: ${reasoningLabel(state.value, state.model)}`;
    if (state.saving) setStatus('enregistrement');
  };

  const applySettings = (data) => {
    state.model = data?.payload?.model?.value || '';
    state.value = readReasoningLevelFromSettings(data);
    state.loaded = true;
  };

  const load = async () => {
    if (!selectEl || !httpFetch) return;
    setDisabled(true);
    try {
      const response = await httpFetch(MAIN_REASONING_ENDPOINT, { method: 'GET' });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      applySettings(data);
      render();
    } catch (error) {
      logger.warn?.('main_reasoning_control_load_failed', error);
      setStatus('indisponible');
    } finally {
      setDisabled(!state.loaded);
    }
  };

  const save = async (nextValue) => {
    if (!selectEl || !httpFetch) return;
    const normalized = normalizeReasoningLevel(nextValue, state.model);
    const previous = state.value;
    state.value = normalized;
    state.saving = true;
    render();
    setDisabled(true);
    try {
      const response = await httpFetch(MAIN_REASONING_ENDPOINT, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          updated_by: 'chat_reasoning_control',
          payload: buildReasoningPatchPayload(normalized, state.model),
        }),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      applySettings(data);
      setStatus('global');
    } catch (error) {
      logger.warn?.('main_reasoning_control_save_failed', error);
      state.value = previous;
      setStatus('erreur');
    } finally {
      state.saving = false;
      render();
      setDisabled(false);
    }
  };

  const bind = () => {
    if (!selectEl) return;
    render();
    selectEl.addEventListener('change', () => {
      void save(selectEl.value);
    });
  };

  bind();
  void load();

  return Object.freeze({
    state,
    load,
    save,
  });
}

const FridaMainReasoningControl = Object.freeze({
  MAIN_REASONING_LEVELS,
  DEFAULT_MAIN_REASONING_LEVEL,
  MAIN_REASONING_ENDPOINT,
  normalizeReasoningLevel,
  reasoningLabel,
  renderReasoningOptions,
  readReasoningLevelFromSettings,
  buildReasoningPatchPayload,
  createMainReasoningControl,
});

if (typeof module !== 'undefined' && module.exports) {
  module.exports = FridaMainReasoningControl;
}

if (typeof window !== 'undefined') {
  window.FridaMainReasoningControl = FridaMainReasoningControl;
}
