import { Search, FileText, FolderOpen } from "lucide-react";
import { CopyButton } from "./copy-button";

interface GrepInput {
  pattern: string;
  path?: string;
  glob?: string;
  type?: string;
}

interface GlobInput {
  pattern: string;
  path?: string;
}

interface GrepRendererProps {
  input: GrepInput;
}

interface GlobRendererProps {
  input: GlobInput;
}

interface SearchResultRendererProps {
  content: string;
  isFileList?: boolean;
}

export function GrepRenderer(props: GrepRendererProps) {
  const { input } = props;

  if (!input || !input.pattern) {
    return null;
  }

  return (
    <div className="w-full mt-2">
      <div className="bg-white border border-[var(--separator)] rounded-xl overflow-hidden shadow-sm">
        <div className="flex items-center gap-2 px-3 py-2 border-b border-[var(--separator)] bg-white">
          <Search size={14} className="text-[var(--system-orange)]" />
          <span className="text-xs font-medium text-[var(--label-primary)]">Search</span>
        </div>
        <div className="p-3 space-y-2">
          <div className="flex items-center gap-2">
            <span className="text-xs text-[var(--label-secondary)]">Pattern:</span>
            <code className="text-xs font-mono text-[var(--system-orange)] bg-[var(--system-orange)]/10 px-1.5 py-0.5 rounded">
              {input.pattern}
            </code>
          </div>
          {input.path && (
            <div className="flex items-center gap-2">
              <span className="text-xs text-[var(--label-secondary)]">Path:</span>
              <span className="text-xs font-mono text-[var(--label-primary)]">{input.path}</span>
            </div>
          )}
          {input.glob && (
            <div className="flex items-center gap-2">
              <span className="text-xs text-[var(--label-secondary)]">Glob:</span>
              <span className="text-xs font-mono text-[var(--label-primary)]">{input.glob}</span>
            </div>
          )}
          {input.type && (
            <div className="flex items-center gap-2">
              <span className="text-xs text-[var(--label-secondary)]">Type:</span>
              <span className="text-xs font-mono text-[var(--label-primary)]">{input.type}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function GlobRenderer(props: GlobRendererProps) {
  const { input } = props;

  if (!input || !input.pattern) {
    return null;
  }

  return (
    <div className="w-full mt-2">
      <div className="bg-white border border-[var(--separator)] rounded-xl overflow-hidden shadow-sm">
        <div className="flex items-center gap-2 px-3 py-2 border-b border-[var(--separator)] bg-white">
          <FolderOpen size={14} className="text-[var(--system-teal)]" />
          <span className="text-xs font-medium text-[var(--label-primary)]">Find Files</span>
        </div>
        <div className="p-3 space-y-2">
          <div className="flex items-center gap-2">
            <span className="text-xs text-[var(--label-secondary)]">Pattern:</span>
            <code className="text-xs font-mono text-[var(--system-teal)] bg-[var(--system-teal)]/10 px-1.5 py-0.5 rounded">
              {input.pattern}
            </code>
          </div>
          {input.path && (
            <div className="flex items-center gap-2">
              <span className="text-xs text-[var(--label-secondary)]">Path:</span>
              <span className="text-xs font-mono text-[var(--label-primary)]">{input.path}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function SearchResultRenderer(props: SearchResultRendererProps) {
  const { content, isFileList } = props;

  if (!content || content.trim().length === 0) {
    return (
      <div className="w-full mt-2">
        <div className="flex items-center gap-2 px-3 py-2 bg-[var(--bg-secondary)] border border-[var(--separator)] rounded-xl">
          <Search size={14} className="text-[var(--label-secondary)]" />
          <span className="text-xs text-[var(--label-secondary)]">No matches found</span>
        </div>
      </div>
    );
  }

  const lines = content.split("\n").filter((l) => l.trim());
  const maxLines = 25;
  const truncated = lines.length > maxLines;
  const displayLines = truncated ? lines.slice(0, maxLines) : lines;

  if (isFileList) {
    return (
      <div className="w-full mt-2">
        <div className="bg-[var(--bg-elevated)] border border-[var(--separator)] rounded-xl overflow-hidden shadow-sm">
          <div className="flex items-center gap-2 px-3 py-2 border-b border-[var(--separator)] bg-[var(--bg-secondary)]">
            <FolderOpen size={14} className="text-[var(--system-teal)]" />
            <span className="text-xs font-medium text-[var(--label-primary)]">Files Found</span>
            <span className="text-xs text-[var(--label-secondary)] ml-auto">{lines.length} files</span>
          </div>
          <div className="overflow-y-auto max-h-60">
            <ul className="divide-y divide-[var(--separator)]">
              {displayLines.map((line, index) => (
                <li key={index} className="group flex items-center gap-2 px-3 py-1.5 hover:bg-[var(--fill-primary)]">
                  <FileText size={12} className="text-[var(--label-tertiary)] flex-shrink-0" />
                  <span className="text-xs font-mono text-[var(--label-primary)] truncate flex-1">{line}</span>
                  <div className="opacity-0 group-hover:opacity-100 transition-opacity">
                    <CopyButton text={line} />
                  </div>
                </li>
              ))}
            </ul>
            {truncated && (
              <div className="px-3 py-2 text-xs text-[var(--label-secondary)] border-t border-[var(--separator)]">
                ... {lines.length - maxLines} more files
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full mt-2">
      <div className="bg-white border border-[var(--separator)] rounded-xl overflow-hidden shadow-sm">
        <div className="flex items-center gap-2 px-3 py-2 border-b border-[var(--separator)] bg-white">
          <Search size={14} className="text-[var(--system-orange)]" />
          <span className="text-xs font-medium text-[var(--label-primary)]">Results</span>
          <span className="text-xs text-[var(--label-secondary)] ml-auto">{lines.length} matches</span>
        </div>
        <div className="overflow-x-auto max-h-80 overflow-y-auto">
          <pre className="text-xs font-mono p-3 text-[var(--label-primary)] whitespace-pre-wrap bg-transparent">
            {displayLines.join("\n")}
            {truncated && (
              <div className="text-[var(--label-tertiary)] mt-2 pt-2 border-t border-[var(--separator)]">
                ... {lines.length - maxLines} more matches
              </div>
            )}
          </pre>
        </div>
      </div>
    </div>
  );
}