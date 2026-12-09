// Merge parameters read from a pasted launch command into the form's list.
//
// A row is identified by its flag: the first word, cut at `=`. An imported
// flag that is already listed replaces that row where it stands, so the
// user's ordering survives; a new flag is appended. Blank rows are dropped,
// they are only placeholders the list input leaves behind.
export const parameterKey = (entry: string): string => {
  const first = entry.trim().split(/\s+/, 1)[0] ?? '';
  return first.startsWith('-') ? first.split('=', 1)[0] : '';
};

export const mergeImportedParameters = (
  current: string[] | undefined,
  imported: string[]
): string[] => {
  const rows = (current ?? []).filter((entry) => entry?.trim());
  const position = new Map<string, number>();
  rows.forEach((entry, index) => {
    const key = parameterKey(entry);
    if (key && !position.has(key)) position.set(key, index);
  });
  imported.forEach((entry) => {
    const key = parameterKey(entry);
    const index = key ? position.get(key) : undefined;
    if (index === undefined) {
      if (key) position.set(key, rows.length);
      rows.push(entry);
    } else {
      rows[index] = entry;
    }
  });
  return rows;
};

export const mergeImportedEnv = (
  current: Record<string, string> | undefined,
  imported: Record<string, string>
): Record<string, string> => {
  const merged: Record<string, string> = {};
  Object.entries(current ?? {}).forEach(([key, value]) => {
    if (key.trim()) merged[key] = value;
  });
  return { ...merged, ...imported };
};
