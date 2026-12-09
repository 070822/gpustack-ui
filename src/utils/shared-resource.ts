// A cluster or node is "shared" with the current organization when it is
// listed because the organization holds GPUs on it, not because the
// organization owns it. Such a row is read-only: its owner manages it, and
// every write the row offers would be refused for another organization.
//
// With no organization selected (single-tenant builds, or a platform admin
// in the "All" view) nothing is shared: every row is the viewer's to manage.

type OwnedRow = { owner_principal_id?: number | null } | null | undefined;

export const isSharedResource = (
  row: OwnedRow,
  currentOrganizationId: number | null | undefined
): boolean => {
  if (currentOrganizationId == null) {
    return false;
  }
  const owner = row?.owner_principal_id;
  return owner != null && owner !== currentOrganizationId;
};
