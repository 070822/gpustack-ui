import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  allowedVersionsFor,
  applyFixedParameters,
  ConsoleRestrictions,
  isBackendAllowed,
  isFixedParameter,
  isModelFileAllowed,
  isModelPathAllowed,
  NO_CONSOLE_RESTRICTIONS,
  normalizeModelPath,
  normalizeParameterRows,
  parameterFlag,
  singleAllowedBackendVersion,
  singleAllowedModelPath,
  withoutFixedParameters
} from '../console-restrictions';

const withLists = (
  lists: Pick<
    ConsoleRestrictions,
    'allowedModelPaths' | 'allowedBackendVersions'
  >
): ConsoleRestrictions => ({ ...NO_CONSOLE_RESTRICTIONS, ...lists });

test('trailing slashes are dropped, a bare root is kept', () => {
  assert.equal(normalizeModelPath('/models/a/'), '/models/a');
  assert.equal(normalizeModelPath('/models/a//'), '/models/a');
  assert.equal(normalizeModelPath(' /models/a '), '/models/a');
  assert.equal(normalizeModelPath('/'), '/');
  assert.equal(normalizeModelPath(undefined), '');
});

test('without an allow-list every path and backend is allowed', () => {
  assert.equal(isModelPathAllowed(NO_CONSOLE_RESTRICTIONS, '/any'), true);
  assert.equal(isBackendAllowed(NO_CONSOLE_RESTRICTIONS, 'vllm'), true);
  assert.equal(allowedVersionsFor(NO_CONSOLE_RESTRICTIONS, 'vllm'), null);
  assert.equal(singleAllowedModelPath(NO_CONSOLE_RESTRICTIONS), null);
  assert.equal(singleAllowedBackendVersion(NO_CONSOLE_RESTRICTIONS), null);
});

test('an empty allow-list restricts nothing', () => {
  const restrictions = withLists({
    allowedModelPaths: [],
    allowedBackendVersions: []
  });
  assert.equal(isModelPathAllowed(restrictions, '/any'), true);
  assert.equal(isBackendAllowed(restrictions, 'vllm'), true);
});

test('model paths match after normalization', () => {
  const restrictions = withLists({ allowedModelPaths: ['/models/a/'] });
  assert.equal(isModelPathAllowed(restrictions, '/models/a'), true);
  assert.equal(isModelPathAllowed(restrictions, '/models/b'), false);
  assert.equal(isModelPathAllowed(restrictions, ''), false);
  assert.equal(singleAllowedModelPath(restrictions), '/models/a/');
});

test('a model file matches through its local path or a resolved path', () => {
  const restrictions = withLists({ allowedModelPaths: ['/models/a'] });
  assert.equal(
    isModelFileAllowed(restrictions, { local_path: '/models/a/' }),
    true
  );
  assert.equal(
    isModelFileAllowed(restrictions, {
      local_path: '/other',
      resolved_paths: ['/x', '/models/a']
    }),
    true
  );
  assert.equal(
    isModelFileAllowed(restrictions, {
      local_path: '/other',
      resolved_paths: ['/x']
    }),
    false
  );
});

test('backend versions are limited per backend', () => {
  const restrictions = withLists({
    allowedBackendVersions: [
      { backend: 'vllm', version: 'v1' },
      { backend: 'vllm', version: 'v2' },
      { backend: 'SGLang', version: 's1' }
    ]
  });
  assert.equal(isBackendAllowed(restrictions, 'vllm'), true);
  assert.equal(isBackendAllowed(restrictions, 'custom'), false);
  assert.deepEqual(allowedVersionsFor(restrictions, 'vllm'), ['v1', 'v2']);
  assert.deepEqual(allowedVersionsFor(restrictions, 'custom'), []);
  assert.equal(singleAllowedBackendVersion(restrictions), null);
});

test('a single pair is reported as the pinned one', () => {
  const pair = { backend: 'vllm', version: 'v1' };
  assert.deepEqual(
    singleAllowedBackendVersion(withLists({ allowedBackendVersions: [pair] })),
    pair
  );
});

test('a flag is its exact name, whatever the value form', () => {
  assert.equal(parameterFlag('--max-model-len=8192'), '--max-model-len');
  assert.equal(parameterFlag('--max-model-len 8192'), '--max-model-len');
  assert.equal(parameterFlag('--max_model_len=8192'), '--max_model_len');
  assert.equal(parameterFlag('-tp 2'), '-tp');
  assert.equal(parameterFlag(' --enforce-eager '), '--enforce-eager');
  assert.equal(parameterFlag('8192'), null);
  assert.equal(parameterFlag(''), null);
});

