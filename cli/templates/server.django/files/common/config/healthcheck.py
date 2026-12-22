"""The container HEALTHCHECK (`python -m config.healthcheck`): asks this container's own live probe.

Exits 0 when GET /api/v1/health/live answers 200 on the port the server listens on, 1 otherwise.
"""

import os
import sys
import urllib.request

from core.config import ConfigError, resolve_listen_address

LIVE_PATH = "/api/v1/health/live"


def main() -> int:
    try:
        host, port = resolve_listen_address(os.environ)
    except ConfigError as error:
        print(error, file=sys.stderr)
        return 1
    target = "127.0.0.1" if host in (None, "", "0.0.0.0", "::") else host  # noqa: S104  # nosec B104
    try:
        with urllib.request.urlopen(f"http://{target}:{port}{LIVE_PATH}", timeout=2) as response:  # noqa: S310  # nosec B310
            return 0 if response.status == 200 else 1
    except OSError:
        return 1


if __name__ == "__main__":
    sys.exit(main())
