import { useMemo, useState } from "react";
import { convertFileSrc } from "@tauri-apps/api/core";
import { openPath } from "@tauri-apps/plugin-opener";

type ImageResult = { path: string; title: string; hint: string; qr: boolean; revision: number };
type Results = { image?: ImageResult; progress?: number };

function localImage(input: unknown) {
  if (typeof input !== "string" || input.length > 4096 || !/^[a-z]:[\\/]/i.test(input)) return;
  const path = input.replace(/\//g, "\\");
  if (/[<>:"|?*\x00-\x1f]/.test(path.slice(2)) || path.split("\\").includes("..")) return;
  if (/\.(?:png|jpe?g|gif|webp)$/i.test(path)) return path;
}

// Legacy output is an adapter; scripts never supply HTML or actions to execute.
function readLine(result: Results, raw: string, revision: number) {
  const line = raw.trim();
  if (line.startsWith("QR image:") || line.startsWith("QR latest image:")) {
    const path = localImage(line.match(/[a-z]:[\\/].+?\.png(?=$|[\s'"),])/i)?.[0]);
    if (path) result.image = {
      path, qr: true, revision, title: "Telegram 登录二维码",
      hint: "请用手机 Telegram：设置 → 设备 → 连接桌面设备，扫码后在手机上确认登录。",
    };
    return;
  }
  if (!line.startsWith("@swb:") || line.length > 8192) return;
  try {
    const data = JSON.parse(line.slice(5));
    if (data?.type === "progress" && Number.isFinite(data.value)) {
      result.progress = Math.max(0, Math.min(100, data.value));
    } else if (data?.type === "image" || data?.type === "qrcode") {
      const path = localImage(data.path);
      if (!path) return;
      const qr = data.type === "qrcode";
      const label = typeof data.title === "string" ? data.title.trim().slice(0, 100) : "";
      result.image = { path, qr, revision, title: label || (qr ? "二维码" : "图片预览"), hint: "" };
    }
  } catch { /* A partial or malformed event remains visible as plain output. */ }
}

export function parseResults(output: string): Results {
  const result: Results = {};
  for (const match of output.matchAll(/^[ \t]*(?:QR (?:latest )?image:|@swb:)[^\r\n]*/gm)) {
    readLine(result, match[0], match.index ?? 0);
  }
  return result;
}

function ImagePreview({ image }: { image: ImageResult }) {
  const [error, setError] = useState("");
  let url: string | undefined;
  try { url = `${convertFileSrc(image.path)}?v=${image.revision}`; } catch { /* outside Tauri */ }
  return <div className="qr-preview-card">
    <div className="qr-preview-copy">
      <strong>{image.title}</strong>
      {image.hint && <span>{image.hint}</span>}
      <code>{image.path}</code>
      {(!url || error) && <span role="status">{error || "无法预览，请手动打开图片。"}</span>}
    </div>
    <div className="qr-preview-actions">
      {url && <img className="qr-preview-image" src={url} alt={image.title}
        onError={() => setError("图片不可用或已过期，请检查文件。")}/>}
      <button type="button" className="secondary-button compact-button"
        onClick={() => void openPath(image.path).catch(() => setError("无法打开，请检查图片路径。"))}>
        {image.qr ? "打开二维码图片" : "打开图片"}
      </button>
    </div>
  </div>;
}

export function TerminalOutputView({ output, emptyText, stream }: {
  output: string; emptyText: string; stream: "stdout" | "stderr";
}) {
  const { image, progress } = useMemo<Results>(() => stream === "stdout" ? parseResults(output) : {}, [output, stream]);
  return <div className={`terminal-output-wrap ${stream}`}>
    {image && <ImagePreview key={`${image.path}:${image.revision}`} image={image} />}
    {progress !== undefined && <label>进度 <progress value={progress} max={100} /> {progress}%</label>}
    <pre className={`terminal-output ${stream}`}>{output || emptyText}</pre>
  </div>;
}
