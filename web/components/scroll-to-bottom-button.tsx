interface ScrollToBottomButtonProps {
  onClick: () => void;
}

function ScrollToBottomButton({ onClick }: ScrollToBottomButtonProps) {
  return (
    <button
      onClick={onClick}
      className="absolute bottom-6 right-6 flex cursor-pointer items-center gap-2 rounded-full bg-[color:var(--accent-solid)] px-4 py-2.5 text-xs font-semibold text-white shadow-xl backdrop-blur-sm transition-all duration-200 hover:bg-[color:var(--accent-solid-hover)] hover:scale-105 active:scale-95 z-10"
    >
      <svg
        className="h-3.5 w-3.5"
        fill="none"
        stroke="currentColor"
        viewBox="0 0 24 24"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={2}
          d="M19 14l-7 7m0 0l-7-7m7 7V3"
        />
      </svg>
      <span>Latest</span>
    </button>
  );
}

export default ScrollToBottomButton;
