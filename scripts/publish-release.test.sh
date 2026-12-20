#!/usr/bin/env bash
set -euo pipefail

publisher="$PWD/scripts/publish-release.sh"
workspace=$(mktemp -d)
trap 'rm -rf "$workspace"' EXIT

# Exercise real Git transactions locally and capture only the GitHub API calls.
gh() {
  case "$1" in
    api) echo "${existing_release:-}" ;;
    release) echo "$*" > publication ;;
    *) return 1 ;;
  esac
}
export -f gh

run_case() (
  scenario=$1
  export RELEASE_VERSION=1.2.4 GITHUB_REF_NAME=main GITHUB_REPOSITORY=example/fixture
  if [[ "$scenario" == beta ]]; then
    export RELEASE_VERSION=1.2.4-beta.1 GITHUB_REF_NAME=feature/preview
  fi
  export GITHUB_REF="refs/heads/$GITHUB_REF_NAME"

  mkdir "$workspace/$scenario"
  cd "$workspace/$scenario"
  git init -q --bare remote.git
  git init -q -b "$GITHUB_REF_NAME" source
  cd source
  git remote add origin ../remote.git
  echo '{"version":"1.2.3"}' > package.json
  echo '{}' > package-lock.json
  git add package*.json
  git -c user.name=Fixture -c user.email=fixture@example.org commit -qm initial
  git push -q origin HEAD
  GITHUB_SHA=$(git rev-parse HEAD)
  export GITHUB_SHA

  mkdir extension
  echo "{\"version\":\"$RELEASE_VERSION\"}" > package.json
  cp package.json extension/
  jq '. + {packages: {"": .}}' package.json > package-lock.json
  zip -q monoflow.vsix extension/package.json

  case "$scenario" in
    moved)
      git -c user.name=Fixture -c user.email=fixture@example.org commit -qm concurrent --allow-empty
      git push -q origin HEAD
      git switch -q --detach "$GITHUB_SHA"
      ;;
    tag) git push -q origin "HEAD:refs/tags/v$RELEASE_VERSION" ;;
    draft) export existing_release="v$RELEASE_VERSION" ;;
    mismatch) export RELEASE_VERSION=2.0.0 ;;
  esac

  before=$(git ls-remote origin)
  if [[ "$scenario" == stable || "$scenario" == beta ]]; then
    bash "$publisher"
    [[ "$(git --git-dir=../remote.git rev-parse "$GITHUB_REF")" == "$(git rev-parse HEAD)" ]]
    [[ "$(git --git-dir=../remote.git rev-parse "v$RELEASE_VERSION")" == "$(git rev-parse HEAD)" ]]
    grep -Fq "release create v$RELEASE_VERSION monoflow-$RELEASE_VERSION.vsix --verify-tag" publication
    if [[ "$scenario" == beta ]]; then
      grep -q -- '--prerelease --latest=false$' publication
    else
      grep -q -- '--latest$' publication
    fi
  else
    if bash "$publisher" > output 2>&1; then
      echo "Unexpected success for $scenario" >&2
      exit 1
    fi
    grep -q '::error::' output
    [[ ! -e publication && "$(git ls-remote origin)" == "$before" ]]
  fi
  echo "Passed $scenario"
)

for scenario in stable beta moved tag draft mismatch; do
  run_case "$scenario"
done
