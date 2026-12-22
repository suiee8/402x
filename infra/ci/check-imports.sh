#!/usr/bin/env bash
set -euo pipefail
export LC_ALL=C
# Inspect only the aligned scalar operator, not an unrelated allocator caller.
operator=$(objdump -d --disassemble=_ZnwmSt11align_val_t /std.so)
grep -Eq 'call[[:space:]]+[[:xdigit:]]+ <posix_memalign@plt>' <<< "$operator"
if grep -Eq '<(aligned_alloc|memalign|_aligned_malloc)@plt>' <<< "$operator"; then
  echo 'Reassess aligned allocation on the shipping target.' >&2
  exit 1
fi
# A positive control prevents an empty import list from passing the absence checks.
imports=$(objdump -T /nodebin | awk '$3 == "*UND*" {print $NF}')
grep -Fxq '_ZNSt13basic_filebufIcSt11char_traitsIcEE8overflowEi' <<< "$imports"
if grep -Eq '^(glob(64)?|regcomp|regexec|catopen|_ZSt10from_chars.*)$' <<< "$imports"; then
  echo 'Reassess direct Node imports against the runtime review.' >&2
  exit 1
fi
# Include the C++ runtime in the POSIX pattern and catalog review. Check both
# lists independently, since a missing symbol table cannot establish absence.
for binary in /nodebin /std.so; do
  symbols=$(objdump -T "$binary" | awk '$3 == "*UND*" {print $NF}')
  test -n "$symbols"
  if grep -Eq '^(__)?(glob(64)?|regcomp|regexec|re_compile_pattern|re_search(_2)?|re_match(_2)?|catopen)$' <<< "$symbols"; then
    echo "Reassess pattern and catalog imports in $binary." >&2
    exit 1
  fi
done
echo 'Confirmed posix_memalign in aligned new and reviewed Node and libstdc++ imports.'
