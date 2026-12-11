import { getGPUStackPlugin } from './index';

// A backend parameter every deployment has to carry. `flag` is the spelling
// written into the form; `aliases` are other spellings of the same option,
// only recognized (a row using one is replaced, never written). `value`
// empty/null: a bare switch. `backends`: the backends it applies to
// (compared case-insensitively); empty: every backend.
export type FixedParameter = {
  flag: string;
  aliases?: string[];
  value?: string | null;
  backends?: string[];
};

// Actions a plugin may switch off for the signed-in user, so the console
// can grey out entry points the server would reject anyway. Without a
// plugin (or without the hook) nothing is restricted.
export type ConsoleRestrictions = {
  // Deploying from, or downloading model files from, Hugging Face or
  // ModelScope (including the catalog, which deploys from those hubs).
  // Every entry point leading there is greyed out (see `isRemoteSource`).
  remoteModelSources: boolean;
  // Adding model files and retrying their download.
  modelFileDownloads: boolean;
  // Overriding a backend's image or run command, or using the custom backend.
  customImages: boolean;
  // Adding, editing or deleting inference backends and their versions.
  backendChanges: boolean;
  // Offering any backend version an admin did not add, or leaving the
  // version to automatic selection: only admin-added versions stay
  // selectable, and one has to be picked.
  registeredBackendVersionsOnly: boolean;
  // When set (non-empty), only these model files may be deployed: the local
  // path field offers just these, and the model file list shows just these.
  allowedModelPaths?: string[];
  // When set (non-empty), only these backend/version pairs may be used. A
  // single pair pins both selects to it.
  allowedBackendVersions?: { backend: string; version: string }[];
  // When set (non-empty), backend parameters every deployment carries. For
  // the selected backend the form adds each as `flag[=value]`, drops rows
  // setting its flag or an alias (matched by exact name), and shows it
  // locked.
  fixedParameters?: FixedParameter[];
  // Tidy backend parameters into one `--flag=value` row per option as they
  // are typed and on submit (see `normalizeParameterRows`).
  normalizeParameters?: boolean;
  // Shown as the tooltip/message on what is greyed out.
  reason?: string;
};

export const NO_CONSOLE_RESTRICTIONS: ConsoleRestrictions = {
  remoteModelSources: false,
  modelFileDownloads: false,
  customImages: false,
  backendChanges: false,
  registeredBackendVersionsOnly: false
};

// The registry is wired at boot, so whether the hook exists does not change
// between renders and the conditional call is render-stable — same contract
// as `hooks.useTemplateOwnerGroups`.
export const useConsoleRestrictions = (): ConsoleRestrictions => {
  const usePluginRestrictions = getGPUStackPlugin()?.hooks
    ?.useConsoleRestrictions as (() => ConsoleRestrictions) | undefined;
  return usePluginRestrictions?.() ?? NO_CONSOLE_RESTRICTIONS;
};

// Deployment sources that pull weights from the internet: Hugging Face,
// ModelScope, and the catalog (its entries deploy from those hubs).
const REMOTE_SOURCES = new Set(['huggingface', 'model_scope', 'catalog']);

export const isRemoteSource = (source?: string | null) =>
  !!source && REMOTE_SOURCES.has(source);

// Marks the remote entries of a source list (see `isRemoteSource`) as
// disabled. No `title`: some selects render it as the option name.
export const disableRemoteSources = <
  T extends { value?: string; key?: string }
>(
  options: T[],
  restrictions: ConsoleRestrictions
): T[] => {
  if (!restrictions.remoteModelSources) {
    return options;
  }
  return options.map((item) =>
    isRemoteSource(item.value ?? item.key) ? { ...item, disabled: true } : item
  );
};

// A version an admin added: core names every added version of a built-in or
// community backend `*-custom`, and a backend an admin creates is itself
// named `*-custom` with free-form version names.
export const isAdminAddedVersion = (backend?: string, version?: string) =>
  !!version && (version.endsWith('-custom') || !!backend?.endsWith('-custom'));

