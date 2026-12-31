# SPDX-License-Identifier: AGPL-3.0-or-later
"""Lists the animations of one commit of exercise-animations, for the server to download (backend/animations/README.md).

Usage, in the image build: python animations_manifest.py path/to/animations COMMIT > manifest.json
"""

import hashlib
import json
import sys
from pathlib import Path

SOURCE = "https://raw.githubusercontent.com/PolentaLabs/exercise-animations/{}/animations/"

folder, commit = Path(sys.argv[1]), sys.argv[2]
files = {
    path.relative_to(folder).as_posix(): hashlib.sha256(path.read_bytes()).hexdigest()
    for path in sorted(folder.rglob("*.webp"))
}
if not files:
    sys.exit(f"no animations in {folder}")
json.dump({"source": SOURCE.format(commit), "files": files}, sys.stdout, indent=0)
