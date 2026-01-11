import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import type { Session } from "@claude-run/api";
import { PanelLeft, Copy, Check, ChevronDown, X } from "lucide-react";
import { formatTime } from "./utils";
import SessionList from "./components/session-list";
import SessionView from "./components/session-view";
import { useEventSource } from "./hooks/use-event-source";

interface SessionHeaderProps {
  session: Session;
  copied: boolean;
  onCopyResumeCommand: (sessionId: string, projectPath: string) => void;
}

function SessionHeader(props: SessionHeaderProps) {
  const { session, copied, onCopyResumeCommand } = props;

  return (
    <>
      <div className="flex items-center gap-3 min-w-0 flex-1">
        <span className="text-sm text-[var(--label-primary)] truncate max-w-xs font-bold">
          {session.display}
        </span>
        <span className="text-xs text-[var(--label-primary)] font-medium bg-[var(--fill-secondary)] px-2 py-0.5 rounded-full shrink-0">
          {session.projectName}
        </span>
        <span className="text-xs text-[var(--label-secondary)] font-mono font-medium shrink-0">
          {formatTime(session.timestamp)}
        </span>
      </div>
      <button
        onClick={() => onCopyResumeCommand(session.id, session.project)}
        className="flex items-center gap-2 px-3 py-2 text-xs text-white bg-[var(--accent-solid)] hover:bg-[var(--accent-solid-hover)] rounded-full transition-colors duration-200 cursor-pointer shrink-0 shadow-sm"
        title="Copy resume command to clipboard"
      >
        {copied ? (
          <>
            <Check className="w-3.5 h-3.5 text-white" />
            <span className="text-white font-medium">Copied!</span>
          </>
        ) : (
          <>
            <Copy className="w-3.5 h-3.5" />
            <span className="font-medium">Copy Resume Command</span>
          </>
        )}
      </button>
    </>
  );
}

