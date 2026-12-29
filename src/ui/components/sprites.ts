/** Vorgerenderte 3D-Bilder (gezeichnet von `solid.ts`): Krone, Liga-Wappen, Medaillen und Pokale */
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

export const CROWN_PIC = crown;
export const CREST_PIC: Record<League['id'], string> = { bronze, silber, gold, platin, diamant, legende };
export const MEDAL_PIC: Record<Metal, string> = { gold: mGold, silber: mSilber, bronze: mBronze, aus: mAus };
export const CUP_PIC: Record<Exclude<Metal, 'aus'>, string> = { gold: pGold, silber: pSilber, bronze: pBronze };