test('fixed parameters replace the same flag in any value form', () => {
  const fixed = ['--max-model-len=8192'];
  assert.deepEqual(
    applyFixedParameters(
      ['--max-model-len=4096', '--tensor-parallel-size=2'],
      fixed
    ),
    ['--max-model-len=8192', '--tensor-parallel-size=2']
  );
  // Another spelling is another option: it is kept.
  assert.deepEqual(applyFixedParameters(['--max_model_len=4096'], fixed), [
    '--max-model-len=8192',
    '--max_model_len=4096'
  ]);
  assert.deepEqual(applyFixedParameters(['-tp', '4', '--x'], ['-tp 2']), [
    '-tp 2',
    '--x'
  ]);
  assert.deepEqual(
    applyFixedParameters(['--max-model-len', '4096', '--enforce-eager'], fixed),
    ['--max-model-len=8192', '--enforce-eager']
  );
  assert.deepEqual(applyFixedParameters(['--max-model-len 4096'], fixed), [
    '--max-model-len=8192'
  ]);
  assert.deepEqual(applyFixedParameters(undefined, fixed), fixed);
  assert.deepEqual(applyFixedParameters(['--a=1'], []), ['--a=1']);
  assert.deepEqual(applyFixedParameters(['--a=1'], undefined), ['--a=1']);
});

test('a bare flag keeps its next row when that row is another flag', () => {
  assert.deepEqual(
    withoutFixedParameters(
      ['--enforce-eager', '--max-model-len=1'],
      ['--enforce-eager']
    ),
    ['--max-model-len=1']
  );
});

test('only fixed flags are locked', () => {
  const restrictions: ConsoleRestrictions = {
    ...NO_CONSOLE_RESTRICTIONS,
    fixedParameters: ['--max-model-len=8192']
  };
  assert.equal(isFixedParameter(restrictions, '--max-model-len 1'), true);
  assert.equal(isFixedParameter(restrictions, '--max_model_len=1'), false);
  assert.equal(isFixedParameter(restrictions, '--max-num-seqs=1'), false);
  assert.equal(
    isFixedParameter(NO_CONSOLE_RESTRICTIONS, '--max-model-len'),
    false
  );
});

test('parameter rows are tidied into one --flag=value per option', () => {
  const cases: [string[], string[]][] = [
    [['--max-model-len   8192'], ['--max-model-len=8192']],
    [['--max-model-len = 8192'], ['--max-model-len=8192']],
    [['--max-model-len= 8192'], ['--max-model-len=8192']],
    [['--max-model-len\t8192'], ['--max-model-len=8192']],
    [['  --enforce-eager  '], ['--enforce-eager']],
    [['--a 1 --b=2 --c'], ['--a=1', '--b=2', '--c']],
    [['--a\t1\t--b 2'], ['--a=1', '--b=2']],
    [['-tp 2 -pp 1'], ['-tp=2', '-pp=1']],
    [['--x=-1'], ['--x=-1']],
    [['--x -1'], ['--x=-1']],
    [['--x -1 --y -2.5'], ['--x=-1', '--y=-2.5']],
    [
      ['--speculative-config {"method": "ngram", "n": 3}'],
      ['--speculative-config={"method": "ngram", "n": 3}']
    ],
    [
      ['--speculative-config {"a": "--not-a-flag"} --b 1'],
      ['--speculative-config={"a": "--not-a-flag"}', '--b=1']
    ],
    [['--list [1, 2, --3]'], ['--list=[1, 2, --3]']],
    [
      ['--chat-template "a  b --c"  --d'],
      ['--chat-template="a  b --c"', '--d']
    ],
    [["--name 'x --y'"], ["--name='x --y'"]],
    [['--served-model-name a  b'], ['--served-model-name=a  b']],
    [['--api-key='], ['--api-key=']],
    [['8192'], ['8192']],
    [['  8192  '], ['8192']],
    [['-1'], ['-1']],
    [['', '   ', '--a'], ['--a']],
    [
      ['--a', '1'],
      ['--a', '1']
    ]
  ];
  cases.forEach(([input, expected]) =>
    assert.deepEqual(normalizeParameterRows(input), expected, input.join('|'))
  );
  assert.deepEqual(normalizeParameterRows(undefined), []);
});

test('tidying is idempotent', () => {
  const once = normalizeParameterRows([
    '--a 1 --b = {"k": [1, 2]}  --c "x y"',
    '-tp\t2'
  ]);
  assert.deepEqual(normalizeParameterRows(once), once);
});
