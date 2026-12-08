// The phone's maker, createPhoneOs (src/birds/phone/os.ts), for game.ts.
// Kept apart from phoneScreen.ts so tests of the screen don't load the phone;
// they pass their own factory, and with none the Avian app stands alone.
import { createPhoneOs } from '../phone/os.ts';
import type { PhoneOsFactory } from './phoneScreen.ts';

export const phoneOsFactory: PhoneOsFactory = createPhoneOs;
