import logging
import re
from collections.abc import Iterator
from contextlib import contextmanager
from threading import RLock
from typing import Annotated

import keyring
from pydantic import AfterValidator

from .config import settings


SERVICE_NAME = "字里行间-API凭据"
# Read the old vault only as a fallback. Writes and rollback operate on the new entry.
LEGACY_SERVICE_NAME = "潮湿雨季-API凭据"
SECRET_NAMES = {
    "deepseek": "deepseek_api_key",
    "openai": "openai_api_key",
    "qwen": "qwen_api_key",
    "tavily": "tavily_api_key",
    "image": "image_api_key",
}
_credential_lock = RLock()


def normalize_key(value: str | None) -> str | None:
    key = (value or "").strip()
    if not key:
        return None
    if not key.isascii() or not key.isprintable() or " " in key:
        raise ValueError("请只粘贴 API Key 本身，不含 Bearer 前缀、空格或其他无效字符。")
    return key


ApiKey = Annotated[str | None, AfterValidator(normalize_key)]


def usable_key(value: str | None) -> str | None:
    """Treat invalid legacy values as unconfigured instead of building an invalid HTTP header."""
    try:
        return normalize_key(value)
    except ValueError:
        return None


class SecretStoreError(RuntimeError):
    pass


class SecretStore:
    def _read_stored(self, username: str, service: str = SERVICE_NAME) -> str | None:
        # Native backends can raise platform-specific exceptions outside KeyringError.
        try:
            with _credential_lock:
                return keyring.get_password(service, username)
        except Exception as exc:
            raise SecretStoreError("无法读取本机凭据，请检查凭据管理器。") from exc

    def read_credential(self, username: str) -> str | None:
        try:
            value = self._read_stored(username)
            if value is None:
                value = self._read_stored(username, LEGACY_SERVICE_NAME)
            return usable_key(value)
        except SecretStoreError:
            return None

    def write_credential(self, username: str, value: str) -> None:
        with _credential_lock:
            try:
                keyring.set_password(SERVICE_NAME, username, value)
            except Exception as exc:
                raise SecretStoreError("Windows 凭据管理器不可用，请改用项目根目录 .env。") from exc
            # Some backends silently ignore writes. Do not verify against the .env fallback.
            if self._read_stored(username) != value:
                raise SecretStoreError("无法确认密钥已保存，请检查凭据管理器或改用项目根目录 .env。")

    def get(self, provider: str) -> str | None:
        username = SECRET_NAMES[provider]
        return self.read_credential(username) or usable_key(getattr(settings, username, None))

    def set(self, provider: str, value: str) -> None:
        self.write_credential(SECRET_NAMES[provider], value)

    @contextmanager
    def updating(self, changes: dict[str, str]) -> Iterator[None]:
        """Restore actual keyring entries if the associated settings transaction fails."""
        if not changes:
            yield
            return
        with _credential_lock:
            previous: dict[str, str | None] = {}
            try:
                for provider, value in changes.items():
                    username = SECRET_NAMES[provider]
                    previous[username] = self._read_stored(username)
                    self.set(provider, value)
                yield
            except Exception:
                failed = False
                for username, old in reversed(previous.items()):
                    try:
                        # The backend might have stored a value before reporting failure.
                        if self._read_stored(username) == old:
                            continue
                        if old is None:
                            keyring.delete_password(SERVICE_NAME, username)
                            if self._read_stored(username) is not None:
                                failed = True
                        else:
                            self.write_credential(username, old)
                    except Exception:
                        failed = True
                if failed:
                    raise SecretStoreError("保存失败，未能恢复全部原密钥，请重新填写并保存。") from None
                raise


class RedactingFilter(logging.Filter):
    patterns = [
        re.compile(r"""(?i)(api[_-]?key|authorization|token|cookie|password)["']?\s*[:=]\s*["']?(?:(?:bearer|basic)\s+)?[^\s,;"']+"""),
        re.compile(r"(?i)bearer\s+[A-Za-z0-9._~+/=-]+"),
        re.compile(r"sk-[A-Za-z0-9_-]{12,}"),
        re.compile(r"tvly-[A-Za-z0-9_-]{12,}"),
    ]

    def filter(self, record: logging.LogRecord) -> bool:
        message = record.getMessage()
        for pattern in self.patterns:
            message = pattern.sub("[已脱敏]", message)
        record.msg = message
        record.args = ()
        return True


secret_store = SecretStore()
