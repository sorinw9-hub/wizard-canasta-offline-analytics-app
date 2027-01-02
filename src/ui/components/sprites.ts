/** Vorgerenderte Bilder: Krone, Liga-Wappen, Medaillen und Pokale (gezeichnet von `solid.ts`), Wizard-Karten (gemalt in `tools/wizard-karten`) */
import type { League } from '../../analytics/league';
import type { Metal } from '../solid';
import crown from '../../assets/3d/crown.webp';
import bronze from '../../assets/3d/liga-bronze.webp';
import silber from '../../assets/3d/liga-silber.webp';
import gold from '../../assets/3d/liga-gold.webp';
import platin from '../../assets/3d/liga-platin.webp';
import diamant from '../../assets/3d/liga-diamant.webp';
import legende from '../../assets/3d/liga-legende.webp';
import mGold from '../../assets/3d/medaille-gold.webp';
import mSilber from '../../assets/3d/medaille-silber.webp';
import mBronze from '../../assets/3d/medaille-bronze.webp';
import mAus from '../../assets/3d/medaille-aus.webp';
import pGold from '../../assets/3d/pokal-gold.webp';
import pSilber from '../../assets/3d/pokal-silber.webp';
import pBronze from '../../assets/3d/pokal-bronze.webp';
import zauberer from '../../assets/wizard/zauberer.webp';
import narr from '../../assets/wizard/narr.webp';
import blau from '../../assets/wizard/blau.webp';
import rot from '../../assets/wizard/rot.webp';
import gelb from '../../assets/wizard/gelb.webp';
import gruen from '../../assets/wizard/gruen.webp';

export const CROWN_PIC = crown;
export const CREST_PIC: Record<League['id'], string> = { bronze, silber, gold, platin, diamant, legende };
export const MEDAL_PIC: Record<Metal, string> = { gold: mGold, silber: mSilber, bronze: mBronze, aus: mAus };
export const CUP_PIC: Record<Exclude<Metal, 'aus'>, string> = { gold: pGold, silber: pSilber, bronze: pBronze };
/** Gemälde der Wizard-Karten: Zauberer, Narr und die vier Farben. Die Eckzeichen (W, Narrenkappe, Zahl) kommen als Zeichnung darüber. */
export const WIZ_PIC = { W: zauberer, N: narr, blue: blau, red: rot, yellow: gelb, green: gruen } as const;
export type WizPic = keyof typeof WIZ_PIC;