// Paths compare without trailing slashes, so `/models/a/` matches `/models/a`.
// A bare `/` is kept as is.
export const normalizeModelPath = (path?: string | null) =>
  (path || '').trim().replace(/(.)\/+$/, '$1');

export const hasModelPathAllowList = (restrictions: ConsoleRestrictions) =>
  !!restrictions.allowedModelPaths?.length;

export const isModelPathAllowed = (
  restrictions: ConsoleRestrictions,
  path?: string | null
) => {
  if (!hasModelPathAllowList(restrictions)) {
    return true;
  }
  const target = normalizeModelPath(path);
  return (
    !!target &&
    restrictions.allowedModelPaths!.some(
      (item) => normalizeModelPath(item) === target
    )
  );
};

// A model file matches through its own path or any path it resolved to.
export const isModelFileAllowed = (
  restrictions: ConsoleRestrictions,
  file: { local_path?: string | null; resolved_paths?: string[] | null }
) =>
  !hasModelPathAllowList(restrictions) ||
  isModelPathAllowed(restrictions, file.local_path) ||
  (file.resolved_paths || []).some((path) =>
    isModelPathAllowed(restrictions, path)
  );

// The one path every deployment has to use, when only one is allowed.
export const singleAllowedModelPath = (restrictions: ConsoleRestrictions) =>
  restrictions.allowedModelPaths?.length === 1
    ? restrictions.allowedModelPaths[0]
    : null;

export const hasBackendVersionAllowList = (restrictions: ConsoleRestrictions) =>
  !!restrictions.allowedBackendVersions?.length;

export const isBackendAllowed = (
  restrictions: ConsoleRestrictions,
  backend?: string | null
) =>
  !hasBackendVersionAllowList(restrictions) ||
  restrictions.allowedBackendVersions!.some((item) => item.backend === backend);

// The versions allowed for a backend; `null` when versions are unrestricted.
export const allowedVersionsFor = (
  restrictions: ConsoleRestrictions,
  backend?: string | null
): string[] | null => {
  if (!hasBackendVersionAllowList(restrictions)) {
    return null;
  }
  return restrictions
    .allowedBackendVersions!.filter((item) => item.backend === backend)
    .map((item) => item.version);
};

// The one backend/version pair every deployment has to use, when only one is
// allowed.
export const singleAllowedBackendVersion = (
  restrictions: ConsoleRestrictions
) =>
  restrictions.allowedBackendVersions?.length === 1
    ? restrictions.allowedBackendVersions[0]
    : null;

export const hasFixedParameters = (restrictions: ConsoleRestrictions) =>
  !!restrictions.fixedParameters?.length;

// The option a parameter sets, by its exact name: `--a-b=1`, `--a-b 1` and
// `--a-b` all set `--a-b`; `-tp 2` sets `-tp`. Other spellings (`--a_b`, an
// abbreviation) are other names. Not an option (a bare value): null.
export const parameterFlag = (parameter?: string | null): string | null => {
  const text = (parameter || '').trim();
  if (!/^-{1,2}[^-\s=]/.test(text)) {
    return null;
  }
  return text.split(/[=\s]/)[0];
};

// The fixed parameters that apply to `backend`. A rule naming backends
// never applies to an unknown backend.
export const fixedParametersFor = (
  fixed: FixedParameter[] | null | undefined,
  backend?: string | null
): FixedParameter[] => {
  const target = (backend || '').trim().toLowerCase();
  return (fixed || []).filter(
    (rule) =>
      !!rule?.flag?.trim() &&
      (!rule.backends?.length ||
        (!!target &&
          rule.backends.some((item) => item.trim().toLowerCase() === target)))
  );
};

// The row a fixed parameter is written as: `flag=value`, or the bare flag.
export const fixedParameterText = (rule: FixedParameter): string => {
  const flag = rule.flag.trim();
  const value = rule.value == null ? '' : String(rule.value).trim();
  return value ? `${flag}=${value}` : flag;
};

const fixedFlags = (fixed: FixedParameter[]) =>
  new Set(
    fixed
      .flatMap((rule) => [rule.flag, ...(rule.aliases || [])])
      .map((name) => (name || '').trim())
      .filter(Boolean)
  );

