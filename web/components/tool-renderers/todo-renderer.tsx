import { Circle, CircleCheck, Loader2, ListTodo } from "lucide-react";

interface TodoItem {
  content: string;
  status: "pending" | "in_progress" | "completed";
}

interface TodoRendererProps {
  todos: TodoItem[];
}

function getStatusIcon(status: string) {
  if (status === "completed") {
    return <CircleCheck size={14} className="text-[var(--system-green)]" />;
  }
  if (status === "in_progress") {
    return <Loader2 size={14} className="text-[var(--system-orange)] animate-spin" />;
  }
  return <Circle size={14} className="text-[var(--label-tertiary)]" />;
}

function getStatusClass(status: string) {
  if (status === "completed") {
    return "text-[var(--label-tertiary)] line-through";
  }
  if (status === "in_progress") {
    return "text-[var(--system-orange)] font-medium";
  }
  return "text-[var(--label-primary)]";
}

export function TodoRenderer(props: TodoRendererProps) {
  const { todos } = props;

  if (!todos || todos.length === 0) {
    return null;
  }

  const completedCount = todos.filter((t) => t.status === "completed").length;
  const totalCount = todos.length;

  return (
    <div className="w-full mt-2">
      <div className="bg-white border border-[var(--separator)] rounded-xl overflow-hidden shadow-sm">
        <div className="flex items-center gap-2 px-3 py-2 border-b border-[var(--separator)] bg-white">
          <ListTodo size={14} className="text-[var(--system-purple)]" />
          <span className="text-xs font-medium text-[var(--label-primary)]">Tasks</span>
          <span className="text-xs text-[var(--label-secondary)] ml-auto">
            {completedCount}/{totalCount}
          </span>
          <div className="w-16 h-1.5 bg-[var(--fill-secondary)] rounded-full overflow-hidden">
            <div
              className="h-full bg-[var(--system-purple)] transition-all duration-300"
              style={{ width: `${(completedCount / totalCount) * 100}%` }}
            />
          </div>
        </div>
        <ul className="divide-y divide-[var(--separator)]">
          {todos.map((todo, index) => (
            <li
              key={index}
              className="flex items-start gap-2.5 px-3 py-2 hover:bg-[var(--fill-primary)] transition-colors"
            >
              <span className="mt-0.5 flex-shrink-0">{getStatusIcon(todo.status)}</span>
              <span className={`text-xs leading-relaxed ${getStatusClass(todo.status)}`}>
                {todo.content}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}