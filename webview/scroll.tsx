import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import './scroll.css';

const bottomThreshold = 8;

export function TranscriptScroll({ children }: { children: ComponentChildren }) {
  const viewport = useRef<HTMLDivElement>(null);
  const followingLatest = useRef(true);
  const [showJumpButton, setShowJumpButton] = useState(false);

  const updateFollowingState = () => {
    const element = viewport.current;
    if (!element) return;

    followingLatest.current = isNearBottom(element);
    setShowJumpButton(!followingLatest.current);
  };

  const scrollToLatest = () => {
    const element = viewport.current;
    if (!element) return;

    followingLatest.current = true;
    element.scrollTop = element.scrollHeight;
    setShowJumpButton(false);
  };

  useLayoutEffect(() => {
    const element = viewport.current;
    if (!element) return;

    const followLatest = () => {
      if (followingLatest.current) element.scrollTop = element.scrollHeight;
    };

    followLatest();
    const observer = new ResizeObserver(followLatest);
    observer.observe(element);
    if (element.firstElementChild) observer.observe(element.firstElementChild);

    return () => observer.disconnect();
  }, []);

  return (
    <div class="transcript-scroll">
      <div
        class="transcript-scroll__viewport"
        ref={viewport}
        role="region"
        aria-label="Conversation messages"
        tabIndex={0}
        onScroll={updateFollowingState}
      >
        <div class="transcript-scroll__content">{children}</div>
      </div>
      {showJumpButton && (
        <button class="transcript-scroll__jump" type="button" onClick={scrollToLatest}>
          Jump to latest
        </button>
      )}
    </div>
  );
}

function isNearBottom(element: HTMLElement) {
  return element.scrollHeight - element.scrollTop - element.clientHeight <= bottomThreshold;
}
