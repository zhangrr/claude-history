import { Bot, Play, Pause, ArrowRight, RefreshCw } from "lucide-react";

interface TaskInput {
  description: string;
  prompt: string;
  subagent_type: string;
  model?: string;
  run_in_background?: boolean;
  resume?: string;
}

interface TaskRendererProps {
  input: TaskInput;
}

function getAgentColor(agentType: string): string {
  const type = agentType.toLowerCase();
  if (type === "explore") {
    return "text-[var(--system-teal)]";
  }
  if (type === "plan") {
    return "text-[var(--system-purple)]";
  }
  if (type === "claude-code-guide") {
    return "text-[var(--system-orange)]";
  }
  if (type === "general-purpose") {
    return "text-[var(--system-green)]";
  }
  return "text-[var(--system-blue)]";
}

function getAgentBgColor(agentType: string): string {
  const type = agentType.toLowerCase();
  if (type === "explore") {
    return "bg-[var(--system-teal)]/10 border-[var(--system-teal)]/20";
  }
  if (type === "plan") {
    return "bg-[var(--system-purple)]/10 border-[var(--system-purple)]/20";
  }
  if (type === "claude-code-guide") {
    return "bg-[var(--system-orange)]/10 border-[var(--system-orange)]/20";
  }
  if (type === "general-purpose") {
    return "bg-[var(--system-green)]/10 border-[var(--system-green)]/20";
  }
  return "bg-[var(--system-blue)]/10 border-[var(--system-blue)]/20";
}

export function TaskRenderer(props: TaskRendererProps) {
  const { input } = props;

  if (!input) {
    return null;
  }

  const agentColor = getAgentColor(input.subagent_type);
  const agentBgColor = getAgentBgColor(input.subagent_type);

  return (
    <div className="w-full mt-2">
      <div className="bg-white border border-[var(--separator)] rounded-xl overflow-hidden shadow-sm">
        <div className="flex items-center gap-2 px-3 py-2 border-b border-[var(--separator)] bg-white">
          <Bot size={14} className={agentColor} />
          <span className={`text-xs font-medium ${agentColor}`}>
            {input.subagent_type}
          </span>
          {input.description && (
            <>
              <ArrowRight size={10} className="text-[var(--label-tertiary)]" />
              <span className="text-xs text-[var(--label-secondary)]">{input.description}</span>
            </>
          )}
          <div className="flex items-center gap-1.5 ml-auto">
            {input.resume && (
              <span className="inline-flex items-center gap-1 text-[10px] text-[var(--label-secondary)] bg-[var(--fill-secondary)] px-1.5 py-0.5 rounded">
                <RefreshCw size={10} />
                resume
              </span>
            )}
            {input.run_in_background && (
              <span className="inline-flex items-center gap-1 text-[10px] text-[var(--label-secondary)] bg-[var(--fill-secondary)] px-1.5 py-0.5 rounded">
                <Pause size={10} />
                background
              </span>
            )}
            {input.model && (
              <span className="text-[10px] text-[var(--label-secondary)] bg-[var(--fill-secondary)] px-1.5 py-0.5 rounded">
                {input.model}
              </span>
            )}
          </div>
        </div>
        <div className="p-3">
          <div
            className={`flex items-start gap-2 px-3 py-2 rounded-lg border ${agentBgColor}`}
          >
            <Play size={12} className={`${agentColor} mt-0.5 flex-shrink-0`} />
            <p className="text-xs text-[var(--label-primary)] leading-relaxed whitespace-pre-wrap">
              {input.prompt}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}