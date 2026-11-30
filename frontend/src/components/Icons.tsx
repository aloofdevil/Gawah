// One line-icon family for the whole app: 24px grid, 1.75 stroke, round caps.
// Hand-drawn paths, no icon dependency. Icons are decoration next to words,
// so every one is aria-hidden; the words carry the meaning.

import type { ReactNode } from "react";

type IconProps = { className?: string };

function Icon({ className = "h-5 w-5", children }: IconProps & { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export const ArrowRight = (p: IconProps) => (
  <Icon {...p}>
    <path d="M5 12h14M13 6l6 6-6 6" />
  </Icon>
);
export const Check = (p: IconProps) => (
  <Icon {...p}>
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </Icon>
);
export const Cross = (p: IconProps) => (
  <Icon {...p}>
    <path d="M6 6l12 12M18 6L6 18" />
  </Icon>
);
export const Globe = (p: IconProps) => (
  <Icon {...p}>
    <circle cx="12" cy="12" r="9" />
    <path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z" />
  </Icon>
);
export const Shield = (p: IconProps) => (
  <Icon {...p}>
    <path d="M12 3l7.5 3v5.5c0 4.6-3.2 8.3-7.5 9.5-4.3-1.2-7.5-4.9-7.5-9.5V6z" />
    <path d="M9 12l2.2 2.2L15.5 10" />
  </Icon>
);
export const Mic = (p: IconProps) => (
  <Icon {...p}>
    <rect x="9" y="2.5" width="6" height="12" rx="3" />
    <path d="M5 11a7 7 0 0 0 14 0M12 18v3.5" />
  </Icon>
);
export const Speaker = (p: IconProps) => (
  <Icon {...p}>
    <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" />
    <path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" />
  </Icon>
);
export const Users = (p: IconProps) => (
  <Icon {...p}>
    <circle cx="9" cy="8" r="3.5" />
    <path d="M2.5 20c.6-3.4 3.2-5.5 6.5-5.5s5.9 2.1 6.5 5.5" />
    <path d="M16 4.8a3.5 3.5 0 0 1 0 6.4M18.5 14.8c1.6.8 2.7 2.6 3 5.2" />
  </Icon>
);
export const Seal = (p: IconProps) => (
  <Icon {...p}>
    <circle cx="12" cy="10" r="6.5" />
    <path d="M9.5 10l1.8 1.8 3.2-3.3M8.5 15.5L7 21.5l5-2.5 5 2.5-1.5-6" />
  </Icon>
);
export const Download = (p: IconProps) => (
  <Icon {...p}>
    <path d="M12 3.5v11.5M7 10.5l5 5 5-5M4.5 19.5h15" />
  </Icon>
);
export const Copy = (p: IconProps) => (
  <Icon {...p}>
    <rect x="8.5" y="8.5" width="11.5" height="11.5" rx="2" />
    <path d="M15.5 8.5V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7.5a2 2 0 0 0 2 2h2.5" />
  </Icon>
);
export const Message = (p: IconProps) => (
  <Icon {...p}>
    <path d="M4 19.5l1.3-3.9A8 8 0 1 1 8.6 19z" />
    <path d="M8.5 10.5h7M8.5 13.5h4.5" />
  </Icon>
);
export const FileCheck = (p: IconProps) => (
  <Icon {...p}>
    <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
    <path d="M14 3v5h5M9 14.5l2 2 4-4" />
  </Icon>
);
export const Upload = (p: IconProps) => (
  <Icon {...p}>
    <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
    <path d="M14 3v5h5M12 18v-6M9.5 14.5L12 12l2.5 2.5" />
  </Icon>
);
export const Refresh = (p: IconProps) => (
  <Icon {...p}>
    <path d="M4 12a8 8 0 0 1 14-5.3L20 9M20 4v5h-5M20 12a8 8 0 0 1-14 5.3L4 15M4 20v-5h5" />
  </Icon>
);
export const Alert = (p: IconProps) => (
  <Icon {...p}>
    <path d="M12 3.5l9.5 16.5h-19z" />
    <path d="M12 10v4.5M12 17.3v.2" />
  </Icon>
);
export const Stop = (p: IconProps) => (
  <Icon {...p}>
    <circle cx="12" cy="12" r="9" />
    <path d="M8.5 8.5l7 7" />
  </Icon>
);
export const Pulse = (p: IconProps) => (
  <Icon {...p}>
    <path d="M3 12h4l2.5-6 5 12 2.5-6h4" />
  </Icon>
);

// ---- Scenarios -------------------------------------------------------------
// One drawing per agreement the backend knows. A scenario added later without a
// drawing here shows the catalogue's own emoji instead, so nothing ever breaks.

const SCENARIO_PATHS: Record<string, ReactNode> = {
  // a builder's helmet
  wage: (
    <>
      <path d="M3.5 17.5h17M5 17.5V15a7 7 0 0 1 14 0v2.5" />
      <path d="M10 8.3V6.5h4v1.8M12 6.5v4" />
    </>
  ),
  // an ear of grain
  farm: (
    <>
      <path d="M12 21V9" />
      <path d="M12 9c-2.5 0-4-1.7-4-4 2.5 0 4 1.7 4 4zM12 9c2.5 0 4-1.7 4-4-2.5 0-4 1.7-4 4z" />
      <path d="M12 14c-2.5 0-4-1.7-4-4 2.5 0 4 1.7 4 4zM12 14c2.5 0 4-1.7 4-4-2.5 0-4 1.7-4 4z" />
      <path d="M12 19c-2.5 0-4-1.7-4-4 2.5 0 4 1.7 4 4zM12 19c2.5 0 4-1.7 4-4-2.5 0-4 1.7-4 4z" />
    </>
  ),
  domestic: (
    <>
      <path d="M4 10.5L12 4l8 6.5V20a1 1 0 0 1-1 1h-4.5v-6h-5v6H5a1 1 0 0 1-1-1z" />
    </>
  ),
  transport: (
    <>
      <path d="M2.5 6.5h11v10h-11zM13.5 10h4l3 3.5v3h-7" />
      <circle cx="6.5" cy="17.5" r="1.8" />
      <circle cx="17" cy="17.5" r="1.8" />
    </>
  ),
  // a capsule
  clinic: (
    <>
      <rect x="3" y="8.5" width="18" height="7" rx="3.5" transform="rotate(-45 12 12)" />
      <path d="M9.5 9.5l5 5" />
    </>
  ),
  hotel: (
    <>
      <path d="M3 19.5V6M3 15h18v4.5M21 15v-3a3 3 0 0 0-3-3h-7v6" />
      <circle cx="7" cy="11" r="2" />
    </>
  ),
  shop: (
    <>
      <path d="M5 8h14l-1 12.5H6z" />
      <path d="M9 10.5V7a3 3 0 0 1 6 0v3.5" />
    </>
  ),
  tuition: (
    <>
      <path d="M12 6.5C10 5 7 4.5 3.5 5v13c3.5-.5 6.5 0 8.5 1.5 2-1.5 5-2 8.5-1.5V5C17 4.5 14 5 12 6.5zM12 6.5v13" />
    </>
  ),
  factory: (
    <>
      <path d="M3 20.5V10l5 3V10l5 3V10l5 3V4h3v16.5z" />
      <path d="M7 17h2M12 17h2M17 17h1" />
    </>
  ),
  // a first-aid cross on a case
  injury: (
    <>
      <rect x="3.5" y="7" width="17" height="13" rx="2" />
      <path d="M9 7V5h6v2M12 10.5v6M9 13.5h6" />
    </>
  ),
};

export function ScenarioIcon({ id, emoji, className = "h-5 w-5" }: { id: string; emoji?: string; className?: string }) {
  const paths = SCENARIO_PATHS[id];
  if (!paths) {
    return (
      <span aria-hidden="true" className="leading-none">
        {emoji}
      </span>
    );
  }
  return <Icon className={className}>{paths}</Icon>;
}
