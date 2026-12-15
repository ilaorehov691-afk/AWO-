"""Start the local project. No Node installation needed for the built frontend."""
import os
from pathlib import Path
import uvicorn

os.chdir(Path(__file__).resolve().parent)
if Path('.env').exists():
    for line in Path('.env').read_text(encoding='utf-8').splitlines():
        if line.strip() and not line.lstrip().startswith('#') and '=' in line:
            key, value = line.split('=', 1)
            os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))
uvicorn.run('backend.main:app', host='127.0.0.1', port=8000)
