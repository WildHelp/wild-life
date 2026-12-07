"""Preflight for the staged five-track XP integration. No runtime modifications."""
from pathlib import Path

MARKERS = {
    "wild-life.html": (
        "if(!s.v2){s.catXP=[0,0,0];",
        "function caps(){let n=need(),a=Math.floor(n/4);return [a,n-2*a,a]}",
        "const oldAnswer=answer;answer=function(i)",
        "30+2*(s.level-2)",
    ),
    "knowledge550.js": (
        "function extraAnswer550(j)",
        "k.xp[i]=Math.min(xpCap550(),k.xp[i]+gain);",
        "s.caseXP+=gain;let applied=applyCaseXP().total;",
    ),
}

def verify(root):
    for filename, markers in MARKERS.items():
        source = (root / filename).read_text(encoding="utf-8")
        for marker in markers:
            count = source.count(marker)
            if count != 1:
                raise ValueError(f"{filename}: expected one marker, got {count}: {marker}")
    print("XP550 integration preflight passed; runtime unchanged")

if __name__ == "__main__":
    verify(Path(__file__).resolve().parents[1])
