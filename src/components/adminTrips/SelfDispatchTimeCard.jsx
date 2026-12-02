import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { Clock } from "lucide-react";
import api from "../../api/services/api";

// Trip Dispatch -> Driver self-dispatch: before this time each day (PH),
// drivers fill in their own Trip Dispatch on the phone app; from it on the
// coordinators do. Superadmin, or anyone ticked Trip Dispatch -> Driver
// self-dispatch time on the Org Chart, can move it (e.g. the coordinator
// isn't in yet at 6:01 -> 08:00). Backend: app/services/self_dispatch.py.
export default function SelfDispatchTimeCard() {
  const [data, setData] = useState(null);
  const [until, setUntil] = useState("");
  const [enabled, setEnabled] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = () =>
    api
      .get("/driver/trips/self-dispatch/settings")
      .then((res) => {
        setData(res.data);
        setUntil(res.data.until);
        setEnabled(Boolean(res.data.enabled));
      })
      .catch(() => setData(null));

  useEffect(() => {
    load();
  }, []);

  if (!data) return null;

  const changed = until !== data.until || enabled !== Boolean(data.enabled);
  const save = async () => {
    try {
      setSaving(true);
      const res = await api.put("/driver/trips/self-dispatch/settings", { enabled, until });
      setData(res.data);
      toast.success(enabled ? `Drivers can self-dispatch until ${res.data.until_label}.` : "Driver self-dispatch turned off.");
    } catch (err) {
      toast.error(err.response?.data?.detail || "Couldn't save the time.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="rounded-2xl border border-border bg-surface p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Clock size={20} />
          </span>
          <div>
            <h2 className="font-semibold text-fg">Driver self-dispatch</h2>
            <p className="text-sm text-fg-muted">
              Before this time each day, drivers fill in their own Trip Dispatch in the app (shipment numbers, stores,
              helpers). From then on, coordinators dispatch.
            </p>
            <p className={`mt-1 text-sm font-semibold ${data.open ? "text-success" : "text-fg-subtle"}`}>
              {data.open ? `Open now · until ${data.until_label}` : data.enabled ? `Closed · opened until ${data.until_label}` : "Turned off"}
            </p>
            {data.updated_by && (
              <p className="text-xs text-fg-subtle">
                Last changed by {data.updated_by} · {data.updated_at}
              </p>
            )}
          </div>
        </div>

        {data.can_edit ? (
          <div className="flex flex-wrap items-end gap-2">
            <label className="flex items-center gap-2 text-sm text-fg">
              <input
                id="self-dispatch-enabled"
                type="checkbox"
                checked={enabled}
                onChange={(e) => setEnabled(e.target.checked)}
              />
              On
            </label>
            <div>
              <label htmlFor="self-dispatch-until" className="mb-1 block text-xs font-medium text-fg-subtle">
                Drivers can dispatch until
              </label>
              <input
                id="self-dispatch-until"
                type="time"
                value={until}
                disabled={!enabled}
                onChange={(e) => setUntil(e.target.value)}
                className="rounded-lg border border-border bg-background px-3 py-2 text-sm text-fg disabled:opacity-50"
              />
            </div>
            <button
              type="button"
              disabled={saving || !changed || !until}
              onClick={save}
              className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary-hover disabled:opacity-50"
            >
              {saving ? "Saving..." : "Save"}
            </button>
          </div>
        ) : (
          <p className="text-xs text-fg-subtle">Only superadmin or someone ticked for it can change the time.</p>
        )}
      </div>
    </section>
  );
}
