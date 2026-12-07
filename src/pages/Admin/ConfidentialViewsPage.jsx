import { useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";
import SectionTabs from "../../components/ui/sectionTabs/SectionTabs";
import SearchInput from "../../components/ui/searchInput/SearchInput";
import { TABLE_HEAD, TABLE_ROW, TABLE_WRAP } from "../../components/ui/table/tableStyles";
import { getConfidentialViews } from "../../api/confidential";
import { matchesSearch } from "../../utils/search";

// Confidential Views (superadmin only): every time someone revealed a full
// bank account or SSS / PhilHealth / Pag-IBIG / TIN number -- who, whose,
// what, where and when (backend app/api/confidential.py). People seeing
// their own numbers aren't listed.
const WHAT_LABELS = {
  bank: "Bank account",
  government: "Government IDs",
  sss_number: "SSS number",
  philhealth_number: "PhilHealth number",
  pagibig_number: "Pag-IBIG number",
  tin_number: "TIN",
  account_name: "Bank account name",
  account_number: "Bank account number",
  sss: "SSS number",
  philhealth: "PhilHealth number",
  pagibig: "Pag-IBIG number",
  tin: "TIN",
};

const formatTime = (value) =>
  value
    ? new Date(value).toLocaleString("en-PH", {
        year: "numeric",
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      })
    : "--";

export default function ConfidentialViewsPage() {
  const [rows, setRows] = useState(null);
  const [search, setSearch] = useState("");

  useEffect(() => {
    getConfidentialViews({ limit: 2000 })
      .then(setRows)
      .catch((err) => {
        toast.error(err?.response?.data?.detail || "Couldn't load the views.");
        setRows([]);
      });
  }, []);

  const shown = useMemo(
    () =>
      (rows || []).filter((r) =>
        matchesSearch(search, r.user_name, r.subject_name, r.source, WHAT_LABELS[r.what]),
      ),
    [rows, search],
  );

  return (
    <div className="space-y-5">
      <SectionTabs group="Administrator" />

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-fg">Confidential Views</h1>
          <p className="mt-1 max-w-3xl text-sm text-fg-subtle">
            Every reveal of a full bank account or government ID number. Screens show these
            masked (••••1234); only people with the &quot;Reveal bank and ID numbers&quot; tick
            can reveal them. Employees seeing their own aren&apos;t listed.
          </p>
        </div>
        <SearchInput value={search} onChange={setSearch} placeholder="Search who, whose, page..." />
      </div>

      <div className={TABLE_WRAP}>
        <table className="w-full min-w-[760px] text-sm">
          <thead className={TABLE_HEAD}>
            <tr>
              <th className="px-4 py-3 text-left font-medium">When</th>
              <th className="px-4 py-3 text-left font-medium">Who revealed</th>
              <th className="px-4 py-3 text-left font-medium">Whose</th>
              <th className="px-4 py-3 text-left font-medium">What</th>
              <th className="px-4 py-3 text-left font-medium">Page</th>
            </tr>
          </thead>
          <tbody>
            {rows === null ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-fg-subtle">
                  Loading...
                </td>
              </tr>
            ) : shown.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-fg-subtle">
                  {rows.length ? "No views match." : "No one has revealed a number yet."}
                </td>
              </tr>
            ) : (
              shown.map((r) => (
                <tr key={r.id} className={TABLE_ROW}>
                  <td className="whitespace-nowrap px-4 py-3 text-fg-muted">{formatTime(r.viewed_at)}</td>
                  <td className="px-4 py-3 text-fg">{r.user_name || "Unknown"}</td>
                  <td className="px-4 py-3 text-fg">
                    {r.subject_name || "--"}
                    <span className="ml-1 text-xs text-fg-subtle">
                      ({r.subject_type === "applicant" ? "applicant" : "employee"})
                    </span>
                  </td>
                  <td className="px-4 py-3 text-fg">{WHAT_LABELS[r.what] || r.what}</td>
                  <td className="px-4 py-3 text-fg-muted">{r.source || "--"}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
