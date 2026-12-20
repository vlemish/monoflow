import type { ModelOption } from '../domain/session.js';

export function effortLabel(value: string) {
  if (value === 'xhigh') return 'Extra high';

  return value.charAt(0).toUpperCase() + value.slice(1);
}

export function getEffortOptions(models: ModelOption[], modelId: string) {
  const model =
    models.find((option) => (modelId ? option.id === modelId : option.isDefault)) ??
    models.find((option) => option.resolvedModel === modelId);
  const defaultEffort = model?.defaultEffort;

  return {
    levels: model?.efforts ?? [],
    defaultLabel: defaultEffort ? `${effortLabel(defaultEffort)} (default)` : 'Default',
  };
}
