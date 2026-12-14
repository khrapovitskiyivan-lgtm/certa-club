"""Повторяемая локальная проверка. Не устанавливает зависимости и не читает .env."""
from pathlib import Path
import argparse
import json
import os
import re
import shutil
import subprocess
import sys

root = Path(__file__).resolve().parent.parent
config = json.loads((Path(__file__).parent / "codex-check.json").read_text(encoding="utf-8"))
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--structure-only", action="store_true")
parser.add_argument("--list", action="store_true")
args = parser.parse_args()
if args.list:
    print(json.dumps(config, ensure_ascii=False, indent=2))
    sys.exit(0)
errors = []
for name in config["required"]:
    target = (root / name).resolve()
    if not target.is_relative_to(root) or not target.exists():
        errors.append("Missing or outside project: " + name)
instructions = (root / "AGENTS.md").read_text(encoding="utf-8-sig")
for section in ("Безопасное окружение", "Приёмка результата"):
    if section not in instructions:
        errors.append("Missing instruction section: " + section)
if errors:
    print("STRUCTURE FAILED: " + "; ".join(errors))
    sys.exit(1)
print("STRUCTURE PASSED. This checks paths and instructions, not product correctness.", flush=True)
if args.structure_only:
    sys.exit(0)
if not config["commands"]:
    print("MANUAL ACCEPTANCE REQUIRED: see AGENTS.md. No automated product tests configured.")
    sys.exit(2)
# Удаляем унаследованные доступы только из окружения дочерней проверки.
env = {k: v for k, v in os.environ.items()
       if not re.search(r"TOKEN|SECRET|PASSWORD|API_KEY|DATABASE|PG_TEST|SUPABASE|YANDEX|SMTP|NODE_OPTIONS|NODE_PATH", k, re.I)}
env.update({"NODE_ENV": "test", "CI": "1", "PYTHONIOENCODING": "utf-8", "PYTHONUTF8": "1"})
env.update(config.get("env", {}))
for command in config["commands"]:
    exe = command[0]
    if "/" in exe or "\\" in exe:
        exe = str(root / exe)
    else:
        exe = shutil.which(exe)
    if not exe or not Path(exe).exists():
        print("CHECK NOT RUN: missing executable " + command[0])
        sys.exit(1)
    print("RUN: " + " ".join(command), flush=True)
    try:
        result = subprocess.run([exe, *command[1:]], cwd=root, env=env, timeout=240)
    except (OSError, subprocess.TimeoutExpired) as error:
        print("CHECK FAILED: " + str(error))
        sys.exit(1)
    if result.returncode:
        print("CHECK FAILED, exit=" + str(result.returncode))
        sys.exit(1)
print("SCOPED CHECKS PASSED. DB, live messengers, payments and deployment are not verified.")
