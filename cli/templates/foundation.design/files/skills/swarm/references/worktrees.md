<!-- construct-placeholder: temporary content, replace before release -->

# Private copies: worktrees done right

Exact commands. The user's branch, index and files are untouched until merge back, whether they
are on main or a feature branch, clean or mid-edit. Shell variables do not persist between your
commands: start each block with the literal values (`REPO=/Users/x/app; RUN=1116-1432`).

## Contents

1. Preflight (read only, step 1)
2. Local excludes (every path, step 4)
3. Snapshot
4. Env files, install, ports, data, and the owner setup block
5. Collect a candidate
6. Slices: contract and integration
7. Merge back
8. Park the copies, re-check in the user's tree
9. Cleanup (ask first)
10. Folders without git
11. Trouble

**How owners get their copy.** Each owner that edits code is spawned with `isolation: "worktree"`.
The harness creates `<REPO>/.claude/worktrees/agent-<id>` on a branch `worktree-agent-<id>`,
locks it while the owner runs, and starts the owner there. Depending on the harness settings it
branches from the default branch or from the user's HEAD, and never includes uncommitted work,
so the owner's first act is always a reset to your snapshot and a rename of its branch to
`swarm/<RUN>/<N>` (§4). From then on you find every copy by its branch (completion notices may
still show the old `worktree-agent-<id>` name; ignore it). Keep your own commands plain: no
pid files, no writes outside the repo and `$TMPDIR`, so permission checks never stop you.

## 1. Preflight (read only)

```bash
REPO=$(git rev-parse --show-toplevel 2>/dev/null) || { echo "NOT A GIT REPO"; exit 0; }   # → §10
cd "$REPO"
git symbolic-ref --short -q HEAD || echo "(detached HEAD)"
git rev-parse -q --verify HEAD >/dev/null || echo "(no commits yet)"
git status --porcelain | head -20
for f in MERGE_HEAD CHERRY_PICK_HEAD REVERT_HEAD rebase-merge rebase-apply; do
  [ -e "$(git rev-parse --git-path "$f")" ] && echo "IN PROGRESS: $f"
done
[ -f .gitmodules ] && echo "SUBMODULES"
git lfs ls-files 2>/dev/null | head -1
```

Note in the ledger: the branch, the uncommitted work (it goes on the card under **Assuming**),
submodules or LFS (add `git submodule update --init --recursive` or `git lfs pull` to the setup
block). **IN PROGRESS**: stop and ask the user to finish or abort it. **No commits yet**: §3
records their files as the first commit; say so on the card. Pick `RUN=$(date +%m%d-%H%M)`.

## 2. Local excludes (every path)

Run on every swarm in a git repo, code or not, before anything is written:

```bash
REPO=...; RUN=...; cd "$REPO"
EXCLUDE=$(git rev-parse --git-path info/exclude); mkdir -p "$(dirname "$EXCLUDE")"
mkdir -p ".swarm/$RUN/briefs" ".swarm/$RUN/checks" ".swarm/$RUN/verdicts" ".swarm/$RUN/returns" ".swarm/$RUN/out"
for p in '/.swarm/' '/.claude/worktrees/'; do grep -qxF "$p" "$EXCLUDE" 2>/dev/null || echo "$p" >> "$EXCLUDE"; done
```

`info/exclude` is local and never committed. It keeps the swarm's files and the harness's
worktrees out of the user's `git status` and out of the snapshot. The folders are the run record
([record.md](record.md) §2); write the ledger next.

## 3. Snapshot

Records exactly what the user has (HEAD, staged, unstaged, untracked; not ignored files) as a
commit, through a temporary index:

```bash
REPO=...; RUN=...; cd "$REPO"
TMPIDX="$REPO/.swarm/$RUN/snapshot.index"
cp "$(git rev-parse --git-path index)" "$TMPIDX" 2>/dev/null || true
GIT_INDEX_FILE="$TMPIDX" git add -A
TREE=$(GIT_INDEX_FILE="$TMPIDX" git write-tree); rm -f "$TMPIDX"
if git rev-parse -q --verify HEAD >/dev/null; then
  SNAP=$(git -c user.name=swarm -c user.email=swarm@localhost commit-tree "$TREE" -p HEAD -m "swarm: snapshot of the working tree")
else
  SNAP=$(git -c user.name=swarm -c user.email=swarm@localhost commit-tree "$TREE" -m "swarm: snapshot of the working tree")
  git update-ref "refs/heads/$(git symbolic-ref --short HEAD)" "$SNAP" && git reset -q   # first commit, so worktrees can branch
fi
git branch "swarm/$RUN/snapshot" "$SNAP" && echo "SNAP=$SNAP"
git status --porcelain | head -20      # must match preflight (an empty-repo first commit leaves it clean)
```

