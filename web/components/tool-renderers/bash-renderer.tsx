import { Terminal, Play, AlertTriangle, CheckCircle2, Copy, Check } from "lucide-react";
import { useState } from "react";

interface BashInput {
  command: string;
  description?: string;
  timeout?: number;
}

interface BashRendererProps {
  input: BashInput;
}

interface BashResultRendererProps {
  content: string;
  isError?: boolean;
}

export function BashRenderer(props: BashRendererProps) {
  const { input } = props;
  const [copied, setCopied] = useState(false);

  if (!input || !input.command) {
    return null;
  }

  const command = input.command;
  const description = input.description;

  const handleCopy = () => {
    navigator.clipboard.writeText(command);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="w-full mt-2">
      <div className="bg-white border border-[var(--separator)] rounded-xl overflow-hidden shadow-sm">
        <div className="flex items-center gap-2 px-3 py-2 border-b border-[var(--separator)] bg-white">
          <Terminal size={14} className="text-[var(--system-green)]" />
          <span className="text-xs font-medium text-[var(--label-primary)]">Command</span>
          {description && (
            <span className="text-xs text-[var(--label-secondary)] truncate ml-1">— {description}</span>
          )}
          <button
            onClick={handleCopy}
            className="ml-auto p-1 hover:bg-[var(--fill-primary)] rounded transition-colors"
            title="Copy command"
          >
            {copied ? (
              <Check size={12} className="text-[var(--system-green)]" />
            ) : (
              <Copy size={12} className="text-[var(--label-tertiary)]" />
            )}
          </button>
        </div>
        <div className="p-3 overflow-x-auto">
          <div className="flex items-start gap-2">
            <pre className="text-xs font-mono m-0 p-0 bg-transparent! text-[var(--label-primary)] whitespace-pre-wrap break-all">
              {command}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
}

export function BashResultRenderer(props: BashResultRendererProps) {
  const { content, isError } = props;

  if (!content || content.trim().length === 0) {
    return (
      <div className="w-full mt-2">
        <div className="flex items-center gap-2 px-3 py-2 bg-[var(--bg-secondary)] border border-[var(--separator)] rounded-xl">
          <CheckCircle2 size={14} className="text-[var(--system-teal)]" />
          <span className="text-xs text-[var(--label-secondary)]">Command completed successfully (no output)</span>
        </div>
      </div>
    );
  }

  const lines = content.split("\n");
  const maxLines = 30;
  const truncated = lines.length > maxLines;
  const displayLines = truncated ? lines.slice(0, maxLines) : lines;

  return (
    <div className="w-full mt-2">
      <div
        className={`border rounded-xl overflow-hidden shadow-sm ${isError
            ? "bg-[var(--system-red)]/5 border-[var(--system-red)]/20"
            : "bg-[var(--bg-elevated)] border-[var(--separator)]"
        }`}
      >
        <div
                    className={`flex items-center gap-2 px-3 py-2 border-b ${
                      isError ? "border-[var(--system-red)]/20 bg-[var(--system-red)]/5" : "border-[var(--separator)] bg-white"
                    }`}
        >
          {isError ? (
            <>
              <AlertTriangle size={14} className="text-[var(--system-red)]" />
              <span className="text-xs font-medium text-[var(--system-red)]">Error Output</span>
            </>
          ) : (
            <>
              <Play size={14} className="text-[var(--system-teal)]" />
              <span className="text-xs font-medium text-[var(--label-primary)]">Output</span>
            </>
          )}
          <span className="text-xs text-[var(--label-secondary)] ml-auto">{lines.length} lines</span>
        </div>
        <div className="overflow-x-auto max-h-80 overflow-y-auto">
          <pre
            className={`text-xs font-mono p-3 whitespace-pre-wrap break-all ${isError ? "text-[var(--system-red)]" : "text-[var(--label-primary)]"}`}
          >
            {displayLines.join("\n")}
            {truncated && (
              <div className="text-[var(--label-tertiary)] mt-2 pt-2 border-t border-[var(--separator)]">
                ... {lines.length - maxLines} more lines
              </div>
            )}
          </pre>
        </div>
      </div>
    </div>
  );
}