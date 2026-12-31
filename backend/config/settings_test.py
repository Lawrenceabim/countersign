"""Tests create their own database, so they connect as the owner.

Every request that a test makes is handled with the server's restricted account, see
`tests/conftest.py`.
"""

from .env import env_str
from .settings import *  # noqa: F403
from .settings import DATABASES

DATABASES["default"]["USER"] = env_str("TEST_DB_USER", default="countersign")
DATABASES["default"]["PASSWORD"] = env_str("TEST_DB_PASSWORD", default="countersign")