Write the full SNAP sha into the ledger: briefs need it literally.

## 4. Env files, install, ports, data, and the owner setup block

**Env files** the app needs but git ignores (skip this for a project that never reads them, such as a
static site):

```bash
REPO=...; RUN=...; cd "$REPO"
{ git ls-files --others --ignored --exclude-standard | grep -E '(^|/)\.env[^/]*$'
  [ -f .worktreeinclude ] && git ls-files --others --ignored --exclude-from=.worktreeinclude
} | grep -vE '(^|/)(node_modules|\.venv|venv|vendor|\.swarm|\.claude/worktrees)/' | sort -u
```

Add other ignored files the app needs (local config, a key file, a SQLite database).

**Install** command, from the lockfile: `package-lock.json` → `npm ci`; `pnpm-lock.yaml` →
`pnpm install --frozen-lockfile`; `yarn.lock` → `yarn install --immutable` (Yarn 2+) or
`--frozen-lockfile` (Yarn 1); `bun.lock(b)` → `bun install --frozen-lockfile`; `uv.lock` →
`uv sync --frozen`; `poetry.lock` → `poetry install --no-root`; `requirements.txt` →
`python3 -m venv .venv && .venv/bin/pip install -r requirements.txt` (Windows: `python` and
`.venv/Scripts/pip`); `Gemfile.lock` →
`bundle install`; Go and Cargo need nothing.

**Ports.** Owner N uses 4100+N; at verification you serve candidate N on that same port; you use
4300 for your own checks. A port is free when `curl -s -o /dev/null localhost:<port>`
fails (works on every platform); if it answers, add 10.

**Data.** Agents may read the user's local database and services. Writes and migrations only
against a copy (a copied SQLite file, a `<db>_swarm_<N>` database), never the user's.

**The owner setup block.** Paste it into each code owner's brief with every value written out
literally (paths, the full SHA, the run id): no variables and no `$(...)`, which background
agents may be refused in some permission modes. Quote paths that contain spaces.

```
## Setup: do this first, exactly
Your working directory should be your own private copy of the repo (a git worktree). It starts on
the wrong commit; sync it to the user's exact state:
0. pwd                                 (if it prints <REPO>, you are in the user's own copy: run
                                        nothing else, change nothing, and report "not isolated")
1. git reset --hard <SNAP>
2. git rev-parse HEAD                  (must print <SNAP>; if not, stop and report)
3. git branch -m swarm/<RUN>/<N>
4. mkdir -p <dir> && cp -p "<REPO>/<path>" "<path>"     (one line per env file; never print them)
5. <install command>
6. Put the output of `pwd` and `git branch --show-current` in your report.
Work only in this directory. <REPO> is the user's live copy: never read or write it except for
the cp lines above. Servers: port <PORT> only; stop every process you start before you report.
Data: <what you may write to, or "no database">.
Commit as you go: git add -A && git commit -m "swarm: candidate" (exactly that message: verifiers
judge blind, so never name your approach in commits, file names or comments). If git has no
identity: git -c user.name=swarm -c user.email=swarm@localhost commit -m "swarm: candidate".
Never change git config, switch branches, rebase, merge or push.
```

Slices owners reset to the contract commit (§6) instead of `<SNAP>`.

## 5. Collect a candidate

As each owner returns:

```bash
REPO=...; RUN=...; N=2; cd "$REPO"          # N: the owner's number (O2 → 2)
C=$(git worktree list --porcelain | awk -v b="refs/heads/swarm/$RUN/$N" '/^worktree /{p=substr($0,10)} /^branch /{if ($2==b) print p}')
echo "COPY=$C"            # empty: the owner skipped the rename; run: git -C "<pwd from its report>" branch -m "swarm/$RUN/$N"
[ -z "$(git -C "$C" status --porcelain)" ] || { git -C "$C" add -A && git -C "$C" -c user.name=swarm -c user.email=swarm@localhost commit -qm "swarm: candidate"; }
git merge-base --is-ancestor "swarm/$RUN/snapshot" "swarm/$RUN/$N" && echo "BUILT-ON-SNAPSHOT"
git log --oneline "swarm/$RUN/snapshot..swarm/$RUN/$N"
git diff --stat "swarm/$RUN/snapshot" "swarm/$RUN/$N" | tail -1; date +%H:%M
```

No `BUILT-ON-SNAPSHOT`, or no commits: junk; re-run that owner once. Otherwise run each
must-pass command as `cd "<COPY>" && <command> > "<REPO>/.swarm/<RUN>/checks/<ID>-<name>.txt" 2>&1`
([verification.md](verification.md) §2), and enter the time and result in the ledger.

## 6. Slices: contract and integration

