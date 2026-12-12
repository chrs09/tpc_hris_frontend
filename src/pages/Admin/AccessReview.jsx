import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import toast from "react-hot-toast";
import SectionTabs from "../../components/ui/sectionTabs/SectionTabs";
import SearchSelect from "../../components/SearchSelect";
import StatusPill from "../../components/ui/statusPill/StatusPill";
import { getAccessReviewPeople, getAccessReviewPerson } from "../../api/employeeModuleAccess";
import { ROLE_LABELS, accessPages } from "../../utils/roleAccessPreview";

const roleLabel = (role) => ROLE_LABELS[role] || role || "-";

// Where the person's access comes from, in plain words.
const SOURCE = {
  superadmin: "Superadmin: opens every page.",
  custom: "Their own access, set on the Org Chart (What they can access). Their role's defaults don't apply.",
  role_defaults: "Their role's defaults, set on Administrator → Role Access.",
  built_in: "Their role's built-in defaults (nothing saved for this role on Role Access yet).",
};

// Access Review: pick a person, see every page they can open and why.
// Superadmin, or anyone given Administrator → Access Review on the Org
// Chart. Read only: access is changed on the Org Chart / Role Access.
export default function AccessReview() {
  const [params, setParams] = useSearchParams();
  const [people, setPeople] = useState([]);
  const [person, setPerson] = useState(null);
  const [loadedId, setLoadedId] = useState(null);
  const userId = params.get("user") ? Number(params.get("user")) : null;

  useEffect(() => {
    getAccessReviewPeople()
      .then(setPeople)
      .catch((error) => toast.error(error.response?.data?.detail || "Failed to load people."));
  }, []);

  useEffect(() => {
    if (!userId) return;
    let alive = true;
    getAccessReviewPerson(userId)
      .then((res) => alive && setPerson(res))
      .catch((error) => alive && toast.error(error.response?.data?.detail || "Failed to load access."))
      .finally(() => alive && setLoadedId(userId));
    return () => {
      alive = false;
    };
  }, [userId]);

  const options = useMemo(
    () =>
      people.map((p) => ({
        ...p,
        label: `${p.name} · ${roleLabel(p.role)}${p.department ? ` · ${p.department}` : ""}${
          p.is_active ? "" : " (inactive)"
        }`,
      })),
    [people],
  );

  const shown = person && person.user_id === userId ? person : null;
  const groups = shown
    ? accessPages({
        role: shown.role,
        granted: shown.source === "built_in" || shown.source === "superadmin" ? null : new Set(shown.module_keys),
        readOnlyKeys: shown.read_only_keys,
        approverKinds: shown.approver_kinds,
      })
    : [];
  const pageCount = groups.reduce((n, g) => n + g.pages.length, 0);
  const approves = shown
    ? Object.entries(shown.approver_kinds || {})
        .filter(([, v]) => v)
        .map(([k]) => k.replaceAll("_", " "))
    : [];

  return (
    <div className="space-y-5">
      <SectionTabs group="Administrator" />
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-fg">Access Review</h1>
          <p className="mt-1 max-w-2xl text-sm text-fg-muted">
            Pick a person to see every page they can open and why. To change it, use Org Chart → What they can
            access for one person, or Role Access for a whole role.
          </p>
        </div>
        <div className="w-full sm:w-96">
          <SearchSelect
            value={options.find((o) => o.user_id === userId) || null}
            options={options}
            getOptionValue={(o) => o.user_id}
            onChange={(o) => setParams(o ? { user: String(o.user_id) } : {})}
            placeholder="Search a person"
          />
        </div>
      </div>

      {!userId ? (
        <div className="rounded-2xl border border-border bg-surface p-6 text-sm text-fg-muted">
          Search a person above to see their access.
        </div>
      ) : !shown ? (
        <div className="rounded-2xl border border-border bg-surface p-6 text-sm text-fg-muted">
          {loadedId === userId ? "Couldn't load this person's access." : "Loading..."}
        </div>
      ) : (
        <>
          <div className="rounded-2xl border border-border bg-surface p-5">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-lg font-semibold text-fg">{shown.name}</p>
              <StatusPill tone="primary">{roleLabel(shown.role)}</StatusPill>
              {!shown.is_active && <StatusPill tone="danger">Inactive login</StatusPill>}
            </div>
            <p className="mt-1 text-sm text-fg-muted">
              {shown.username}
              {shown.position ? ` · ${shown.position}` : ""}
              {shown.department ? ` · ${shown.department}` : ""}
            </p>
            <p className="mt-3 text-sm text-fg">
              <span className="font-semibold">Access from:</span> {SOURCE[shown.source]}
            </p>
            {approves.length > 0 && (
              <p className="mt-1 text-sm text-fg">
                <span className="font-semibold">Approves as an Org Chart head:</span> {approves.join(", ")}
              </p>
            )}
            <p className="mt-1 text-sm text-fg-muted">
              {pageCount} page{pageCount === 1 ? "" : "s"} they can open.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
            {groups.map((g) => (
              <div key={g.group} className="rounded-2xl border border-border bg-surface p-4">
                <p className="text-sm font-semibold text-fg">{g.group}</p>
                <ul className="mt-2 space-y-1.5">
                  {g.pages.map((p) => (
                    <li key={p.label} className="flex flex-wrap items-center gap-2 text-sm text-fg">
                      {p.label}
                      {p.readOnly && <StatusPill tone="neutral">view only</StatusPill>}
                      {p.viaApproval && <StatusPill tone="warning">as approver</StatusPill>}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
