#!/usr/bin/env python3
"""Windows GUI uploader for the public SolidWorks GLB Showcase GitHub Pages site."""

from __future__ import annotations

import hashlib
import json
import queue
import re
import shutil
import subprocess
import threading
import time
import tkinter as tk
from datetime import datetime
from pathlib import Path
from tkinter import filedialog, messagebox, ttk
from urllib.parse import quote, urlencode


OWNER = "8nt7h6k229-png"
REPOSITORY = "solidworks-glb-showcase"
BRANCH = "main"
PAGES_URL = f"https://{OWNER}.github.io/{REPOSITORY}/"
MAX_GLB_BYTES = 100 * 1024 * 1024


class UploadError(RuntimeError):
    pass


def run_command(args: list[str], cwd: Path | None = None, timeout: int = 120) -> str:
    try:
        result = subprocess.run(
            args,
            cwd=cwd,
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=timeout,
            check=False,
        )
    except FileNotFoundError as exc:
        raise UploadError(f"找不到必要程式：{args[0]}。請安裝 Git 與 GitHub CLI。") from exc
    except subprocess.TimeoutExpired as exc:
        raise UploadError(f"命令逾時：{' '.join(args[:3])}") from exc
    if result.returncode:
        details = (result.stderr or result.stdout).strip()
        raise UploadError(details or f"命令失敗：{' '.join(args[:3])}")
    return result.stdout.strip()


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def validate_repository(folder: Path) -> Path:
    try:
        root = Path(run_command(["git", "rev-parse", "--show-toplevel"], folder)).resolve()
    except UploadError as exc:
        raise UploadError("選取的資料夾不是 Git 儲存庫。請選擇 solidworks-glb-showcase 的本機 clone 資料夾。") from exc

    remote = run_command(["git", "remote", "get-url", "origin"], root).strip().lower()
    normalized = remote.removesuffix(".git").replace(":", "/")
    expected = f"{OWNER}/{REPOSITORY}".lower()
    if not normalized.endswith(expected):
        raise UploadError(f"origin 指向的不是預期儲存庫 {OWNER}/{REPOSITORY}。")

    branch = run_command(["git", "branch", "--show-current"], root)
    if branch != BRANCH:
        raise UploadError(f"目前分支是 {branch or '(detached HEAD)'}；請切換到 Pages 使用的 {BRANCH} 分支。")

    dirty = run_command(["git", "status", "--porcelain", "--untracked-files=normal"], root)
    if dirty:
        raise UploadError("本機儲存庫有尚未提交的變更。請先提交或移出這些檔案，再執行上傳。")

    run_command(["gh", "auth", "status"], root)
    return root


def choose_destination(source: Path, repo: Path) -> tuple[Path, bool]:
    candidate = repo / source.name
    if not candidate.exists():
        return candidate, True
    if sha256(source) == sha256(candidate):
        return candidate, False

    stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    suffix = 1
    while True:
        extra = f"_{stamp}" if suffix == 1 else f"_{stamp}_{suffix}"
        candidate = repo / f"{source.stem}{extra}{source.suffix}"
        if not candidate.exists():
            return candidate, True
        suffix += 1


def update_viewer(repo: Path, filename: str) -> None:
    js_path = repo / "src" / "main.js"
    html_path = repo / "index.html"
    js_source = js_path.read_text(encoding="utf-8")
    previous_js = js_source
    pattern = re.compile(r"^const DEFAULT_MODEL_URL = .*?;$", re.MULTILINE)
    replacement = f"const DEFAULT_MODEL_URL = {json.dumps('./' + quote(filename, safe=''))};"
    js_source, count = pattern.subn(replacement, js_source)
    if count != 1:
        raise UploadError("找不到唯一的 DEFAULT_MODEL_URL 設定，未能更新展示頁。")
    default_changed = js_source != previous_js
    if not default_changed:
        return

    html_source = html_path.read_text(encoding="utf-8")

    def next_asset_version(match: re.Match[str]) -> str:
        return f"{match.group(1)}{int(match.group(2)) + 1}{match.group(3)}"

    asset_pattern = re.compile(r"([\"']\./src/(?:main\.js|viewer\.css)\?v=)(\d+)([\"'])")
    if default_changed:
        html_source, version_count = asset_pattern.subn(next_asset_version, html_source)
        if version_count != 2:
            raise UploadError("展示頁的 CSS/JavaScript 版本標記不符合預期，未能更新快取版本。")

    js_path.write_text(js_source, encoding="utf-8", newline="\n")
    html_path.write_text(html_source, encoding="utf-8", newline="\n")


