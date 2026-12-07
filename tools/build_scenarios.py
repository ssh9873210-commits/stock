#!/usr/bin/env python3
"""docs/scenarios.md -> js/data/scenarios.js 변환 스크립트.

시나리오 문서를 고친 뒤 저장소 루트에서 실행:
    python3 tools/build_scenarios.py
"""
import json, re, pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / "docs" / "scenarios.md"
OUT = ROOT / "js" / "data" / "scenarios.js"

NAME_TO_ID = {
    "A시스템": "A", "B엔터": "B", "C전자": "C", "D자동차": "D", "E건설": "E",
    "F유통": "F", "S생명": "S", "H식품": "H", "I조선": "I", "J섬유": "J",
    "K항공": "K", "L게임즈": "L", "M에너지": "M", "N뷰티": "N", "O소셜": "O",
    "P금융": "P", "Q소재": "Q", "R통신": "R",
}
GRADES = {"🔴": "red", "🟡": "yellow", "⚪": "white"}


def num(s):
    return int(s.replace("−", "-").replace("+", "").strip())


def main():
    text = SRC.read_text(encoding="utf-8")
    body = text.split("---", 1)[1]  # 한눈에 보기 표 이후
    scenarios, category, cur = [], None, None
    for line in body.splitlines():
        line = line.rstrip()
        m = re.match(r"^## (\S+) (.+)$", line)
        if m:
            category = m.group(2).strip()
            continue
        m = re.match(r"^### (\d+)\. (🔴|🟡|⚪) (.+)$", line)
        if m:
            cur = {"id": int(m.group(1)), "grade": GRADES[m.group(2)],
                   "category": category, "title": m.group(3).strip(),
                   "body": "", "mood": 0, "effects": []}
            scenarios.append(cur)
            continue
        if cur is None:
            continue
        m = re.match(r"^분위기 \*\*([−+]?\d+)%\*\*", line)
        if m:
            cur["mood"] = num(m.group(1))
            continue
        if line.startswith("> "):
            cur["body"] = line[2:].strip()
            continue
        m = re.match(r"^\| (\S+) \| ([−+]\d+) \| (.+?) \|$", line)
        if m and m.group(1) in NAME_TO_ID:
            cur["effects"].append({"c": NAME_TO_ID[m.group(1)], "v": num(m.group(2)),
                                   "r": m.group(3).strip()})
            continue
        m = re.match(r"^💰 \*\*배당 변경\*\*: (\S+) 1주당 배당 \*\*(\d+) G → (\d+) G\*\*", line)
        if m:
            cur["divChange"] = {"c": NAME_TO_ID[m.group(1)], "to": int(m.group(3))}
            continue
        m = re.match(r"^💰 \*\*특별 배당\*\*: .*?(\S+) 1주당 \*\*\+(\d+) G\*\*", line)
        if m:
            cur["special"] = {"c": NAME_TO_ID[m.group(1)], "extra": int(m.group(2))}
            continue

    assert len(scenarios) == 50, len(scenarios)
    for s in scenarios:
        assert s["body"] and s["effects"], s["id"]
    js = ("// 자동 생성 파일: docs/scenarios.md 를 고친 뒤 `python3 tools/build_scenarios.py` 로 다시 만드세요.\n"
          "export const SCENARIOS = " + json.dumps(scenarios, ensure_ascii=False, indent=1) + ";\n")
    OUT.write_text(js, encoding="utf-8")
    print(f"{len(scenarios)} scenarios -> {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
