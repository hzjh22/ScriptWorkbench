import type { TaskReliabilityPolicy } from "../types";
import { ChoiceField } from "./SafeFields";

const modes = [
  { value: "allow", label: "允许并发" },
  { value: "reject", label: "已有运行时拒绝" },
  { value: "stop_existing", label: "停止旧运行" },
];

const numbers = [
  ["timeoutSeconds", "超时秒数", "0 表示不限时"],
  ["retryCount", "失败重试次数", "0–10 次"],
  ["retryDelaySeconds", "重试间隔秒数", "每次重试前等待"],
] as const;

export function RunPolicyEditor({ policy, onChange }: {
  policy: TaskReliabilityPolicy;
  onChange: (value: TaskReliabilityPolicy) => void;
}) {
  const summary = [
    policy.timeoutSeconds ? `${policy.timeoutSeconds} 秒超时` : "不限时",
    policy.retryCount ? `重试 ${policy.retryCount} 次，间隔 ${policy.retryDelaySeconds} 秒` : "不重试",
    modes.find((option) => option.value === policy.concurrencyPolicy)?.label,
    policy.outputEncoding === "gbk" ? "GBK" : "UTF-8",
  ].join(" · ");
  return (
    <details className="fold-panel">
      <summary>运行策略 · {summary}</summary>
      <div className="policy-controls">
        <div className="reliability-grid">
          {numbers.map(([key, label, hint]) => (
            <label key={key} className="field">
              <span>{label}</span>
              <input className="text-input" type="number" aria-label={label} min={0}
                max={key === "retryCount" ? 10 : undefined}
                disabled={key === "retryDelaySeconds" && !policy.retryCount}
                value={policy[key]}
                onChange={(event) => {
                  const n = Math.max(0, Math.trunc(event.currentTarget.valueAsNumber || 0));
                  onChange({ ...policy, [key]: key === "retryCount" ? Math.min(n, 10) : n });
                }} />
              <small className="muted">{hint}</small>
            </label>
          ))}
        </div>
        <div className="field">
          <span>并发策略</span>
          <ChoiceField options={modes} value={policy.concurrencyPolicy}
            onChange={(value) => onChange({ ...policy, concurrencyPolicy: value as TaskReliabilityPolicy["concurrencyPolicy"] })} />
        </div>
        <div className="field">
          <span>输出编码</span>
          <ChoiceField options={[{value: "utf8", label: "UTF-8"}, {value: "gbk", label: "GBK / 中文 Windows"}]}
            value={policy.outputEncoding}
            onChange={(value) => onChange({ ...policy, outputEncoding: value as TaskReliabilityPolicy["outputEncoding"] })} />
        </div>
      </div>
    </details>
  );
}
