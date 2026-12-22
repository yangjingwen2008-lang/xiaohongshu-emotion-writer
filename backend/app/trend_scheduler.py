import subprocess
import sys
from pathlib import Path
from uuid import UUID

from .config import ROOT_DIR


TASKS = {
    "09:00": "字里行间-热点刷新-0900",
    "20:00": "字里行间-热点刷新-2000",
}


class TrendSchedulerError(RuntimeError):
    pass


def _supported() -> bool:
    return sys.platform == "win32"


def _tasks(archive: str):
    if archive == "default":
        return TASKS
    return {time: f"{name}-{UUID(archive)}" for time, name in TASKS.items()}


def _task_command(archive: str) -> str:
    script = (ROOT_DIR / "scripts" / "run_trend_refresh.bat").resolve()
    suffix = "" if archive == "default" else f" --archive {UUID(archive)}"
    return f'"{script}"{suffix}'


def _run(args: list[str]) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        args,
        cwd=ROOT_DIR,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        timeout=20,
        check=False,
        creationflags=subprocess.CREATE_NO_WINDOW if _supported() else 0,
    )


def _legacy_task(name: str) -> str:
    # Keep the archive and Desktop suffixes when looking up pre-rename schedules.
    return name.replace("字里行间-", "潮湿雨季-", 1)


def _installed_task(name: str) -> str | None:
    for candidate in (name, _legacy_task(name)):
        if _run(["schtasks.exe", "/Query", "/TN", candidate]).returncode == 0:
            return candidate
    return None


def schedule_status(archive: str = "default") -> dict:
    if not _supported():
        return {"supported": False, "installed": False, "times": list(TASKS), "tasks": []}
    tasks = []
    for time_value, name in _tasks(archive).items():
        tasks.append({"name": name, "time": time_value, "installed": _installed_task(name) is not None})
    return {
        "supported": True,
        "installed": all(item["installed"] for item in tasks),
        "times": list(TASKS),
        "tasks": tasks,
        "missed_run_policy": "电脑关机或错过时不补跑，等待下一次计划时间。",
    }


def uninstall_schedule(archive: str = "default") -> dict:
    if not _supported():
        raise TrendSchedulerError("Windows 任务计划程序仅在 Windows 本机可用")
    for name in _tasks(archive).values():
        for candidate in (name, _legacy_task(name)):
            _run(["schtasks.exe", "/Delete", "/F", "/TN", candidate])
    return schedule_status(archive)


def install_schedule(archive: str = "default") -> dict:
    if not _supported():
        raise TrendSchedulerError("Windows 任务计划程序仅在 Windows 本机可用")
    created: list[str] = []
    for time_value, name in _tasks(archive).items():
        # Update an existing task in place to avoid duplicate scheduled model calls.
        name = _installed_task(name) or name
        result = _run(
            [
                "schtasks.exe",
                "/Create",
                "/F",
                "/SC",
                "DAILY",
                "/ST",
                time_value,
                "/TN",
                name,
                "/TR",
                _task_command(archive),
                "/RL",
                "LIMITED",
            ]
        )
        if result.returncode != 0:
            for created_name in created:
                _run(["schtasks.exe", "/Delete", "/F", "/TN", created_name])
            summary = (result.stderr or result.stdout or "未知错误").strip()[:500]
            raise TrendSchedulerError(f"创建 {time_value} 热点计划任务失败：{summary}")
        created.append(name)
    return schedule_status(archive)
