import type { SVGProps } from 'react';

type P = SVGProps<SVGSVGElement> & { size?: number };

function Svg({ size = 20, children, ...rest }: P & { children: React.ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      {children}
    </svg>
  );
}

export const IconPlay = (p: P) => (
  <Svg {...p}>
    <rect x="3" y="4" width="13" height="17" rx="2" />
    <path d="M8 4V3h12a1 1 0 0 1 1 1v14" />
    <path d="M9.5 10.5l3 2-3 2z" fill="currentColor" />
  </Svg>
);
export const IconHistory = (p: P) => (
  <Svg {...p}>
    <path d="M3 12a9 9 0 1 0 3-6.7" />
    <path d="M3 4v4h4" />
    <path d="M12 7v5l3 2" />
  </Svg>
);
export const IconChart = (p: P) => (
  <Svg {...p}>
    <path d="M3 20h18" />
    <path d="M5 16l4-5 4 3 6-8" />
    <circle cx="19" cy="6" r="1.2" fill="currentColor" />
  </Svg>
);
export const IconUsers = (p: P) => (
  <Svg {...p}>
    <circle cx="9" cy="8" r="3.2" />
    <path d="M3 20c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5" />
    <circle cx="17" cy="9" r="2.4" />
    <path d="M16.5 14.6c2.6.2 4.5 2 4.5 4.9" />
  </Svg>
);
export const IconSettings = (p: P) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
  </Svg>
);
export const IconPlus = (p: P) => (
  <Svg {...p}>
    <path d="M12 5v14M5 12h14" />
  </Svg>
);
export const IconMinus = (p: P) => (
  <Svg {...p}>
    <path d="M5 12h14" />
  </Svg>
);
export const IconUndo = (p: P) => (
  <Svg {...p}>
    <path d="M9 14L4 9l5-5" />
    <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
  </Svg>
);
export const IconInfo = (p: P) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 11v5" />
    <circle cx="12" cy="7.8" r="0.9" fill="currentColor" stroke="none" />
  </Svg>
);
export const IconX = (p: P) => (
  <Svg {...p}>
    <path d="M6 6l12 12M18 6L6 18" />
  </Svg>
);
export const IconCheck = (p: P) => (
  <Svg {...p}>
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </Svg>
);
export const IconChevronLeft = (p: P) => (
  <Svg {...p}>
    <path d="M15 18l-6-6 6-6" />
  </Svg>
);
export const IconChevronRight = (p: P) => (
  <Svg {...p}>
    <path d="M9 18l6-6-6-6" />
  </Svg>
);
export const IconChevronDown = (p: P) => (
  <Svg {...p}>
    <path d="M6 9l6 6 6-6" />
  </Svg>
);
export const IconPause = (p: P) => (
  <Svg {...p}>
    <rect x="6" y="5" width="4" height="14" rx="1" />
    <rect x="14" y="5" width="4" height="14" rx="1" />
  </Svg>
);
/** gefüllte Zeichen für Abspielen und Anhalten */
export const IconPlayFill = (p: P) => (
  <Svg {...p} stroke="none" fill="currentColor">
    <path d="M8 5.2c0-1.3 1.4-2.1 2.5-1.4l9.6 6.3c1 .7 1 2.1 0 2.8l-9.6 6.3C9.4 19.9 8 19.1 8 17.8z" transform="translate(-1.6 .5)" />
  </Svg>
);
export const IconPauseFill = (p: P) => (
  <Svg {...p} stroke="none" fill="currentColor">
    <rect x="6" y="4.5" width="4.2" height="15" rx="1.6" />
    <rect x="13.8" y="4.5" width="4.2" height="15" rx="1.6" />
  </Svg>
);
export const IconFlag = (p: P) => (
  <Svg {...p}>
    <path d="M5 21V4" />
    <path d="M5 4h11l-2 4 2 4H5" />
  </Svg>
);
export const IconShare = (p: P) => (
  <Svg {...p}>
    <path d="M12 3v12" />
    <path d="M8 7l4-4 4 4" />
    <path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" />
  </Svg>
);
export const IconCopy = (p: P) => (
  <Svg {...p}>
    <rect x="8" y="8" width="12" height="12" rx="2" />
    <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" />
  </Svg>
);
export const IconImage = (p: P) => (
  <Svg {...p}>
    <rect x="3" y="4" width="18" height="16" rx="3" />
    <circle cx="8.5" cy="9.5" r="1.6" fill="currentColor" stroke="none" />
    <path d="M4 18l5-5 3.500 3.500L16 12l4.500 4.500" />
  </Svg>
);
export const IconUpload = (p: P) => (
  <Svg {...p}>
    <path d="M12 15V3" />
    <path d="M7 8l5-5 5 5" />
    <path d="M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4" />
  </Svg>
);
export const IconDownload = (p: P) => (
  <Svg {...p}>
    <path d="M12 3v12" />
    <path d="M7 10l5 5 5-5" />
    <path d="M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4" />
  </Svg>
);
export const IconTrash = (p: P) => (
  <Svg {...p}>
    <path d="M4 7h16" />
    <path d="M9 7V4h6v3" />
    <path d="M6 7l1 13h10l1-13" />
  </Svg>
);
export const IconEdit = (p: P) => (
  <Svg {...p}>
    <path d="M4 20h4L19 9l-4-4L4 16z" />
    <path d="M13.5 6.5l4 4" />
  </Svg>
);
export const IconCalc = (p: P) => (
  <Svg {...p}>
    <rect x="5" y="3" width="14" height="18" rx="2" />
    <path d="M8 7h8" />
    <path d="M8 11h.01M12 11h.01M16 11h.01M8 14.5h.01M12 14.5h.01M16 14.5h.01M8 18h.01M12 18h.01M16 18h.01" strokeWidth={2.4} />
  </Svg>
);
export const IconTrophy = (p: P) => (
  <Svg {...p}>
    <path d="M8 21h8M12 17v4" />
    <path d="M7 4h10v5a5 5 0 0 1-10 0z" />
    <path d="M7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4" />
  </Svg>
);
export const IconBolt = (p: P) => (
  <Svg {...p}>
    <path d="M13 2L4 14h7l-1 8 9-12h-7z" />
  </Svg>
);
export const IconSpark = (p: P) => (
  <Svg {...p}>
    <path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z" />
    <path d="M19 16l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7z" />
  </Svg>
);
export const IconLock = (p: P) => (
  <Svg {...p}>
    <rect x="5" y="11" width="14" height="10" rx="2" />
    <path d="M8 11V8a4 4 0 0 1 8 0v3" />
  </Svg>
);
export const IconTarget = (p: P) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="9" />
    <circle cx="12" cy="12" r="5" />
    <circle cx="12" cy="12" r="1.3" fill="currentColor" />
  </Svg>
);
export const IconCards = (p: P) => (
  <Svg {...p}>
    <rect x="3" y="6" width="11" height="15" rx="2" transform="rotate(-8 8.5 13.5)" />
    <rect x="10" y="3" width="11" height="15" rx="2" transform="rotate(8 15.5 10.5)" />
  </Svg>
);
export const IconWand = (p: P) => (
  <Svg {...p}>
    <path d="M4 20L15 9" />
    <path d="M15 4v2M18 6l-1.4 1.4M20 9h-2M13 6.5L11.6 5.1" />
    <path d="M14 8l2 2" strokeWidth={2.4} />
  </Svg>
);
export const IconTable = (p: P) => (
  <Svg {...p}>
    <rect x="3" y="4" width="18" height="16" rx="2" />
    <path d="M3 10h18M3 15h18M9 4v16" />
  </Svg>
);
export const IconDots = (p: P) => (
  <Svg {...p}>
    <circle cx="5" cy="12" r="1.2" fill="currentColor" />
    <circle cx="12" cy="12" r="1.2" fill="currentColor" />
    <circle cx="19" cy="12" r="1.2" fill="currentColor" />
  </Svg>
);
export const IconBeaker = (p: P) => (
  <Svg {...p}>
    <path d="M9 3h6M10 3v6L4.5 18.5A1.6 1.6 0 0 0 6 21h12a1.6 1.6 0 0 0 1.5-2.5L14 9V3" />
    <path d="M7 15h10" />
  </Svg>
);
export const IconCrown = (p: P) => (
  <Svg {...p}>
    <path d="M3 8l4 4 5-6 5 6 4-4-2 11H5z" />
  </Svg>
);
export const IconSun = (p: P) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
  </Svg>
);
export const IconFlame = (p: P) => (
  <Svg {...p}>
    <path d="M12 21c-3.9 0-6.5-2.6-6.5-6.2 0-3.4 2.4-5.4 3.6-7.8.4 1.6 1.3 2.7 2.4 3.3C11.6 7 12.8 4.6 15 3c-.3 2.6.6 4.4 1.9 6 1 1.3 1.6 2.9 1.6 4.8C18.5 18.4 15.9 21 12 21z" />
    <path d="M12 21c-1.7 0-2.8-1.2-2.8-2.8 0-1.6 1.2-2.4 1.8-3.6.5 1 1.6 1.4 2.4 2.4.5.6.6 1 .6 1.4 0 1.5-.9 2.6-2 2.6z" />
  </Svg>
);
export const IconStar = (p: P) => (
  <Svg {...p}>
    <path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z" />
  </Svg>
);
export const IconMoon = (p: P) => (
  <Svg {...p}>
    <path d="M20 14.5A8 8 0 0 1 9.5 4a7 7 0 1 0 10.5 10.5z" />
    <path d="M16 4.5l.5 1.3 1.3.5-1.3.5-.5 1.3-.5-1.3-1.3-.5 1.3-.5z" />
  </Svg>
);
export const IconShield = (p: P) => (
  <Svg {...p}>
    <path d="M12 3l7.5 3v5.5c0 4.4-3.1 8.2-7.5 9.5-4.4-1.3-7.5-5.1-7.5-9.5V6z" />
    <path d="M9 12l2 2 4-4" />
  </Svg>
);
export const IconMedal = (p: P) => (
  <Svg {...p}>
    <path d="M8 3h8l-2.2 6.2M8 3l2.2 6.2" />
    <circle cx="12" cy="15" r="6" />
    <path d="M12 12.2l.9 1.8 2 .3-1.4 1.4.3 2-1.8-.9-1.8.9.3-2-1.4-1.4 2-.3z" />
  </Svg>
);
export const IconGem = (p: P) => (
  <Svg {...p}>
    <path d="M6.5 4h11L21 9l-9 11L3 9z" />
    <path d="M3 9h18M9.5 4L8 9l4 11 4-11-1.5-5" />
  </Svg>
);
export const IconRocket = (p: P) => (
  <Svg {...p}>
    <path d="M14.5 4.5c2.5-1 4.6-1.1 5.5-1 .1.9 0 3-1 5.5-1 2.5-3.5 5.3-6.5 7L9 12.5c1.7-3 4.5-5.5 5.5-6z" />
    <path d="M9 12.5L6 12l2-3.5h4M11.5 15l.5 3 3.5-2v-4" />
    <path d="M6.5 17.5c-1 .5-2 2.5-2 2.5s2-1 2.5-2" />
    <circle cx="15.5" cy="8.5" r="1.3" />
  </Svg>
);
export const IconEye = (p: P) => (
  <Svg {...p}>
    <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
    <circle cx="12" cy="12" r="3" />
  </Svg>
);
export const IconZero = (p: P) => (
  <Svg {...p}>
    <ellipse cx="12" cy="12" rx="5.5" ry="8" />
    <path d="M7.5 18.5l9-13" />
  </Svg>
);
export const IconSwords = (p: P) => (
  <Svg {...p}>
    <path d="M14.5 17.5L3 6V3h3l11.5 11.5" />
    <path d="M13 19l6-6M16 16l4 4M19 21l2-2" />
    <path d="M14.5 6.5L18 3h3v3l-3.5 3.5" />
    <path d="M5 14l4 4M7 17l-3 3M3 19l2 2" />
  </Svg>
);
export const IconTrend = (p: P) => (
  <Svg {...p}>
    <path d="M3 17l6-6 4 4 8-8" />
    <path d="M15 7h6v6" />
  </Svg>
);
export const IconDice = (p: P) => (
  <Svg {...p}>
    <rect x="3.5" y="3.5" width="17" height="17" rx="3.5" />
    <circle cx="8.5" cy="8.5" r="1.3" fill="currentColor" stroke="none" />
    <circle cx="15.5" cy="8.5" r="1.3" fill="currentColor" stroke="none" />
    <circle cx="12" cy="12" r="1.3" fill="currentColor" stroke="none" />
    <circle cx="8.5" cy="15.5" r="1.3" fill="currentColor" stroke="none" />
    <circle cx="15.5" cy="15.5" r="1.3" fill="currentColor" stroke="none" />
  </Svg>
);
export const IconCloud = (p: P) => (
  <Svg {...p}>
    <path d="M7 18.5h10a4 4 0 0 0 .6-7.95A5.75 5.75 0 0 0 6.5 9.6 4.5 4.5 0 0 0 7 18.5Z" />
  </Svg>
);
export const IconBomb = (p: P) => (
  <Svg {...p}>
    <circle cx="10.5" cy="14" r="6.5" />
    <path d="m15 9.5 2.2-2.2M17.2 7.3c.9-1.6 2.3-1.7 3-.6M8 11.5a3.6 3.6 0 0 1 2.2-1.2" />
  </Svg>
);
export const IconPencil = (p: P) => (
  <Svg {...p}>
    <path d="M5 4h9M5 8.5h6M5 13h4M5 17.5h3M12 19.5l.7-3.2 6.2-6.2a1.7 1.7 0 0 1 2.4 2.4l-6.2 6.2-3.1.8Z" />
  </Svg>
);
export const IconCalendar = (p: P) => (
  <Svg {...p}>
    <rect x="4" y="5.5" width="16" height="14.5" rx="2.5" />
    <path d="M4 10h16M8.5 3.5v4M15.5 3.5v4" />
  </Svg>
);
/* ---------------------------------------- Zeichen der Kategorien */
export const IconHourglass = (p: P) => (
  <Svg {...p}>
    <path d="M6 3h12M6 21h12" />
    <path d="M7.5 3v3.200c0 2.600 4.500 3.800 4.500 5.800 0-2 4.500-3.200 4.500-5.800V3M7.500 21v-3.200c0-2.600 4.500-3.800 4.500-5.800 0 2 4.500 3.200 4.500 5.800V21" />
    <path d="M9.800 19.200c.6-1.200 3.800-1.200 4.400 0z" fill="currentColor" />
  </Svg>
);
export const IconBid = (p: P) => (
  <Svg {...p}>
    <path d="M6.500 4h11A3.500 3.500 0 0 1 21 7.500v5a3.500 3.500 0 0 1-3.500 3.500H12l-4.500 4v-4h-1A3.500 3.500 0 0 1 3 12.500v-5A3.500 3.500 0 0 1 6.500 4z" />
    <path d="M10.300 8.400 12.200 7v6" />
  </Svg>
);
export const IconGauge = (p: P) => (
  <Svg {...p}>
    <path d="M4.700 18a9 9 0 1 1 14.600 0" />
    <path d="M12 13.500l4-5" />
    <circle cx="12" cy="13.500" r="1.500" fill="currentColor" />
    <path d="M6 13h.01M8 8.200h.01M18 13h.01" strokeWidth={2.400} />
  </Svg>
);
export const IconGrid = (p: P) => (
  <Svg {...p}>
    <rect x="3.500" y="3.500" width="7" height="7" rx="1.800" fill="currentColor" />
    <rect x="13.500" y="3.500" width="7" height="7" rx="1.800" />
    <rect x="3.500" y="13.500" width="7" height="7" rx="1.800" />
    <rect x="13.500" y="13.500" width="7" height="7" rx="1.800" fill="currentColor" fillOpacity={0.45} />
  </Svg>
);
export const IconSeat = (p: P) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="5" />
    <circle cx="12" cy="3.600" r="1.700" fill="currentColor" />
    <circle cx="19.600" cy="9.600" r="1.700" />
    <circle cx="16.800" cy="19" r="1.700" />
    <circle cx="7.200" cy="19" r="1.700" />
    <circle cx="4.400" cy="9.600" r="1.700" />
  </Svg>
);
export const IconPie = (p: P) => (
  <Svg {...p}>
    <path d="M20.500 14.200A9 9 0 1 1 9.800 3.500" />
    <path d="M14 3.300A8.700 8.700 0 0 1 20.700 10H14z" fill="currentColor" />
  </Svg>
);
export const IconTrump = (p: P) => (
  <Svg {...p}>
    <rect x="5" y="3" width="14" height="18" rx="2.600" />
    <path d="M12 7.600l1.200 3.200 3.200 1.200-3.200 1.200L12 16.400l-1.200-3.200L7.600 12l3.200-1.200z" fill="currentColor" />
  </Svg>
);
export const IconLayers = (p: P) => (
  <Svg {...p}>
    <path d="M12 3l9 4.800-9 4.800-9-4.800z" fill="currentColor" fillOpacity={0.45} />
    <path d="M3 12.200l9 4.800 9-4.800M3 16.400l9 4.800 9-4.800" />
  </Svg>
);
export const IconSteps = (p: P) => (
  <Svg {...p}>
    <path d="M3 20.500h4.500v-5H12v-5h4.500v-5H21" />
    <path d="M4.500 9.500L10 4M10 4H6.400M10 4v3.600" />
  </Svg>
);
export const IconExit = (p: P) => (
  <Svg {...p}>
    <path d="M14 3.500H6.500A1.500 1.500 0 0 0 5 5v14a1.500 1.500 0 0 0 1.500 1.500H14" />
    <path d="M10.500 12H21M17 8l4 4-4 4" />
  </Svg>
);
export const IconDna = (p: P) => (
  <Svg {...p}>
    <path d="M7 2.500c0 4.800 10 6 10 11.200 0 3-2.400 5.200-5 7.800M17 2.500c0 4.800-10 6-10 11.200 0 3 2.400 5.200 5 7.800" />
    <path d="M8 5h8M8.800 11.800h6.400M7.800 16.200h8.400" />
  </Svg>
);
export const IconStyle = (p: P) => (
  <Svg {...p}>
    <path d="M5 4v5M5 14v6M12 4v9M12 18v2M19 4v2M19 11v9" />
    <circle cx="5" cy="11.500" r="2.300" fill="currentColor" />
    <circle cx="12" cy="15.500" r="2.300" fill="currentColor" />
    <circle cx="19" cy="8.500" r="2.300" fill="currentColor" />
  </Svg>
);
export const IconPulse = (p: P) => (
  <Svg {...p}>
    <path d="M2.500 12.500H7l2.500-7 4.500 13 2.700-6h4.800" />
  </Svg>
);
export const IconOrb = (p: P) => (
  <Svg {...p}>
    <circle cx="12" cy="10" r="7" />
    <path d="M7 20.500h10l-1.600-3.600M8.600 16.900L7 20.500" />
    <path d="M8.800 9.600a3.400 3.400 0 0 1 3-3" />
  </Svg>
);
export const IconRival = (p: P) => (
  <Svg {...p}>
    <path d="M3 8.500h11.500M11 5l3.500 3.500L11 12" />
    <path d="M21 15.500H9.500M13 12l-3.500 3.500L13 19" />
  </Svg>
);
export const IconBook = (p: P) => (
  <Svg {...p}>
    <path d="M5 4.500A1.500 1.500 0 0 1 6.500 3H19v15H6.500A1.500 1.500 0 0 0 5 19.500z" />
    <path d="M5 19.500A1.500 1.500 0 0 0 6.500 21H19v-3" />
    <path d="M12 6.300l.9 1.900 2 .3-1.450 1.400.35 2-1.800-.95-1.800.95.35-2L9.100 8.500l2-.3z" fill="currentColor" />
  </Svg>
);
export const IconWizardHat = (p: P) => (
  <Svg {...p}>
    <path d="M7 16.500c1.300-5.600 3-10.300 7.500-13 .8 2.300.4 3.600-.6 4.800 1.600 2.200 2.600 5 3.100 8.200" fill="currentColor" fillOpacity={0.35} />
    <ellipse cx="12" cy="17.500" rx="9.500" ry="3" />
  </Svg>
);