def publish_model(source: Path, repo_folder: Path, log) -> str:
    source = source.expanduser().resolve()
    if not source.is_file() or source.suffix.lower() != ".glb":
        raise UploadError("請選取一個存在的 .glb 檔案。")
    if source.stat().st_size == 0:
        raise UploadError("GLB 檔案是空的，請重新匯出。")
    if source.stat().st_size > MAX_GLB_BYTES:
        raise UploadError("此程式限制單一 GLB 小於 100 MB；請降低網格精細度後再上傳。")

    log("檢查本機 Git、GitHub 登入與 Pages 儲存庫…")
    repo = validate_repository(repo_folder.expanduser().resolve())
    log("同步 GitHub main 分支…")
    run_command(["git", "pull", "--ff-only", "origin", BRANCH], repo, timeout=180)
    ahead = run_command(["git", "rev-list", "--count", f"origin/{BRANCH}..HEAD"], repo)
    if ahead != "0":
        raise UploadError("本機 main 有尚未推送的提交。請先完成 git push，再重新執行上傳工具。")

    destination, should_copy = choose_destination(source, repo)
    copied_file = False
    try:
        if should_copy:
            shutil.copy2(source, destination)
            copied_file = True
            log(f"已加入模型：{destination.name}")
        else:
            log(f"模型內容相同，沿用既有檔案：{destination.name}")
        update_viewer(repo, destination.name)
    except Exception:
        if copied_file:
            destination.unlink(missing_ok=True)
        raise
    run_command(["git", "add", "--", destination.name, "src/main.js", "index.html"], repo)
    changed = subprocess.run(
        ["git", "diff", "--cached", "--quiet"], cwd=repo, check=False
    ).returncode != 0
    if changed:
        safe_title = destination.name.replace("\r", " ").replace("\n", " ")[:80]
        run_command(["git", "commit", "-m", f"Publish GLB review model: {safe_title}"], repo, timeout=180)
        log("已建立提交，正在推送至 GitHub…")
        run_command(["git", "push", "origin", BRANCH], repo, timeout=300)
    else:
        log("展示頁已指向此模型，沒有新的檔案變更需要提交。")

    review_url = f"{PAGES_URL}?{urlencode({'model': destination.name})}"
    log("等待 GitHub Pages 部署…")
    head_sha = run_command(["git", "rev-parse", "HEAD"], repo)
    deadline = time.monotonic() + 180
    while time.monotonic() < deadline:
        build = run_command(
            ["gh", "api", f"repos/{OWNER}/{REPOSITORY}/pages/builds/latest", "--jq", ".commit + \" \" + .status"],
            repo,
            timeout=30,
        )
        build_sha, _, build_status = build.partition(" ")
        if build_status == "built" and build_sha == head_sha:
            log("GitHub Pages 部署完成。")
            return review_url
        time.sleep(4)

    log("GitHub Pages 仍在建置；連結已準備好，稍後即可開啟。")
    return review_url


