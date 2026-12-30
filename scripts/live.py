"""Loopback-only speech service for the Yingchang console. No text or audio is stored here."""

import argparse
import asyncio
import base64
import json
import logging
import re
import subprocess
import unicodedata
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent
WEIGHTS = ROOT.parent / "运行组件/voice"
MEDIA = ROOT / "面试视频"
HOST = "127.0.0.1"
VERSION = "yingchang-studio-bundle-1"


def normalize(text):
    value = unicodedata.normalize("NFKC", text)
    value = re.sub(r"\s+", " ", value)
    value = re.sub(r"(?<=\d),(?=\d{3}(?!\d))", "", value)
    value = re.sub(r"[¥￥]\s*(\d+(?:\.\d+)?)(?![\d.])\s*元?", r"\1元", value)
    value = re.sub(
        r"(\d{1,2}):(\d\d)",
        lambda m: m[1] + "点" + (m[2] + "分" if m[2] != "00" else ""),
        value,
    )
    digits = str.maketrans("0123456789", "零一二三四五六七八九")
    value = re.sub(r"\d{4}(?=年)|\d{7,}", lambda m: m[0].translate(digits), value)
    value = re.sub(r"(\d+(?:\.\d+)?)%", r"百分之\1", value)
    value = re.sub(r"(?<=\d)[~\-—](?=\d)", "到", value)
    value = (
        value.replace("&", "和")
        .replace("+", "加")
        .replace("@", "艾特")
        .replace("×", "乘")
        .replace("=", "等于")
        .replace("℃", "摄氏度")
    )
    value = re.sub(r"(?<=\d)°C", "摄氏度", value)
    # Keep emoji and ornamental symbols in the original caption, away from G2P.
    return "".join(
        c for c in value if c.isalnum() or c in " ,.:;!?。，、…'’（）()《》“”"
    ).strip()


