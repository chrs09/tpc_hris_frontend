import { useEffect, useState } from "react";
import { CalendarCheck } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { getClosingStatus } from "../../api/closingPeriod";

const POLL_INTERVAL_MS = 10 * 60 * 1000;

// From the 1st: last month isn't closed yet. Only for those who can close
// it (superadmin, or the Org Chart tick "Closing Period"); goes away once
// it's closed. Opens Finance -> Closing Period.
export default function ClosingPeriodBell() {
  const role = localStorage.getItem("role");
  const polls = role && role !== "driver" && role !== "helper";
  const navigate = useNavigate();
  const [due, setDue] = useState(null);

  useEffect(() => {
    if (!polls) return undefined;
    const load = () =>
      getClosingStatus()
        .then((res) => setDue(res.due))
        .catch(() => {});
    load();
    const interval = setInterval(load, POLL_INTERVAL_MS);
    // Closed or reopened on the page: update right away.
    window.addEventListener("closing-period-changed", load);
    return () => {
      clearInterval(interval);
      window.removeEventListener("closing-period-changed", load);
    };
  }, [polls]);

  if (!due) return null;
  const month = new Date(`${due}T00:00:00`).toLocaleDateString("en-US", { month: "long", year: "numeric" });

  return (
    <button
      type="button"
      onClick={() => navigate("/dashboard/finance/closing-period")}
      className="relative text-fg-muted hover:text-fg"
      title={`${month} isn't closed yet`}
      aria-label={`${month} isn't closed yet. Open Closing Period`}
    >
      <CalendarCheck size={20} />
      <span className="absolute -right-1.5 -top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-danger px-1 text-[10px] font-bold text-danger-foreground">
        1
      </span>
    </button>
  );
}
