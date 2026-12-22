#!/usr/bin/env python3
import os, sys, json, smtplib, ssl
from email.message import EmailMessage
from pathlib import Path
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
plt.rcParams["font.sans-serif"] = ["Noto Sans CJK SC", "Noto Sans CJK JP", "WenQuanYi Zen Hei", "DejaVu Sans"]
plt.rcParams["axes.unicode_minus"] = False

DEFAULT_TO = "1719215144@qq.com,lyhkarlisgodaurora@outlook.com"


def load_report(path):
    with open(path, "r", encoding="utf-8") as f:
        return json.load(f)


def chart_png(data, out_path):
    rows = data.get("modules") or []
    labels = [f"{r.get('cid','')} {r.get('module','')}" for r in rows]
    reads = [r.get("read", 0) or 0 for r in rows]
    pages = [r.get("page", 0) or 0 for r in rows]
    tests = [r.get("test", 0) or 0 for r in rows]
    acc = []
    for r in rows:
        den = r.get("test") or r.get("page") or 0
        num = r.get("testOk") if r.get("test") else r.get("pageOk")
        acc.append(round((num or 0) * 100 / den, 1) if den else 0)

    fig, axes = plt.subplots(1, 2, figsize=(14, max(4, min(12, len(rows) * 0.38 + 1.5))), sharey=True)
    if not rows:
        axes[0].text(0.5, 0.5, "No activity today", ha="center", va="center", transform=axes[0].transAxes)
        axes[0].set_axis_off(); axes[1].set_axis_off()
    else:
        y = list(range(len(labels)))
        axes[0].barh(y, reads, label="Read pages", color="#6aa9d8")
        axes[0].barh(y, pages, left=reads, label="Page checks", color="#4f8fbf")
        axes[0].barh(y, tests, left=[a + b for a, b in zip(reads, pages)], label="Chapter tests", color="#1f5c8b")
        axes[0].set_yticks(y); axes[0].set_yticklabels(labels, fontsize=9)
        axes[0].invert_yaxis(); axes[0].set_title("Today's activity by module")
        axes[0].set_xlabel("Count"); axes[0].legend(fontsize=8, loc="lower right")
        axes[1].barh(y, acc, color=["#2e8b57" if v >= 80 else "#d99a1a" if v >= 60 else "#c0392b" for v in acc])
        axes[1].set_xlim(0, 100); axes[1].set_title("Accuracy (%)"); axes[1].set_xlabel("%")
    fig.suptitle(f"Molecular Biology Daily Report - {data.get('date','')}", fontsize=14)
    fig.tight_layout(rect=[0, 0, 1, 0.96])
    fig.savefig(out_path, dpi=150)
    plt.close(fig)


def report_text(data):
    lines = ["分子生物学今日做题统计", f"日期：{data.get('date','')}", ""]
    t = data.get("totals") or {}
    lines.append(f"今日合计：阅读 {t.get('read',0)} 页；本页自测 {t.get('page',0)} 题（对 {t.get('pageOk',0)}）；章末测试 {t.get('test',0)} 题（对 {t.get('testOk',0)}）。")
    lines.append("")
    rows = data.get("modules") or []
    if not rows:
        lines.append("今日暂无阅读/做题记录。")
    last = None
    for r in rows:
        title = r.get("chapter") or r.get("cid") or ""
        if title != last:
            lines.append(f"【{title}】"); last = title
        bits = []
        if r.get("read"): bits.append(f"阅读 {r.get('read')} 页")
        if r.get("page"): bits.append(f"本页自测 {r.get('page')} 题（对 {r.get('pageOk')}）")
        if r.get("test"): bits.append(f"章末测试 {r.get('test')} 题（对 {r.get('testOk')}）")
        lines.append("- " + (r.get("module") or "") + "：" + "；".join(bits))
    return "\n".join(lines)


def send_one(path):
    data = load_report(path)
    base = Path(path).stem
    png = Path("/tmp") / (base + ".png")
    chart_png(data, png)
    msg = EmailMessage()
    msg["Subject"] = f"分子生物学今日做题统计 - {data.get('date','')} - {base}"
    msg["From"] = os.environ.get("SMTP_USER") or os.environ.get("MAIL_FROM") or ""
    msg["To"] = os.environ.get("MAIL_TO") or DEFAULT_TO
    msg.set_content(report_text(data) + "\n\n附件：JSON 做题记录 + 图表 PNG。")
    msg.add_attachment(Path(path).read_bytes(), maintype="application", subtype="json", filename=Path(path).name)
    msg.add_attachment(png.read_bytes(), maintype="image", subtype="png", filename=png.name)

    host = os.environ.get("SMTP_HOST") or "smtp.qq.com"
    port = int(os.environ.get("SMTP_PORT") or "465")
    user = os.environ.get("SMTP_USER")
    pw = os.environ.get("SMTP_PASS")
    if not user or not pw:
        raise RuntimeError("缺少 SMTP_USER / SMTP_PASS secrets，无法发送邮件")
    ctx = ssl.create_default_context()
    if port == 465:
        with smtplib.SMTP_SSL(host, port, context=ctx, timeout=60) as s:
            s.login(user, pw)
            s.send_message(msg)
    else:
        with smtplib.SMTP(host, port, timeout=60) as s:
            s.ehlo(); s.starttls(context=ctx); s.ehlo(); s.login(user, pw)
            s.send_message(msg)
    print(f"sent {path} -> {msg['To']}")


def main():
    files = [x for x in sys.argv[1:] if x.lower().endswith(".json")]
    if not files:
        root = Path("reports")
        files = [str(p) for p in sorted(root.rglob("*.json"))] if root.exists() else []
    if not files:
        print("no report json files")
        return 0
    for f in files:
        send_one(f)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
