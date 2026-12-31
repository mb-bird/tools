"""Check relative HTML resources and shared snapshot before publication."""
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlsplit, unquote
import hashlib
import json
import re
import sys

root = Path(sys.argv[1]).resolve()
assert (root / "index.html").is_file()
errors = []

class Links(HTMLParser):
    def __init__(self, page):
        super().__init__()
        self.page = page
    def handle_starttag(self, tag, attrs):
        for key, value in attrs:
            if key not in ("href", "src") or not value:
                continue
            parsed = urlsplit(value)
            if parsed.scheme or parsed.netloc or not parsed.path or parsed.path.startswith("/"):
                continue
            target = (self.page.parent / unquote(parsed.path)).resolve()
            if not target.is_relative_to(root):
                errors.append(f"{self.page.name}: path escapes public: {value}")
            elif not (target.is_file() or (target / "index.html").is_file()):
                errors.append(f"{self.page.name}: missing {value}")

for page in root.rglob("*.html"):
    Links(page).feed(page.read_text(encoding="utf-8"))

manifest = json.loads((root.parent / "release-manifest.json").read_text(encoding="utf-8"))
for name, expected in manifest["shared_files"].items():
    target = root / "shared" / name
    if not target.is_file() or hashlib.sha256(target.read_bytes()).hexdigest() != expected:
        errors.append(f"Shared snapshot mismatch: {name}")

models = root / "models.js"
if models.exists():
    for path in re.findall(r"svg:\s*['\"]([^'\"]+)['\"]", models.read_text(encoding="utf-8")):
        if not (root / path).is_file():
            errors.append(f"Missing model: {path}")
if errors:
    raise SystemExit("\n".join(errors))
print(f"Verified {sum(1 for f in root.rglob('*') if f.is_file())} public files")
