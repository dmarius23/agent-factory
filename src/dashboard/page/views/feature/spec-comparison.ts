/**
 * The link to the comparison of two versions of a Spec in its own store. v1 has no comparison view
 * of its own: Confluence compares by page version, a repository file shows its history, and any
 * other store gets the link of the Spec itself.
 */
export function comparisonLink(
  specLink: string,
  approvedVersion: string,
  currentVersion: string,
): string {
  const page = /^(https?:\/\/[^/]+)\/wiki\/spaces\/[^/]+\/pages\/(\d+)/.exec(specLink);
  if (page !== null) {
    return `${page[1]}/wiki/pages/diffpagesbyversion.action?pageId=${page[2]}&selectedPageVersions=${currentVersion}&selectedPageVersions=${approvedVersion}`;
  }
  if (/^https:\/\/github\.com\/[^/]+\/[^/]+\/blob\//.test(specLink)) {
    return specLink.replace('/blob/', '/commits/');
  }
  return specLink;
}