function App() {
  const [sessions, setSessions] = useState<Session[]>([]);
  const [projects, setProjects] = useState<string[]>([]);
  const [selectedProject, setSelectedProject] = useState<string | null>(null);
  const [selectedSession, setSelectedSession] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [copied, setCopied] = useState(false);
  const [projectMenuOpen, setProjectMenuOpen] = useState(false);
  const [projectQuery, setProjectQuery] = useState("");

  const projectButtonRef = useRef<HTMLButtonElement>(null);
  const projectMenuRef = useRef<HTMLDivElement>(null);
  const projectSearchRef = useRef<HTMLInputElement>(null);

  const handleCopyResumeCommand = useCallback(
    async (sessionId: string, projectPath: string) => {
      const command = `cd ${projectPath} && claude --resume ${sessionId}`;
      try {
        await navigator.clipboard.writeText(command);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      } catch {
        // Fallback for older browsers or when clipboard API is not available
        const textarea = document.createElement("textarea");
        textarea.value = command;
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand("copy");
        document.body.removeChild(textarea);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }
    },
    [],
  );

  const getProjectLabel = useCallback((projectPath: string) => {
    return projectPath.split("/").pop() || projectPath;
  }, []);

  const selectedSessionData = useMemo(() => {
    if (!selectedSession) {
      return null;
    }

    return sessions.find((s) => s.id === selectedSession) || null;
  }, [sessions, selectedSession]);

  useEffect(() => {
    fetch("/api/projects")
      .then((res) => res.json())
      .then(setProjects)
      .catch(console.error);
  }, []);

  const handleSessionsFull = useCallback((event: MessageEvent) => {
    const data: Session[] = JSON.parse(event.data);
    setSessions(data);
    setLoading(false);
  }, []);

  const handleSessionsUpdate = useCallback((event: MessageEvent) => {
    const updates: Session[] = JSON.parse(event.data);
    setSessions((prev) => {
      const sessionMap = new Map(prev.map((s) => [s.id, s]));
      for (const update of updates) {
        sessionMap.set(update.id, update);
      }
      return Array.from(sessionMap.values()).sort(
        (a, b) => b.timestamp - a.timestamp,
      );
    });
  }, []);

  const handleSessionsError = useCallback(() => {
    setLoading(false);
  }, []);

  useEventSource("/api/sessions/stream", {
    events: [
      { eventName: "sessions", onMessage: handleSessionsFull },
      { eventName: "sessionsUpdate", onMessage: handleSessionsUpdate },
    ],
    onError: handleSessionsError,
  });

  const filteredSessions = useMemo(() => {
    if (!selectedProject) {
      return sessions;
    }
    return sessions.filter((s) => s.project === selectedProject);
  }, [sessions, selectedProject]);

  const handleSelectSession = useCallback((sessionId: string) => {
    setSelectedSession(sessionId);
    if (window.matchMedia("(max-width: 767px)").matches) {
      setSidebarCollapsed(true);
    }
  }, []);

  const filteredProjects = useMemo(() => {
    const query = projectQuery.trim().toLowerCase();
    if (!query) {
      return projects;
    }
    return projects.filter((project) =>
      getProjectLabel(project).toLowerCase().includes(query),
    );
  }, [projects, projectQuery, getProjectLabel]);

  useEffect(() => {
    if (!projectMenuOpen) {
      return;
    }

    const onPointerDown = (event: MouseEvent | TouchEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) {
        return;
      }

      if (
        projectButtonRef.current?.contains(target) ||
        projectMenuRef.current?.contains(target)
      ) {
        return;
      }

      setProjectMenuOpen(false);
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setProjectMenuOpen(false);
      }
    };

    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("touchstart", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("touchstart", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [projectMenuOpen]);

  useEffect(() => {
    if (!projectMenuOpen) {
      return;
    }

    const timeout = setTimeout(() => projectSearchRef.current?.focus(), 0);
    return () => clearTimeout(timeout);
  }, [projectMenuOpen]);

  useEffect(() => {
    if (sidebarCollapsed) {
      setProjectMenuOpen(false);
    }
  }, [sidebarCollapsed]);

  return (
    <div className="flex h-dvh bg-[var(--bg-primary)] text-[var(--label-primary)] justify-center">
      <div className="relative flex w-full max-w-7xl min-w-0 border-x border-[var(--separator)] shadow-2xl">
        {!sidebarCollapsed && (
          <>
            <div
              className="fixed inset-0 bg-black/20 z-40 md:hidden backdrop-blur-sm"
              onClick={() => setSidebarCollapsed(true)}
              aria-hidden="true"
            />
            <aside className="fixed inset-y-0 left-0 z-50 w-[min(24rem,100vw)] md:static md:z-auto md:w-80 border-r border-[var(--separator)] flex flex-col bg-[var(--bg-secondary)]">
              <div className="border-b border-[var(--separator)] p-3">
                <div className="flex items-center gap-2">
                  <div className="relative flex-1 min-w-0">
                    <button
                      ref={projectButtonRef}
                      type="button"
                      onClick={() => setProjectMenuOpen((v) => !v)}
                      className="w-full h-[42px] flex items-center justify-between gap-3 rounded-lg bg-[var(--bg-primary)] hover:bg-white px-3.5 text-sm text-[var(--label-primary)] border border-[var(--separator)] shadow-sm hover:shadow-md transition-all focus:outline-none focus:ring-2 focus:ring-[var(--accent-ring)]"
                      aria-haspopup="listbox"
                      aria-expanded={projectMenuOpen}
                    >
                      <span className="truncate font-semibold tracking-tight">
                        {selectedProject
                          ? getProjectLabel(selectedProject)
                          : "All Projects"}
                      </span>
                      <ChevronDown
                        className={`w-4 h-4 text-[var(--accent-solid)] transition-transform ${
                          projectMenuOpen ? "rotate-180" : ""
                        }`}
                      />
                    </button>

                    {projectMenuOpen && (
                      <div
                        ref={projectMenuRef}
                        role="listbox"
                        aria-label="Projects"
                        className="absolute left-0 right-0 mt-2 z-50 rounded-xl border border-[var(--separator)] bg-[var(--bg-elevated)] shadow-xl overflow-hidden ring-1 ring-black/5"
                      >
                        <div className="p-2 border-b border-[var(--separator)]">
                          <input
                            ref={projectSearchRef}
                            value={projectQuery}
                            onChange={(e) => setProjectQuery(e.target.value)}
                            placeholder="Filter projects..."
                            className="w-full rounded-md bg-[var(--bg-secondary)] px-3 py-2 text-sm text-[var(--label-primary)] placeholder-[var(--label-tertiary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-ring)]"
                          />
                        </div>
                        <div className="max-h-80 overflow-y-auto p-1">
                          <button
                            type="button"
                            role="option"
                            aria-selected={selectedProject === null}
                            onClick={() => {
                              setSelectedProject(null);
                              setProjectMenuOpen(false);
                              setProjectQuery("");
                            }}
                            className={`w-full text-left px-3 py-2 rounded-lg text-sm transition-colors ${
                              selectedProject === null
                                ? "bg-[var(--accent-soft)] text-[var(--accent-solid)] font-medium"
                                : "text-[var(--label-primary)] hover:bg-[var(--fill-primary)]"
                            }`}
                          >
                            All Projects
                          </button>

                          {filteredProjects.length === 0 ? (
                            <div className="px-3 py-3 text-xs text-[var(--label-tertiary)]">
                              No matches
                            </div>
                          ) : (
                            filteredProjects.map((project) => (
                              <button
                                key={project}
                                type="button"
                                role="option"
                                aria-selected={selectedProject === project}
                                onClick={() => {
                                  setSelectedProject(project);
                                  setProjectMenuOpen(false);
                                  setProjectQuery("");
                                }}
                                className={`w-full text-left px-3 py-2 rounded-lg text-sm transition-colors ${
                                  selectedProject === project
                                    ? "bg-[var(--accent-soft)] text-[var(--accent-solid)] font-medium"
                                    : "text-[var(--label-primary)] hover:bg-[var(--fill-primary)]"
                                }`}
                              >
                                <span className="truncate block">
                                  {getProjectLabel(project)}
                                </span>
                              </button>
                            ))
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => setSidebarCollapsed(true)}
                    className="md:hidden p-2 hover:bg-[var(--fill-primary)] rounded-lg transition-colors"
                    aria-label="Close sidebar"
                  >
                    <X className="w-4 h-4 text-[var(--label-secondary)]" />
                  </button>
                </div>
              </div>

              <SessionList
                sessions={filteredSessions}
                selectedSession={selectedSession}
                onSelectSession={handleSelectSession}
                loading={loading}
              />
            </aside>
          </>
        )}

        <main className="flex-1 overflow-hidden bg-[var(--bg-primary)] flex flex-col min-w-0">
        <div className="h-[52px] border-b border-[var(--separator)] flex items-center px-4 gap-4 bg-[var(--bg-primary)]/80 backdrop-blur-md sticky top-0 z-30">
          <button
            onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
            className="p-2 hover:bg-[var(--fill-primary)] rounded-lg transition-all duration-200 cursor-pointer text-[var(--label-secondary)] hover:text-[var(--label-primary)]"
            aria-label={
              sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"
            }
          >
            <PanelLeft className="w-4 h-4" />
          </button>
          {selectedSessionData && (
            <SessionHeader
              session={selectedSessionData}
              copied={copied}
              onCopyResumeCommand={handleCopyResumeCommand}
            />
          )}
        </div>
        <div className="flex-1 overflow-hidden relative">
          {selectedSession ? (
            <SessionView sessionId={selectedSession} />
          ) : (
            <div className="flex h-full items-center justify-center text-[var(--label-secondary)]">
              <div className="text-center p-8 bg-[var(--bg-secondary)] rounded-2xl border border-[var(--separator)] shadow-sm max-w-sm mx-4">
                <div className="bg-[var(--bg-primary)] w-12 h-12 rounded-xl flex items-center justify-center mx-auto mb-4 shadow-sm border border-[var(--separator)]">
                  <PanelLeft className="w-6 h-6 text-[var(--accent-solid)]" />
                </div>
                <div className="text-base font-medium mb-2 text-[var(--label-primary)]">
                  Select a session
                </div>
                <div className="text-sm text-[var(--label-secondary)]">
                  Choose a session from the sidebar to view the conversation history and details.
                </div>
              </div>
            </div>
          )}
        </div>
        </main>
      </div>
    </div>
  );
}

export default App;