# tsd: the one command is `just test` (TIN-9251, TIN-8469).

set shell := ["bash", "--noprofile", "--norc", "-eu", "-o", "pipefail", "-c"]

default:
    @just --list

# Nothing builds on this host. GF's head work runs the same rows for every pushed head, so whichever
# asks second gets the stored result. Pass labels a row names to ask for some of them. gf-test and
# gf-reapi-credhelper come from GloriousFlywheel's services/gf-reapi-cell/cmd/gf-test. -cell names the
# cell, because .bazelrc sets no build:gf --remote_executor and gf-test refuses without one.
# Ask the GF cell for the rows of .github/lanes.json over the work tree as it is.
[positional-arguments]
test *args:
    @command -v gf-test >/dev/null || { echo "The installed GF package must include gf-test and gf-reapi-credhelper." >&2; exit 2; }
    @exec gf-test -rows-only -include-builds -cell gf.xoxd.ai -root {{quote(justfile_directory())}} -from {{quote(invocation_directory())}} "$@"

# The same rows with Bazel on this host, one batch call each. Local and non-qualifying: it is not GF execution.
test-local:
    @echo "test-local: local, non-qualifying (not GF execution)" >&2
    cd {{quote(justfile_directory())}} && bazel --batch test //:test //:dist_test //:pkg_test //:core_pkg_test
    cd {{quote(justfile_directory())}} && bazel --batch build //:pkg //:typecheck