class UploaderApp:
    def __init__(self, root: tk.Tk) -> None:
        self.root = root
        self.root.title("SolidWorks GLB 一鍵上傳 / REVIEW 連結")
        self.root.geometry("760x570")
        self.root.minsize(650, 480)
        self.events: queue.Queue[tuple[str, str]] = queue.Queue()
        self.busy = False
        self.review_url = ""

        self.glb_var = tk.StringVar()
        self.repo_var = tk.StringVar(value=str(Path(__file__).resolve().parent))
        self.status_var = tk.StringVar(value="選擇 GLB 後，按「上傳並發布」。")

        self._build_ui()
        self.root.protocol("WM_DELETE_WINDOW", self._close)
        self.root.after(100, self._drain_events)

    def _build_ui(self) -> None:
        frame = ttk.Frame(self.root, padding=16)
        frame.pack(fill="both", expand=True)
        ttk.Label(frame, text="上傳新的 GLB 展示模型", font=("Microsoft JhengHei UI", 16, "bold")).pack(anchor="w")
        ttk.Label(
            frame,
            text="模型會保留在公開 Repository；每次上傳都產生固定 REVIEW 連結，舊模型不會被覆蓋。",
            wraplength=700,
        ).pack(anchor="w", pady=(5, 14))

        ttk.Label(frame, text="GLB 檔案").pack(anchor="w")
        glb_row = ttk.Frame(frame)
        glb_row.pack(fill="x", pady=(3, 10))
        ttk.Entry(glb_row, textvariable=self.glb_var).pack(side="left", fill="x", expand=True)
        ttk.Button(glb_row, text="選擇 GLB…", command=self._choose_glb).pack(side="left", padx=(8, 0))

        ttk.Label(frame, text="本機 solidworks-glb-showcase clone 資料夾").pack(anchor="w")
        repo_row = ttk.Frame(frame)
        repo_row.pack(fill="x", pady=(3, 12))
        ttk.Entry(repo_row, textvariable=self.repo_var).pack(side="left", fill="x", expand=True)
        ttk.Button(repo_row, text="瀏覽…", command=self._choose_repo).pack(side="left", padx=(8, 0))

        actions = ttk.Frame(frame)
        actions.pack(fill="x", pady=(0, 10))
        self.publish_button = ttk.Button(actions, text="上傳並發布", command=self._start_publish)
        self.publish_button.pack(side="left")
        self.copy_button = ttk.Button(actions, text="複製 REVIEW 連結", command=self._copy_link, state="disabled")
        self.copy_button.pack(side="left", padx=8)
        ttk.Label(actions, textvariable=self.status_var).pack(side="left", padx=10)

        self.link_entry = ttk.Entry(frame, state="readonly")
        self.link_entry.pack(fill="x", pady=(0, 10))
        self.log_box = tk.Text(frame, height=15, wrap="word", state="disabled", font=("Consolas", 9))
        self.log_box.pack(fill="both", expand=True)
        ttk.Label(frame, text="公開展示提醒：上傳後任何人都可瀏覽或下載此 GLB，請勿上傳機密圖資。", foreground="#9a4b20").pack(anchor="w", pady=(9, 0))

    def _choose_glb(self) -> None:
        path = filedialog.askopenfilename(
            title="選擇要展示的 GLB",
            filetypes=[("GLB 3D 模型", "*.glb"), ("所有檔案", "*.*")],
        )
        if path:
            self.glb_var.set(path)

    def _choose_repo(self) -> None:
        path = filedialog.askdirectory(title="選擇 solidworks-glb-showcase 本機 clone")
        if path:
            self.repo_var.set(path)

    def _append_log(self, message: str) -> None:
        self.log_box.configure(state="normal")
        self.log_box.insert("end", message + "\n")
        self.log_box.see("end")
        self.log_box.configure(state="disabled")

    def _post_log(self, message: str) -> None:
        self.events.put(("log", message))

    def _start_publish(self) -> None:
        if self.busy:
            return
        if not self.glb_var.get().strip():
            messagebox.showinfo("選擇模型", "請先選擇要上傳的 .glb 檔案。")
            return
        if not self.repo_var.get().strip():
            messagebox.showinfo("選擇儲存庫", "請選擇 solidworks-glb-showcase 的本機 clone 資料夾。")
            return

        self.busy = True
        self.publish_button.configure(state="disabled")
        self.copy_button.configure(state="disabled")
        self.status_var.set("正在上傳…")
        source = Path(self.glb_var.get().strip())
        repo = Path(self.repo_var.get().strip())

        def worker() -> None:
            try:
                url = publish_model(source, repo, self._post_log)
                self.events.put(("done", url))
            except Exception as exc:  # Show Git/Python errors in the GUI instead of closing silently.
                self.events.put(("error", str(exc)))

        threading.Thread(target=worker, daemon=True).start()

    def _drain_events(self) -> None:
        try:
            while True:
                kind, value = self.events.get_nowait()
                if kind == "log":
                    self._append_log(value)
                elif kind == "done":
                    self.busy = False
                    self.review_url = value
                    self.publish_button.configure(state="normal")
                    self.copy_button.configure(state="normal")
                    self.status_var.set("完成，可將連結傳給客戶。")
                    self.link_entry.configure(state="normal")
                    self.link_entry.delete(0, "end")
                    self.link_entry.insert(0, value)
                    self.link_entry.configure(state="readonly")
                    self.root.clipboard_clear()
                    self.root.clipboard_append(value)
                    self._append_log("REVIEW 連結已複製到剪貼簿：")
                    self._append_log(value)
                    messagebox.showinfo("發布完成", "GitHub Pages 已發布（或正在完成部署）。REVIEW 連結已複製到剪貼簿。")
                elif kind == "error":
                    self.busy = False
                    self.publish_button.configure(state="normal")
                    self.status_var.set("上傳未完成")
                    self._append_log("錯誤：" + value)
                    messagebox.showerror("上傳未完成", value)
        except queue.Empty:
            pass
        self.root.after(100, self._drain_events)

    def _copy_link(self) -> None:
        if self.review_url:
            self.root.clipboard_clear()
            self.root.clipboard_append(self.review_url)
            self.status_var.set("REVIEW 連結已複製。")

    def _close(self) -> None:
        if self.busy:
            messagebox.showinfo("發布進行中", "上傳或推送尚未完成，請等狀態顯示完成後再關閉視窗。")
            return
        self.root.destroy()


def main() -> None:
    root = tk.Tk()
    UploaderApp(root)
    root.mainloop()


if __name__ == "__main__":
    main()
