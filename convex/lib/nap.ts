// Warnings for players who spend more than the kingdom allows on events: two warnings, then an attack
// on their troops, then they are out of the NAP (the pact between our alliances) and anyone may attack them.

export type NapStep = 1 | 2 | 3 | 4;
export const NAP_STEPS: NapStep[] = [1, 2, 3, 4];

export const MAX_NAP_PLAYERS = 1000;
