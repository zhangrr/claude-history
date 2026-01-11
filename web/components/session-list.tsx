import { useState, useMemo, memo, useRef } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import type { Session } from "@claude-run/api";
import { formatTime } from "../utils";
import { Search, X } from "lucide-react";

interface SessionListProps {
  sessions: Session[];
  selectedSession: string | null;
  onSelectSession: (sessionId: string) => void;
  loading?: boolean;
}

const SessionList = memo(function SessionList(props: SessionListProps) {
  const { sessions, selectedSession, onSelectSession, loading } = props;
  const [search, setSearch] = useState("");
  const parentRef = useRef<HTMLDivElement>(null);

  const filteredSessions = useMemo(() => {
    if (!search.trim()) {
      return sessions;
    }
    const query = search.toLowerCase();
    return sessions.filter(
      (s) =>
        s.display.toLowerCase().includes(query) ||
        s.projectName.toLowerCase().includes(query)
    );
  }, [sessions, search]);

  const virtualizer = useVirtualizer({
    count: filteredSessions.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 76,
    overscan: 10,
    measureElement: (element) => element.getBoundingClientRect().height,
  });

  return (
    <div className="h-full overflow-hidden bg-[var(--bg-secondary)] flex flex-col">
      <div className="px-3 py-2 border-b border-[var(--separator)]">
        <div className="flex items-center gap-2 text-[var(--label-primary)] bg-[var(--bg-primary)] border border-[var(--separator)] rounded-lg px-3 py-2 shadow-sm focus-within:ring-2 focus-within:ring-[var(--accent-ring)] focus-within:border-[var(--accent-solid)] transition-all">
          <Search className="w-4 h-4 flex-shrink-0 text-[var(--label-secondary)]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search sessions..."
            className="flex-1 bg-transparent text-sm text-[var(--label-primary)] placeholder-[var(--label-tertiary)] focus:outline-none font-medium"
          />
          {search && (
            <button
              onClick={() => setSearch("")}
              className="text-[var(--label-tertiary)] hover:text-[var(--label-secondary)] transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      <div ref={parentRef} className="flex-1 overflow-y-auto">
        {loading ? (
          <div className="flex items-center justify-center py-8">
            <svg
              className="w-5 h-5 text-[var(--accent-solid)] animate-spin"
              fill="none"
              viewBox="0 0 24 24"
            >
              <circle
                className="opacity-25"
                cx="12"
                cy="12"
                r="10"
                stroke="currentColor"
                strokeWidth="4"
              />
              <path
                className="opacity-75"
                fill="currentColor"
                d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
              />
            </svg>
          </div>
        ) : filteredSessions.length === 0 ? (
          <div className="py-12 flex flex-col items-center justify-center text-center px-4">
             <div className="w-12 h-12 bg-[var(--fill-primary)] rounded-full flex items-center justify-center mb-3">
               <Search className="w-5 h-5 text-[var(--label-tertiary)]" />
             </div>
             <p className="text-sm text-[var(--label-secondary)] font-medium">
               {search ? "No matches found" : "No sessions yet"}
             </p>
             {search && (
               <p className="text-xs text-[var(--label-tertiary)] mt-1">
                 Try adjusting your search terms
               </p>
             )}
          </div>
        ) : (
          <div
            style={{
              height: `${virtualizer.getTotalSize()}px`,
              width: "100%",
              position: "relative",
            }}
          >
            {virtualizer.getVirtualItems().map((virtualItem) => {
              const session = filteredSessions[virtualItem.index];
              const isSelected = selectedSession === session.id;
              
              return (
                <button
                  key={session.id}
                  data-index={virtualItem.index}
                  ref={virtualizer.measureElement}
                  onClick={() => onSelectSession(session.id)}
                  style={{
                    position: "absolute",
                    top: 0,
                    left: 0,
                    width: "100%",
                    transform: `translateY(${virtualItem.start}px)`,
                  }}
                  className={`px-4 py-3.5 text-left transition-all duration-200 overflow-hidden border-b border-[var(--separator)] group ${
                    isSelected
                      ? "bg-[var(--bg-primary)] shadow-sm z-10 border-l-[3px] border-l-[var(--accent-solid)] pl-[13px]"
                      : "hover:bg-[var(--fill-primary)] border-l-[3px] border-l-transparent pl-[13px]"
                  }`}
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md ${
                      isSelected 
                        ? "bg-[var(--accent-solid)] text-white shadow-sm" 
                        : "bg-[var(--fill-secondary)] text-[var(--label-primary)]"
                    }`}>
                      {session.projectName}
                    </span>
                    <span className={`text-[10px] font-mono font-medium ${
                      isSelected ? "text-[var(--accent-solid)]" : "text-[var(--label-secondary)]"
                    }`}>
                      {formatTime(session.timestamp)}
                    </span>
                  </div>
                  <p className={`text-[13px] leading-snug line-clamp-2 break-words font-semibold ${
                    isSelected ? "text-[var(--label-primary)]" : "text-[var(--label-secondary)] group-hover:text-[var(--label-primary)]"
                  }`}>
                    {session.display}
                  </p>
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className="px-3 py-3 border-t border-[var(--separator)] bg-[var(--bg-secondary)]">
        <div className="text-[11px] text-[var(--label-secondary)] text-center font-bold tracking-wide uppercase">
          {sessions.length} session{sessions.length !== 1 ? "s" : ""}
        </div>
      </div>
    </div>
  );
});

export default SessionList;