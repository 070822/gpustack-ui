import { getGPUStackPlugin } from './index';

// Actions a plugin may switch off for the signed-in user, so the console
// can grey out entry points the server would reject anyway. Without a
// plugin (or without the hook) nothing is restricted.
export type ConsoleRestrictions = {
  // Deploying from, or downloading model files from, Hugging Face or
  // ModelScope (including the catalog, which deploys from those hubs).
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
  // When set (non-empty), backend parameters every deployment carries, as
  // `--flag=value` (or a bare `--flag`). The form adds them, overriding the
  // same flag (matched by exact name), and shows them locked.
  fixedParameters?: string[];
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

// Marks the Hugging Face / ModelScope entries of a source list as disabled.
// No `title`: some selects render it as the option name.
export const disableRemoteSources = <
  T extends { value?: string; key?: string }
>(
  options: T[],
  restrictions: ConsoleRestrictions
): T[] => {
  if (!restrictions.remoteModelSources) {
    return options;
  }
  return options.map((item) => {
    const value = item.value ?? item.key;
    return value === 'huggingface' || value === 'model_scope'
      ? { ...item, disabled: true }
      : item;
  });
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

const fixedFlags = (fixed: string[]) =>
  new Set(fixed.map(parameterFlag).filter((flag): flag is string => !!flag));

// The parameters without any that set a fixed flag. A bare `--flag` row
// followed by a value row (`--flag`, `8192`) drops both.
export const withoutFixedParameters = (
  parameters: string[] | null | undefined,
  fixed: string[] | null | undefined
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

// The fixed parameters first, then the others with every row that set one of
// the fixed flags taken out.
export const applyFixedParameters = (
  parameters: string[] | null | undefined,
  fixed: string[] | null | undefined
): string[] => {
  const pinned = (fixed || []).map((item) => item.trim()).filter(Boolean);
  if (!pinned.length) {
    return parameters || [];
  }
  return [...pinned, ...withoutFixedParameters(parameters, pinned)];
};

export const isFixedParameter = (
  restrictions: ConsoleRestrictions,
  parameter?: string | null
) => {
  const flag = parameterFlag(parameter);
  return (
    !!flag &&
    hasFixedParameters(restrictions) &&
    fixedFlags(restrictions.fixedParameters!).has(flag)
  );
};
