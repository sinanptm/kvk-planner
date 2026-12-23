// Warnings for players who spend more than the kingdom allows on events: two warnings, then an attack
// on their troops, then they are out of the NAP (the pact between our alliances) and anyone may attack them.

export type NapStep = 1 | 2 | 3 | 4;
export const NAP_STEPS: NapStep[] = [1, 2, 3, 4];

// When a step was given ("YYYY-MM-DD") and the event it was for.
export type NapMark = { step: NapStep; date: string; event?: string };

// Players saved before the timeline existed only have the day of their last change.
export const timelineOf = (p: { step: NapStep; changedAt: number; timeline?: NapMark[] }): NapMark[] =>
  p.timeline ?? [{ step: p.step, date: new Date(p.changedAt).toISOString().slice(0, 10) }];

export const MAX_NAP_EVENT = 60;
export const MAX_NAP_PLAYERS = 1000;
