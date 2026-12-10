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
  // Offering a built-in backend's runner versions: only the versions
  // registered on the backend (its custom versions) stay selectable.
  registeredBackendVersionsOnly: boolean;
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
