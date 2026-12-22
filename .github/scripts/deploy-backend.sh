#!/usr/bin/env bash
set -euo pipefail

root=/home/ubuntu/Nexora
service=nexora-backend
target=${1:?Missing tested commit}
[[ "$target" =~ ^[0-9a-f]{40}$ ]]
cd "$root"

fail() {
  echo "Deployment failed: $1" >&2
  exit 1
}

check_checkout() {
  local status
  status=$(git status --porcelain --untracked-files=normal)
  [[ -z "$status" && $(git branch --show-current) == master && $(git rev-parse HEAD) == "$previous" ]] ||
    fail "expected an unchanged clean master checkout"
  GIT_TERMINAL_PROMPT=0 timeout 60 git fetch --quiet --no-tags origin refs/heads/master 2>/dev/null ||
    fail "cannot fetch master"
  [[ $(git rev-parse FETCH_HEAD) == "$target" ]] || fail "tested commit is no longer the master tip"
  git merge-base --is-ancestor "$previous" "$target" || fail "refusing a non-fast-forward release"
}

ready() {
  local status
  status=$(curl --silent --output /dev/null --write-out '%{http_code}' --noproxy '*' \
    --connect-timeout 2 --max-time 3 --retry 12 --retry-delay 2 --retry-max-time 45 \
    --retry-connrefused --retry-all-errors --fail http://localhost:8888/api/health) &&
    [[ "$status" == 200 ]]
}

pm() {
  pm2 "$1" "$service" >/dev/null 2>&1
}

rollback() {
  echo "Restoring previous backend $previous" >&2
  pm stop || return 1
  git reset --keep "$previous" >/dev/null 2>&1 || return 1
  if [[ -d "$stage/previous" ]]; then
    if [[ -d server/node_modules ]]; then
      mv server/node_modules "$stage/failed" || return 1
    fi
    mv "$stage/previous" server/node_modules || return 1
  fi
  pm restart && ready
}

finish() {
  local status=$?
  trap - EXIT
  trap '' HUP INT TERM
  if (( deploying )); then
    if ! rollback; then
      echo "Rollback failed. Inspect the host and retained backup at $stage" >&2
      exit 1
    fi
    echo "Rollback verified. Deployment remains failed." >&2
    status=1
  fi
  rm -rf -- "$stage"
  exit "$status"
}

main() {
  exec 9>"$root/.git/nexora-deploy.lock"
  flock -n 9 || fail "another deployment is active"
  previous=$(git rev-parse HEAD)
  check_checkout

  if [[ -s "$HOME/.nvm/nvm.sh" ]]; then
    source "$HOME/.nvm/nvm.sh" --no-use
    nvm use 22 --silent
  fi
  [[ $(node -p 'process.versions.node.split(".")[0]') == 22 ]] || fail "Node 22 required"
  [[ -d server/node_modules && ! -L server/node_modules ]] || fail "no installed dependencies to restore"
  # Read only the shutdown budget from the existing environment. Never print PM2's environment.
  pm2 jlist 2>/dev/null | (cd server && node -e '
    const fs = require("node:fs");
    const apps = JSON.parse(fs.readFileSync(0, "utf8")).filter(p => p.name === process.argv[1]);
    const file = fs.existsSync(".env") ? require("dotenv").parse(fs.readFileSync(".env")) : {};
    if (!apps.length || !apps.every(({ pm2_env: env }) => {
      const budget = Number(env.SHUTDOWN_TIMEOUT_MS ?? file.SHUTDOWN_TIMEOUT_MS ?? 30000);
      return env.status === "online" && !env.watch && budget > 0 && Number(env.kill_timeout) > budget;
    })) process.exit(1);
  ' "$service" 2>/dev/null) || fail "check PM2 online status, disabled watch and kill_timeout above shutdown deadline"

  stage=$(mktemp -d "$root/.git/nexora-release.XXXXXXXX")
  deploying=0
  trap finish EXIT
  trap 'exit 1' HUP INT TERM

  echo "Preparing production dependencies for $target"
  git archive "$target" server | tar -x -C "$stage"
  (cd "$stage/server" && timeout 600 npm ci --omit=dev --no-audit --no-fund >/dev/null 2>&1) ||
    fail "production dependency installation failed"
  # Recheck after npm ci, before disrupting the live process.
  check_checkout
  deploying=1
  pm stop || fail "PM2 stop failed"
  git merge --ff-only --no-overwrite-ignore "$target" >/dev/null 2>&1 || fail "checkout failed"
  [[ $(git rev-parse HEAD) == "$target" ]] || fail "checkout mismatch"
  mv server/node_modules "$stage/previous"
  mv "$stage/server/node_modules" server/node_modules
  pm restart || fail "PM2 restart failed"
  ready || fail "readiness check failed"
  deploying=0
  echo "Backend ready at $target"
}

main