// The parameters without any that set a fixed flag or one of its aliases.
// A bare `--flag` row followed by a value row (`--flag`, `8192`) drops both.
export const withoutFixedParameters = (
  parameters: string[] | null | undefined,
  fixed: FixedParameter[] | null | undefined
): string[] => {
  const list = parameters || [];
  const flags = fixedFlags(fixed || []);
  if (!flags.size) {
    return list;
  }
  const result: string[] = [];
  for (let index = 0; index < list.length; index += 1) {
    const item = list[index];
    const flag = parameterFlag(item);
    if (!flag || !flags.has(flag)) {
      result.push(item);
      continue;
    }
    const bare = !/[=\s]/.test(item.trim());
    const next = list[index + 1];
    if (bare && next != null && parameterFlag(next) === null) {
      index += 1;
    }
  }
  return result;
};

// The fixed parameters (pass only those for the deployment's backend, see
// `fixedParametersFor`) first, as `flag[=value]`, then the others with every
// row that set one of their flags or aliases taken out.
export const applyFixedParameters = (
  parameters: string[] | null | undefined,
  fixed: FixedParameter[] | null | undefined
): string[] => {
  const rules = (fixed || []).filter((rule) => !!rule?.flag?.trim());
  if (!rules.length) {
    return parameters || [];
  }
  return [
    ...rules.map(fixedParameterText),
    ...withoutFixedParameters(parameters, rules)
  ];
};

export const isFixedParameter = (
  restrictions: ConsoleRestrictions,
  parameter: string | null | undefined,
  backend?: string | null
) => {
  const flag = parameterFlag(parameter);
  return (
    !!flag &&
    fixedFlags(fixedParametersFor(restrictions.fixedParameters, backend)).has(
      flag
    )
  );
};

// An option starts with `--` or with `-` and a letter; `-1` is a value.
const OPTION_START = /^-(?:-|[A-Za-z])/;

// One row cut before every option it holds. A cut needs whitespace before
// the option and lies outside quotes and `{}` / `[]`, so a JSON or quoted
// value stays whole.
const splitOptions = (row: string): string[] => {
  const parts: string[] = [];
  let quote: string | null = null;
  let depth = 0;
  let start = 0;
  for (let index = 0; index < row.length; index += 1) {
    const char = row[index];
    if (quote) {
      if (char === '\\') {
        index += 1;
      } else if (char === quote) {
        quote = null;
      }
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
    } else if (char === '{' || char === '[') {
      depth += 1;
    } else if ((char === '}' || char === ']') && depth > 0) {
      depth -= 1;
    } else if (depth === 0 && /\s/.test(char)) {
      let next = index;
      while (next < row.length && /\s/.test(row[next])) {
        next += 1;
      }
      if (next < row.length && OPTION_START.test(row.slice(next, next + 2))) {
        parts.push(row.slice(start, index));
        start = next;
      }
      index = next - 1;
    }
  }
  parts.push(row.slice(start));
  return parts.map((part) => part.trim()).filter(Boolean);
};

// `--flag   value`, `--flag = value`, `--flag= value` -> `--flag=value`;
// the value is the rest of the option, inner whitespace kept.
const normalizeOption = (option: string): string => {
  const match = option.match(/^(-{1,2}[^\s=]+)\s*(=)?\s*([\s\S]*)$/);
  if (!match) {
    return option;
  }
  const [, flag, equals, value] = match;
  if (value) {
    return `${flag}=${value}`;
  }
  return equals ? `${flag}=` : flag;
};

/**
 * Backend parameter rows in a canonical shape: trimmed, empty rows dropped,
 * one row per option, `--flag=value`. A row not starting with an option (a
 * lone value) is kept as it is. Pure and idempotent.
 */
export const normalizeParameterRows = (rows?: string[] | null): string[] =>
  (rows || []).flatMap((raw) => {
    const row = String(raw ?? '').trim();
    if (!row) {
      return [];
    }
    if (!OPTION_START.test(row)) {
      return [row];
    }
    return splitOptions(row).map(normalizeOption);
  });
