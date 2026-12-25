'use client';
// Adapted from Skiper legacy ExpandedTabs (MIT, Jordan-Gilliam) and
// Vengence UI staggerText (MIT, Ashutoshx7). See THIRD_PARTY_NOTICES.md.
// App-owned motion primitives preserve the React 18/19 and Docker boundaries.
import { usePillGlide } from '../../appearance/TactileUI';

export function ExpandedAgentTabs({ agents, index, onChange, enabled, animation }) {
  const Button = animation.button;
  const Span = animation.span;
  const Presence = animation.Presence;
  const { containerRef, pill } = usePillGlide(index);

  return (
    <div
      ref={containerRef}
      className="launch-chapter-tabs ux-pill-track"
      aria-label="Agent chapters"
    >
      {pill.visible && (
        <span
          className="ux-pill-indicator"
          aria-hidden="true"
          style={{
            width: pill.width,
            height: pill.height,
            transform: `translate3d(${pill.left}px, ${pill.top}px, 0)`,
          }}
        />
      )}
      {agents.map((agent, i) => (
        <Button
          key={agent.id}
          type="button"
          initial={false}
          aria-label={`Explore ${agent.name} chapter`}
          aria-pressed={index === i}
          onClick={() => onChange(i)}
        >
          <span className="launch-chapter-dot" style={{ background: agent.color }} />
          {agent.name}
          <Presence initial={false}>
            {index === i && (
              <Span
                className="launch-chapter-role"
                initial={enabled ? { width: 0, opacity: 0 } : false}
                animate={{ width: 'auto', opacity: 1 }}
                exit={{ width: 0, opacity: 0 }}
                transition={{ duration: enabled ? 0.3 : 0, ease: [0.22, 1, 0.36, 1] }}
              >
                {agent.role}
              </Span>
            )}
          </Presence>
        </Button>
      ))}
    </div>
  );
}

export function StaggerText({ text, enabled, animation }) {
  const Span = animation.span;
  return (
    <span className="launch-stagger">
      <span className="launch-sr-only">{text}</span>
      <Span
        aria-hidden="true"
        initial={false}
        whileInView={enabled ? 'show' : 'still'}
        viewport={{ once: true }}
        variants={{
          show: { transition: { staggerChildren: 0.055 } },
          still: { transition: { duration: 0 } },
        }}
      >
        {text.split(' ').map((word, i) => (
          <span className="launch-word" key={`${word}-${i}`}>
            <Span
              variants={{
                show: {
                  y: [12, 0],
                  opacity: [0.65, 1],
                  transition: { duration: 0.6, ease: [0.22, 1, 0.36, 1] },
                },
                still: { y: 0, opacity: 1, transition: { duration: 0 } },
              }}
            >
              {word}
            </Span>{' '}
          </span>
        ))}
      </Span>
    </span>
  );
}
