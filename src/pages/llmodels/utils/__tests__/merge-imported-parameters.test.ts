import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  mergeImportedEnv,
  mergeImportedParameters,
  parameterKey
} from '../merge-imported-parameters';

test('a flag is its first word cut at "="', () => {
  assert.equal(parameterKey('--max-model-len=8192'), '--max-model-len');
  assert.equal(parameterKey('  --lora-modules a=/x b=/y'), '--lora-modules');
  assert.equal(parameterKey('--enforce-eager'), '--enforce-eager');
  assert.equal(parameterKey('/models/qwen'), '');
});

test('imported flags replace listed ones in place and new ones append', () => {
  assert.deepEqual(
    mergeImportedParameters(
      ['--dtype=auto', '', '--max-model-len=4096', '--enforce-eager'],
      ['--max-model-len=8192', '--tensor-parallel-size=4']
    ),
    [
      '--dtype=auto',
      '--max-model-len=8192',
      '--enforce-eager',
      '--tensor-parallel-size=4'
    ]
  );
});

test('a repeated imported flag keeps one row with the last value', () => {
  assert.deepEqual(
    mergeImportedParameters(undefined, ['--a=1', '--a=2', 'value-only']),
    ['--a=2', 'value-only']
  );
});

test('imported variables win and blank keys are dropped', () => {
  assert.deepEqual(
    mergeImportedEnv({ A: '1', B: '2', '': '' }, { B: '3', C: '4' }),
    { A: '1', B: '3', C: '4' }
  );
});
