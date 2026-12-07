#!/usr/bin/env python3
"""Turn test output into a Markdown results table for the GitHub Actions summary.

    python3 scripts/ci_test_summary.py django backend-tests.txt   # `manage.py test -v 2` output
    python3 scripts/ci_test_summary.py jest mobile-tests.json     # `jest --json` output

Prints Markdown: totals, one row per test file, any failures, and a collapsible
list of every test with its result. Uses only the standard library.
"""

import json
import re
import sys
from collections import OrderedDict
from pathlib import Path

DJANGO_TEST = re.compile(r"(?P<method>test\w*) \((?P<path>[\w.]+)\)")
DJANGO_STATUS = re.compile(r"\.\.\. (?P<status>ok|FAIL|ERROR|skipped|expected failure|unexpected success)")
PASSED = {"ok", "passed", "expected failure"}
SKIPPED = {"skipped", "pending", "todo", "disabled"}
ICONS = {"passed": "✅", "failed": "❌", "skipped": "⏭️"}


def outcome(status):
    status = status.lower()
    if status in PASSED:
        return "passed"
    if status in SKIPPED:
        return "skipped"
    return "failed"


def parse_django(text):
    """[(group, name, outcome)]; group is module.Class."""
    results = []
    lines = text.splitlines()
    for index, line in enumerate(lines):
        test = DJANGO_TEST.search(line)
        if not test:
            continue
        # With a docstring, the status follows on the next line.
        for candidate in lines[index:index + 3]:
            status = DJANGO_STATUS.search(candidate[test.end():] if candidate is line else candidate)
            if status:
                group = test["path"].rsplit(".", 1)[0]
                results.append((group, test["method"].removeprefix("test_").replace("_", " "), outcome(status["status"])))
                break
    return results


def parse_jest(text, root):
    """[(group, name, outcome)]; group is the test file."""
    data = json.loads(text)
    results = []
    for suite in data["testResults"]:
        path = Path(suite["name"])
        try:
            group = path.relative_to(root).as_posix()
        except ValueError:
            group = path.name
        if not suite["assertionResults"] and suite.get("status") == "failed":
            results.append((group, "suite failed to run", "failed"))
        for test in suite["assertionResults"]:
            results.append((group, " › ".join([*test["ancestorTitles"], test["title"]]), outcome(test["status"])))
    return results


def render(title, results):
    groups = OrderedDict()
    for group, name, result in sorted(results, key=lambda item: item[0]):
        groups.setdefault(group, []).append((name, result))
    totals = {key: sum(1 for *_, result in results if result == key) for key in ICONS}
    icon = "❌" if totals["failed"] or not results else "✅"
    out = [
        f"## {icon} {title}",
        "",
        f"**{totals['passed']} passed**, **{totals['failed']} failed**, {totals['skipped']} skipped, "
        f"{len(results)} total.",
        "",
        "| | Test group | Passed | Failed | Skipped |",
        "| --- | --- | ---: | ---: | ---: |",
    ]
    for group, tests in groups.items():
        counts = {key: sum(1 for _, result in tests if result == key) for key in ICONS}
        out.append(f"| {'❌' if counts['failed'] else '✅'} | `{group}` | {counts['passed']} | "
                   f"{counts['failed']} | {counts['skipped']} |")
    failures = [(group, name) for group, name, result in results if result == "failed"]
    if failures:
        out += ["", "### Failures", ""]
        out += [f"- ❌ `{group}`: {name}" for group, name in failures]
    out += ["", "<details><summary>Every test</summary>", ""]
    for group, tests in groups.items():
        out += [f"**`{group}`**", ""]
        out += [f"- {ICONS[result]} {name}" for name, result in tests]
        out.append("")
    out += ["</details>", ""]
    if not results:
        out.insert(2, "No test results were found; check the job log.\n")
    return "\n".join(out)


def main(argv):
    if len(argv) != 3 or argv[1] not in ("django", "jest"):
        print(__doc__, file=sys.stderr)
        return 2
    kind, path = argv[1], Path(argv[2])
    text = path.read_text(encoding="utf-8", errors="replace") if path.exists() else ""
    if kind == "django":
        results = parse_django(text)
        title = "Backend tests (Django)"
    else:
        results = parse_jest(text, Path.cwd()) if text else []
        title = "Mobile tests (Jest)"
    print(render(title, results))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
