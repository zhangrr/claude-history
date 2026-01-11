import { HelpCircle, CheckSquare, Square } from "lucide-react";

interface QuestionOption {
  label: string;
  description: string;
}

interface Question {
  header: string;
  question: string;
  options: QuestionOption[];
  multiSelect: boolean;
}

interface AskQuestionInput {
  questions: Question[];
}

interface AskQuestionRendererProps {
  input: AskQuestionInput;
}

export function AskQuestionRenderer(props: AskQuestionRendererProps) {
  const { input } = props;

  if (!input || !input.questions || input.questions.length === 0) {
    return null;
  }

  return (
    <div className="w-full mt-2 space-y-3">
      {input.questions.map((question, qIndex) => (
        <div
          key={qIndex}
          className="bg-white border border-[var(--separator)] rounded-xl overflow-hidden shadow-sm"
        >
          <div className="flex items-center gap-2 px-3 py-2 border-b border-[var(--separator)] bg-white">
            <HelpCircle size={14} className="text-[var(--system-purple)]" />
            <span className="text-xs font-medium text-[var(--label-primary)]">
              {question.header || "Question"}
            </span>
            {question.multiSelect && (
              <span className="text-[10px] text-[var(--label-secondary)] bg-[var(--fill-secondary)] px-1.5 py-0.5 rounded ml-auto">
                Multi-select
              </span>
            )}
          </div>
          <div className="p-3 space-y-3">
            <p className="text-sm text-[var(--label-primary)]">{question.question}</p>
            {question.options && question.options.length > 0 && (
              <div className="space-y-2">
                {question.options.map((option, oIndex) => {
                  const Icon = question.multiSelect ? CheckSquare : Square;
                  return (
                    <div
                      key={oIndex}
                      className="flex items-start gap-2 px-2 py-1.5 rounded bg-[var(--fill-tertiary)] border border-[var(--separator)]"
                    >
                      <Icon
                        size={14}
                        className="text-[var(--system-purple)] mt-0.5 flex-shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-[var(--label-primary)]">
                          {option.label}
                        </div>
                        {option.description && (
                          <div className="text-xs text-[var(--label-secondary)] mt-0.5">
                            {option.description}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}