"""Write contract/catalogue.json: the scenario catalogue in every language, plus the
gap questions, for the frontend's mock mode (which runs with no backend).

Run from backend/ after changing a scenario or a language pack:
    python -m scripts.export_catalogue
The frontend copies it in with `npm run sync:contract` (run by dev and build).
"""

import json
from pathlib import Path

from app import i18n, scenarios, templates
from app.routes_deal import list_languages, list_scenarios

OUT = Path(__file__).resolve().parents[2] / "contract" / "catalogue.json"


def main() -> None:
    questions = {
        lang: {**{f: i18n.text(lang, "fields", f, "q") for f in scenarios.FIELDS},
               "rate_unit": templates.question(("rate", "unit"), lang)}
        for lang in i18n.CODES
    }
    data = {
        "languages": list_languages(),
        "scenarios": {lang: list_scenarios(lang) for lang in i18n.CODES},
        "questions": questions,
        "groups": {sid: [list(g) for g in sc.groups] for sid, sc in scenarios.SCENARIOS.items()},
        "readback": {lang: {"head": i18n.text(lang, "readback", "head"),
                            "line": i18n.text(lang, "readback", "line")} for lang in i18n.CODES},
    }
    OUT.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"wrote {OUT} ({OUT.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main()