class Speech:
    def __init__(self):
        import jieba
        import misaki
        import numpy as np
        import onnxruntime as ort
        from misaki.zh import ZHG2P

        jieba.setLogLevel(logging.ERROR)
        lex = Path(misaki.__file__).parent / "data"
        self.words = json.loads((lex / "us_silver.json").read_text())
        self.words.update(json.loads((lex / "us_gold.json").read_text()))
        self.words.update(
            {
                "iphone": "ˈIfOn",
                "ipad": "ˈIpæd",
                "chatgpt": "ʧˈæt ʤˈi pˈi tˈi",
                "wechat": "wˈiʧæt",
                "abby": "ˈæbi",
                "app": "ˈæp",
            }
        )
        self.g2p = ZHG2P(version="1.1", en_callable=self.english)
        opt = ort.SessionOptions()
        opt.intra_op_num_threads = 4
        opt.inter_op_num_threads = 1
        opt.add_session_config_entry("session.intra_op.allow_spinning", "0")
        self.net = ort.InferenceSession(
            str(WEIGHTS / "voice.onnx"), opt, providers=["CPUExecutionProvider"]
        )
        self.vocab = json.loads((WEIGHTS / "tokenizer.json").read_text())["model"][
            "vocab"
        ]
        self.style = np.fromfile(WEIGHTS / "zf_021.bin", "<f").reshape(-1, 256)
        self.generate("你好，欢迎来到直播间。")

    def english(self, text):
        sounds = []
        for word in re.findall("[a-zA-Z]+(?:'[a-zA-Z]+)?", text):
            phones = self.words.get(word) or self.words.get(word.lower())
            if isinstance(phones, dict):
                phones = phones.get("DEFAULT")
            if not phones:
                phones = " ".join(
                    self.words.get(ch.upper(), ch.lower())
                    for ch in word
                    if ch.isalpha()
                )
            sounds.append(phones)
        return " ".join(sounds)

    def generate(self, text):
        import numpy as np

        clean = normalize(text)
        raw = self.g2p(clean)[0]
        if "❓" in raw:
            raise ValueError("Unsupported pronunciation")
        phones = "".join(c for c in raw if c in self.vocab and c != "$")
        if not 1 <= len(phones) <= 505 or not re.search(
            r"[A-Za-z\u0250-\u02af\u3105-\u312d\u4e00-\u9fff]", phones
        ):
            raise ValueError("No pronounceable text")
        ids = np.array([[0, *[self.vocab[c] for c in phones], 0]], np.int64)
        x, d = self.net.run(
            None,
            {
                "input_ids": ids,
                "style": self.style[len(phones) - 1 : len(phones)],
                "speed": np.array([1.095], np.float32),
            },
        )
        # Duration units from the same forward pass are aligned to the original 24 kHz clock.
        if d.size != ids.size or not np.isfinite(x).all():
            raise ValueError("Invalid audio")
        onset = np.flatnonzero(abs(x) > 0.007)
        if not len(onset):
            raise ValueError("Empty audio")
        left = max(0, int(onset[0]) - 1560)
        right = min(len(x), int(onset[-1]) + 2520)
        pcm = x[left:right].copy()
        pcm *= min(2.6, 0.92 / max(0.01, float(np.max(abs(pcm)))))
        ramp = np.linspace(0, 1, min(216, len(pcm) // 2))
        pcm[: len(ramp)] *= ramp
        pcm[-len(ramp) :] *= ramp[::-1]
        end = (np.cumsum(d) * (len(x) / d.sum())).round().astype(int) - left
        return {
            "phones": "$" + phones + "$",
            "ends": end.tolist(),
            "rate": 24000,
            "audio": base64.b64encode((pcm * 32767).astype("<i2")).decode(),
        }


def launch():
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=18826)
    parser.add_argument("--open", action="store_true")
    parser.add_argument("--html", type=Path, default=MEDIA / "映场-视频导播台.html")
    args = parser.parse_args()
    address = f"{HOST}:{args.port}"
    base = "http://" + address

    def show():
        if (
            args.open
            and subprocess.run(
                ["open", "-a", "Google Chrome", base], check=False, capture_output=True
            ).returncode
        ):
            subprocess.run(["open", base], check=False)

    try:
        with urllib.request.build_opener(urllib.request.ProxyHandler({})).open(
            base + "/health", timeout=1
        ) as r:
            if r.read(80).decode() == VERSION:
                show()
                return
    except OSError:
        pass
    from aiohttp import web

    print("正在加载本机中文语音与发音词典…", flush=True)
    speech = Speech()
    pool = ThreadPoolExecutor(max_workers=1)
    if not args.html.is_file():
        default = ROOT / "output/映场-试播体验版.html"
        if not default.is_file():
            raise SystemExit("请先生成试播页面")
        args.html = default
    static = {"/live": args.html}
    if (MEDIA / "片库.json").exists():
        for item in json.loads((MEDIA / "片库.json").read_text()):
            path = (MEDIA / item["src"]).resolve()
            if (
                path.is_relative_to((MEDIA / "竖屏短片").resolve())
                and path.suffix == ".mp4"
            ):
                static["/" + item["src"]] = path

    @web.middleware
    async def local(request, handler):
        if request.host != address:
            raise web.HTTPForbidden()
        result = await handler(request)
        result.headers.update(
            {
                "X-Frame-Options": "DENY",
                "Cache-Control": "no-store",
                "X-Content-Type-Options": "nosniff",
            }
        )
        return result

    async def file(request):
        if request.path == "/":
            raise web.HTTPFound("/live")
        if request.path == "/favicon.ico":
            return web.Response(status=204)
        if request.path == "/health":
            return web.Response(text=VERSION)
        if request.path not in static:
            raise web.HTTPNotFound()
        return web.FileResponse(static[request.path])

    async def speak(request):
        if (
            request.headers.get("Origin") != base
            or request.content_type != "application/json"
        ):
            raise web.HTTPForbidden()
        try:
            body = await request.json()
            value = body["text"]
            if not isinstance(value, str) or not 1 <= len(value.strip()) <= 64:
                raise ValueError()
            result = await asyncio.get_running_loop().run_in_executor(
                pool, speech.generate, value
            )
        except (KeyError, ValueError, TypeError, OverflowError, IndexError):
            raise web.HTTPUnprocessableEntity() from None
        return web.json_response(result)

    async def start():
        app = web.Application(middlewares=[local], client_max_size=2048)
        app.router.add_post("/api/speak", speak)
        app.router.add_get("/{name:.*}", file)
        runner = web.AppRunner(app, access_log=None, handler_cancellation=True)
        await runner.setup()
        try:
            await web.TCPSite(runner, HOST, args.port).start()
            print(
                f"小映已就绪  {base}\n请保留此窗口。按 Control+C 停止服务。", flush=True
            )
            show()
            await asyncio.Event().wait()
        finally:
            await runner.cleanup()

    try:
        asyncio.run(start())
    except KeyboardInterrupt:
        pass
    finally:
        pool.shutdown(cancel_futures=True)


if __name__ == "__main__":
    launch()
