#!/usr/bin/env bash
# Fail if any env file other than .env.example is tracked or trackable.
# .env.example is the only env file this repo commits. Real bearer tokens
# belong in .env.local or in Vercel env vars.
set -euo pipefail

FIX="Keep these files untracked and put the bearer token in .env.local or in Vercel env vars. Only .env.example may be committed."

# Next.js mode files, their .local twins, and two extra names that only the
# broad .env / .env.* rules cover. A narrowed ignore list fails this list.
MUST_IGNORE=(
  .env
  .env.local
  .env.development
  .env.production
  .env.test
  .env.development.local
  .env.production.local
  .env.test.local
  .env.staging
  .env.preview
  src/.env.local
)

check_repo() {
  local root="$1"
  local -a problems=()
  local path base line trimmed ignore_path

  while IFS= read -r -d '' path; do
    base="${path##*/}"
    if [[ "$path" == ".env.example" ]]; then
      continue
    fi
    if [[ "$base" == ".env" || "$base" == .env.* ]]; then
      problems+=("tracked env file other than .env.example: $path")
    fi
  done < <(git -C "$root" ls-files -z)

  if ! git -C "$root" ls-files --error-unmatch -- .env.example >/dev/null 2>&1; then
    problems+=(".env.example is not tracked. It is the only env file that may be committed.")
  fi

  for ignore_path in "${MUST_IGNORE[@]}"; do
    if ! git -C "$root" -c core.excludesFile=/dev/null check-ignore --no-index -q -- "$ignore_path"; then
      problems+=("trackable env file (not ignored): $ignore_path")
    fi
  done

  if git -C "$root" -c core.excludesFile=/dev/null check-ignore --no-index -q -- .env.example; then
    problems+=(".env.example is ignored. It must stay trackable.")
  fi

  if [[ -f "$root/.gitignore" ]]; then
    while IFS= read -r line || [[ -n "$line" ]]; do
      line="${line%$'\r'}"
      trimmed="${line%"${line##*[![:space:]]}"}"
      [[ -z "$trimmed" || "$trimmed" == \#* ]] && continue
      if [[ "$trimmed" == !* && "$trimmed" == *.env* && "$trimmed" != !.env.example ]]; then
        problems+=("gitignore un-ignores an env file other than .env.example: $trimmed")
      fi
    done < "$root/.gitignore"
  fi

  if ((${#problems[@]} > 0)); then
    printf '%s\n' "${problems[@]}" >&2
    printf '%s\n' "$FIX" >&2
    return 1
  fi
}

init_fixture() {
  local dir="$1"
  local gitignore_body="$2"
  rm -rf "$dir"
  mkdir -p "$dir"
  git init -q "$dir"
  printf '%s\n' "$gitignore_body" > "$dir/.gitignore"
  printf '%s\n' '# fixture with no secret' > "$dir/.env.example"
  git -C "$dir" add -- .gitignore .env.example
}

expect_reject() {
  local name="$1"
  local dir="$2"
  local needle output status
  shift 2

  set +e
  output=$(check_repo "$dir" 2>&1)
  status=$?
  set -e

  if [[ "$status" -eq 0 ]]; then
    printf 'self-test failed: %s was accepted\n' "$name" >&2
    return 1
  fi
  for needle in "$@"; do
    if ! printf '%s\n' "$output" | grep -Fxq -- "$needle"; then
      printf 'self-test failed: %s did not report %q\n' "$name" "$needle" >&2
      printf '%s\n' "$output" >&2
      return 1
    fi
  done
  if ! printf '%s\n' "$output" | grep -Fxq -- "$FIX"; then
    printf 'self-test failed: %s did not name the fix\n' "$name" >&2
    printf '%s\n' "$output" >&2
    return 1
  fi
}

self_test() {
  local tmp pass_dir tracked_dir unignored_dir historical_dir added_prod_dir
  local historical

  tmp=$(mktemp -d)
  # shellcheck disable=SC2064
  trap "rm -rf ${tmp@Q}" RETURN

  pass_dir="$tmp/pass"
  init_fixture "$pass_dir" "$(cat "$ROOT/.gitignore")"
  check_repo "$pass_dir"

  tracked_dir="$tmp/tracked"
  init_fixture "$tracked_dir" "$(cat "$ROOT/.gitignore")"
  printf '%s\n' '# fixture with no secret' > "$tracked_dir/.env"
  printf '%s\n' '# fixture with no secret' > "$tracked_dir/.env.local"
  git -C "$tracked_dir" add -f -- .env .env.local
  expect_reject "tracked .env and .env.local" "$tracked_dir" \
    "tracked env file other than .env.example: .env" \
    "tracked env file other than .env.example: .env.local"

  unignored_dir="$tmp/unignored"
  init_fixture "$unignored_dir" "$(cat "$ROOT/.gitignore")"
  printf '\n!.env\n!.env.local\n' >> "$unignored_dir/.gitignore"
  expect_reject "unignored .env and .env.local" "$unignored_dir" \
    "trackable env file (not ignored): .env" \
    "trackable env file (not ignored): .env.local"

  historical=$(
    cat <<'EOF'
# Real secrets stay out of git. .env.example is the only env file we commit.
.env
.env.local
.env.*.local
EOF
  )
  historical_dir="$tmp/historical"
  init_fixture "$historical_dir" "$historical"
  expect_reject "historical ignore list" "$historical_dir" \
    "trackable env file (not ignored): .env.production" \
    "trackable env file (not ignored): .env.development" \
    "trackable env file (not ignored): .env.test"

  added_prod_dir="$tmp/added-prod"
  init_fixture "$added_prod_dir" "$(cat "$ROOT/.gitignore")"
  printf '%s\n' '# fixture with no secret' > "$added_prod_dir/.env.production"
  git -C "$added_prod_dir" add -f -- .env.production
  expect_reject "tracked .env.production" "$added_prod_dir" "tracked env file other than .env.example: .env.production"
}

ROOT=$(git rev-parse --show-toplevel)
check_repo "$ROOT"
echo "env ignore check passed: only .env.example is trackable"
self_test
echo "env ignore self-test passed"
