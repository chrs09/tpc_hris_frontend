// What a blank work schedule shows as. It used to be a name set on the Work
// Schedules page (e.g. "Per Trip"); that setting was removed, so a blank
// schedule now just shows "-" everywhere. A blank schedule still means no
// fixed hours (paid by trips, no time in).
export const NO_SCHEDULE_LABEL = "-";

export default function useNoScheduleLabel() {
  return NO_SCHEDULE_LABEL;
}
