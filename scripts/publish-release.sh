#!/usr/bin/env bash
set -euo pipefail

fail() {
  echo "::error::$1" >&2
  exit 1
}

tag="v${RELEASE_VERSION:?}"
asset="monoflow-$RELEASE_VERSION.vsix"
branch="refs/heads/${GITHUB_REF_NAME:?}"

[[ "$GITHUB_REF" == "$branch" && "$(git rev-parse HEAD)" == "$GITHUB_SHA" ]] ||
  fail "Expected the selected branch at $GITHUB_SHA."

packaged_version=$(unzip -p monoflow.vsix extension/package.json | jq -er .version)
[[ "$packaged_version" == "$RELEASE_VERSION" ]] || fail "VSIX version does not match $tag."
jq -e --arg version "$RELEASE_VERSION" '.version == $version' package.json >/dev/null ||
  fail "package.json does not match $tag."
jq -e --arg version "$RELEASE_VERSION" '.version == $version and .packages[""].version == $version' package-lock.json >/dev/null ||
  fail "package-lock.json does not match $tag."
mv monoflow.vsix "$asset"

# Include drafts, which can exist before their tag does.
releases=$(gh api --paginate "repos/$GITHUB_REPOSITORY/releases?per_page=100" --jq '.[].tag_name')
if grep -Fxq "$tag" <<< "$releases"; then
  fail "Release $tag already exists."
fi

git config user.name 'github-actions[bot]'
git config user.email '41898282+github-actions[bot]@users.noreply.github.com'
git commit -m "Release $tag" -- package.json package-lock.json
git tag "$tag" || fail "Could not create $tag. Check for an existing tag."

# Require the original branch tip and an absent tag in the same remote transaction.
git -c credential.helper= -c 'credential.helper=!gh auth git-credential' push --atomic --force-with-lease="$branch:$GITHUB_SHA" --force-with-lease="refs/tags/$tag:" \
  origin "HEAD:$branch" "refs/tags/$tag" ||
  fail "Could not push $tag. Check for branch movement, an existing tag or branch protection."

release_options=(--latest)
if [[ "$RELEASE_VERSION" == *-beta.* ]]; then
  release_options=(--prerelease --latest=false)
fi

gh release create "$tag" "$asset" --verify-tag --title "Monoflow $tag" \
  --generate-notes "${release_options[@]}"
