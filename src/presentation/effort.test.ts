import { expect, it } from 'vitest';
import { effortLabel, getEffortOptions } from './effort.js';

const models = [
  { id: 'first', isDefault: true, efforts: ['medium', 'high'], defaultEffort: 'medium' },
  { id: 'second', isDefault: false, efforts: ['high', 'xhigh'], defaultEffort: 'xhigh' },
  { id: 'third', isDefault: false, efforts: ['high'] },
];

it('labels the inherited level for the selected model and keeps explicit choices distinct', () => {
  expect(getEffortOptions(models, '').defaultLabel).toBe('Medium (default)');
  expect(getEffortOptions(models, 'second')).toEqual({
    levels: ['high', 'xhigh'],
    defaultLabel: 'Extra high (default)',
  });
  expect(effortLabel('xhigh')).toBe('Extra high');
});

it('does not infer a default from supported levels or another model', () => {
  expect(getEffortOptions(models, 'third').defaultLabel).toBe('Default');
  expect(getEffortOptions(models, 'unknown')).toEqual({ levels: [], defaultLabel: 'Default' });
});
