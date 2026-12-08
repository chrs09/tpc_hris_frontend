import { Link } from "react-router-dom";
import { tripStage } from "../../utils/trips/tripStage";

const STAGE_TONE = {
  info: "bg-primary/10 text-primary",
  warning: "bg-warning/15 text-warning",
  danger: "bg-danger/15 text-danger",
  success: "bg-success/15 text-success",
  muted: "bg-surface-active text-fg-subtle",
};

// "Now at": the page this trip is waiting in (link to open it there).
// trip: { trip_status, trip_returned, trip_archived } (utils/trips/tripStage).
// Trip Document > All Trips and Trip Dashboard > Approval status.
export default function TripNowAt({ trip }) {
  const s = tripStage(trip);
  const pill = (
    <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${STAGE_TONE[s.tone]}`}>
      {s.label}
    </span>
  );
  return (
    <div>
      {s.path ? (
        <Link to={s.path} className="hover:opacity-80" title={`Open ${s.label}`}>
          {pill}
        </Link>
      ) : (
        pill
      )}
      {s.hint && <p className="mt-0.5 text-xs text-fg-subtle">{s.hint}</p>}
    </div>
  );
}
