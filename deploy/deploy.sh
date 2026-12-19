#!/bin/bash
set -euo pipefail
cd /srv/cu-hack
# Only one systemd job runs; fetch the latest main instead of replaying every push.
recent() { [[ -f $1 && $(stat -c %Y "$1") -gt $((EPOCHSECONDS - $2)) ]]; }
if ! recent current/web/version.txt 1800 && recent checked 20; then
    exit 0
fi
touch checked
fetch() { timeout --kill-after=2 "$1" git -C source fetch -q --no-tags origin main; }
fetch 7 || fetch 30
sha=$(git -C source rev-parse FETCH_HEAD)
old=$(readlink -f current || true)
live=$(cat current/web/version.txt 2>/dev/null || true)
if [[ $sha == "$live" ]]; then exit 0; fi
# Back off on a broken build, but always allow a new SHA immediately.
if recent attempted 120 && [[ $(cat attempted) == "$sha" ]]; then exit 0; fi
echo "$sha" > attempted
echo "Building $sha"
mkdir -p releases apis envs
next=$(mktemp -d "$PWD/releases/${sha:0:8}.XXXXXX")
cleanup() {
    if [[ $(readlink current || true) != "$next" ]]; then
        rm -rf -- "$next"
        if [[ -n ${new_api:-} ]]; then rm -rf -- "$new_api"; fi
    fi
}
trap cleanup EXIT
chmod 755 "$next"

changed() {
    [[ -z $live ]] || ! git -C source diff --quiet "$live" "$sha" -- "$1"
}
switch() {
    ln -sfn "$1" "$2.new"
    mv -Tf "$2.new" "$2"
}

if changed backend; then
    api=$(mktemp -d "$PWD/apis/${sha:0:8}.XXXXXX")
    new_api=$api
    chmod 755 "$api"
    git -C source archive "$sha:backend" | tar -x -C "$api"
    (
        cd "$api"
        # Reuse imports and compiled bytecode without modifying the live environment.
        key=$(sha256sum pyproject.toml uv.lock | sha256sum | cut -d' ' -f1)
        export UV_PROJECT_ENVIRONMENT="/srv/cu-hack/envs/$key"
        if [[ ! -f $UV_PROJECT_ENVIRONMENT/.ready ]]; then
            uv sync --locked --python /usr/bin/python3
            touch "$UV_PROJECT_ENVIRONMENT/.ready"
        fi
        ln -s "$UV_PROJECT_ENVIRONMENT" .venv
        .venv/bin/python -m pytest -q
        echo "RELEASE=$sha" > .release
    )
else
    api=$(readlink -e current/backend)
fi
ln -s "$api" "$next/backend"

if changed frontend; then
    # This checkout is used only for builds. Keep node_modules warm between pushes.
    git -C source checkout -q -f --detach "$sha"
    (
        cd source/frontend
        deps=$(sha256sum package.json package-lock.json)
        if [[ $(cat node_modules/.cu-deps 2>/dev/null || true) != "$deps" ]]; then
            npm ci --prefer-offline --no-audit --no-fund
            echo "$deps" > node_modules/.cu-deps
        fi
        npm run build:fast
        test -s dist/index.html
        mv dist "$next/web"
    )
else
    cp -al current/web "$next/web"
fi
rm -f "$next/web/version.txt"
echo "$sha" > "$next/web/version.txt"

if [[ -n $live ]]; then switch "$old" previous; fi
switch "$next" current
if changed backend; then
    if ! sudo -n /usr/bin/systemctl restart cu-api.service ||
       ! curl --retry 2 --retry-all-errors --max-time 5 -fsS http://127.0.0.1:18260/api/health | grep -Fq "$sha"; then
        echo "Health check failed: $sha" >&2
        if [[ -n $live ]]; then
            switch "$old" current
            sudo -n /usr/bin/systemctl restart cu-api.service
        else
            rm current
        fi
        exit 1
    fi
fi
echo "Live $sha in ${SECONDS}s"
rm -f attempted
for dir in releases/* apis/* envs/*; do
    [[ $dir -ef current || $dir -ef previous ]] && continue
    [[ $dir -ef current/backend || $dir -ef previous/backend ]] && continue
    [[ $dir -ef current/backend/.venv || $dir -ef previous/backend/.venv ]] && continue
    rm -rf -- "$dir"
done