You write the contract yourself in a copy you make, then owners reset to it:

```bash
REPO=...; RUN=...; cd "$REPO"
git worktree add -q -b "swarm/$RUN/contract" "$REPO/.swarm/$RUN/contract" "swarm/$RUN/snapshot"
# write the shared files (types, interfaces, route index) into $REPO/.swarm/$RUN/contract, then:
git -C ".swarm/$RUN/contract" add -A
git -C ".swarm/$RUN/contract" -c user.name=swarm -c user.email=swarm@localhost commit -qm "swarm: contract"
git rev-parse "swarm/$RUN/contract"     # the literal SHA owners reset to
```

After every owner is collected, join the parts:

```bash
REPO=...; RUN=...; cd "$REPO"
git worktree add -q -b "swarm/$RUN/whole" "$REPO/.swarm/$RUN/whole" "swarm/$RUN/contract"
cd ".swarm/$RUN/whole"
for N in 1 2 3; do git -c user.name=swarm -c user.email=swarm@localhost merge --no-ff --no-edit "swarm/$RUN/$N" || break; done
```

A conflict means two owners touched one file: keep the version of the file's owner from the
contract (`git checkout "swarm/$RUN/<owner>" -- <file>`, `git add`, commit, continue with the
next owner) and note it for the report. Copy the env files in, install, run must pass in `whole`.
Fix round: each owner fixes in its own copy; you merge its branch into `whole` again.

## 7. Merge back

The winner lands as uncommitted changes. Nothing is staged or committed.

```bash
REPO=...; RUN=...; WIN=2; cd "$REPO"            # WIN: the owner number, or "whole" for Slices
git symbolic-ref --short -q HEAD || echo "(detached HEAD)"   # same branch as preflight?
TMPIDX="$REPO/.swarm/$RUN/check.index"; cp "$(git rev-parse --git-path index)" "$TMPIDX" 2>/dev/null || true
GIT_INDEX_FILE="$TMPIDX" git add -A; NOW=$(GIT_INDEX_FILE="$TMPIDX" git write-tree); rm -f "$TMPIDX"
git diff --no-renames --name-only "swarm/$RUN/snapshot" "$NOW" > ".swarm/$RUN/user-changed.txt"
PATCH="$(git rev-parse --absolute-git-dir)/swarm-$RUN.patch"
git diff --no-renames --binary "swarm/$RUN/snapshot" "swarm/$RUN/$WIN" > "$PATCH"
git diff --no-renames --stat "swarm/$RUN/snapshot" "swarm/$RUN/$WIN"
# The user's own uncommitted work the result touches (for "Your own work" in the report):
git diff --no-renames --name-only HEAD "swarm/$RUN/snapshot" | grep -xFf - <(git diff --no-renames --name-only "swarm/$RUN/snapshot" "swarm/$RUN/$WIN") || true
git apply --check "$PATCH" && git apply "$PATCH" && echo "APPLIED ALL; undo: git apply -R $PATCH"
```

- **Branch changed** since preflight: before applying, ask: "You're on `<now>`; the swarm started
  on `<then>`. Apply here?"
- **APPLIED ALL**: the report carries the undo line. The patch lives in `.git`, so it survives
  cleanup. If `user-changed.txt` lists files, mention them: the winner fit around those edits.
- **Check failed** (the user edited the same files during the run): apply file by file. Files
  only the swarm changed are applied; files both changed get `git merge-file` conflict markers.
  (`git apply --3way` refuses files with unstaged edits.) There is no one-command undo then.

```bash
REPO=...; RUN=...; WIN=2; cd "$REPO"; PATCH="$(git rev-parse --absolute-git-dir)/swarm-$RUN.patch"
git diff --no-renames --name-only "swarm/$RUN/snapshot" "swarm/$RUN/$WIN" | while IFS= read -r f; do
  if grep -qxF "$f" ".swarm/$RUN/user-changed.txt"; then
    if [ -f "$f" ] && git cat-file -e "swarm/$RUN/snapshot:$f" 2>/dev/null && git cat-file -e "swarm/$RUN/$WIN:$f" 2>/dev/null; then
      git show "swarm/$RUN/snapshot:$f" > ".swarm/$RUN/base.tmp"; git show "swarm/$RUN/$WIN:$f" > ".swarm/$RUN/win.tmp"
      git merge-file -L "your edits" -L "before the swarm" -L "swarm" "$f" ".swarm/$RUN/base.tmp" ".swarm/$RUN/win.tmp" \
        && echo "MERGED $f" || echo "CONFLICT $f"
    else echo "SKIPPED $f"; fi
  else git apply --include="$f" "$PATCH" && echo "APPLIED $f" || echo "FAILED $f"; fi
done
```

