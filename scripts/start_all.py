#!/usr/bin/env python3
"""Start everything in ONE terminal, instead of four. Standard library only.

    py scripts/start_all.py            (Mac/Linux: python3 scripts/start_all.py)

Starts, each with its name in front of its lines:
    backend      npm start       in backend/          http://localhost:4000
    website      npm run dev     in frontend/         http://localhost:5173
    researcher   python -m researcher                 http://localhost:8001
    verifier     python -m verifier                   http://localhost:8002
The local verifier is skipped when services/orchestrator/.env sends the team to another one (VERIFIER_URL, e.g.
your Render copy). The same for the researcher with RESEARCHER_URL.
If backend/ or frontend/ has no node_modules yet, it runs npm install there first.

Press Ctrl+C once to stop everything. If one part stops on its own, the others keep going and it says so.

Options:
    --only backend,website      start only these (names: backend, website, researcher, verifier)
    --no-install                never run npm install
"""
from __future__ import annotations

import os
import shutil
import signal
import subprocess
import sys
import threading
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WINDOWS = os.name == "nt"
NAMES = ["backend", "website", "researcher", "verifier"]
WIDTH = max(len(n) for n in NAMES)
print_lock = threading.Lock()


def say(name: str, line: str) -> None:
    with print_lock:
        print(f"{name:<{WIDTH}} | {line}", flush=True)


def env_file(path: Path) -> dict:
    values = {}
    try:
        for line in path.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                key, _, value = line.partition("=")
                values[key.strip()] = value.split(" #")[0].strip().strip('"').strip("'")
    except OSError:
        pass
    return values


def npm() -> str | None:
    return shutil.which("npm.cmd" if WINDOWS else "npm") or shutil.which("npm")


def plan(only: set) -> list:
    """(name, command, folder, address) for each part to start, and notes on what was skipped."""
    orchestrator_env = env_file(ROOT / "services" / "orchestrator" / ".env")
    parts, notes = [], []
    npm_cmd = npm()
    for name, folder, args, address in (
            ("backend", ROOT / "backend", ["start"], "http://localhost:4000"),
            ("website", ROOT / "frontend", ["run", "dev"], "http://localhost:5173")):
        if name not in only:
            continue
        if not npm_cmd:
            notes.append(f"{name}: skipped, npm was not found. Install Node.js from nodejs.org, then reopen the terminal.")
            continue
        parts.append((name, [npm_cmd, *args], folder, address))
    for name, port in (("researcher", 8001), ("verifier", 8002)):
        if name not in only:
            continue
        elsewhere = orchestrator_env.get(f"{name.upper()}_URL", "")
        if elsewhere and "localhost" not in elsewhere and "127.0.0.1" not in elsewhere:
            notes.append(f"{name}: not started here, the team uses {elsewhere} (from services/orchestrator/.env).")
            continue
        if not (ROOT / "services" / name / ".env").exists():
            notes.append(f"{name}: skipped, services/{name}/.env is missing. Run: py scripts/setup_env.py")
            continue
        parts.append((name, [sys.executable, "-u", "-m", name], ROOT / "services" / name, f"http://localhost:{port}"))
    return parts, notes


def install_if_needed(parts: list) -> bool:
    for name, command, folder, _ in parts:
        if command[0] == sys.executable or (folder / "node_modules").exists():
            continue
        say(name, f"first time here: running npm install in {folder.name}/ (a minute or two)...")
        done = subprocess.run([command[0], "install"], cwd=folder)
        if done.returncode != 0:
            say(name, "npm install failed (see above). Fix that, then run this script again.")
            return False
    return True


def start(name: str, command: list, folder: Path) -> subprocess.Popen:
    extra = {"creationflags": subprocess.CREATE_NEW_PROCESS_GROUP} if WINDOWS else {"start_new_session": True}
    env = dict(os.environ, PYTHONUNBUFFERED="1", FORCE_COLOR="0")
    return subprocess.Popen(command, cwd=folder, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL,
                            env=env, text=True, encoding="utf-8", errors="replace", bufsize=1, **extra)


def relay(name: str, proc: subprocess.Popen, stopping: threading.Event) -> None:
    for line in proc.stdout:
        say(name, line.rstrip())
    code = proc.wait()
    if not stopping.is_set():
        say(name, f"stopped by itself (exit code {code}). The others keep running. Ctrl+C stops everything.")


def stop(proc: subprocess.Popen) -> None:
    """Stop a part and everything it started (npm starts node, which may start more)."""
    if proc.poll() is not None:
        return
    try:
        if WINDOWS:
            subprocess.run(["taskkill", "/T", "/F", "/PID", str(proc.pid)], capture_output=True)
        else:
            os.killpg(proc.pid, signal.SIGTERM)
            deadline = time.monotonic() + 5
            while time.monotonic() < deadline and group_alive(proc):
                time.sleep(0.1)
            if group_alive(proc):
                os.killpg(proc.pid, signal.SIGKILL)
    except (OSError, ProcessLookupError):
        pass


def group_alive(proc: subprocess.Popen) -> bool:
    """Whether anything in the part's process group (npm, node, its children) is still running."""
    proc.poll()  # reap the part itself, so it does not count as alive
    try:
        os.killpg(proc.pid, 0)
        return True
    except (ProcessLookupError, PermissionError):
        return False


def main(argv: list) -> int:
    try:  # a Windows terminal may not show every character the parts print (arrows, emoji): replace, never crash
        sys.stdout.reconfigure(errors="replace")
    except (AttributeError, ValueError):
        pass
    only = set(NAMES)
    if "--only" in argv:
        i = argv.index("--only")
        only = {n.strip() for n in (argv[i + 1] if i + 1 < len(argv) else "").split(",") if n.strip()}
        unknown = only - set(NAMES)
        if unknown or not only:
            print(f"--only takes names from: {', '.join(NAMES)}")
            return 2
    parts, notes = plan(only)
    for note in notes:
        say("note", note)
    if not parts:
        say("note", "nothing to start.")
        return 1
    if "--no-install" not in argv and not install_if_needed(parts):
        return 1

    stopping = threading.Event()
    running = []
    for name, command, folder, address in parts:
        proc = start(name, command, folder)
        running.append((name, proc))
        threading.Thread(target=relay, args=(name, proc, stopping), daemon=True).start()
        say(name, f"starting ({address})")
    say("ready", "open http://localhost:5173 in your browser once the website line shows it. Ctrl+C stops everything.")

    try:
        while any(proc.poll() is None for _, proc in running):
            time.sleep(0.5)
        say("note", "everything has stopped.")
        return 1
    except KeyboardInterrupt:
        stopping.set()
        say("stop", "stopping everything...")
        for _, proc in running:
            stop(proc)
        say("stop", "all stopped.")
        return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
