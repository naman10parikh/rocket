#!/usr/bin/env bash
# house-law-guard — rocket's PreToolUse(Bash) guardrail (B4).
# Enforces rocket's deploy HOUSE LAWS on Bash tool calls inside a Claude Code session,
# AND is directly invocable with a simulated PreToolUse payload on stdin so its fired
# side effect is git-verifiable WITHOUT a live session (the MASTER-TODOS B4 verify contract).
#
# Hook contract (Claude Code PreToolUse): reads JSON {tool_name, tool_input} on stdin
# (the older simulated {tool, tool_input} payload is still accepted).
#   - BLOCK  -> exit 2, reason on stderr (Claude Code surfaces stderr + halts the call)
#   - WARN   -> exit 0, message on stderr (advisory; the call proceeds)
#   - ALLOW  -> exit 0, silent
#
# rocket dogfoods its own taste (brain/GAPS-AND-DISPUTES.md Part C #5;
# brain/OPINIONS.md HOUSE LAW 3 + KNOWN-PITFALLS P10/P11/P12).
set -euo pipefail

payload="$(cat)"

# Extract tool + command from the JSON payload. python3 is the repo's standard
# (every verify: line uses it). Falls back to empty strings on any parse miss.
read -r tool cmd <<EOF
$(printf '%s' "$payload" | python3 -c '
import sys, json
try:
    d = json.load(sys.stdin)
except Exception:
    print(" ")
    sys.exit(0)
tool = d.get("tool_name") or d.get("tool", "")  # Claude Code sends tool_name; "tool" is the old test shape
ti = d.get("tool_input", {}) or {}
cmd = ti.get("command", "") if isinstance(ti, dict) else ""
# single-line, tab-free so the shell read splits tool vs command cleanly
print(tool.replace("\t", " ").replace("\n", " "), cmd.replace("\t", " ").replace("\n", " "))
' 2>/dev/null)
EOF

# Only police Bash tool calls.
if [ "$tool" != "Bash" ]; then
  exit 0
fi

# --- HOUSE LAW 3: Vercel deploys go through Git integration ONLY. ---
# A manual `vercel --prod` (or `vercel deploy --prod`) bypasses the Git-integration
# pipeline that is rocket's source of truth → BLOCK. (P12: a manual/hook deploy
# alongside Git integration duplicate-triggers and cancels on Hobby's 1 build slot.)
# The name may carry a version: `npx vercel@latest --prod` is the same deploy.
# The pattern below reads the text only. The words are read too, as the shell splits them, because the same deploy can
# also be written as `vc --prod`, `--target production`, a quoted "--prod", or with an & inside an earlier value.
prod_deploy="$(printf '%s' "$payload" | python3 -c '
import json, re, shlex, sys

def deploys(text):
    text = text.replace("\\\n", " ").replace("\n", " ; ")
    inner = re.findall(r"\$\(([^()]*)\)|\x60([^\x60]*)\x60", text)  # $(...) and backticks hold a command of their own
    if any(deploys(body) for pair in inner for body in pair if body):
        return True
    text = re.sub(r"\$\([^()]*\)|\x60[^\x60]*\x60", "x", text)
    try:
        lexer = shlex.shlex(text, posix=True, punctuation_chars=True)
        lexer.whitespace_split = True
        lexer.commenters = ""
        words = list(lexer)
    except ValueError:  # an open quote: read the plain words
        words = re.sub(r"([;|&()]+)", r" \1 ", text.replace(chr(34), " ").replace(chr(39), " ")).split()
    vercel = False
    for before, word, after in zip([""] + words, words, words[1:] + [""]):
        if set(word) <= set(";|&()"):
            vercel = False
        elif re.fullmatch(r"(.*/)?(vercel|vc)(@.*)?", word):
            vercel = True
        elif vercel and (re.match(r"--prod\b", word) or word == "--target=production" or (word, after) == ("--target", "production")):
            return True
        elif re.fullmatch(r"-[a-z]*c|eval", before) and " " in word and deploys(word):  # bash -c "..."
            return True
    return False

try:
    found = deploys(json.load(sys.stdin)["tool_input"]["command"])
except Exception:
    found = False
print("yes" if found else "no")
' 2>/dev/null || true)"
if [ "$prod_deploy" = "yes" ] || printf '%s' "$cmd" | grep -Eq 'vercel(@[^[:space:]|;&]+)?([[:space:]]+[^|;&]*)?[[:space:]]--prod\b'; then
  echo "rocket HOUSE LAW 3 — BLOCKED: 'vercel --prod' bypasses Vercel Git integration (rocket's only deploy path)." >&2
  echo "  Why: an assumed-firing manual/hook deploy froze energy's prod for 8 days (Mar 24 2026); hook+Git-integration duplicate-cancel on Hobby's 1 build slot." >&2
  echo "  Do instead: push to main — Vercel auto-deploys via Git integration. Never run 'vercel --prod' yourself: if Git integration is confirmed broken, ask a person to run it." >&2
  exit 2
fi

# --- HOUSE LAW 3 (one-push-at-a-time): warn on a raw push to main. ---
# Advisory (exit 0) — rapid successive pushes cancel each other on Hobby's 1 concurrent
# build (P10). Batch commits, push once.
if printf '%s' "$cmd" | grep -Eq 'git[[:space:]]+push' \
   && printf '%s' "$cmd" | grep -Eq '\b(main|origin[[:space:]]+main|HEAD)\b'; then
  echo "rocket HOUSE LAW 3 — WARNING: pushing to main. One push at a time — batch commits and push once (Hobby = 1 concurrent build; rapid pushes cancel each other, P10)." >&2
  exit 0
fi

# Everything else: allow, silent.
exit 0