Every CONFLICT, SKIPPED or FAILED file goes under **Needs you** with where the winner's version
is (`<copy>/<path>`). Never resolve the user's own edits for them.

## 8. Park the copies, re-check in the user's tree

Copies nested in the repo get swept up by the user's tools (a `tsconfig` including `**/*.ts`,
pytest, linters). All agents are done, so move every copy of this run out, unlocking the
harness's locks first:

```bash
REPO=...; RUN=...; cd "$REPO"
PARK="${TMPDIR:-/tmp}/swarm-$(basename "$REPO")-$RUN"; mkdir -p "$PARK"
git worktree list --porcelain | awk -v r="refs/heads/swarm/$RUN/" '/^worktree /{p=substr($0,10)} /^branch /{if (index($2,r)==1) print p}' \
  | while IFS= read -r d; do
      n=$(git -C "$d" branch --show-current); n=${n##*/}
      git worktree unlock "$d" 2>/dev/null || true; git worktree move "$d" "$PARK/$n" && echo "PARKED $n"
    done
git worktree list | grep "swarm/$RUN/"
```

Then: if the winner changed a lockfile, run the install command in `$REPO` (say so in the
report). Run every must-pass command in `$REPO`. A check that passed in the copy and fails here
comes from the user's environment or their edits during the run: fix it only if the merge caused
it, otherwise put it under **Needs you** with the output. A copy that will not move (submodules):
run the checks with the folder excluded by flag (`pytest --ignore=.claude`, `vitest --exclude
'.claude/**'`), never by editing the user's config.

## 9. Cleanup (ask first)

Removes this run's copies, branches and scratch files wherever they are; the merged result and
the run record (`ledger.md`, `plan.md`, `briefs/`, `checks/`, `verdicts/`, `returns/`, `out/`,
`REPORT.md`) stay.

```bash
REPO=...; RUN=...; cd "$REPO"; [ -n "$RUN" ] || exit 1
git worktree list --porcelain | awk -v r="refs/heads/swarm/$RUN/" '/^worktree /{p=substr($0,10)} /^branch /{if (index($2,r)==1) print p}' \
  | while IFS= read -r d; do git worktree unlock "$d" 2>/dev/null || true; git worktree remove --force "$d"; done
git worktree prune
git for-each-ref --format='%(refname:short)' "refs/heads/swarm/$RUN/" | while IFS= read -r b; do git branch -D "$b"; done
rm -rf ".swarm/$RUN/blind" ".swarm/$RUN/base.tmp" ".swarm/$RUN/win.tmp" ".swarm/$RUN/user-changed.txt" "${TMPDIR:-/tmp}/swarm-$(basename "$REPO")-$RUN"
rmdir .claude/worktrees .claude 2>/dev/null || true   # only if empty
git worktree list; git branch --list "swarm/$RUN/*"      # nothing of this run remains
```

Never touch a worktree or branch outside `swarm/<RUN>/`. Only if the user asks to remove the
record too: `rm -rf "$REPO/.swarm/$RUN"`, then `rmdir "$REPO/.swarm" 2>/dev/null || true`. If the ledger says you created the
repository (§10), the cleanup offer says so, and on yes also run `rm -rf "$REPO/.git"` (the undo
patch goes with it, so say that too). If the
user declines, give them this block with REPO and RUN filled in.

## 10. Folders without git

Make the folder a repository, with local excludes for dependency and build folders and env
files, then follow §1 to §9 unchanged. Write `Created git: yes` in the ledger.

```bash
cd "<the folder>" && git init -q
printf '%s\n' 'node_modules/' '.venv/' 'venv/' '__pycache__/' '.next/' '.turbo/' 'dist/' '.env*' >> .git/info/exclude
```

§3 records the files as the first commit, so the harness can branch from it. On the card, under
**Assuming**: "This folder isn't under git; I'll start a local repository so each owner gets a
safe private copy, and remove it at cleanup if you like."

## 11. Trouble

| Symptom | Fix |
|---|---|
| `fatal: cannot move a locked working tree` / `remove` refuses | `git worktree unlock <path>` first (§8 and §9 do this). |
| `COPY=` empty in §5 | The owner skipped the rename: rename from its reported `pwd`, then collect. |
| No `BUILT-ON-SNAPSHOT` | The owner skipped the reset: its work is on the wrong base. Re-run it once. |
| A pre-commit hook blocks an owner's commit | The owner fixes what the hook reports; never `--no-verify`. |
| `git status` in the user's tree shows files nobody expected | Something wrote outside its copy. Show the user; revert nothing without their yes. |
| `git apply --check` fails and `user-changed.txt` is empty | The winner had uncommitted work: collect it again (§5), regenerate the patch. |
| `git worktree add` says the branch exists | A run with that id exists: pick a new RUN. |
